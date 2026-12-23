"""Sending an agreement back, correcting it and resubmitting it."""
from __future__ import annotations

import os
from datetime import date
from pathlib import Path
from uuid import uuid4

# Set before app.main is imported so the developer's database is never used.
_TEST_DB = Path("test_return_to_researcher.db")
if _TEST_DB.exists():
    _TEST_DB.unlink()
os.environ["DATABASE_URL"] = f"sqlite:///{_TEST_DB}"
os.environ["UPLOAD_DIR"] = "test_uploads"
os.environ["ENVIRONMENT"] = "test"
os.environ["SEED_DEMO_DATA"] = "true"

from fastapi.testclient import TestClient

from app.core.security import hash_password
from app.db.session import SessionLocal
from app.main import app
from app.models import Agreement, Notification, Partner, User

client = TestClient(app)
PASSWORD = "Return@12345"


def _user(role: str) -> tuple[int, dict[str, str]]:
    email = f"return-{role}-{uuid4().hex[:8]}@accord360.app"
    with SessionLocal() as db:
        user = User(full_name=f"Return {role}", email=email, password_hash=hash_password(PASSWORD), role=role)
        db.add(user)
        db.commit()
        user_id = user.id
    token = client.post("/api/auth/login", json={"email": email, "password": PASSWORD}).json()["access_token"]
    return user_id, {"Authorization": f"Bearer {token}"}


def _agreement(researcher_id: int, status: str = "linkages_admin_review", **extra) -> int:
    with SessionLocal() as db:
        partner = Partner(name=f"Return Partner {uuid4().hex[:8]}", sector="Research")
        db.add(partner)
        db.flush()
        item = Agreement(
            title="Soil study", department="College of Health Sciences (COHES)", partner_id=partner.id,
            researcher_id=researcher_id, status=status, partnership_category="Other",
            start_date=date(2026, 1, 1), end_date=date(2027, 1, 1), term_months=12, **extra,
        )
        db.add(item)
        db.commit()
        return item.id


def _move(headers, agreement_id, action, **extra):
    return client.post(f"/api/agreements/{agreement_id}/transition", headers=headers, json={"action": action, **extra})


def test_researcher_receives_the_reason_every_time():
    researcher_id, researcher = _user("researcher")
    admin_id, admin = _user("linkages_admin")
    agreement_id = _agreement(researcher_id)
    for reason in ("Fix the budget.", "Now fix the dates."):
        assert _move(admin, agreement_id, "return_to_researcher", comment=reason).status_code == 200
        detail = client.get(f"/api/agreements/{agreement_id}", headers=researcher).json()
        assert reason in [event["comment"] for event in detail["workflow_events"]]
        with SessionLocal() as db:
            messages = [n.message for n in db.query(Notification).filter_by(user_id=researcher_id, event_type="agreement.returned_to_researcher")]
        assert any(reason in message for message in messages)
        assert _move(researcher, agreement_id, "resubmit", comment=f"Done: {reason}").status_code == 200
        with SessionLocal() as db:
            replies = [n.message for n in db.query(Notification).filter_by(user_id=admin_id, event_type="agreement.resubmitted")]
        assert any(f"Done: {reason}" in message for message in replies)


def test_internal_notes_are_not_sent_to_the_researcher():
    researcher_id, researcher = _user("researcher")
    _, admin = _user("linkages_admin")
    _, director = _user("director_linkages")
    agreement_id = _agreement(researcher_id, classification_note="Internal classification")
    assert _move(admin, agreement_id, "submit_to_director", comment="Internal to Director").status_code == 200
    assert _move(director, agreement_id, "return_to_linkages_admin", comment="Internal from Director").status_code == 200
    seen = client.get(f"/api/agreements/{agreement_id}", headers=researcher)
    assert "Internal" not in seen.text
    assert "Internal" not in client.get("/api/agreements", headers=researcher).text
    assert "Internal from Director" in client.get(f"/api/agreements/{agreement_id}", headers=admin).text


def test_researcher_can_correct_details_only_while_it_is_with_them():
    researcher_id, researcher = _user("researcher")
    _, admin = _user("linkages_admin")
    agreement_id = _agreement(researcher_id)
    path = f"/api/agreements/{agreement_id}"
    assert client.patch(path, headers=researcher, json={"title": "Changed in review"}).status_code == 403
    assert _move(admin, agreement_id, "return_to_researcher", comment="Wrong title and duration.").status_code == 200
    fixed = client.patch(path, headers=researcher, json={"title": " Soil and water study ", "term_months": 36})
    assert fixed.status_code == 200, fixed.text
    assert (fixed.json()["title"], fixed.json()["term_months"], fixed.json()["end_date"]) == ("Soil and water study", 36, "2029-01-01")
    assert client.patch(path, headers=researcher, json={"department": "Computing"}).status_code == 400
    assert client.patch(path, headers=researcher, json={"partnership_category": "Other"}).status_code == 403
    assert _move(researcher, agreement_id, "resubmit").status_code == 400
    assert _move(researcher, agreement_id, "resubmit", comment="Fixed both.").status_code == 200
    assert client.patch(path, headers=researcher, json={"title": "Too late"}).status_code == 403


