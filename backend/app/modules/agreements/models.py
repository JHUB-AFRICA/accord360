"""Agreement domain models — REBUILD_BRIEF.md Section 2.6.

Agreement.status is the single authoritative workflow field (there is no
separate "stage" concept anymore). AgreementVersion and ProgressUpdate are
new tables that replace the old flat `Document` model. The Comment model
that used to live here was removed in GOOGLE_DOCS_DRAFTING_BRIEF.md Phase D
— Legal's comments live natively in the Google Doc; Accord 360 only logs
that a "returned for corrections" event happened, via WorkflowEvent.comment.
"""

from __future__ import annotations

from datetime import date, datetime

from sqlalchemy import Boolean, Date, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint, false
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin
from app.timeutils import utc_now

# Linkages review is intentionally two stages: the Admin classifies and
# prepares an intake, then the Director decides whether it reaches Legal.
AGREEMENT_STATUSES = (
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
)


class Agreement(Base, TimestampMixin):
    __tablename__ = "agreements"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    title: Mapped[str] = mapped_column(String(300), nullable=False)
    partner_id: Mapped[int] = mapped_column(ForeignKey("partners.id"), nullable=False)
    department: Mapped[str] = mapped_column(String(180), nullable=False)
    researcher_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False, index=True)
    relationship_exception_id: Mapped[int | None] = mapped_column(ForeignKey("relationship_exceptions.id"), unique=True, nullable=True)
    clearance_request_id: Mapped[int | None] = mapped_column(ForeignKey("partner_clearance_requests.id"), unique=True, nullable=True)
    status: Mapped[str] = mapped_column(String(40), default="draft_generated", index=True, nullable=False)
    agreement_instrument: Mapped[str] = mapped_column(String(120), default="MoU", index=True, nullable=False)
    partnership_category: Mapped[str | None] = mapped_column(String(120), nullable=True, index=True)
    classification_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    classified_by_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    classified_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    start_date: Mapped[date] = mapped_column(Date, nullable=False)
    end_date: Mapped[date] = mapped_column(Date, nullable=False)
    # The requested agreement duration. At execution the final signed-copy
    # upload date becomes start_date and this term determines end_date.
    term_months: Mapped[int | None] = mapped_column(Integer, nullable=True)
    # Agreement-specific contact used for the live drafting document. This is
    # intentionally separate from Partner.contact_email: correcting an invite
    # recipient must not silently overwrite the institutional registry.
    drafting_contact_name: Mapped[str | None] = mapped_column(String(160), nullable=True)
    drafting_contact_email: Mapped[str | None] = mapped_column(String(200), nullable=True)
    # Set by Linkages when returning an agreement the partner must help correct.
    partner_input_required: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false(), nullable=False)
    # Where the renewal decision for the current term stands: the Researcher
    # answers, the Director decides. None until someone acts. See renewal.py.
    renewal_state: Mapped[str | None] = mapped_column(String(40), nullable=True)
    # 0 for the first term; each renewal the Director approves adds one. While
    # a renewal is being drafted, the current term stays in force until
    # end_date and its record is in `terms`.
    renewal_round: Mapped[int] = mapped_column(Integer, default=0, server_default="0", nullable=False)
    # Computed once, at the awaiting_signatures -> fully_executed transition (Phase 3 / Section 4.3).
    expiry_alert_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    expiry_notified: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    # NOTE: `archived` (bool) tracks M&E's terminal action distinctly from the
    # `status` enum for querying convenience; `status` remains authoritative.
    archived: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    # GOOGLE_DOCS_DRAFTING_BRIEF.md Section 4 — the live, editable Google Doc
    # copy for the current drafting cycle. Set once at create_agreement and
    # never touched again by Accord 360; Google Docs' own revision history
    # is authoritative for drafting-stage content, not these columns.
    template_copy_doc_id: Mapped[str | None] = mapped_column(String(120), nullable=True)
    # Legal's approval, recorded when the `approve` transition runs so Linkages
    # can see who approved, when, and whether the Doc changed afterwards
    # (approved_doc_modified_at is Drive's modifiedTime at approval).
    approved_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    approved_by_name: Mapped[str | None] = mapped_column(String(200), nullable=True)
    approved_doc_modified_at: Mapped[str | None] = mapped_column(String(40), nullable=True)
    template_copy_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    # Background Google Doc setup (drive_setup.py): pending -> creating_doc ->
    # sharing -> ready, or failed. drive_source_doc_id is what to copy from.
    drive_status: Mapped[str] = mapped_column(String(20), default="ready", server_default="ready", nullable=False)
    drive_error: Mapped[str | None] = mapped_column(String(300), nullable=True)
    drive_source_doc_id: Mapped[str | None] = mapped_column(String(120), nullable=True)
    drive_attempts: Mapped[int] = mapped_column(Integer, default=0, server_default="0", nullable=False)
    drive_claimed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    # Created under the application-wide agreement-documents Drive root; the
    # ID, not the folder name, is authoritative.
    signed_documents_folder_id: Mapped[str | None] = mapped_column(String(120), nullable=True)
    # Self-referencing renewal chain (spec Section 5/9's "First/Second Final
    # Signed Document"). Populating this on `expired -> renew` is explicitly
    # out of scope for the current brief — see its "Open items" section.
    renewal_of_id: Mapped[int | None] = mapped_column(ForeignKey("agreements.id"), nullable=True)

    partner: Mapped["Partner"] = relationship(back_populates="agreements")
    researcher: Mapped["User"] = relationship(back_populates="owned_agreements", foreign_keys=[researcher_id])
    classified_by: Mapped["User | None"] = relationship(foreign_keys=[classified_by_id])
    terms: Mapped[list["AgreementTerm"]] = relationship(
        back_populates="agreement", cascade="all, delete-orphan", order_by="AgreementTerm.number"
    )
    committee_members: Mapped[list["AgreementCommitteeMember"]] = relationship(
        back_populates="agreement", cascade="all, delete-orphan", order_by="AgreementCommitteeMember.position"
    )
    versions: Mapped[list["AgreementVersion"]] = relationship(
        back_populates="agreement", cascade="all, delete-orphan", order_by="AgreementVersion.timestamp"
    )
    progress_updates: Mapped[list["ProgressUpdate"]] = relationship(
        back_populates="agreement", cascade="all, delete-orphan", order_by="ProgressUpdate.created_at"
    )
    progress_workspace: Mapped["ProgressWorkspace | None"] = relationship(
        back_populates="agreement", uselist=False, cascade="all, delete-orphan"
    )
    progress_submissions: Mapped[list["ProgressSubmission"]] = relationship(
        back_populates="agreement", cascade="all, delete-orphan", order_by="ProgressSubmission.submitted_at.desc()"
    )
    workflow_events: Mapped[list["WorkflowEvent"]] = relationship(back_populates="agreement", cascade="all, delete-orphan")
    drive_permissions: Mapped[list["AgreementDrivePermission"]] = relationship(
        back_populates="agreement", cascade="all, delete-orphan", order_by="AgreementDrivePermission.granted_at"
    )

    @property
    def current_version(self) -> "AgreementVersion | None":
        """The most recent (non-superseded) version, derived from MAX(timestamp)."""
        if not self.versions:
            return None
        return max(self.versions, key=lambda v: v.timestamp)

    @property
    def days_to_expiry(self) -> int | None:
        if not self.end_date:
            return None
        return (self.end_date - date.today()).days


