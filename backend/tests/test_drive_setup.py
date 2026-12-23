"""Background Google Doc setup (app/modules/agreements/drive_setup.py)."""

from __future__ import annotations

import os
from datetime import date, timedelta
from pathlib import Path
from uuid import uuid4

TEST_DB = Path("test_drive_setup.db")
if TEST_DB.exists():
    TEST_DB.unlink()
os.environ["DATABASE_URL"] = f"sqlite:///{TEST_DB}"
os.environ["ENVIRONMENT"] = "test"
os.environ["SEED_DEMO_DATA"] = "false"

import pytest
from fastapi import HTTPException
from sqlalchemy import select

from app.core.config import Settings
from app.core.security import hash_password
from app.db.session import SessionLocal
from app.integrations.google_drive import DriveError
from app.main import app  # noqa: F401
from app.models import Agreement, AgreementDrivePermission, Partner, User
from app.modules.agreements import drive_setup
from app.modules.agreements import service as agreement_service
from app.modules.agreements.service import transition_agreement
from app.modules.workflows.schemas import TransitionRequest


@pytest.fixture
def drive(monkeypatch):
    calls = {"folders": 0, "copies": 0, "grants": 0, "fail_copy": False, "shared": []}

    def create_folder(name, parent_id):
        calls["folders"] += 1
        return f"folder-{calls['folders']}"

    def copy_template(source, name, *, parent_id=None):
        if calls["fail_copy"]:
            raise DriveError("Could not copy template: 500 backend error")
        calls["copies"] += 1
        return f"copy-{calls['copies']}"

    def grant(doc_id, email, role="writer", notify=True, message=None):
        calls["grants"] += 1
        calls["shared"].append((doc_id, email, role))
        return f"perm-{calls['grants']}"

    g = agreement_service.google_drive
    monkeypatch.setattr(Settings, "signed_documents_use_google_drive", property(lambda _self: True))
    monkeypatch.setattr(g, "create_folder", create_folder)
    monkeypatch.setattr(g, "copy_template", copy_template)
    monkeypatch.setattr(g, "grant_permission", grant)
    monkeypatch.setattr(g, "revoke_permission", lambda doc_id, permission_id: None)
    monkeypatch.setattr(g, "update_permission", lambda doc_id, permission_id, *, role="writer": None)
    monkeypatch.setattr(g, "trash_file", lambda file_id: None)
    return calls


def _pending_agreement() -> tuple[int, int]:
    suffix = uuid4().hex[:8]
    with SessionLocal() as db:
        researcher = User(full_name="Researcher", email=f"r-{suffix}@example.org", password_hash=hash_password("Password@123"), role="researcher")
        partner = Partner(name=f"Partner {suffix}", sector="Research", country="Kenya")
        db.add_all([researcher, partner])
        db.flush()
        agreement = Agreement(
            title=f"Agreement {suffix}", department="Computing", partner_id=partner.id, researcher_id=researcher.id,
            status="draft_generated", start_date=date.today(), end_date=date.today() + timedelta(days=365),
            drafting_contact_email=f"partner-{suffix}@example.org",
        )
        db.add(agreement)
        db.flush()
        drive_setup.queue(agreement, "master-doc")
        db.commit()
        return agreement.id, researcher.id


def test_setup_creates_shares_and_is_never_repeated(drive):
    agreement_id, _ = _pending_agreement()
    assert drive_setup.run(agreement_id) is True
    with SessionLocal() as db:
        agreement = db.get(Agreement, agreement_id)
        assert agreement.drive_status == "ready"
        assert agreement.template_copy_doc_id == "copy-1"
        assert agreement.signed_documents_folder_id == "folder-1"
        grants = db.scalars(select(AgreementDrivePermission).where(AgreementDrivePermission.agreement_id == agreement_id)).all()
        assert {grant.role for grant in grants} == {"researcher", "partner"}
    # A second run (the retry job, a double click) does nothing.
    assert drive_setup.run(agreement_id, include_failed=True) is False
    assert drive["copies"] == 1 and drive["folders"] == 1


def test_failed_copy_is_retried_without_a_second_folder(drive):
    agreement_id, researcher_id = _pending_agreement()
    drive["fail_copy"] = True
    assert drive_setup.run(agreement_id) is False
    with SessionLocal() as db:
        agreement = db.get(Agreement, agreement_id)
        assert agreement.drive_status == "failed"
        assert agreement.drive_error == "Google Drive did not respond as expected."
        assert agreement.signed_documents_folder_id == "folder-1"
        # Try again, by the Researcher.
        drive["fail_copy"] = False
        drive_setup.request_retry(db, db.get(User, researcher_id), agreement_id)
    with SessionLocal() as db:
        agreement = db.get(Agreement, agreement_id)
        assert agreement.drive_status == "ready"
        assert agreement.template_copy_doc_id == "copy-1"
    assert drive["folders"] == 1


