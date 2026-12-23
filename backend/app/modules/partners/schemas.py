from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.modules.users.schemas import ORMModel
from app.modules.users.schemas import UserOut

class PartnerCreate(BaseModel):
    name: str = Field(min_length=2, max_length=240)
    sector: str = Field(min_length=2, max_length=120)
    partner_type: str = "Unclassified"
    industry_domain: str | None = Field(default=None, max_length=120)
    country: str = "Kenya"
    country_code: str | None = Field(default=None, min_length=2, max_length=2, pattern=r"^[A-Z]{2}$")
    contact_name: str | None = None
    contact_email: EmailStr | None = None
    legal_counterpart: str | None = None
    liaison: str | None = None
    status: str = "active"

class PartnerOut(ORMModel):
    id: int
    name: str = Field(min_length=2, max_length=240)
    sector: str = Field(min_length=2, max_length=120)
    partner_type: str
    industry_domain: str | None = None
    country: str
    country_code: str | None
    region: str | None
    sub_region: str | None
    classification_complete: bool
    contact_name: str | None
    contact_email: str | None
    legal_counterpart: str | None
    liaison: str | None
    website: str | None = None
    aliases: str | None = None
    status: str
    created_at: datetime
    total_agreements: int = 0
    active_agreements: int = 0
    pipeline_agreements: int = 0
    pending_clearance_requests: int = 0
    agreement_instruments: list[str] = Field(default_factory=list)


PartnerReviewStatus = Literal["active", "under_review", "additional_information_required", "rejected"]


class PartnerReviewCreate(BaseModel):
    status: PartnerReviewStatus
    reason: str = Field(min_length=3, max_length=4000)


class PartnerReviewOut(ORMModel):
    id: int
    partner_id: int
    reviewer: UserOut
    old_status: str | None
    new_status: PartnerReviewStatus
    reason: str
    created_at: datetime


class RelationshipExceptionCreate(BaseModel):
    partner_id: int
    title: str = Field(min_length=3, max_length=300)
    agreement_instrument: str = Field(min_length=2, max_length=120)
    department: str = Field(min_length=2, max_length=180)
    reason: str = Field(min_length=10, max_length=4000)


class RelationshipExceptionAction(BaseModel):
    action: Literal["resubmit", "return_to_researcher", "submit_to_director", "approve", "decline"]
    comment: str | None = Field(default=None, max_length=4000)


class RelationshipExceptionOut(ORMModel):
    id: int
    partner: PartnerOut
    requester: UserOut
    title: str
    agreement_instrument: str
    department: str
    reason: str
    status: str
    admin_comment: str | None
    director_comment: str | None
    reviewed_by: UserOut | None
    created_agreement_id: int | None
    created_at: datetime
    updated_at: datetime


class PartnerClearanceCreate(BaseModel):
    matched_partner_id: int | None = None
    proposed_name: str = Field(min_length=2, max_length=240)
    proposed_country: str | None = Field(default=None, max_length=100)
    proposed_type: str | None = Field(default=None, max_length=120)
    proposed_industry_domain: str | None = Field(default=None, max_length=120)
    proposed_website: str | None = Field(default=None, max_length=500)
    contact_name: str | None = Field(default=None, max_length=160)
    contact_role: str | None = Field(default=None, max_length=160)
    contact_email: EmailStr | None = None
    aliases: str | None = Field(default=None, max_length=2000)
    identity_evidence: str | None = Field(default=None, max_length=4000)
    title: str = Field(min_length=3, max_length=300)
    purpose: str = Field(min_length=10, max_length=4000)
    proposed_instrument: str | None = Field(default=None, max_length=120)
    # Sent when the Researcher's profile does not hold a listed school yet.
    school: str | None = Field(default=None, max_length=160)


class PartnerClearanceResubmit(PartnerClearanceCreate):
    response_note: str | None = Field(default=None, max_length=4000)


class PartnerClearanceWithdraw(BaseModel):
    comment: str | None = Field(default=None, max_length=4000)


class PartnerClearanceAction(BaseModel):
    action: Literal["return_for_information", "approve", "submit_to_director", "approve_separate", "decline"]
    matched_partner_id: int | None = None
    comment: str | None = Field(default=None, max_length=4000)


class PartnerClearanceEventOut(ORMModel):
    id: int
    action: str
    from_status: str | None
    to_status: str
    comment: str | None
    actor: UserOut
    created_at: datetime


class PartnerClearanceOut(ORMModel):
    id: int
    matched_partner: PartnerOut | None
    requester: UserOut
    proposed_name: str
    proposed_country: str | None
    proposed_type: str | None
    proposed_industry_domain: str | None = None
    proposed_website: str | None
    contact_name: str | None
    contact_role: str | None
    contact_email: str | None
    aliases: str | None
    identity_evidence: str | None
    title: str
    purpose: str
    proposed_instrument: str | None
    status: str
    admin_comment: str | None
    director_comment: str | None
    reviewed_by: UserOut | None
    created_agreement_id: int | None
    created_at: datetime
    updated_at: datetime
    events: list[PartnerClearanceEventOut] = Field(default_factory=list)
