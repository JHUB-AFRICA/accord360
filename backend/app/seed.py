from __future__ import annotations

import argparse
from datetime import date, datetime, timedelta

from app.core.config import settings
from sqlalchemy import delete, select

from .db.session import SessionLocal
from .models import (
    Agreement,
    AgreementCommitteeMember,
    AgreementDrivePermission,
    AgreementVersion,
    AuditLog,
    FieldDefinition,
    Notification,
    Partner,
    ProgressUpdate,
    Template,
    User,
    WorkflowEvent,
)
from .modules.templates import service as template_service
from .modules.templates.schemas import TemplateCreate
from .modules.configuration.models import ReferenceData
from .core.security import hash_password

DEFAULT_USERS = [
    ("JKUAT Researcher", "researcher@accord360.app", "Researcher@123", "researcher", "College of Pure and Applied Sciences (COPAS)"),
    ("Linkages Admin", "linkages.admin@accord360.app", "Linkages@123", "linkages_admin", "Directorate of Linkages"),
    ("Director of Linkages", "director.linkages@accord360.app", "Director@123", "director_linkages", "Directorate of Linkages"),
    ("Legal Reviewer", "legal@accord360.app", "Legal@123", "legal", "Legal Office"),
    ("M&E Officer", "me@accord360.app", "Measure@123", "me", "M&E"),
]

# Accounts from the retired built-in demo fixture.  They are deliberately
# deactivated in non-demo environments rather than deleted because old audit
# records and agreements may still reference their user ids.
LEGACY_DEMO_EMAILS = {
    "admin@accord360.app",
    "researcher@accord360.app",
    "approver@accord360.app",
    "linkages@accord360.app",
    "legal@accord360.app",
    "dvc.rpe@accord360.app",
    "vc.office@accord360.app",
    "executive@accord360.app",
    "me@accord360.app",
    "auditor@accord360.app",
}


def disable_legacy_demo_users(db) -> int:
    """Retire the old hard-coded accounts without deleting their history."""
    users = db.scalars(select(User).where(User.email.in_(LEGACY_DEMO_EMAILS), User.is_active.is_(True))).all()
    for user in users:
        user.is_active = False
    return len(users)

# Single source of truth for the Researcher's structured form fields and the
# {{tag}} placeholders scanned during template validation (Phase 2).
DEFAULT_FIELD_DEFINITIONS = [
    ("partner_name", "Partner Organization Name", True),
    ("agreement_title", "Agreement Title", True),
    ("department", "School", True),
    ("start_date", "Start Date", True),
    ("end_date", "End Date", True),
    ("researcher_name", "Researcher Name", True),
]


def seed_field_definitions(db) -> None:
    # Schools replaced free-text departments; the field keeps its stored name.
    old_label = db.scalar(select(FieldDefinition).where(FieldDefinition.field_name == "department", FieldDefinition.label == "Department"))
    if old_label:
        old_label.label = "School"
    for field_name, label, required in DEFAULT_FIELD_DEFINITIONS:
        if not db.scalar(select(FieldDefinition).where(FieldDefinition.field_name == field_name)):
            db.add(FieldDefinition(field_name=field_name, label=label, required=required))
    db.flush()


# (code, label), in the order people see them. The gaps in the codes are types
# migration 20261219_committee_partner_types retired.
PARTNER_TYPES = (
    ("partner_type_1", "Unclassified"), ("partner_type_2", "University"),
    ("partner_type_3", "National Government / GoK"), ("partner_type_4", "County Government"),
    ("partner_type_10", "Parastatal"), ("partner_type_6", "Industry / Private Sector"),
    ("partner_type_9", "Other"),
)

# Which industry an "Industry / Private Sector" partner is in. The forms add
# an "Other" choice with a text box.
INDUSTRY_DOMAINS = (
    ("ict", "ICT"), ("construction", "Construction"), ("manufacturing", "Manufacturing"),
    ("agriculture", "Agriculture and agribusiness"), ("health", "Health and pharmaceuticals"),
    ("energy", "Energy"), ("finance", "Finance and insurance"), ("transport", "Transport and logistics"),
    ("water", "Water and environment"), ("mining", "Mining"), ("tourism", "Tourism and hospitality"),
    ("media", "Media and creative industries"),
)

