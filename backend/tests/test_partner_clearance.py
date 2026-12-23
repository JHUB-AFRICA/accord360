"""Partner clearance hand-offs between the Researcher and Linkages Admin."""
from __future__ import annotations

import os
from pathlib import Path

# Set before app.main is imported so the developer's database is never used.
_TEST_DB = Path("test_partner_clearance.db")
if _TEST_DB.exists():
    _TEST_DB.unlink()
os.environ["DATABASE_URL"] = f"sqlite:///{_TEST_DB}"
os.environ["UPLOAD_DIR"] = "test_uploads"
os.environ["ENVIRONMENT"] = "test"
os.environ["SEED_DEMO_DATA"] = "true"

from datetime import date
from uuid import uuid4

from fastapi.testclient import TestClient

from app.core.security import hash_password
from app.db.session import SessionLocal
from app.main import app
from app.modules.agreements.models import Agreement
from app.modules.partners.models import Partner
from app.modules.users.models import User
from app.modules.workflows.models import Notification

client = TestClient(app)
PASSWORD = "Clearance@123"


def _headers(role: str) -> dict[str, str]:
    email = f"clearance-{role}-{uuid4().hex[:8]}@accord360.app"
    with SessionLocal() as db:
        db.add(User(full_name=f"Clearance {role}", email=email, password_hash=hash_password(PASSWORD), role=role))
        db.commit()
    response = client.post("/api/auth/login", json={"email": email, "password": PASSWORD})
    assert response.status_code == 200, response.text
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def _partner(name: str) -> int:
    with SessionLocal() as db:
        partner = Partner(name=name, sector="Research")
        db.add(partner)
        db.commit()
        return partner.id


def _proposal(name: str, **extra) -> dict:
    return {"proposed_name": name, "title": "Joint soil study", "purpose": "A joint study of soil health.", **extra}


def _submit(headers: dict, name: str) -> dict:
    response = client.post("/api/partners/clearance-requests", headers=headers, json=_proposal(name))
    assert response.status_code == 201, response.text
    return response.json()


def _act(headers: dict, request_id: int, action: str, **extra):
    return client.post(f"/api/partners/clearance-requests/{request_id}/action", headers=headers, json={"action": action, **extra})


def _returned(researcher: dict, admin: dict) -> tuple[dict, int]:
    """A request the Admin matched to a differently named record, then returned."""
    suffix = uuid4().hex[:8]
    partner_id = _partner(f"University of Tokyo {suffix}")
    item = _submit(researcher, f"Tokyo University {suffix}")
    response = _act(admin, item["id"], "return_for_information", matched_partner_id=partner_id, comment="Who signs for them?")
    assert response.status_code == 200, response.text
    return response.json(), partner_id


def test_researcher_reply_keeps_the_match_made_by_linkages():
    researcher, admin = _headers("researcher"), _headers("linkages_admin")
    item, partner_id = _returned(researcher, admin)
    response = client.put(
        f"/api/partners/clearance-requests/{item['id']}", headers=researcher,
        json=_proposal(item["proposed_name"], matched_partner_id=None),
    )
    assert response.status_code == 200, response.text
    assert response.json()["status"] == "requested"
    assert response.json()["matched_partner"]["id"] == partner_id


def test_researcher_reply_is_recorded_for_linkages():
    researcher, admin = _headers("researcher"), _headers("linkages_admin")
    item, _ = _returned(researcher, admin)
    reply = "The Vice President for Research signs."
    response = client.put(
        f"/api/partners/clearance-requests/{item['id']}", headers=researcher,
        json=_proposal(item["proposed_name"], response_note=reply),
    )
    assert response.status_code == 200, response.text
    resubmitted = [event for event in response.json()["events"] if event["action"] == "resubmit"]
    assert [event["comment"] for event in resubmitted] == [reply]


def test_information_request_notification_opens_the_reply_form():
    researcher, admin = _headers("researcher"), _headers("linkages_admin")
    item, _ = _returned(researcher, admin)
    with SessionLocal() as db:
        note = db.query(Notification).filter_by(
            user_id=item["requester"]["id"], event_type="partner_clearance.needs_information"
        ).one()
        assert note.action_url == f"/agreements/new?clearance={item['id']}&edit=1"


