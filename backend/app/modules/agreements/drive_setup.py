"""Prepare an agreement's Google Doc in the background.

Creating an agreement (or starting a renewal) needs several slow Google Drive
calls: a folder, a copy of the source Doc, then sharing it with each person.
Run in the request they took 10-15 seconds, so the request now only records
what to copy (``drive_source_doc_id``) and sets ``drive_status`` to
``pending``; this module does the Drive work afterwards.

State lives on the agreement row, so nothing is lost on a restart:

    pending -> creating_doc -> sharing -> ready
                        \\-> failed  (Try again, or the 30-second retry)

Every step is resumable: a folder or copy already recorded is never made
twice, so a retry picks up where the last attempt stopped.
"""

from __future__ import annotations

import logging
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta

from fastapi import HTTPException
from sqlalchemy import and_, or_, select, update
from sqlalchemy.orm import Session

from app.core.config import AGREEMENT_DOCUMENTS_ROOT_FOLDER_ID, settings
from app.db.session import SessionLocal
from app.integrations import google_drive
from app.integrations.google_drive import DriveError
from app.modules.users.models import User
from app.timeutils import utc_now

from .models import Agreement

logger = logging.getLogger("accord360.drive")

BUSY = {"pending", "creating_doc", "sharing"}
MAX_AUTO_ATTEMPTS = 5
STALE_AFTER = timedelta(minutes=5)
RETRY_BACKOFF = timedelta(seconds=30)
_executor = ThreadPoolExecutor(max_workers=2, thread_name_prefix="drive-setup")


def queue(agreement: Agreement, source_doc_id: str) -> None:
    """Record that this agreement needs a fresh copy of ``source_doc_id``.
    The caller commits, then calls :func:`start`."""
    agreement.template_copy_doc_id = None
    agreement.template_copy_url = None
    agreement.drive_source_doc_id = source_doc_id
    agreement.drive_status = "pending"
    agreement.drive_error = None
    agreement.drive_attempts = 0
    agreement.drive_claimed_at = None


def cancel(agreement: Agreement) -> None:
    """Stop preparing a Doc (e.g. a renewal was stopped while pending)."""
    agreement.drive_source_doc_id = None
    agreement.drive_status = "ready"
    agreement.drive_error = None


def start(agreement_id: int) -> None:
    """Run the setup now: inline in tests, otherwise on a worker thread."""
    if settings.environment == "test":
        run(agreement_id)
    else:
        _executor.submit(run, agreement_id)


def _claim(session: Session, agreement_id: int, *, include_failed: bool) -> bool:
    now = utc_now()
    claimable = [
        Agreement.drive_status == "pending",
        and_(Agreement.drive_status.in_(["creating_doc", "sharing"]), Agreement.drive_claimed_at < now - STALE_AFTER),
    ]
    if include_failed:
        claimable.append(Agreement.drive_status == "failed")
    result = session.execute(
        update(Agreement)
        .where(Agreement.id == agreement_id, or_(*claimable))
        .values(drive_status="creating_doc", drive_claimed_at=now, drive_attempts=Agreement.drive_attempts + 1)
    )
    session.commit()
    return result.rowcount == 1


def _friendly(exc: Exception) -> str:
    text = str(exc).lower()
    if "storagequota" in text or "quota" in text:
        return "Google Drive is out of storage space for Accord360."
    if "not found" in text or "404" in text:
        return "The Google Doc to copy could not be found. Linkages may need to check the template."
    if "permission" in text or "403" in text:
        return "Accord360 does not have permission to do this in Google Drive."
    return "Google Drive did not respond as expected."


