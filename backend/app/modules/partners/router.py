from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy.orm import Session

from ...db.session import get_db
from ...deps import audit, get_current_user, require_roles
from . import service
from app.modules.users.models import User
from .schemas import (
    PartnerCreate,
    PartnerOut,
    PartnerReviewCreate,
    PartnerReviewOut,
    RelationshipExceptionCreate,
    RelationshipExceptionOut,
    RelationshipExceptionAction,
    PartnerClearanceCreate,
    PartnerClearanceResubmit,
    PartnerClearanceAction,
    PartnerClearanceWithdraw,
    PartnerClearanceOut,
)

router = APIRouter(prefix="/partners", tags=["Partners"])


@router.post("/clearance-requests", response_model=PartnerClearanceOut, status_code=status.HTTP_201_CREATED)
def create_clearance_request(payload: PartnerClearanceCreate, request: Request, db: Session = Depends(get_db), actor: User = Depends(require_roles("researcher"))):
    try: item = service.create_clearance_request(db, payload, actor, request)
    except (LookupError, ValueError) as exc: raise HTTPException(status_code=409, detail=str(exc)) from exc
    db.commit(); db.refresh(item); return item


@router.get("/clearance-requests", response_model=list[PartnerClearanceOut])
def list_clearance_requests(db: Session = Depends(get_db), user: User = Depends(require_roles("researcher", "linkages_admin", "director_linkages"))):
    return service.list_clearance_requests(db, user)


@router.put("/clearance-requests/{request_id}", response_model=PartnerClearanceOut)
def resubmit_clearance_request(request_id: int, payload: PartnerClearanceResubmit, request: Request, db: Session = Depends(get_db), actor: User = Depends(require_roles("researcher"))):
    try: item = service.resubmit_clearance_request(db, request_id, payload, actor, request)
    except LookupError as exc: raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc: raise HTTPException(status_code=409, detail=str(exc)) from exc
    db.commit(); db.refresh(item); return service.get_clearance_request(db, item.id)


@router.post("/clearance-requests/{request_id}/withdraw", response_model=PartnerClearanceOut)
def withdraw_clearance_request(request_id: int, payload: PartnerClearanceWithdraw, request: Request, db: Session = Depends(get_db), actor: User = Depends(require_roles("researcher"))):
    try: item = service.withdraw_clearance_request(db, request_id, payload.comment, actor, request)
    except LookupError as exc: raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc: raise HTTPException(status_code=409, detail=str(exc)) from exc
    db.commit(); db.refresh(item); return service.get_clearance_request(db, item.id)


@router.post("/clearance-requests/{request_id}/action", response_model=PartnerClearanceOut)
def action_clearance_request(request_id: int, payload: PartnerClearanceAction, request: Request, db: Session = Depends(get_db), actor: User = Depends(require_roles("linkages_admin", "director_linkages"))):
    try: item = service.act_on_clearance_request(db, request_id, payload.action, payload.matched_partner_id, payload.comment, actor, request)
    except LookupError as exc: raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc: raise HTTPException(status_code=409, detail=str(exc)) from exc
    db.commit(); db.refresh(item); return service.get_clearance_request(db, item.id)


@router.get("/relationship-check")
def partner_name_relationship_check(name: str = Query(min_length=2, max_length=240), db: Session = Depends(get_db), user: User = Depends(require_roles("researcher", "linkages_admin", "director_linkages"))):
    return service.relationship_check_by_name(db, name, user)


@router.get("/{partner_id}/relationship-check")
def partner_relationship_check(partner_id: int, db: Session = Depends(get_db), user: User = Depends(require_roles("researcher", "linkages_admin", "director_linkages"))):
    try:
        return service.relationship_check(db, partner_id, user)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post("/relationship-exceptions", response_model=RelationshipExceptionOut, status_code=status.HTTP_201_CREATED)
def request_relationship_exception(payload: RelationshipExceptionCreate, request: Request, db: Session = Depends(get_db), actor: User = Depends(require_roles("researcher"))):
    try:
        item = service.create_relationship_exception(db, payload, actor, request)
    except (LookupError, ValueError) as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    db.commit(); db.refresh(item)
    return item


@router.get("/relationship-exceptions", response_model=list[RelationshipExceptionOut])
def list_relationship_exceptions(db: Session = Depends(get_db), user: User = Depends(require_roles("researcher", "linkages_admin", "director_linkages"))):
    return service.list_relationship_exceptions(db, user)


@router.post("/relationship-exceptions/{exception_id}/action", response_model=RelationshipExceptionOut)
def action_relationship_exception(exception_id: int, payload: RelationshipExceptionAction, request: Request, db: Session = Depends(get_db), actor: User = Depends(require_roles("researcher", "linkages_admin", "director_linkages"))):
    try: item = service.act_on_relationship_exception(db, exception_id, payload.action, payload.comment, actor, request)
    except LookupError as exc: raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc: raise HTTPException(status_code=409, detail=str(exc)) from exc
    db.commit(); db.refresh(item); return item


@router.get("", response_model=list[PartnerOut])
def list_partners(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return service.list_partners(db, user)


@router.post("", response_model=PartnerOut, status_code=status.HTTP_201_CREATED)
def create_partner(
    payload: PartnerCreate,
    request: Request,
    db: Session = Depends(get_db),
    actor: User = Depends(require_roles("linkages_admin")),
):
    try:
        partner = service.create_partner(db, payload)
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    audit(db, actor, "create_partner", "partner", partner.id, request, new_value=partner.name)
    db.commit()
    db.refresh(partner)
    return partner


@router.put("/{partner_id}", response_model=PartnerOut)
def update_partner(
    partner_id: int,
    payload: PartnerCreate,
    request: Request,
    db: Session = Depends(get_db),
    actor: User = Depends(require_roles("linkages_admin")),
):
    existing = service.get_partner(db, partner_id)
    old_contact = existing.contact_email if existing else None
    try:
        partner, old = service.update_partner(db, partner_id, payload)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    audit(db, actor, "update_partner", "partner", partner.id, request, old_value=old, new_value=partner.name)
    db.commit()
    if (old_contact or "").strip().lower() != (partner.contact_email or "").strip().lower():
        # The previous contact loses Doc access immediately.
        from app.modules.agreements.service import reconcile_agreements_for_people

        reconcile_agreements_for_people(db, emails={old_contact} if old_contact else set(), partner_id=partner.id, notify=True)
    db.refresh(partner)
    return partner


@router.get("/{partner_id}/reviews", response_model=list[PartnerReviewOut])
def list_partner_reviews(
    partner_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("linkages_admin")),
):
    if not service.get_partner(db, partner_id):
        raise HTTPException(status_code=404, detail="Partner not found")
    return service.list_partner_reviews(db, partner_id)


@router.post("/{partner_id}/review", response_model=PartnerReviewOut, status_code=status.HTTP_201_CREATED)
def review_partner(
    partner_id: int,
    payload: PartnerReviewCreate,
    request: Request,
    db: Session = Depends(get_db),
    actor: User = Depends(require_roles("linkages_admin")),
):
    try:
        return service.review_partner(db, partner_id, payload, actor, request)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