def test_linkages_is_notified_of_every_reply():
    researcher, admin = _headers("researcher"), _headers("linkages_admin")
    item, _ = _returned(researcher, admin)
    admin_id = item["reviewed_by"]["id"]
    for round_number in (1, 2):
        replied = client.put(
            f"/api/partners/clearance-requests/{item['id']}", headers=researcher,
            json=_proposal(item["proposed_name"], response_note=f"Reply {round_number}"),
        )
        assert replied.status_code == 200, replied.text
        with SessionLocal() as db:
            count = db.query(Notification).filter_by(user_id=admin_id, event_type="partner_clearance.resubmitted").count()
        assert count == round_number
        returned = _act(admin, item["id"], "return_for_information", comment="One more thing.")
        assert returned.status_code == 200, returned.text


def _existing_agreement(partner_id: int, researcher_id: int, title: str) -> None:
    with SessionLocal() as db:
        db.add(Agreement(
            title=title, department="College of Health Sciences (COHES)", partner_id=partner_id, researcher_id=researcher_id,
            status="legal_review", start_date=date(2026, 1, 1), end_date=date(2027, 1, 1),
            drafting_contact_email="existing.contact@partner.org",
        ))
        db.commit()


def test_admin_can_approve_different_work_with_a_reason():
    researcher_a, researcher_b, admin = _headers("researcher"), _headers("researcher"), _headers("linkages_admin")
    name = f"Pipeline Partner {uuid4().hex[:8]}"
    partner_id = _partner(name)
    owner_id = client.get("/api/auth/me", headers=researcher_a).json()["id"]
    _existing_agreement(partner_id, owner_id, "Existing work")
    item = _submit(researcher_b, name)
    silent = _act(admin, item["id"], "approve", matched_partner_id=partner_id)
    assert silent.status_code == 409
    approved = _act(admin, item["id"], "approve", matched_partner_id=partner_id, comment="A different field of study.")
    assert approved.status_code == 200, approved.text
    assert approved.json()["status"] == "approved"


def test_a_new_partner_is_approved_without_a_reason():
    researcher, admin = _headers("researcher"), _headers("linkages_admin")
    name = f"Fresh Partner {uuid4().hex[:8]}"
    item = _submit(researcher, name)
    approved = _act(admin, item["id"], "approve", matched_partner_id=_partner(name))
    assert approved.status_code == 200, approved.text


def test_admin_can_stop_the_same_work_but_must_explain():
    researcher, admin = _headers("researcher"), _headers("linkages_admin")
    item = _submit(researcher, f"Same Work Partner {uuid4().hex[:8]}")
    assert _act(admin, item["id"], "decline").status_code == 409
    stopped = _act(admin, item["id"], "decline", comment="Please contact Dr A.")
    assert stopped.status_code == 200, stopped.text
    assert stopped.json()["status"] == "declined"
    assert stopped.json()["admin_comment"] == "Please contact Dr A."


def test_admin_can_still_ask_the_director():
    researcher, admin = _headers("researcher"), _headers("linkages_admin")
    name = f"Director Partner {uuid4().hex[:8]}"
    item = _submit(researcher, name)
    escalated = _act(admin, item["id"], "submit_to_director", matched_partner_id=_partner(name))
    assert escalated.status_code == 200, escalated.text
    assert escalated.json()["status"] == "director_review"


def test_researcher_sees_who_is_working_with_a_partner_but_not_the_details():
    researcher_a, researcher_b, admin = _headers("researcher"), _headers("researcher"), _headers("linkages_admin")
    suffix = uuid4().hex[:8]
    partner_id = _partner(f"University of Nagoya {suffix}")
    _existing_agreement(partner_id, client.get("/api/auth/me", headers=researcher_a).json()["id"], "Existing work")
    path = f"/api/partners/relationship-check?name=Nagoya University {suffix}"
    seen = client.get(path, headers=researcher_b)
    assert seen.status_code == 200, seen.text
    assert seen.json()["partner_id"] == partner_id
    entry = seen.json()["relationships"][0]
    assert (entry["researcher_name"], entry["title"], entry["department"]) == ("Clearance researcher", "Existing work", "College of Health Sciences (COHES)")
    assert not {"purpose", "contact_name", "contact_email"} & set(entry)
    assert client.get(path, headers=admin).json()["relationships"][0]["contact_email"] == "existing.contact@partner.org"


