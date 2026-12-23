"""Partner service boundary."""

from __future__ import annotations

import logging
import re
from collections import Counter

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.deps import audit
from app.access import LINKAGES_OFFICE_ROLES, apply_agreement_scope
from app.timeutils import utc_now
from app.modules.configuration.models import ReferenceData
from app.modules.configuration.service import require_school
from app.modules.workflows.service import notify_roles, notify_user, resolve_clearance_notifications

from .models import Partner, PartnerReviewEvent, RelationshipException, PartnerClearanceEvent, PartnerClearanceRequest
from app.modules.agreements.models import Agreement
from .schemas import PartnerCreate, PartnerReviewCreate, RelationshipExceptionCreate, PartnerClearanceCreate, PartnerClearanceResubmit

logger = logging.getLogger(__name__)
BLOCKING_RELATIONSHIP_STATUSES = {"draft_generated", "linkages_admin_review", "director_linkages_review", "legal_review", "returned_to_researcher", "approved_for_signing", "awaiting_signatures", "fully_executed"}


# Proposals that have not become an agreement yet but may still do so.
OPEN_CLEARANCE_STATUSES = {"requested", "needs_information", "director_review", "approved"}
_NAME_FILLERS = {"of", "the", "and", "for"}


def _name_key(name: str | None) -> frozenset[str]:
    """Compare institution names ignoring word order, case and filler words,
    so "Tokyo University" and "University of Tokyo" are recognised as one."""
    return frozenset(re.findall(r"\w+", (name or "").casefold())) - _NAME_FILLERS


def relationship_check(db: Session, partner_id: int, user=None) -> dict:
    partner = db.get(Partner, partner_id)
    if not partner:
        raise LookupError("Partner not found")
    return _existing_work(db, partner, partner.name, user)


def relationship_check_by_name(db: Session, name: str, user) -> dict:
    """The same check for an institution that may not be in the registry."""
    key = _name_key(name)
    partner = next((item for item in db.scalars(select(Partner).order_by(Partner.name)).all() if key and _name_key(item.name) == key), None)
    return _existing_work(db, partner, name, user)


def _existing_work(db: Session, partner: Partner | None, name: str, user) -> dict:
    """Who at JKUAT already works, or has asked to work, with a partner.

    Researchers see the colleague, project title, school and status so they
    know whom to talk to. Purpose and contact people are added only for
    Linkages, who decide whether a new proposal is the same work. Documents,
    legal notes and workflow comments are never included.
    """
    is_linkages = user is not None and user.role in LINKAGES_OFFICE_ROLES
    agreements = db.scalars(
        select(Agreement)
        .options(selectinload(Agreement.researcher))
        .where(Agreement.partner_id == partner.id, Agreement.status.in_(BLOCKING_RELATIONSHIP_STATUSES))
        .order_by(Agreement.updated_at.desc())
    ).all() if partner else []
    key = _name_key(name)
    clearances = [
        item for item in db.scalars(
            select(PartnerClearanceRequest)
            .options(selectinload(PartnerClearanceRequest.requester))
            .where(PartnerClearanceRequest.status.in_(OPEN_CLEARANCE_STATUSES))
            .order_by(PartnerClearanceRequest.created_at)
        ).all()
        # An unmatched proposal has only the name its Researcher typed.
        if (partner and item.matched_partner_id == partner.id)
        or (item.matched_partner_id is None and key and _name_key(item.proposed_name) == key)
    ]
    relationships = []
    for agreement in agreements:
        entry = {
            "id": agreement.id,
            "title": agreement.title,
            "researcher_name": agreement.researcher.full_name if agreement.researcher else None,
            "agreement_instrument": agreement.agreement_instrument or "Agreement",
            "department": agreement.department or "Not recorded",
            "status": agreement.status,
            "start_date": agreement.start_date,
            "end_date": agreement.end_date,
        }
        if is_linkages:
            origin = db.get(PartnerClearanceRequest, agreement.clearance_request_id) if agreement.clearance_request_id else None
            entry["purpose"] = origin.purpose if origin else None
            entry["contact_name"] = agreement.drafting_contact_name or (origin.contact_name if origin else None)
            entry["contact_email"] = agreement.drafting_contact_email or (origin.contact_email if origin else None)
        relationships.append(entry)
    open_clearances = []
    for item in clearances:
        entry = {
            "id": item.id,
            "title": item.title,
            "researcher_name": item.requester.full_name,
            "department": item.requester.department or "Not recorded",
            "status": item.status,
        }
        if is_linkages:
            entry.update(purpose=item.purpose, contact_name=item.contact_name, contact_email=item.contact_email)
        open_clearances.append(entry)
    return {
        "partner_id": partner.id if partner else None,
        "partner_name": partner.name if partner else None,
        "eligible": not agreements,
        "blocking_count": len(agreements),
        "blocking_statuses": sorted({agreement.status for agreement in agreements}),
        "relationships": relationships,
        "open_clearances": open_clearances,
        "message": "No active or pending institutional relationship found." if not agreements else "JKUAT already has an active or pending relationship with this partner.",
    }