def run(agreement_id: int, *, include_failed: bool = False) -> bool:
    """Prepare the Doc for one agreement. Returns True when it is ready."""
    from .service import _signed_documents_folder_name, reconcile_drive_access

    session = SessionLocal()
    try:
        if not _claim(session, agreement_id, include_failed=include_failed):
            return False
        agreement = session.get(Agreement, agreement_id)
        source = agreement.drive_source_doc_id
        try:
            if settings.signed_documents_use_google_drive and not agreement.signed_documents_folder_id:
                agreement.signed_documents_folder_id = google_drive.create_folder(
                    _signed_documents_folder_name(agreement), AGREEMENT_DOCUMENTS_ROOT_FOLDER_ID,
                )
                session.commit()
            if not agreement.template_copy_doc_id and source:
                renewal = agreement.renewal_round > 0
                name = f"{agreement.title} — renewal {agreement.renewal_round}" if renewal else f"{agreement.title} — {agreement.partner.name}"
                try:
                    doc_id = google_drive.copy_template(source, name=name, parent_id=agreement.signed_documents_folder_id)
                except DriveError:
                    # Prototype mode (Drive off): a renewal keeps working on
                    # the same Doc, as it did before this ran in the background.
                    if renewal and (not settings.google_drive_enabled or settings.environment == "test"):
                        doc_id = source
                    else:
                        raise
                # Re-read under the row lock, so a renewal stopped meanwhile
                # cannot have its restored signed-Doc pointer overwritten.
                session.expire(agreement)
                agreement = session.scalar(select(Agreement).where(Agreement.id == agreement_id).with_for_update())
                if agreement.drive_source_doc_id != source:
                    # Cancelled while copying (a stopped renewal): drop the copy.
                    if doc_id != source:
                        try:
                            google_drive.trash_file(doc_id)
                        except DriveError:
                            logger.warning("drive_setup_orphan agreement=%s doc=%s", agreement_id, doc_id)
                    return False
                agreement.template_copy_doc_id = doc_id
                agreement.template_copy_url = google_drive.doc_url(doc_id)
                agreement.drive_status = "sharing"
                session.commit()
            # Same row lock as transitions and the sweep, and the policy for
            # the agreement's status *now* (it may have been withdrawn).
            agreement = session.scalar(select(Agreement).where(Agreement.id == agreement_id).with_for_update())
            if agreement.template_copy_doc_id:
                reconcile_drive_access(session, agreement, notify=True)
            agreement.drive_status = "ready"
            agreement.drive_error = None
            agreement.drive_source_doc_id = None
            session.commit()
            logger.info("drive_setup_ready agreement=%s attempts=%s", agreement_id, agreement.drive_attempts)
            return True
        except Exception as exc:  # noqa: BLE001 - every failure must leave a retryable state
            session.rollback()
            logger.exception("drive_setup_failed agreement=%s", agreement_id)
            session.execute(
                update(Agreement).where(Agreement.id == agreement_id)
                .values(drive_status="failed", drive_error=_friendly(exc))
            )
            session.commit()
            return False
    finally:
        session.close()


def retry_due() -> int:
    """Scheduler job: start pending work, retry recent failures, and recover
    work interrupted by a restart. Returns how many agreements it started."""
    now = utc_now()
    with SessionLocal() as session:
        ids = session.scalars(select(Agreement.id).where(or_(
            Agreement.drive_status == "pending",
            and_(Agreement.drive_status.in_(["creating_doc", "sharing"]), Agreement.drive_claimed_at < now - STALE_AFTER),
            and_(Agreement.drive_status == "failed", Agreement.drive_attempts < MAX_AUTO_ATTEMPTS,
                 Agreement.drive_claimed_at < now - RETRY_BACKOFF),
        ))).all()
    for agreement_id in ids:
        run(agreement_id, include_failed=True)
    return len(ids)


def request_retry(db: Session, user: User, agreement_id: int) -> None:
    """'Try again' from the agreement page."""
    agreement = db.get(Agreement, agreement_id)
    if not agreement:
        raise HTTPException(status_code=404, detail="Agreement not found")
    if not (user.role == "linkages_admin" or (user.role == "researcher" and agreement.researcher_id == user.id)):
        raise HTTPException(status_code=403, detail="Only the Researcher or Linkages Admin can retry the Google Doc setup")
    if agreement.drive_status != "failed":
        raise HTTPException(status_code=409, detail="The Google Doc is not waiting for a retry")
    agreement.drive_status = "pending"
    agreement.drive_attempts = 0
    agreement.drive_error = None
    db.commit()
    start(agreement_id)