# Initial controlled catalogue. It can be extended through the Reference Data
# API without changing partner records or reporting logic.
# The full ISO country list lives in its own module.
from app.modules.partners.countries import PARTNER_COUNTRIES  # noqa: E402


# The five JKUAT colleges, which the app calls schools. Linkages can extend the
# list through Reference Data.
JKUAT_SCHOOLS = (
    ("COETEC", "College of Engineering and Technology (COETEC)"),
    ("COPAS", "College of Pure and Applied Sciences (COPAS)"),
    ("COHES", "College of Health Sciences (COHES)"),
    ("COANRE", "College of Agriculture and Natural Resources (COANRE)"),
    ("COHRED", "College of Human Resource Development (COHRED)"),
)


def seed_schools(db) -> None:
    now = datetime.now()
    # Retire the longer list an earlier development build may have stored.
    for old in db.scalars(select(ReferenceData).where(ReferenceData.category == "school", ReferenceData.code.startswith("school_", autoescape=True))):
        old.is_active = False
    for index, (code, label) in enumerate(JKUAT_SCHOOLS, start=1):
        # Matched by code so a school Linkages renames or retires stays that way.
        if not db.scalar(select(ReferenceData).where(ReferenceData.category == "school", ReferenceData.code == code)):
            db.add(ReferenceData(category="school", code=code, label=label, value=label,
                                 is_active=True, sort_order=index, created_at=now, updated_at=now))
    db.flush()


def seed_partner_reference_data(db) -> None:
    now = datetime.now()
    for category, entries in (("partner_type", PARTNER_TYPES), ("industry_domain", INDUSTRY_DOMAINS)):
        for index, (code, label) in enumerate(entries, start=1):
            # Matched by code so an entry Linkages renames or retires stays that way.
            if not db.scalar(select(ReferenceData).where(ReferenceData.category == category, ReferenceData.code == code)):
                db.add(ReferenceData(category=category, code=code, label=label, value=label,
                                     is_active=True, sort_order=index, created_at=now, updated_at=now))
    # One lookup for the ~250 countries; only missing codes are added, so a
    # country Linkages renamed or retired stays that way.
    existing = {row.code: row for row in db.scalars(select(ReferenceData).where(ReferenceData.category == "partner_country"))}
    # Re-sort only when countries are being added, so the dropdown stays
    # alphabetical without undoing an ordering Linkages chose later.
    adding = any(code not in existing for code, *_ in PARTNER_COUNTRIES)
    for index, (code, label, region, sub_region) in enumerate(PARTNER_COUNTRIES, start=1):
        row = existing.get(code)
        if row is not None:
            if adding:
                row.sort_order = index
        else:
            db.add(ReferenceData(category="partner_country", code=code, label=label, value=f"{region}|{sub_region}",
                                 is_active=True, sort_order=index, created_at=now, updated_at=now))
    db.flush()


STANDARD_MOU_DOCUMENT_TYPE = "MoU"


def seed_standard_mou_template(db, linkages_user: User) -> None:
    # With real Drive enabled, templates come only from the Templates page —
    # never seed a dummy one with a fake Doc id.
    if settings.google_drive_enabled:
        return
    if db.scalar(
        select(Template).where(Template.document_type == STANDARD_MOU_DOCUMENT_TYPE, Template.is_active.is_(True))
    ):
        return
    # GOOGLE_DOCS_DRAFTING_BRIEF.md Section 4 — a demo/dev environment
    # without real Drive credentials still needs an active Template for
    # create_agreement's master_doc_id check; this id is only real once a
    # Google Doc with this id is actually shared with the service account
    # (see the brief's Section 1 external setup).
    template = template_service.create_template(
        db,
        TemplateCreate(document_type=STANDARD_MOU_DOCUMENT_TYPE, master_doc_id="demo-standard-mou-master-doc"),
        linkages_user,
        request=None,
    )
    template_service.activate_template(db, template.id, linkages_user, request=None)