def _save_school(db: Session, actor, school: str | None, request) -> None:
    """Complete a Researcher profile that still holds an old department name."""
    if not school:
        return
    school = require_school(db, school)
    if actor.department != school:
        audit(db, actor, "update_school", "user", actor.id, request, old_value=actor.department, new_value=school)
        actor.department = school


def create_relationship_exception(db: Session, payload: RelationshipExceptionCreate, actor, request) -> RelationshipException:
    if relationship_check(db, payload.partner_id)["eligible"]:
        raise ValueError("An exception is not needed because this partner has no active or pending relationship")
    duplicate = db.scalar(
        select(RelationshipException.id).where(
            RelationshipException.partner_id == payload.partner_id,
            RelationshipException.requester_id == actor.id,
            RelationshipException.title == payload.title,
            RelationshipException.agreement_instrument == payload.agreement_instrument,
            RelationshipException.department == payload.department,
            RelationshipException.status.in_({"requested", "director_review", "approved"}),
        )
    )
    if duplicate:
        raise ValueError("A request for this proposal is already being reviewed or has already been approved")
    item = RelationshipException(**payload.model_dump(), requester_id=actor.id)
    db.add(item)
    db.flush()
    audit(db, actor, "request_relationship_exception", "relationship_exception", item.id, request, new_value=f"partner={item.partner_id}")
    notify_roles(db, {"linkages_admin"}, "Relationship exception requested", f"{actor.full_name} requests guidance for an additional agreement with an existing partner.", event_type="relationship_exception.requested", category="action_required", severity="warning", actor=actor, action_url="/relationship-exceptions", requires_action=True, dedupe_key=f"relationship-exception:{item.id}")
    return item


def list_relationship_exceptions(db: Session, user) -> list[RelationshipException]:
    stmt = select(RelationshipException).order_by(RelationshipException.updated_at.desc())
    if user.role == "researcher": stmt = stmt.where(RelationshipException.requester_id == user.id)
    return db.scalars(stmt).all()


