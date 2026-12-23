from __future__ import annotations

from datetime import date
from pathlib import Path
import re
from fastapi import APIRouter, Depends, File, Query, Request, UploadFile, status, HTTPException
from fastapi.responses import FileResponse, StreamingResponse, Response
from sqlalchemy.orm import Session

from ...db.session import get_db
from ...core.config import settings
from ...utils import storage
from ...deps import get_current_user
from ...deps import require_roles
from app.integrations import google_drive
from app.integrations.google_drive import DriveError
from app.modules.users.models import User
from .schemas import (
    OverdueProgressOut,
    ProgressQuarterOut,
    AgreementCreate,
    CommitteeUpdate,
    AgreementDetailOut,
    AgreementListOut,
    RenewalDecisionRequest,
    AgreementUpdate,
    ProgressUpdateCreate,
    ProgressUpdateOut,
    ProgressSubmissionCreate,
    ProgressSubmissionOut,
    ProgressWorkspaceOut,
)
from app.modules.workflows.schemas import TransitionRequest
from . import progress_schedule, service

router = APIRouter(prefix="/agreements", tags=["Agreements"])
progress_router = APIRouter(tags=["Progress updates"])


@router.get("", response_model=list[AgreementListOut])
def list_agreements(
    search: str | None = None,
    status_filter: str | None = Query(default=None, alias="status"),
    department: str | None = None,
    partnership_category: str | None = None,
    agreement_instrument: str | None = None,
    partner_type: str | None = None,
    country_code: str | None = None,
    region: str | None = None,
    partner_id: int | None = None,
    expiry_from: date | None = None,
    expiry_to: date | None = None,
    researcher_id: int | None = None,
    financial_year: int | None = Query(default=None, ge=2000, le=2100),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    return service.list_agreements(
        db,
        user,
        search=search,
        status_filter=status_filter,
        department=department,
        partnership_category=partnership_category,
        agreement_instrument=agreement_instrument,
        partner_type=partner_type,
        country_code=country_code,
        region=region,
        partner_id=partner_id,
        expiry_from=expiry_from,
        expiry_to=expiry_to,
        researcher_id=researcher_id,
        financial_year=financial_year,
    )


@router.post("", response_model=AgreementDetailOut, status_code=status.HTTP_201_CREATED)
def create_agreement(
    payload: AgreementCreate,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    return service.create_agreement(db, user, payload, request)


@router.get("/{agreement_id}", response_model=AgreementDetailOut)
def get_agreement(
    agreement_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    return service.get_agreement_detail(db, user, agreement_id)


@router.patch("/{agreement_id}", response_model=AgreementDetailOut)
def update_agreement(
    agreement_id: int,
    payload: AgreementUpdate,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    return service.update_agreement(db, user, agreement_id, payload, request)


@router.post("/{agreement_id}/transition", response_model=AgreementDetailOut)
def transition_agreement(
    agreement_id: int,
    payload: TransitionRequest,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    return service.transition_agreement(db, user, agreement_id, payload, request)


@router.post("/{agreement_id}/renewal-decision", response_model=AgreementDetailOut)
def decide_renewal(
    agreement_id: int,
    payload: RenewalDecisionRequest,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    from .renewal import decide_renewal as decide

    return decide(db, user, agreement_id, payload, request)


@router.put("/{agreement_id}/committee", response_model=AgreementDetailOut)
def save_committee(
    agreement_id: int,
    payload: CommitteeUpdate,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Replace the agreement committee with the submitted list."""
    from .committee import save_committee as save

    return save(db, user, agreement_id, payload, request)


@router.post("/{agreement_id}/drive/retry", response_model=AgreementDetailOut)
def retry_drive_setup(
    agreement_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Try the background Google Doc setup again after it failed."""
    from .drive_setup import request_retry

    request_retry(db, user, agreement_id)
    db.expire_all()
    return service.get_agreement_detail(db, user, agreement_id)


@router.post("/{agreement_id}/drive-access/reconcile")
def reconcile_drive_access(
    agreement_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("linkages_admin")),
):
    """Repair the agreement's direct Google Drive permissions.

    Linkages is the operational owner of document hand-offs.  The reconciler
    is idempotent and computes access from the agreement's current status, so
    this endpoint is safe to retry after a transient Drive failure.
    """
    agreement = db.get(service.Agreement, agreement_id)
    if not agreement:
        from fastapi import HTTPException
        raise HTTPException(status_code=404, detail="Agreement not found")
    from ...access import ensure_can_view_agreement
    ensure_can_view_agreement(user, agreement)
    try:
        result = service.reconcile_drive_access(db, agreement)
    except service.DriveError as exc:
        from fastapi import HTTPException
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    db.commit()
    return result


@router.get("/{agreement_id}/drive-access")
def inspect_drive_access(
    agreement_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("linkages_admin")),
):
    agreement = db.get(service.Agreement, agreement_id)
    if not agreement:
        from fastapi import HTTPException
        raise HTTPException(status_code=404, detail="Agreement not found")
    from ...access import ensure_can_view_agreement
    ensure_can_view_agreement(user, agreement)
    try:
        return service.inspect_drive_access(db, agreement)
    except service.DriveError as exc:
        from fastapi import HTTPException
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@router.post("/{agreement_id}/versions", response_model=AgreementDetailOut)
async def upload_final_signed_document(
    agreement_id: int,
    request: Request,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("linkages_admin")),
):
    content = await file.read(service.MAX_SIGNED_FILE_SIZE + 1)
    return service.upload_final_signed_document(
        db, user, agreement_id, content, file.filename, request, content_type=file.content_type
    )


@router.get("/{agreement_id}/signing-copy")
def export_signing_copy(
    agreement_id: int,
    format: str = Query(..., pattern="^(pdf|docx)$"),
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("linkages_admin")),
):
    payload, content_type, filename = service.export_signing_copy(db, user, agreement_id, format)
    return Response(
        content=payload,
        media_type=content_type,
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/{agreement_id}/versions/{version_id}/download")
def download_version(
    agreement_id: int,
    version_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    agreement = service.get_agreement_for_version(db, user, agreement_id, version_id)
    filename = agreement.original_filename or Path(agreement.file).name
    filename = re.sub(r"[^A-Za-z0-9._ -]+", "-", Path(filename).name).strip() or "signed-agreement"
    media_type = agreement.content_type or "application/octet-stream"
    if agreement.storage_provider == "google_drive":
        try:
            return Response(
                content=google_drive.download_binary_file(agreement.file),
                media_type=media_type,
                headers={"Content-Disposition": f'attachment; filename="{filename}"'},
            )
        except DriveError as exc:
            raise HTTPException(status_code=404, detail="Agreement version file is unavailable") from exc
    if agreement.storage_provider == "object_storage" or (
        not agreement.storage_provider and settings.storage_enabled
    ):
        try:
            return StreamingResponse(storage.download_file(agreement.file), media_type=media_type,
                                     headers={"Content-Disposition": f'attachment; filename="{filename}"'})
        except storage.StorageError as exc:
            raise HTTPException(status_code=404, detail="Agreement version file is unavailable") from exc
    path = settings.upload_path / agreement.file
    if not path.is_file():
        raise HTTPException(status_code=404, detail="Agreement version file is unavailable")
    return FileResponse(path, filename=filename, media_type=media_type)


@progress_router.post("/agreements/{agreement_id}/progress-updates", response_model=ProgressUpdateOut, status_code=status.HTTP_201_CREATED)
def create_agreement_progress_update(
    agreement_id: int,
    payload: ProgressUpdateCreate,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    return service.create_progress_update(db, user, agreement_id, payload, request)


@progress_router.get("/agreements/{agreement_id}/progress-workspace", response_model=ProgressWorkspaceOut | None)
def get_progress_workspace(
    agreement_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    return service.get_progress_workspace(db, user, agreement_id)


@progress_router.post("/agreements/{agreement_id}/progress-workspace/retry", response_model=ProgressWorkspaceOut)
def retry_progress_workspace(
    agreement_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("linkages_admin")),
):
    agreement = db.get(service.Agreement, agreement_id)
    if not agreement:
        raise HTTPException(status_code=404, detail="Agreement not found")
    from ...access import ensure_can_view_agreement
    ensure_can_view_agreement(user, agreement)
    workspace = service.provision_progress_workspace(db, agreement, retry=True)
    if not workspace:
        raise HTTPException(status_code=409, detail="No active Progress Report template is configured")
    db.commit()
    db.refresh(workspace)
    return workspace


@progress_router.post("/agreements/{agreement_id}/progress-submissions", response_model=ProgressSubmissionOut, status_code=status.HTTP_201_CREATED)
def submit_progress(
    agreement_id: int,
    payload: ProgressSubmissionCreate,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    return service.create_progress_submission(db, user, agreement_id, payload, request)


@progress_router.get("/agreements/{agreement_id}/progress-submissions", response_model=list[ProgressSubmissionOut])
def list_agreement_progress_submissions(
    agreement_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    return service.list_progress_submissions(db, user, agreement_id)


@progress_router.get("/agreements/{agreement_id}/progress-schedule", response_model=list[ProgressQuarterOut])
def get_progress_schedule(
    agreement_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Each quarter this agreement owes a progress report for, with its due date and status."""
    return progress_schedule.agreement_schedule(db, user, agreement_id)


@progress_router.get("/progress-schedule/overdue", response_model=list[OverdueProgressOut])
def list_overdue_progress_reports(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Overdue quarterly reports on the agreements this user can see."""
    return progress_schedule.overdue_reports(db, user)


@progress_router.get("/progress-updates", response_model=list[ProgressUpdateOut])
def list_all_progress_updates(
    agreement_id: int | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    return service.list_progress_updates(db, user, agreement_id)


@progress_router.get("/progress-submissions", response_model=list[ProgressSubmissionOut])
def list_all_progress_submissions(
    agreement_id: int | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    return service.list_progress_submissions(db, user, agreement_id)


@progress_router.get("/progress-submissions/{submission_id}/snapshot")
def download_progress_snapshot(
    submission_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    submission = service.get_progress_submission(db, user, submission_id)
    try:
        return StreamingResponse(
            storage.download_file(submission.snapshot_storage_key),
            media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            headers={"Content-Disposition": f'attachment; filename="progress-submission-{submission.id}.xlsx"'},
        )
    except Exception as exc:
        raise HTTPException(status_code=404, detail="Progress snapshot is unavailable") from exc