def seed(reset: bool = False, demo: bool = True) -> None:
    db = SessionLocal()
    try:
        if reset:
            for model in [
                Notification,
                AuditLog,
                AgreementVersion,
                ProgressUpdate,
                WorkflowEvent,
                AgreementDrivePermission,
                AgreementCommitteeMember,
                Agreement,
                Partner,
                Template,
                FieldDefinition,
                User,
            ]:
                db.execute(delete(model))
            db.commit()

        users: dict[str, User] = {}
        for full_name, email, password, role, department in DEFAULT_USERS:
            user = db.scalar(select(User).where(User.email == email))
            if not user:
                user = User(
                    full_name=full_name,
                    email=email,
                    password_hash=hash_password(password),
                    role=role,
                    department=department,
                )
                db.add(user)
                db.flush()
            users[role] = user

        seed_field_definitions(db)
        seed_partner_reference_data(db)
        seed_schools(db)
        seed_standard_mou_template(db, users["linkages_admin"])

        if demo and not db.scalar(select(Agreement.id).limit(1)):
            partner_a = Partner(
                name="Technical University of Munich",
                sector="Higher Education",
                partner_type="University",
                country="Germany",
                country_code="DE",
                region="Europe",
                sub_region="Western Europe",
                contact_name="Partnership Office",
                contact_email="partnerships@example.org",
                legal_counterpart="International Legal Counsel",
                liaison="Global Partnerships Manager",
            )
            partner_b = Partner(
                name="Kenya Agricultural and Livestock Research Organization",
                sector="Agriculture",
                partner_type="Parastatal",
                country="Kenya",
                country_code="KE",
                region="Africa",
                sub_region="East Africa",
                contact_name="Research Partnerships Office",
                contact_email="research@example.org",
                liaison="Senior ICT Officer",
            )
            db.add_all([partner_a, partner_b])
            db.flush()

            draft = Agreement(
                title="AI Research and Innovation Collaboration",
                department="College of Pure and Applied Sciences (COPAS)",
                partner_id=partner_a.id,
                researcher_id=users["researcher"].id,
                status="draft_generated",
                start_date=date.today(),
                end_date=date.today() + timedelta(days=730),
            )
            in_legal_review = Agreement(
                title="Agricultural Data Collaboration Agreement",
                department="College of Pure and Applied Sciences (COPAS)",
                partner_id=partner_b.id,
                researcher_id=users["researcher"].id,
                status="legal_review",
                start_date=date.today() - timedelta(days=10),
                end_date=date.today() + timedelta(days=700),
            )
            fully_executed = Agreement(
                title="Digital Skills Implementation Partnership",
                department="College of Pure and Applied Sciences (COPAS)",
                partner_id=partner_b.id,
                researcher_id=users["researcher"].id,
                status="fully_executed",
                start_date=date.today() - timedelta(days=400),
                end_date=date.today() + timedelta(days=300),
                expiry_alert_date=date.today() + timedelta(days=120),
            )
            expired = Agreement(
                title="Manufacturing Research Collaboration",
                department="College of Pure and Applied Sciences (COPAS)",
                partner_id=partner_a.id,
                researcher_id=users["researcher"].id,
                status="expired",
                start_date=date.today() - timedelta(days=800),
                end_date=date.today() - timedelta(days=10),
                expiry_alert_date=date.today() - timedelta(days=190),
                expiry_notified=True,
            )
            db.add_all([draft, in_legal_review, fully_executed, expired])
            db.flush()

            db.add_all(
                [
                    WorkflowEvent(
                        agreement_id=in_legal_review.id,
                        from_stage="draft_generated",
                        to_stage="legal_review",
                        action="generate_draft",
                        comment="Draft generated and routed to Legal for review.",
                        actor_id=users["linkages_admin"].id,
                    ),
                    WorkflowEvent(
                        agreement_id=fully_executed.id,
                        from_stage="awaiting_signatures",
                        to_stage="fully_executed",
                        action="mark_fully_executed",
                        comment="Final signed scan uploaded.",
                        actor_id=users["linkages_admin"].id,
                    ),
                    WorkflowEvent(
                        agreement_id=expired.id,
                        from_stage="fully_executed",
                        to_stage="expired",
                        action="expire",
                        comment="End date passed without renewal.",
                        actor_id=users["me"].id,
                    ),
                ]
            )
        db.commit()
    finally:
        db.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--reset", action="store_true")
    parser.add_argument("--empty", action="store_true", help="Create users only, without demo agreements")
    args = parser.parse_args()
    seed(reset=args.reset, demo=not args.empty)
    print("Database initialized.")