def act_on_relationship_exception(db: Session, exception_id: int, action: str, comment: str | None, actor, request) -> RelationshipException:
    item = db.get(RelationshipException, exception_id)
    if not item: raise LookupError("Relationship exception not found")
    note = (comment or "").strip()
    if action == "resubmit" and actor.role == "researcher" and item.requester_id == actor.id and item.status == "returned_to_researcher":
        if len(note) < 10:
            raise ValueError("Provide an updated explanation of why this agreement is distinct")
        item.status, item.reason, item.admin_comment, item.reviewed_by_id = "requested", note, None, None
        notify_roles(db, {"linkages_admin"}, "Relationship exception resubmitted", f"{actor.full_name} updated an additional agreement request for {item.partner.name}.", event_type="relationship_exception.resubmitted", category="action_required", severity="warning", actor=actor, action_url="/relationship-exceptions", requires_action=True, dedupe_key=f"relationship-exception:{item.id}")
    elif action == "return_to_researcher" and actor.role == "linkages_admin" and item.status == "requested":
        item.status, item.admin_comment, item.reviewed_by_id = "returned_to_researcher", note, actor.id
        notify_user(db, item.requester, "Relationship exception needs clarification", note or "Linkages Admin requested more information.", event_type="relationship_exception.returned", category="action_required", severity="warning", actor=actor, action_url="/relationship-exceptions", requires_action=True)
    elif action == "submit_to_director" and actor.role == "linkages_admin" and item.status == "requested":
        item.status, item.admin_comment, item.reviewed_by_id = "director_review", note, actor.id
        notify_roles(db, {"director_linkages"}, "Relationship exception awaiting decision", f"An additional agreement request for {item.partner.name} needs your decision.", event_type="relationship_exception.director_review", category="action_required", severity="warning", actor=actor, action_url="/relationship-exceptions", requires_action=True, dedupe_key=f"relationship-exception-director:{item.id}")
    elif action in {"approve", "decline"} and actor.role == "director_linkages" and item.status == "director_review":
        item.status, item.director_comment, item.reviewed_by_id = ("approved" if action == "approve" else "declined"), note, actor.id
        notify_user(db, item.requester, f"Relationship exception {item.status}", note or f"The Director has {item.status} your request.", event_type=f"relationship_exception.{item.status}", category="status_update", severity="success" if action == "approve" else "warning", actor=actor, action_url="/relationship-exceptions")
    else: raise ValueError("This action is not allowed for the current exception status or your role")
    audit(db, actor, f"relationship_exception_{action}", "relationship_exception", item.id, request, new_value=note or item.status)
    db.flush(); return item


def create_clearance_request(db: Session, payload: PartnerClearanceCreate, actor, request) -> PartnerClearanceRequest:
    partner = db.get(Partner, payload.matched_partner_id) if payload.matched_partner_id else None
    if payload.matched_partner_id and not partner:
        raise LookupError("Selected partner was not found")
    _save_school(db, actor, payload.school, request)
    item = PartnerClearanceRequest(**payload.model_dump(exclude={"school"}), requester_id=actor.id)
    if partner:
        item.proposed_name = partner.name
    item.proposed_industry_domain = None if partner else _industry_domain(db, item.proposed_type, item.proposed_industry_domain)
    db.add(item); db.flush()
    db.add(PartnerClearanceEvent(
        clearance_request_id=item.id, action="submit", from_status=None, to_status=item.status,
        comment=None, actor_id=actor.id,
    ))
    audit(db, actor, "request_partner_clearance", "partner_clearance_request", item.id, request, new_value=item.proposed_name)
    notify_roles(db, {"linkages_admin"}, "Partner clearance requested", f"{actor.full_name} submitted a proposed collaboration with {item.proposed_name}.", event_type="partner_clearance.requested", category="action_required", severity="info", actor=actor, action_url="/clearance-requests", requires_action=True, dedupe_key=f"partner-clearance:{item.id}")
    return item


def list_clearance_requests(db: Session, user) -> list[PartnerClearanceRequest]:
    stmt = select(PartnerClearanceRequest).options(
        selectinload(PartnerClearanceRequest.matched_partner),
        selectinload(PartnerClearanceRequest.requester),
        selectinload(PartnerClearanceRequest.reviewed_by),
        selectinload(PartnerClearanceRequest.events).selectinload(PartnerClearanceEvent.actor),
    ).order_by(PartnerClearanceRequest.updated_at.desc())
    if user.role == "researcher": stmt = stmt.where(PartnerClearanceRequest.requester_id == user.id)
    return db.scalars(stmt).all()


