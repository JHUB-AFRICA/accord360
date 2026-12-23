"""The committee that oversees a signed agreement.

Once Linkages uploads the final signed copy, the agreement's Researcher is
asked for the members' names and emails. The request stays an open task until
they are saved; nothing else waits for it.
"""

from __future__ import annotations

from fastapi import HTTPException, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.access import can_edit_committee, ensure_can_view_agreement
from app.deps import audit
from app.modules.users.models import User
from app.modules.workflows.service import notify_user, resolve_notifications

from .models import Agreement, AgreementCommitteeMember
from .schemas import AgreementDetailOut, CommitteeUpdate

COMMITTEE_NEEDED = "agreement.committee_needed"


def request_committee(db: Session, agreement: Agreement, actor: User) -> None:
    """Ask the Researcher for the members, unless they are already recorded."""
    if agreement.committee_members or not agreement.researcher or not agreement.researcher.is_active:
        return
    notify_user(
        db, agreement.researcher, "Add the agreement committee",
        f"{agreement.title} is signed. Add the names and emails of its committee members.", agreement.id,
        event_type=COMMITTEE_NEEDED, category="action_required", actor=actor, requires_action=True,
        dedupe_key=f"{COMMITTEE_NEEDED}:{agreement.id}",
    )


def save_committee(db: Session, user: User, agreement_id: int, payload: CommitteeUpdate, request: Request) -> AgreementDetailOut:
    from .service import get_agreement_detail

    agreement = db.scalar(select(Agreement).where(Agreement.id == agreement_id).with_for_update())
    if not agreement:
        raise HTTPException(status_code=404, detail="Agreement not found")
    ensure_can_view_agreement(user, agreement)
    if user.role != "researcher":
        raise HTTPException(status_code=403, detail="Only the agreement's Researcher can record its committee")
    if not can_edit_committee(user, agreement):
        raise HTTPException(status_code=409, detail="The committee can be recorded once the agreement is signed, and until it is archived")
    before = ", ".join(member.email for member in agreement.committee_members)
    agreement.committee_members = [
        AgreementCommitteeMember(position=index, name=member.name, email=member.email, added_by_id=user.id)
        for index, member in enumerate(payload.members)
    ]
    audit(db, user, "save_committee", "agreement", agreement.id, request,
          old_value=before or None, new_value=", ".join(member.email for member in payload.members))
    resolve_notifications(db, agreement_id=agreement.id, event_types={COMMITTEE_NEEDED})
    db.commit()
    return get_agreement_detail(db, user, agreement.id)
