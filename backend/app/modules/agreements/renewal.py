"""The renewal decision for an agreement's current term.

The Researcher says whether the work should continue; the Director decides.
M&E keeps watch: it reminds a Researcher who has not answered, passes the
question to the Director when nobody will answer, and archives once the
Director has decided not to renew. Each step is a WorkflowEvent on the
agreement, so the history shows who said what.
"""

from __future__ import annotations

from fastapi import HTTPException, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.deps import audit
from app.modules.users.models import User
from app.modules.workflows.models import WorkflowEvent
from app.modules.workflows.service import notify_roles, notify_user, resolve_notifications

from .models import Agreement
from .schemas import AgreementDetailOut, RenewalDecisionRequest
from .service import get_agreement_detail, renewal_window_open, start_renewal

# Who may take each step, and the state it may start from.
UNDECIDED = {None, "renewal_requested", "renewal_not_wanted", "referred_to_director"}
STEPS = {
    "request_renewal": ("researcher", {None, "renewal_requested", "renewal_not_wanted"}, "renewal_requested"),
    "no_renewal": ("researcher", {None, "renewal_requested", "renewal_not_wanted"}, "renewal_not_wanted"),
    "remind": ("me", {None}, None),
    "refer_to_director": ("me", {None}, "referred_to_director"),
    "approve_renewal": ("director_linkages", UNDECIDED, "renewal_approved"),
    "decline_renewal": ("director_linkages", UNDECIDED, "renewal_declined"),
}
EVENT_ACTIONS = {
    "request_renewal": "renewal_requested",
    "no_renewal": "renewal_not_wanted",
    "remind": "renewal_reminder",
    "refer_to_director": "renewal_referred",
    "approve_renewal": "renewal_approved",
    "decline_renewal": "renewal_declined",
}
NOTE_REQUIRED = {
    "request_renewal": "Say briefly why the agreement should be renewed",
    "no_renewal": "Say briefly why it does not need to be renewed",
    "refer_to_director": "Tell the Director why the Researcher cannot answer",
    "decline_renewal": "Tell the Researcher and M&E why it will not be renewed",
}
# Open tasks that a step answers.
ANSWERED = {
    "request_renewal": {"agreement.expiry_approaching", "agreement.expired", "agreement.renewal_reminder"},
    "no_renewal": {"agreement.expiry_approaching", "agreement.expired", "agreement.renewal_reminder"},
    "refer_to_director": {"agreement.expiry_approaching", "agreement.expired", "agreement.renewal_reminder"},
    "approve_renewal": {"agreement.expiry_approaching", "agreement.expired", "agreement.renewal_reminder", "agreement.renewal_decision_needed"},
    "decline_renewal": {"agreement.expiry_approaching", "agreement.expired", "agreement.renewal_reminder", "agreement.renewal_decision_needed"},
}


def decide_renewal(db: Session, user: User, agreement_id: int, payload: RenewalDecisionRequest, request: Request) -> AgreementDetailOut:
    agreement = db.scalar(select(Agreement).where(Agreement.id == agreement_id).with_for_update())
    if not agreement:
        raise HTTPException(status_code=404, detail="Agreement not found")
    role, allowed_from, next_state = STEPS[payload.action]
    if user.role != role:
        raise HTTPException(status_code=403, detail="This renewal step belongs to someone else")
    if role == "researcher" and agreement.researcher_id != user.id:
        raise HTTPException(status_code=403, detail="Only the agreement's Researcher can answer")
    if not renewal_window_open(agreement):
        raise HTTPException(status_code=409, detail="Renewal is decided in the last six months of the agreement, or after it has expired")
    if agreement.renewal_state not in allowed_from:
        raise HTTPException(status_code=409, detail="This renewal question has already moved on; reload to see where it stands")
    note = (payload.comment or "").strip()
    if payload.action in NOTE_REQUIRED and not note:
        raise HTTPException(status_code=400, detail=NOTE_REQUIRED[payload.action])

    previous = agreement.renewal_state
    if next_state:
        agreement.renewal_state = next_state
    event = WorkflowEvent(
        agreement_id=agreement.id, from_stage=agreement.status, to_stage=agreement.status,
        action=EVENT_ACTIONS[payload.action], comment=note or None, actor_id=user.id,
    )
    db.add(event)
    db.flush()
    audit(db, user, f"renewal_{payload.action}", "agreement", agreement.id, request, old_value=previous, new_value=agreement.renewal_state)
    if payload.action in ANSWERED:
        resolve_notifications(db, agreement_id=agreement.id, event_types=ANSWERED[payload.action])
    if payload.action == "approve_renewal":
        start_renewal(db, agreement, user)
    _notify(db, user, agreement, payload.action, note, event.id)
    db.commit()
    if agreement.drive_status == "pending":
        from . import drive_setup

        drive_setup.start(agreement.id)
        db.expire_all()
    return get_agreement_detail(db, user, agreement.id)