def get_clearance_request(db: Session, request_id: int) -> PartnerClearanceRequest:
    item = db.scalar(
        select(PartnerClearanceRequest).options(
            selectinload(PartnerClearanceRequest.matched_partner),
            selectinload(PartnerClearanceRequest.requester),
            selectinload(PartnerClearanceRequest.reviewed_by),
            selectinload(PartnerClearanceRequest.events).selectinload(PartnerClearanceEvent.actor),
        ).where(PartnerClearanceRequest.id == request_id)
    )
    if not item:
        raise LookupError("Clearance request not found")
    return item


def resubmit_clearance_request(db: Session, request_id: int, payload: PartnerClearanceResubmit, actor, request) -> PartnerClearanceRequest:
    item = db.get(PartnerClearanceRequest, request_id)
    if not item:
        raise LookupError("Clearance request not found")
    if item.requester_id != actor.id or item.status != "needs_information":
        raise ValueError("Only the requesting Researcher can update a clearance returned for information")
    partner = db.get(Partner, payload.matched_partner_id) if payload.matched_partner_id else None
    if payload.matched_partner_id and not partner:
        raise LookupError("Selected partner was not found")
    from_status = item.status
    resolve_clearance_notifications(db, item.id)
    _save_school(db, actor, payload.school, request)
    values = payload.model_dump(exclude={"response_note", "school"})
    # Linkages may have matched the proposal to a differently named registry
    # record. A reply must not undo that unless it names another partner.
    if item.matched_partner_id and payload.matched_partner_id in {None, item.matched_partner_id}:
        values.pop("matched_partner_id")
        values.pop("proposed_name")
    elif partner:
        values["proposed_name"] = partner.name
    # Only a partner that is not in the registry yet needs its industry here.
    values["proposed_industry_domain"] = None if partner or item.matched_partner_id else _industry_domain(
        db, payload.proposed_type, payload.proposed_industry_domain)
    for key, value in values.items():
        setattr(item, key, value)
    item.status = "requested"
    item.reviewed_by_id = None
    reply = (payload.response_note or "").strip()
    event = PartnerClearanceEvent(
        clearance_request_id=item.id, action="resubmit", from_status=from_status, to_status=item.status,
        comment=reply or "Researcher updated the proposal in response to Linkages feedback.", actor_id=actor.id,
    )
    db.add(event)
    db.flush()
    audit(db, actor, "resubmit_partner_clearance", "partner_clearance_request", item.id, request, old_value=from_status, new_value=item.proposed_name)
    notify_roles(db, {"linkages_admin"}, "Partner clearance resubmitted", f"{actor.full_name} replied about {item.proposed_name}" + (f": {reply}" if reply else "."), event_type="partner_clearance.resubmitted", category="action_required", severity="info", actor=actor, action_url="/clearance-requests", requires_action=True, dedupe_key=f"partner-clearance-resubmitted:{item.id}:{event.id}")
    db.flush()
    return item


def withdraw_clearance_request(db: Session, request_id: int, comment: str | None, actor, request) -> PartnerClearanceRequest:
    """The Researcher no longer needs this clearance. It stays on record."""
    item = db.get(PartnerClearanceRequest, request_id)
    if not item:
        raise LookupError("Clearance request not found")
    if item.requester_id != actor.id:
        raise ValueError("Only the Researcher who asked can withdraw this request")
    if item.status not in OPEN_CLEARANCE_STATUSES:
        raise ValueError("This request is already finished and cannot be withdrawn")
    from_status, note = item.status, (comment or "").strip()
    resolve_clearance_notifications(db, item.id)
    item.status = "withdrawn"
    event = PartnerClearanceEvent(
        clearance_request_id=item.id, action="withdraw", from_status=from_status, to_status=item.status,
        comment=note or None, actor_id=actor.id,
    )
    db.add(event)
    db.flush()
    audit(db, actor, "withdraw_partner_clearance", "partner_clearance_request", item.id, request, old_value=from_status, new_value=note or "withdrawn")
    roles = {"linkages_admin"} | ({"director_linkages"} if from_status == "director_review" else set())
    notify_roles(db, roles, "Clearance request withdrawn", f"{actor.full_name} withdrew the request about {item.proposed_name}" + (f": {note}" if note else "."), event_type="partner_clearance.withdrawn", category="status_update", severity="info", actor=actor, action_url=f"/clearance-requests?request={item.id}", dedupe_key=f"partner-clearance-withdrawn:{item.id}:{event.id}")
    db.flush()
    return item