class AgreementVersion(Base):
    __tablename__ = "agreement_versions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    agreement_id: Mapped[int] = mapped_column(ForeignKey("agreements.id"), nullable=False, index=True)
    file: Mapped[str] = mapped_column(String(500), nullable=False)
    original_filename: Mapped[str | None] = mapped_column(String(255), nullable=True)
    content_type: Mapped[str | None] = mapped_column(String(127), nullable=True)
    file_size: Mapped[int | None] = mapped_column(Integer, nullable=True)
    # "google_drive", "object_storage", or "local". Existing rows are
    # backfilled to object_storage by the migration.
    storage_provider: Mapped[str] = mapped_column(String(30), default="local", nullable=False)
    uploaded_by_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    timestamp: Mapped[datetime] = mapped_column(DateTime, default=utc_now, nullable=False)
    # Historical snapshot of Agreement.status at creation time — not a live join.
    status_at_time: Mapped[str] = mapped_column(String(40), nullable=False)
    is_final: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    # Which term this signed copy belongs to: 1 for the original signing,
    # 2 for the first renewal, and so on.
    term_number: Mapped[int] = mapped_column(Integer, default=1, server_default="1", nullable=False)

    agreement: Mapped[Agreement] = relationship(back_populates="versions")
    uploaded_by: Mapped["User"] = relationship()