def test_partner_input_is_a_choice_made_on_each_return():
    researcher_id, researcher = _user("researcher")
    _, admin = _user("linkages_admin")
    without_contact = _agreement(researcher_id)
    refused = _move(admin, without_contact, "return_to_researcher", comment="Ask them.", partner_input_required=True)
    assert refused.status_code == 409
    agreement_id = _agreement(researcher_id, drafting_contact_email="partner@example.org")
    asked = _move(admin, agreement_id, "return_to_researcher", comment="Ask them.", partner_input_required=True)
    assert asked.status_code == 200 and asked.json()["partner_input_required"] is True
    assert _move(researcher, agreement_id, "resubmit", comment="Done").json()["partner_input_required"] is False
    again = _move(admin, agreement_id, "return_to_researcher", comment="Small typo.")
    assert again.json()["partner_input_required"] is False


def _open_tasks(agreement_id: int) -> int:
    with SessionLocal() as db:
        return db.query(Notification).filter_by(agreement_id=agreement_id, requires_action=True, resolved_at=None).count()


def test_researcher_withdraws_with_a_reason_and_the_partner_is_freed():
    researcher_id, researcher = _user("researcher")
    _, someone_else = _user("researcher")
    _, admin = _user("linkages_admin")
    agreement_id = _agreement(researcher_id, status="returned_to_researcher")
    with SessionLocal() as db:
        partner_id = db.get(Agreement, agreement_id).partner_id
    assert client.get(f"/api/partners/{partner_id}/relationship-check", headers=admin).json()["relationships"]
    assert "withdraw" in client.get(f"/api/agreements/{agreement_id}", headers=researcher).json()["available_actions"]
    assert _move(researcher, agreement_id, "withdraw").status_code == 400
    assert _move(someone_else, agreement_id, "withdraw", comment="Not mine").status_code in {403, 404}
    stopped = _move(researcher, agreement_id, "withdraw", comment="The partner pulled out.")
    assert stopped.status_code == 200, stopped.text
    assert stopped.json()["status"] == "withdrawn" and stopped.json()["available_actions"] == []
    assert not client.get(f"/api/partners/{partner_id}/relationship-check", headers=admin).json()["relationships"]
    assert client.patch(f"/api/agreements/{agreement_id}", headers=admin, json={"title": "Edited"}).status_code == 403
    assert _open_tasks(agreement_id) == 0
    with SessionLocal() as db:
        told = [n.message for n in db.query(Notification).filter_by(agreement_id=agreement_id, event_type="agreement.withdrawn")]
    assert told and all("The partner pulled out." in message for message in told)


def test_linkages_closes_only_what_is_with_them_and_the_researcher_is_told_why():
    researcher_id, researcher = _user("researcher")
    _, admin = _user("linkages_admin")
    _, director = _user("director_linkages")
    with_director = _agreement(researcher_id, status="director_linkages_review")
    assert _move(admin, with_director, "close", comment="Duplicate").status_code == 403
    closed = _move(director, with_director, "close", comment="Same work as the COETEC agreement.")
    assert closed.status_code == 200 and closed.json()["status"] == "closed"
    seen = client.get(f"/api/agreements/{with_director}", headers=researcher).json()
    assert seen["workflow_events"][-1]["comment"] == "Same work as the COETEC agreement."
    with SessionLocal() as db:
        note = db.query(Notification).filter_by(user_id=researcher_id, event_type="agreement.closed").one()
        assert "Same work as the COETEC agreement." in note.message and not note.requires_action
    with_admin = _agreement(researcher_id)
    assert _move(admin, with_admin, "close").status_code == 400
    assert _move(admin, with_admin, "close", comment="Partner no longer exists.").json()["status"] == "closed"
    in_legal = _agreement(researcher_id, status="legal_review")
    assert _move(admin, in_legal, "close", comment="x").status_code == 400


def test_researcher_hears_when_their_agreement_moves_on():
    researcher_id, _ = _user("researcher")
    _, director = _user("director_linkages")
    _, legal = _user("legal")
    agreement_id = _agreement(researcher_id, status="director_linkages_review")
    assert _move(director, agreement_id, "send_to_legal").status_code == 200
    assert _move(legal, agreement_id, "approve").status_code == 200
    with SessionLocal() as db:
        titles = [n.title for n in db.query(Notification).filter_by(user_id=researcher_id, agreement_id=agreement_id).order_by(Notification.id)]
    assert titles == ["Under Legal review", "Approved for signing"]