def act_on_clearance_request(db: Session, request_id: int, action: str, matched_partner_id: int | None, comment: str | None, actor, request) -> PartnerClearanceRequest:
    item = db.get(PartnerClearanceRequest, request_id)
    if not item: raise LookupError("Clearance request not found")
    note = (comment or "").strip()
    if matched_partner_id:
        partner = db.get(Partner, matched_partner_id)
        if not partner: raise ValueError("Selected partner was not found")
        item.matched_partner_id = partner.id
    from_status = item.status
    if from_status in {"requested", "director_review"}:
        resolve_clearance_notifications(db, item.id)
    if action == "return_for_information" and actor.role == "linkages_admin" and item.status == "requested":
        if not note: raise ValueError("Explain what information is needed")
        item.status, item.admin_comment, item.reviewed_by_id = "needs_information", note, actor.id
        notify_user(db, item.requester, "Partner clearance needs information", note, event_type="partner_clearance.needs_information", category="action_required", severity="warning", actor=actor, action_url=f"/agreements/new?clearance={item.id}&edit=1", requires_action=True)
    elif action == "approve" and actor.role == "linkages_admin" and item.status == "requested":
        if not item.matched_partner_id: raise ValueError("Link this request to a verified Partner before approval")
        # Linkages may clear different work with the same partner, but has to
        # say why so the decision can be understood later.
        work = relationship_check(db, item.matched_partner_id, actor)
        if not note and (work["relationships"] or any(entry["id"] != item.id for entry in work["open_clearances"])):
            raise ValueError("Someone at JKUAT already works, or has asked to work, with this partner. Say briefly why this work is different before approving")
        item.status, item.admin_comment, item.reviewed_by_id = "approved", note or "Partner identity and relationship clearance approved.", actor.id
        notify_user(db, item.requester, "Partner clearance approved", "You may now create the agreement request.", event_type="partner_clearance.approved", category="action_required", severity="success", actor=actor, action_url=f"/agreements/new?clearance={item.id}", requires_action=True)
    elif action == "decline" and actor.role == "linkages_admin" and item.status == "requested":
        if not note: raise ValueError("Tell the Researcher why this request is being stopped, and whom to contact")
        item.status, item.admin_comment, item.reviewed_by_id = "declined", note, actor.id
        notify_user(db, item.requester, "Collaboration request stopped", note, event_type="partner_clearance.declined", category="status_update", severity="warning", actor=actor, action_url="/clearance-requests")
    elif action == "submit_to_director" and actor.role == "linkages_admin" and item.status == "requested":
        if not item.matched_partner_id: raise ValueError("Link this request to a verified Partner before Director review")
        item.status, item.admin_comment, item.reviewed_by_id = "director_review", note, actor.id
        notify_roles(db, {"director_linkages"}, "Collaboration guidance awaiting decision", f"{item.requester.full_name} proposes work with {item.matched_partner.name}.", event_type="partner_clearance.director_review", category="action_required", severity="warning", actor=actor, action_url="/clearance-requests", requires_action=True, dedupe_key=f"partner-clearance-director:{item.id}")
    elif action in {"approve_separate", "decline"} and actor.role == "director_linkages" and item.status == "director_review":
        if action == "decline" and not note: raise ValueError("Provide guidance when declining a proposed collaboration")
        item.status, item.director_comment, item.reviewed_by_id = ("approved" if action == "approve_separate" else "declined"), note, actor.id
        message = "You may now create the approved agreement request." if action == "approve_separate" else note
        notify_user(db, item.requester, f"Collaboration guidance {item.status}", message, event_type=f"partner_clearance.{item.status}", category="action_required" if action == "approve_separate" else "status_update", severity="success" if action == "approve_separate" else "warning", actor=actor, action_url=f"/agreements/new?clearance={item.id}" if action == "approve_separate" else "/clearance-requests", requires_action=action == "approve_separate")
    else: raise ValueError("This action is not allowed for the current clearance status or your role")
    db.add(PartnerClearanceEvent(
        clearance_request_id=item.id, action=action, from_status=from_status, to_status=item.status,
        comment=note or None, actor_id=actor.id,
    ))
    audit(db, actor, f"partner_clearance_{action}", "partner_clearance_request", item.id, request, new_value=note or item.status)
    db.flush(); return item