def test_a_proposal_that_has_not_reached_drafting_is_also_noticed():
    researcher_a, researcher_b, admin = _headers("researcher"), _headers("researcher"), _headers("linkages_admin")
    suffix = uuid4().hex[:8]
    first = _submit(researcher_a, f"Kyoto University {suffix}")
    seen = client.get(f"/api/partners/relationship-check?name=University of Kyoto {suffix}", headers=researcher_b).json()
    assert [entry["id"] for entry in seen["open_clearances"]] == [first["id"]]
    assert not {"purpose", "contact_email"} & set(seen["open_clearances"][0])
    second = _submit(researcher_b, f"University of Kyoto {suffix}")
    partner_id = _partner(f"University of Kyoto {suffix}")
    assert _act(admin, second["id"], "approve", matched_partner_id=partner_id).status_code == 409


def test_proposal_school_must_be_listed_and_completes_the_profile():
    researcher = _headers("researcher")
    name = f"School Partner {uuid4().hex[:8]}"
    rejected = client.post("/api/partners/clearance-requests", headers=researcher, json=_proposal(name, school="Computing"))
    assert rejected.status_code == 409
    accepted = client.post("/api/partners/clearance-requests", headers=researcher, json=_proposal(name, school="College of Engineering and Technology (COETEC)"))
    assert accepted.status_code == 201, accepted.text
    assert accepted.json()["requester"]["department"] == "College of Engineering and Technology (COETEC)"
    assert client.get("/api/auth/me", headers=researcher).json()["department"] == "College of Engineering and Technology (COETEC)"
    assert len(client.get("/api/auth/config").json()["schools"]) == 5


def _open_tasks(clearance_id: int) -> list[Notification]:
    with SessionLocal() as db:
        return [
            n for n in db.query(Notification).filter(Notification.requires_action.is_(True), Notification.resolved_at.is_(None)).all()
            if f"clearance={clearance_id}" in (n.action_url or "") or f":{clearance_id}:" in f":{(n.dedupe_key or '').split(':', 1)[-1]}"
        ]


def test_researcher_can_withdraw_an_open_request_and_tasks_close():
    researcher, other, admin = _headers("researcher"), _headers("researcher"), _headers("linkages_admin")
    item = _submit(researcher, f"Withdrawn Partner {uuid4().hex[:6]}")
    assert _open_tasks(item["id"])  # the admin was asked to review it
    path = f"/api/partners/clearance-requests/{item['id']}/withdraw"
    assert client.post(path, headers=other, json={}).status_code == 409
    assert client.post(path, headers=admin, json={}).status_code == 403
    done = client.post(path, headers=researcher, json={"comment": "The grant fell through."})
    assert done.status_code == 200, done.text
    assert done.json()["status"] == "withdrawn"
    assert "The grant fell through." in [event["comment"] for event in done.json()["events"]]
    assert not _open_tasks(item["id"])
    assert client.post(path, headers=researcher, json={}).status_code == 409


def test_withdrawing_an_approved_request_frees_the_partner_and_closes_the_task():
    researcher, admin = _headers("researcher"), _headers("linkages_admin")
    name = f"Approved Then Withdrawn {uuid4().hex[:6]}"
    partner_id = _partner(name)
    item = _submit(researcher, name)
    assert _act(admin, item["id"], "approve", matched_partner_id=partner_id).status_code == 200
    assert _open_tasks(item["id"])  # "create your agreement" waits for the researcher
    assert client.get(f"/api/partners/{partner_id}/relationship-check", headers=admin).json()["open_clearances"]
    assert client.post(f"/api/partners/clearance-requests/{item['id']}/withdraw", headers=researcher, json={}).status_code == 200
    assert not _open_tasks(item["id"])
    assert not client.get(f"/api/partners/{partner_id}/relationship-check", headers=admin).json()["open_clearances"]