class AgreementTerm(Base):
    """One signed period of an agreement: the original, then each renewal.
    Written when a renewal starts (for the term being replaced) and when a
    renewal is signed (for the new term)."""

    __tablename__ = "agreement_terms"
    __table_args__ = (UniqueConstraint("agreement_id", "number", name="uq_agreement_term_number"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    agreement_id: Mapped[int] = mapped_column(ForeignKey("agreements.id"), nullable=False, index=True)
    number: Mapped[int] = mapped_column(Integer, nullable=False)
    start_date: Mapped[date] = mapped_column(Date, nullable=False)
    end_date: Mapped[date] = mapped_column(Date, nullable=False)
    doc_id: Mapped[str | None] = mapped_column(String(200), nullable=True)
    signed_version_id: Mapped[int | None] = mapped_column(ForeignKey("agreement_versions.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, nullable=False)

    agreement: Mapped[Agreement] = relationship(back_populates="terms")


class AgreementCommitteeMember(Base):
    """One person on the committee that oversees a signed agreement. The
    Researcher records them after the final signed copy is uploaded. This is a
    contact record only: members get no account, email or Drive access."""

    __tablename__ = "agreement_committee_members"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    agreement_id: Mapped[int] = mapped_column(ForeignKey("agreements.id"), nullable=False, index=True)
    position: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    email: Mapped[str] = mapped_column(String(200), nullable=False)
    added_by_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, nullable=False)

    agreement: Mapped[Agreement] = relationship(back_populates="committee_members")


class AgreementDrivePermission(Base):
    """Local record of a Drive permission grant — GOOGLE_DOCS_DRAFTING_BRIEF.md
    Section 4. Revocation always goes through the stored `permission_id`
    here, never a permissions.list lookup against the Drive API.
    """

    __tablename__ = "agreement_drive_permissions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    agreement_id: Mapped[int] = mapped_column(ForeignKey("agreements.id"), nullable=False, index=True)
    # "researcher" | "partner" | "linkages" | "legal" — why the grant exists,
    # not the grantee's system role (see the brief for the distinction).
    role: Mapped[str] = mapped_column(String(20), nullable=False)
    email: Mapped[str] = mapped_column(String(200), nullable=False)
    permission_id: Mapped[str] = mapped_column(String(120), nullable=False)
    granted_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, nullable=False)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    agreement: Mapped[Agreement] = relationship(back_populates="drive_permissions")


class ProgressUpdate(Base):
    __tablename__ = "progress_updates"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    agreement_id: Mapped[int] = mapped_column(ForeignKey("agreements.id"), nullable=False, index=True)
    quarter: Mapped[str] = mapped_column(String(20), nullable=False)
    notes: Mapped[str] = mapped_column(Text, nullable=False)
    submitted_by_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, nullable=False)

    agreement: Mapped[Agreement] = relationship(back_populates="progress_updates")
    submitted_by: Mapped["User"] = relationship()


class ProgressWorkspace(Base):
    __tablename__ = "progress_workspaces"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    agreement_id: Mapped[int] = mapped_column(ForeignKey("agreements.id"), nullable=False, unique=True)
    template_id: Mapped[int] = mapped_column(ForeignKey("templates.id"), nullable=False)
    spreadsheet_file_id: Mapped[str | None] = mapped_column(String(120), unique=True)
    spreadsheet_url: Mapped[str | None] = mapped_column(String(500))
    status: Mapped[str] = mapped_column(String(30), default="pending", nullable=False)
    error: Mapped[str | None] = mapped_column(Text)
    researcher_permission_id: Mapped[str | None] = mapped_column(String(120))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, onupdate=utc_now, nullable=False)

    agreement: Mapped[Agreement] = relationship(back_populates="progress_workspace")
    template: Mapped["Template"] = relationship()
    submissions: Mapped[list["ProgressSubmission"]] = relationship(
        back_populates="workspace", cascade="all, delete-orphan", order_by="ProgressSubmission.submitted_at.desc()"
    )


class ProgressSubmission(Base):
    __tablename__ = "progress_submissions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    agreement_id: Mapped[int] = mapped_column(ForeignKey("agreements.id"), nullable=False, index=True)
    workspace_id: Mapped[int] = mapped_column(ForeignKey("progress_workspaces.id"), nullable=False, index=True)
    reporting_period: Mapped[str] = mapped_column(String(30), nullable=False)
    sequence_number: Mapped[int] = mapped_column(Integer, nullable=False)
    submitted_by_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    note: Mapped[str | None] = mapped_column(Text)
    spreadsheet_modified_time: Mapped[str | None] = mapped_column(String(50))
    snapshot_storage_key: Mapped[str | None] = mapped_column(String(500))
    submitted_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now, nullable=False)
    status: Mapped[str] = mapped_column(String(30), default="submitted", nullable=False)
    idempotency_key: Mapped[str] = mapped_column(String(255), unique=True, nullable=False)

    agreement: Mapped[Agreement] = relationship(back_populates="progress_submissions")
    workspace: Mapped[ProgressWorkspace] = relationship(back_populates="submissions")
    submitted_by: Mapped["User"] = relationship()

    __table_args__ = (UniqueConstraint("agreement_id", "reporting_period", "sequence_number", name="uq_progress_submission_sequence"),)