def get_partner(db: Session, partner_id: int) -> Partner | None:
    return db.get(Partner, partner_id)


def list_partners(db: Session, user) -> list[dict]:
    """Return partner records with agreement volumes limited to the caller's
    authorised agreement scope. Partner identity stays visible while agreement
    counts never reveal records outside that scope.
    """
    partners = db.scalars(select(Partner).order_by(Partner.name)).all()
    agreements = db.scalars(apply_agreement_scope(select(Agreement), user)).all()
    clearance_stmt = select(PartnerClearanceRequest).where(
        PartnerClearanceRequest.matched_partner_id.is_not(None),
        PartnerClearanceRequest.status.in_({"requested", "needs_information", "director_review"}),
    )
    if user.role == "researcher":
        clearance_stmt = clearance_stmt.where(PartnerClearanceRequest.requester_id == user.id)
    clearance_counts = Counter()
    for clearance in db.scalars(clearance_stmt).all():
        clearance_counts[clearance.matched_partner_id] += 1
    # Website and other names are captured on the clearance request, not the
    # partner master record; surface the latest cleared values on the profile.
    identity: dict[int, tuple[str | None, str | None]] = {}
    cleared_stmt = select(PartnerClearanceRequest).where(
        PartnerClearanceRequest.matched_partner_id.is_not(None),
        PartnerClearanceRequest.status.in_({"approved", "used"}),
    ).order_by(PartnerClearanceRequest.id)
    for clearance in db.scalars(cleared_stmt).all():
        website, aliases = identity.get(clearance.matched_partner_id, (None, None))
        identity[clearance.matched_partner_id] = (clearance.proposed_website or website, clearance.aliases or aliases)
    grouped: dict[int, list[Agreement]] = {}
    for agreement in agreements:
        grouped.setdefault(agreement.partner_id, []).append(agreement)
    output = []
    terminal = {"fully_executed", "expired", "archived", "withdrawn", "closed"}
    for partner in partners:
        rows = grouped.get(partner.id, [])
        instruments = Counter(item.agreement_instrument or "Unspecified" for item in rows)
        output.append({
            "id": partner.id,
            "name": partner.name,
            "sector": partner.sector,
            "partner_type": partner.partner_type,
            "industry_domain": partner.industry_domain,
            "country": partner.country,
            "country_code": partner.country_code,
            "region": partner.region,
            "sub_region": partner.sub_region,
            "classification_complete": partner.classification_complete,
            "contact_name": partner.contact_name,
            "contact_email": partner.contact_email,
            "legal_counterpart": partner.legal_counterpart,
            "liaison": partner.liaison,
            "website": identity.get(partner.id, (None, None))[0],
            "aliases": identity.get(partner.id, (None, None))[1],
            "status": partner.status,
            "created_at": partner.created_at,
            "total_agreements": len(rows),
            "active_agreements": sum(item.status == "fully_executed" for item in rows),
            "pipeline_agreements": sum(item.status not in terminal for item in rows),
            "pending_clearance_requests": clearance_counts[partner.id],
            "agreement_instruments": [f"{count} {name}" for name, count in sorted(instruments.items())],
        })
    return output


INDUSTRY_PARTNER_TYPE = "Industry / Private Sector"