def _notify(db: Session, actor: User, agreement: Agreement, action: str, note: str, event_id: int) -> None:
    key = f"renewal:{agreement.id}:{event_id}"
    common = {"actor": actor, "severity": "info"}
    title = agreement.title
    if action in {"request_renewal", "no_renewal", "refer_to_director"}:
        said = {
            "request_renewal": f"{agreement.researcher.full_name} wants it renewed",
            "no_renewal": f"{agreement.researcher.full_name} says it does not need renewing",
            "refer_to_director": "M&E passed the decision to you; the Researcher has not answered",
        }[action] + (f": {note}" if note else ".")
        notify_roles(db, {"director_linkages"}, "Renewal decision needed", f"{title}. {said}", agreement.id,
                     event_type="agreement.renewal_decision_needed", category="action_required", requires_action=True,
                     dedupe_key=key, **common)
        notify_roles(db, {"linkages_admin", "me"}, "Renewal waiting for the Director", f"{title}. {said}", agreement.id,
                     event_type="agreement.renewal_answered", category="status_update", dedupe_key=f"{key}:info", **common)
    elif action == "remind":
        notify_user(db, agreement.researcher, "Do you want this agreement renewed?",
                    f"{title} ends on {agreement.end_date:%d %B %Y}. Tell Linkages whether it should be renewed.", agreement.id,
                    event_type="agreement.renewal_reminder", category="action_required", requires_action=True,
                    action_url=f"/agreements/{agreement.id}", dedupe_key=key, **common)
    elif action == "approve_renewal":
        notify_user(db, agreement.researcher, "Renewal approved: redraft it with the partner",
                    f"{title}: the Director approved the renewal" + (f" ({note})" if note else "") + ". Open the new Google Doc, update it with the partner, then submit it to Linkages.",
                    agreement.id, event_type="agreement.renewal_approved", category="action_required", requires_action=True,
                    dedupe_key=key, **common)
        notify_roles(db, {"linkages_admin", "me"}, "Renewal approved", f"{title}: the Director approved the renewal.", agreement.id,
                     event_type="agreement.renewal_approved", category="status_update", dedupe_key=f"{key}:office", **common)
    elif action == "decline_renewal":
        notify_user(db, agreement.researcher, "Agreement will not be renewed", f"{title}: {note}", agreement.id,
                    event_type="agreement.renewal_declined", category="status_update", dedupe_key=key, **common)
        if agreement.status == "expired":
            notify_roles(db, {"me"}, "Ready to archive", f"{title}: the Director decided not to renew it. {note}", agreement.id,
                         event_type="agreement.ready_to_archive", category="action_required", requires_action=True,
                         dedupe_key=f"{key}:archive", **common)
        else:
            notify_roles(db, {"me"}, "Will not be renewed",
                         f"{title}: the Director decided not to renew it. Archive it after it ends on {agreement.end_date:%d %B %Y}.",
                         agreement.id, event_type="agreement.renewal_declined", category="status_update",
                         dedupe_key=f"{key}:archive", **common)
