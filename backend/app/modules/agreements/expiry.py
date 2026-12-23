"""Daily stored-date expiry processing for agreements."""

from __future__ import annotations

import logging
from datetime import date

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.session import SessionLocal
from app.deps import audit
from app.modules.configuration.models import ConfigurationValue
from app.modules.agreements.models import Agreement
from app.modules.workflows.service import notify_roles, notify_user, resolve_notifications

logger = logging.getLogger("accord360.expiry")
LOCK_KEY = "system.expiry_scheduler.last_run"


def run_daily_expiry_check(db: Session | None = None, *, today: date | None = None) -> dict[str, int | bool]:
    """Run the daily expiry pass using only the stored alert/end dates.

    ConfigurationValue is used as the small database-backed last-run lock so
    a second app instance does not send the same daily notifications.
    """
    owns_session = db is None
    session = db or SessionLocal()
    run_date = today or date.today()
    try:
        lock = session.scalar(select(ConfigurationValue).where(ConfigurationValue.key == LOCK_KEY))
        if lock and lock.value == run_date.isoformat():
            logger.info("expiry_check_skipped already_ran=%s", run_date.isoformat())
            return {"ran": False, "approaching": 0, "expired": 0, "progress_reminders": 0}
        if not lock:
            lock = ConfigurationValue(
                key=LOCK_KEY,
                category="system",
                value=run_date.isoformat(),
                description="Internal lock for the daily agreement expiry check.",
                is_editable=False,
            )
            session.add(lock)
        else:
            lock.value = run_date.isoformat()
        session.flush()

        approaching = session.scalars(
            select(Agreement).where(
                Agreement.expiry_alert_date.is_not(None),
                Agreement.expiry_alert_date <= run_date,
                Agreement.end_date >= run_date,
                Agreement.status == "fully_executed",
                Agreement.expiry_notified.is_(False),
            )
        ).all()
        for agreement in approaching:
            ends = f"{agreement.end_date:%d %B %Y}"
            # The Researcher answers first; the Director and M&E are told so
            # they can follow it up.
            if agreement.researcher and agreement.researcher.is_active:
                notify_user(
                    session, agreement.researcher, "Agreement ends in six months: do you want it renewed?",
                    f"{agreement.title} ends on {ends}. Open it and tell Linkages whether it should be renewed.", agreement.id,
                    "warning", event_type="agreement.expiry_approaching", category="action_required", severity="warning",
                    requires_action=True, dedupe_key=f"agreement.expiry_approaching:{agreement.id}:researcher",
                )
            notify_roles(
                session, {"director_linkages", "me"}, "Agreement ends in six months",
                f"{agreement.title} ends on {ends}. The Researcher has been asked whether to renew it.", agreement.id,
                "warning", event_type="agreement.expiry_watch", category="deadline", severity="warning",
                dedupe_key=f"agreement.expiry_watch:{agreement.id}",
            )
            agreement.expiry_notified = True

        expired = session.scalars(
            select(Agreement).where(
                Agreement.end_date < run_date,
                Agreement.status == "fully_executed",
            )
        ).all()
        for agreement in expired:
            old_status = agreement.status
            agreement.status = "expired"
            audit(session, None, "expire_agreement", "agreement", agreement.id, old_value=old_status, new_value=agreement.status)
            if agreement.renewal_state == "renewal_declined":
                notify_roles(
                    session, {"me"}, "Ready to archive",
                    f"{agreement.title} has ended and the Director decided not to renew it. Archive it.", agreement.id,
                    "warning", event_type="agreement.ready_to_archive", category="action_required", severity="warning",
                    requires_action=True, dedupe_key=f"agreement.ready_to_archive:{agreement.id}",
                )
            else:
                notify_roles(
                    session, {"me", "director_linkages"}, "Agreement expired",
                    f"{agreement.title} ended on {agreement.end_date:%d %B %Y} and no renewal has been decided yet.", agreement.id,
                    "critical", event_type="agreement.expiry_watch", category="deadline", severity="critical",
                    dedupe_key=f"agreement.expired:{agreement.id}",
                )
                if agreement.renewal_state is None and agreement.researcher and agreement.researcher.is_active:
                    notify_user(
                        session, agreement.researcher, "Agreement expired: do you want it renewed?",
                        f"{agreement.title} ended on {agreement.end_date:%d %B %Y}. Tell Linkages whether it should be renewed.", agreement.id,
                        "critical", event_type="agreement.expired", category="action_required", severity="critical",
                        requires_action=True, dedupe_key=f"agreement.expired:{agreement.id}:researcher",
                    )
            resolve_notifications(session, agreement_id=agreement.id, event_types={"agreement.expiry_approaching"})

        from app.modules.agreements.progress_schedule import send_progress_reminders
        progress = send_progress_reminders(session, run_date)

        session.commit()
        logger.info("expiry_check_complete date=%s approaching=%s expired=%s progress_reminders=%s", run_date.isoformat(), len(approaching), len(expired), progress)
        return {"ran": True, "approaching": len(approaching), "expired": len(expired), "progress_reminders": progress}
    except Exception:
        session.rollback()
        logger.exception("expiry_check_failed date=%s", run_date.isoformat())
        raise
    finally:
        if owns_session:
            session.close()
