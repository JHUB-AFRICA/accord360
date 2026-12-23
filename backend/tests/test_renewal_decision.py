"""The Researcher answers, the Director decides, M&E archives."""
from __future__ import annotations

import os
from datetime import date, timedelta
from pathlib import Path
from uuid import uuid4

_TEST_DB = Path("test_renewal_decision.db")
if _TEST_DB.exists():
    _TEST_DB.unlink()
os.environ["DATABASE_URL"] = f"sqlite:///{_TEST_DB}"
os.environ["ENVIRONMENT"] = "test"
os.environ["UPLOAD_DIR"] = "test_renewal_uploads"
os.environ["SEED_DEMO_DATA"] = "false"

from fastapi.testclient import TestClient

from app.core.security import hash_password
from app.db.session import SessionLocal
from app.main import app
from app.models import Agreement, Notification, Partner, User
from app.modules.agreements.expiry import run_daily_expiry_check

client = TestClient(app)
PASSWORD = "Renewal@12345"
TODAY = date.today()


def _user(role: str) -> tuple[int, dict[str, str]]:
    email = f"renewal-{role}-{uuid4().hex[:8]}@accord360.app"
    with SessionLocal() as db:
        user = User(full_name=f"Renewal {role}", email=email, password_hash=hash_password(PASSWORD), role=role)
        db.add(user)
        db.commit()
        user_id = user.id
    token = client.post("/api/auth/login", json={"email": email, "password": PASSWORD}).json()["access_token"]
    return user_id, {"Authorization": f"Bearer {token}"}


def _agreement(researcher_id: int, *, ends_in_days: int, status: str = "fully_executed") -> int:
    with SessionLocal() as db:
        partner = Partner(name=f"Renewal Partner {uuid4().hex[:8]}", sector="Research")
        db.add(partner)
        db.flush()
        end = TODAY + timedelta(days=ends_in_days)
        item = Agreement(title=f"Renewal {uuid4().hex[:6]}", department="COPAS", partner_id=partner.id, researcher_id=researcher_id,
                         status=status, start_date=end - timedelta(days=730), end_date=end, expiry_alert_date=end - timedelta(days=182))
        db.add(item)
        db.commit()
        return item.id


def _step(headers, agreement_id, action, comment=None):
    return client.post(f"/api/agreements/{agreement_id}/renewal-decision", headers=headers, json={"action": action, "comment": comment})


def _tasks(user_id: int, agreement_id: int) -> list[str]:
    with SessionLocal() as db:
        return [n.event_type for n in db.query(Notification).filter_by(user_id=user_id, agreement_id=agreement_id, requires_action=True, resolved_at=None)]


def test_researcher_answers_director_declines_and_me_archives_after_it_ends():
    researcher_id, researcher = _user("researcher")
    director_id, director = _user("director_linkages")
    me_id, me = _user("me")
    agreement_id = _agreement(researcher_id, ends_in_days=60)
    assert client.get(f"/api/agreements/{agreement_id}", headers=researcher).json()["renewal_window_open"] is True
    assert _step(researcher, agreement_id, "no_renewal").status_code == 400
    assert _step(director, agreement_id, "no_renewal", "x").status_code == 403
    answered = _step(researcher, agreement_id, "no_renewal", "The project has finished.")
    assert answered.status_code == 200 and answered.json()["renewal_state"] == "renewal_not_wanted"
    assert "agreement.renewal_decision_needed" in _tasks(director_id, agreement_id)
    assert _step(director, agreement_id, "decline_renewal").status_code == 400
    decided = _step(director, agreement_id, "decline_renewal", "Work is complete.")
    assert decided.json()["renewal_state"] == "renewal_declined"
    assert not _tasks(director_id, agreement_id)
    # Still in force: nothing to archive until it ends.
    assert "archive" not in client.get(f"/api/agreements/{agreement_id}", headers=me).json()["available_actions"]
    with SessionLocal() as db:
        db.get(Agreement, agreement_id).end_date = TODAY - timedelta(days=1)
        db.commit()
    run_daily_expiry_check(today=TODAY + timedelta(days=1))
    assert "agreement.ready_to_archive" in _tasks(me_id, agreement_id)
    assert "archive" in client.get(f"/api/agreements/{agreement_id}", headers=me).json()["available_actions"]
    archived = client.post(f"/api/agreements/{agreement_id}/transition", headers=me, json={"action": "archive", "comment": "Filed."})
    assert archived.status_code == 200 and archived.json()["status"] == "archived"
    assert _step(director, agreement_id, "approve_renewal").status_code == 409


def test_archive_is_refused_without_the_directors_decision():
    researcher_id, _ = _user("researcher")
    _, me = _user("me")
    agreement_id = _agreement(researcher_id, ends_in_days=-5, status="expired")
    assert "archive" not in client.get(f"/api/agreements/{agreement_id}", headers=me).json()["available_actions"]
    assert client.post(f"/api/agreements/{agreement_id}/transition", headers=me, json={"action": "archive"}).status_code == 409