def _industry_domain(db: Session, partner_type: str | None, domain: str | None) -> str | None:
    """Industry partners must say which industry. A listed domain is stored
    with its official spelling; anything else is kept as typed ("Other")."""
    if partner_type != INDUSTRY_PARTNER_TYPE:
        return None
    name = (domain or "").strip()
    if not name or name.lower() == "other":
        raise ValueError("Say which industry the partner is in, for example ICT or Construction")
    labels = db.scalars(select(ReferenceData.label).where(
        ReferenceData.category == "industry_domain", ReferenceData.is_active.is_(True),
    )).all()
    return next((label for label in labels if label.lower() == name.lower()), name)


def _apply_controlled_classification(db: Session, values: dict, current_type: str | None = None) -> dict:
    """Validate new classifications against ReferenceData and derive geography.

    Legacy partners may remain unclassified while Linkages enriches them; new
    values cannot introduce free-text country or partner-type variants.
    """
    partner_type = (values.get("partner_type") or "Unclassified").strip()
    allowed_type = db.scalar(
        select(ReferenceData).where(
            ReferenceData.category == "partner_type",
            ReferenceData.label == partner_type,
            ReferenceData.is_active.is_(True),
        )
    )
    # A partner keeps a type that has since left the list until Linkages
    # chooses a new one; otherwise its other details could not be edited.
    if not allowed_type and partner_type != current_type:
        raise ValueError("Select a partner type from the approved list")
    values["partner_type"] = partner_type
    values["industry_domain"] = _industry_domain(db, partner_type, values.get("industry_domain"))
    country_code = values.get("country_code")
    if not country_code:
        values["country_code"] = None
        values["country"] = (values.get("country") or "Not classified").strip()
        values["region"] = None
        values["sub_region"] = None
        return values
    country = db.scalar(
        select(ReferenceData).where(
            ReferenceData.category == "partner_country",
            ReferenceData.code == country_code,
            ReferenceData.is_active.is_(True),
        )
    )
    if not country:
        raise ValueError("Select a country from the approved list")
    geography = (country.value or "").split("|")
    values["country"] = country.label
    values["region"] = geography[0] if geography else None
    values["sub_region"] = geography[1] if len(geography) > 1 else None
    return values


def create_partner(db: Session, payload: PartnerCreate) -> Partner:
    if db.scalar(select(Partner).where(Partner.name == payload.name)):
        raise ValueError("Partner already exists")
    partner = Partner(**_apply_controlled_classification(db, payload.model_dump()))
    db.add(partner)
    db.flush()
    return partner


def update_partner(db: Session, partner_id: int, payload: PartnerCreate) -> tuple[Partner, str]:
    partner = db.get(Partner, partner_id)
    if not partner:
        raise LookupError("Partner not found")
    old = partner.name
    for key, value in _apply_controlled_classification(db, payload.model_dump(), partner.partner_type).items():
        setattr(partner, key, value)
    return partner, old


def list_partner_reviews(db: Session, partner_id: int) -> list[PartnerReviewEvent]:
    return db.scalars(
        select(PartnerReviewEvent)
        .where(PartnerReviewEvent.partner_id == partner_id)
        .order_by(PartnerReviewEvent.created_at.desc())
    ).all()


def review_partner(db: Session, partner_id: int, payload: PartnerReviewCreate, actor, request) -> PartnerReviewEvent:
    partner = db.get(Partner, partner_id)
    if not partner:
        raise LookupError("Partner not found")
    if partner.status == payload.status:
        raise ValueError("The partner already has this status")
    old_status = partner.status
    partner.status = payload.status
    review = PartnerReviewEvent(
        partner_id=partner.id,
        reviewer_id=actor.id,
        old_status=old_status,
        new_status=payload.status,
        reason=payload.reason.strip(),
        created_at=utc_now(),
    )
    db.add(review)
    db.flush()
    audit(
        db,
        actor,
        "review_partner",
        "partner",
        partner.id,
        request,
        old_value=old_status,
        new_value=f"{payload.status}: {payload.reason.strip()}",
    )
    db.commit()
    db.refresh(review)
    return review