def test_nothing_moves_on_until_the_doc_is_ready(drive):
    agreement_id, researcher_id = _pending_agreement()
    with SessionLocal() as db:
        researcher = db.get(User, researcher_id)
        with pytest.raises(HTTPException) as error:
            transition_agreement(db, researcher, agreement_id, TransitionRequest(action="submit"), None)
        assert error.value.status_code == 409
        # Withdrawing is still allowed, and cancels the setup.
        transition_agreement(db, researcher, agreement_id, TransitionRequest(action="withdraw", comment="Not needed"), None)
    assert drive_setup.run(agreement_id) is False
    with SessionLocal() as db:
        agreement = db.get(Agreement, agreement_id)
        assert agreement.status == "withdrawn" and agreement.drive_status == "ready"
    assert drive["copies"] == 0


def test_only_the_researcher_or_linkages_can_retry(drive):
    agreement_id, _ = _pending_agreement()
    drive["fail_copy"] = True
    drive_setup.run(agreement_id)
    with SessionLocal() as db:
        other = User(full_name="Other", email=f"o-{uuid4().hex[:8]}@example.org", password_hash=hash_password("x"), role="researcher")
        db.add(other)
        db.commit()
        with pytest.raises(HTTPException) as error:
            drive_setup.request_retry(db, other, agreement_id)
        assert error.value.status_code == 403


def _signed_agreement_with_renewal_requested() -> tuple[int, int, int]:
    suffix = uuid4().hex[:8]
    with SessionLocal() as db:
        researcher = User(full_name="Researcher", email=f"rr-{suffix}@example.org", password_hash=hash_password("x"), role="researcher")
        director = User(full_name="Director", email=f"d-{suffix}@example.org", password_hash=hash_password("x"), role="director_linkages")
        partner = Partner(name=f"Partner {suffix}", sector="Research", country="Kenya")
        db.add_all([researcher, director, partner])
        db.flush()
        end = date.today() + timedelta(days=40)
        agreement = Agreement(
            title=f"Signed {suffix}", department="Computing", partner_id=partner.id, researcher_id=researcher.id,
            status="fully_executed", start_date=end - timedelta(days=730), end_date=end, term_months=24,
            partnership_category="Other", drafting_contact_email=f"partner-{suffix}@example.org",
            template_copy_doc_id="signed-doc", template_copy_url="https://docs.google.com/document/d/signed-doc/edit",
            renewal_state="renewal_requested", signed_documents_folder_id="folder-signed",
        )
        db.add(agreement)
        db.commit()
        return agreement.id, researcher.id, director.id


def test_renewal_copy_is_made_in_the_background_and_never_reopens_the_signed_doc(drive, monkeypatch):
    from app.modules.agreements.models import AgreementTerm
    from app.modules.agreements.renewal import decide_renewal
    from app.modules.agreements.schemas import RenewalDecisionRequest

    started: list[int] = []
    monkeypatch.setattr(drive_setup, "start", started.append)
    agreement_id, researcher_id, director_id = _signed_agreement_with_renewal_requested()
    with SessionLocal() as db:
        approved = decide_renewal(db, db.get(User, director_id), agreement_id, RenewalDecisionRequest(action="approve_renewal"), None)
        assert approved.status == "draft_generated" and approved.drive_status == "pending"
        assert approved.template_copy_url is None
        term = db.scalar(select(AgreementTerm).where(AgreementTerm.agreement_id == agreement_id))
        assert term.doc_id == "signed-doc"
        # Nothing moves on until the renewal Doc exists.
        with pytest.raises(HTTPException) as error:
            transition_agreement(db, db.get(User, researcher_id), agreement_id, TransitionRequest(action="submit"), None)
        assert error.value.status_code == 409
    assert started == [agreement_id]
    assert drive_setup.run(agreement_id) is True
    with SessionLocal() as db:
        agreement = db.get(Agreement, agreement_id)
        assert agreement.template_copy_doc_id == "copy-1" and agreement.drive_status == "ready"
    assert drive["folders"] == 0  # the agreement's folder is reused
    assert not [share for share in drive["shared"] if share[0] == "signed-doc" and share[2] == "writer"]


def test_stopping_a_pending_renewal_points_back_at_the_signed_doc(drive, monkeypatch):
    from app.modules.agreements.renewal import decide_renewal
    from app.modules.agreements.schemas import RenewalDecisionRequest

    monkeypatch.setattr(drive_setup, "start", lambda agreement_id: None)
    agreement_id, researcher_id, director_id = _signed_agreement_with_renewal_requested()
    with SessionLocal() as db:
        decide_renewal(db, db.get(User, director_id), agreement_id, RenewalDecisionRequest(action="approve_renewal"), None)
        stopped = transition_agreement(db, db.get(User, researcher_id), agreement_id,
                                       TransitionRequest(action="withdraw", comment="Not renewing after all"), None)
        assert stopped.status == "fully_executed"
    assert drive_setup.run(agreement_id) is False  # cancelled: nothing to copy
    with SessionLocal() as db:
        agreement = db.get(Agreement, agreement_id)
        assert agreement.template_copy_doc_id == "signed-doc" and agreement.drive_status == "ready"
    assert drive["copies"] == 0