def test_me_reminds_then_refers_a_silent_researcher_to_the_director():
    researcher_id, researcher = _user("researcher")
    director_id, director = _user("director_linkages")
    _, me = _user("me")
    agreement_id = _agreement(researcher_id, ends_in_days=30)
    assert _step(me, agreement_id, "remind").status_code == 200
    assert "agreement.renewal_reminder" in _tasks(researcher_id, agreement_id)
    assert _step(me, agreement_id, "refer_to_director").status_code == 400
    assert _step(me, agreement_id, "refer_to_director", "The Researcher has left JKUAT.").json()["renewal_state"] == "referred_to_director"
    assert not _tasks(researcher_id, agreement_id)
    assert _step(researcher, agreement_id, "request_renewal", "Too late").status_code == 409
    assert _step(director, agreement_id, "approve_renewal").json()["renewal_state"] == "renewal_approved"


def test_questions_only_open_in_the_last_six_months():
    researcher_id, researcher = _user("researcher")
    agreement_id = _agreement(researcher_id, ends_in_days=400)
    assert client.get(f"/api/agreements/{agreement_id}", headers=researcher).json()["renewal_window_open"] is False
    assert _step(researcher, agreement_id, "request_renewal", "Keep going").status_code == 409


def test_six_months_out_the_researcher_is_asked_and_director_and_me_are_told():
    researcher_id, _ = _user("researcher")
    director_id, _ = _user("director_linkages")
    me_id, _ = _user("me")
    agreement_id = _agreement(researcher_id, ends_in_days=150)
    run_daily_expiry_check(today=TODAY + timedelta(days=2))
    assert "agreement.expiry_approaching" in _tasks(researcher_id, agreement_id)
    with SessionLocal() as db:
        told = {n.user_id for n in db.query(Notification).filter_by(agreement_id=agreement_id, event_type="agreement.expiry_watch")}
    assert {director_id, me_id} <= told


def _move(headers, agreement_id, action, **extra):
    response = client.post(f"/api/agreements/{agreement_id}/transition", headers=headers, json={"action": action, **extra})
    assert response.status_code == 200, response.text
    return response.json()


def _approved_renewal():
    researcher_id, researcher = _user("researcher")
    _, admin = _user("linkages_admin")
    _, director = _user("director_linkages")
    _, legal = _user("legal")
    me_id, me = _user("me")
    agreement_id = _agreement(researcher_id, ends_in_days=40)
    with SessionLocal() as db:
        agreement = db.get(Agreement, agreement_id)
        agreement.term_months, agreement.partnership_category = 24, "Other"
        agreement.drafting_contact_email = "partner@example.org"
        db.commit()
    _step(researcher, agreement_id, "request_renewal", "Phase two starts soon.")
    approved = _step(director, agreement_id, "approve_renewal").json()
    return agreement_id, approved, (researcher_id, researcher), admin, director, legal, (me_id, me)


def test_an_approved_renewal_goes_round_the_usual_path_and_starts_a_new_term():
    agreement_id, approved, (researcher_id, researcher), admin, director, legal, _ = _approved_renewal()
    with SessionLocal() as db:
        old_end = db.get(Agreement, agreement_id).end_date
    assert approved["status"] == "draft_generated" and approved["renewal_round"] == 1
    assert [term["number"] for term in approved["terms"]] == [1]
    assert "agreement.renewal_approved" in _tasks(researcher_id, agreement_id)
    _move(researcher, agreement_id, "submit")
    assert not _tasks(researcher_id, agreement_id)
    queue = client.get("/api/dashboard/workspace", headers=admin).json()["queue"]
    assert next(item for item in queue if item["id"] == agreement_id)["renewal_round"] == 1
    _move(admin, agreement_id, "submit_to_director")
    _move(director, agreement_id, "send_to_legal")
    _move(legal, agreement_id, "approve")
    _move(admin, agreement_id, "start_signing")
    signed = client.post(f"/api/agreements/{agreement_id}/versions", headers=admin,
                         files={"file": ("renewed.pdf", b"%PDF-1.4 renewed", "application/pdf")})
    assert signed.status_code == 200, signed.text
    renewed = signed.json()
    assert renewed["status"] == "fully_executed" and renewed["renewal_state"] is None
    assert [term["number"] for term in renewed["terms"]] == [1, 2]
    assert renewed["start_date"] == (old_end + timedelta(days=1)).isoformat()
    assert renewed["terms"][1]["signed_version_id"] is not None
    assert [version["term_number"] for version in renewed["versions"] if version["is_final"]] == [2]


def test_stopping_a_renewal_leaves_the_current_term_in_force():
    agreement_id, _, (researcher_id, researcher), admin, _, _, (me_id, _) = _approved_renewal()
    _move(researcher, agreement_id, "submit")
    stopped = _move(admin, agreement_id, "close", comment="The partner has closed its office.")
    assert stopped["status"] == "fully_executed" and stopped["renewal_round"] == 0
    assert stopped["renewal_state"] == "renewal_declined"
    with SessionLocal() as db:
        assert db.query(Notification).filter_by(user_id=me_id, agreement_id=agreement_id, title="Renewal stopped").count() == 1
