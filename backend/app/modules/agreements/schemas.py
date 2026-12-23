from __future__ import annotations

from datetime import date, datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator
from pydantic import EmailStr

from app.modules.users.schemas import ORMModel, UserOut
from app.modules.partners.schemas import PartnerOut
from app.modules.workflows.schemas import WorkflowEventOut

AgreementStatus = Literal[
    "draft_generated",
    "linkages_admin_review",
    "director_linkages_review",
    "legal_review",
    "returned_to_researcher",
    "approved_for_signing",
    "awaiting_signatures",
    "fully_executed",
    "expired",
    "archived",
    "withdrawn",
    "closed",
]


class AgreementCreate(BaseModel):
    title: str = Field(min_length=3, max_length=300)
    department: str = Field(min_length=2, max_length=180)
    partner_id: int
    start_date: date
    end_date: date
    term_months: int | None = Field(default=None, ge=1)
    document_type: str = Field(default="MoU", min_length=2, max_length=120)
    relationship_exception_id: int | None = None
    clearance_request_id: int | None = None
    drafting_contact_name: str | None = Field(default=None, max_length=160)
    drafting_contact_email: EmailStr | None = None
    field_values: dict[str, Any] = Field(default_factory=dict)


class AgreementUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=3, max_length=300)
    department: str | None = None
    start_date: date | None = None
    end_date: date | None = None
    term_months: int | None = Field(default=None, ge=1, le=1200)
    partnership_category: str | None = Field(default=None, min_length=2, max_length=120)
    classification_note: str | None = Field(default=None, max_length=4000)


class AgreementVersionOut(ORMModel):
    id: int
    agreement_id: int
    file: str
    original_filename: str | None = None
    content_type: str | None = None
    file_size: int | None = None
    uploaded_by: UserOut
    timestamp: datetime
    status_at_time: str
    is_final: bool
    term_number: int = 1


class AgreementTermOut(ORMModel):
    number: int
    start_date: date
    end_date: date
    signed_version_id: int | None = None


class CommitteeMemberIn(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    name: str = Field(min_length=2, max_length=160)
    email: EmailStr = Field(max_length=200)


class CommitteeUpdate(BaseModel):
    members: list[CommitteeMemberIn] = Field(min_length=1, max_length=50)

    @model_validator(mode="after")
    def _no_repeated_emails(self):
        seen: set[str] = set()
        for member in self.members:
            key = member.email.lower()
            if key in seen:
                raise ValueError(f"{member.email} is listed more than once")
            seen.add(key)
        return self


class CommitteeMemberOut(ORMModel):
    id: int
    name: str
    email: str


class ProgressUpdateOut(ORMModel):
    id: int
    agreement_id: int
    quarter: str
    notes: str
    submitted_by: UserOut
    created_at: datetime


class ProgressUpdateCreate(BaseModel):
    quarter: str = Field(min_length=7, max_length=20)
    notes: str = Field(min_length=1, max_length=20000)


class ProgressSubmissionCreate(BaseModel):
    reporting_period: str = Field(min_length=4, max_length=30)
    note: str | None = Field(default=None, max_length=20000)
    idempotency_key: str = Field(min_length=8, max_length=255)


class ProgressQuarterOut(BaseModel):
    period: str
    label: str
    starts: date
    ends: date
    due_date: date
    status: Literal["submitted", "overdue", "due_soon", "open", "in_progress"]
    days_overdue: int = 0


class OverdueProgressOut(ProgressQuarterOut):
    agreement_id: int
    title: str
    partner_name: str | None = None
    researcher_name: str | None = None


class ProgressWorkspaceOut(ORMModel):
    id: int
    agreement_id: int
    template_id: int
    spreadsheet_file_id: str | None = None
    spreadsheet_url: str | None = None
    status: str
    error: str | None = None
    created_at: datetime
    updated_at: datetime


class ProgressSubmissionOut(ORMModel):
    id: int
    agreement_id: int
    workspace_id: int
    reporting_period: str
    sequence_number: int
    submitted_by: UserOut
    note: str | None = None
    spreadsheet_modified_time: str | None = None
    snapshot_storage_key: str | None = None
    submitted_at: datetime
    status: str


# Statuses in which the live Google Doc link is withheld from every API response.
DOC_LINK_LOCKED_STATUSES = {"approved_for_signing", "awaiting_signatures"}


class AgreementListOut(ORMModel):
    id: int
    title: str
    department: str
    status: AgreementStatus
    agreement_instrument: str
    partnership_category: str | None = None
    classification_note: str | None = None
    classified_by: UserOut | None = None
    classified_at: datetime | None = None
    partner: PartnerOut
    researcher: UserOut
    start_date: date
    end_date: date
    term_months: int | None = None
    drafting_contact_name: str | None = None
    drafting_contact_email: str | None = None
    partner_input_required: bool = False
    renewal_state: str | None = None
    renewal_round: int = 0
    # True from six months before the end date until the record is archived.
    renewal_window_open: bool = False
    clearance_request_id: int | None = None
    expiry_alert_date: date | None
    expiry_notified: bool
    archived: bool
    days_to_expiry: int | None = None
    # GOOGLE_DOCS_DRAFTING_BRIEF.md Section 4 — the live Google Doc for the
    # current drafting cycle; None once no template copy has been made yet.
    template_copy_url: str | None = None
    # Background Google Doc setup: pending | creating_doc | sharing | ready | failed
    drive_status: str = "ready"
    drive_error: str | None = None
    drive_attempts: int = 0
    approved_at: datetime | None = None
    approved_by_name: str | None = None
    # True when the Doc was modified after Legal approved it. None when unknown
    # (not approved yet, or Drive could not be reached).
    doc_modified_after_approval: bool | None = None
    created_at: datetime
    updated_at: datetime

    @model_validator(mode="after")
    def _lock_doc_link_after_approval(self):
        # Between Legal approval and the signed upload, nobody opens the Doc
        # from Accord 360: the approved text is final, and Linkages works from
        # the exported signing copy. The link returns once the signed version
        # is uploaded.
        if self.status in DOC_LINK_LOCKED_STATUSES:
            self.template_copy_url = None
        return self


class RenewalDecisionRequest(BaseModel):
    action: Literal["request_renewal", "no_renewal", "remind", "refer_to_director", "approve_renewal", "decline_renewal"]
    comment: str | None = Field(default=None, max_length=4000)


class AgreementDetailOut(AgreementListOut):
    terms: list[AgreementTermOut] = []
    committee_members: list[CommitteeMemberOut] = []
    can_edit_committee: bool = False
    versions: list[AgreementVersionOut] = []
    progress_updates: list[ProgressUpdateOut] = []
    progress_workspace: ProgressWorkspaceOut | None = None
    progress_submissions: list[ProgressSubmissionOut] = []
    workflow_events: list[WorkflowEventOut] = []
    available_actions: list[str] = []
