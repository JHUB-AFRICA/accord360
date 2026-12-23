"""The agreement committee, and how partners are categorised."""

from __future__ import annotations

import os
from datetime import date, timedelta
from pathlib import Path
from uuid import uuid4

TEST_DB = Path(f"test_committee_{os.getpid()}.db")
if TEST_DB.exists():
    TEST_DB.unlink()
os.environ["DATABASE_URL"] = f"sqlite:///{TEST_DB}"
os.environ["UPLOAD_DIR"] = "test_uploads"
os.environ["ENVIRONMENT"] = "test"
os.environ["SEED_DEMO_DATA"] = "false"
os.environ["GOOGLE_DRIVE_ENABLED"] = "false"

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from app.core.security import create_access_token
from app.db.session import SessionLocal
from app.main import app
from app.models import Agreement, Notification, Partner, User
from app.modules.agreements import service

client = TestClient(app)
PDF = b"%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF\n"
MEMBERS = [{"name": "Dr. Jane Wanjiru", "email": "jane@jkuat.example.org"}, {"name": " Peter Otieno ", "email": "peter@partner.example.org"}]


@pytest.fixture(autouse=True, scope="module")
def _clean_up():
    yield
    TEST_DB.unlink(missing_ok=True)


def _user(role: str) -> dict[str, str]:
    with SessionLocal() as db:
        user = User(full_name=f"{role} {uuid4().hex[:6]}", email=f"{role}-{uuid4().hex[:8]}@example.com", password_hash="x", role=role)
        db.add(user)
        db.commit()
        return {"Authorization": f"Bearer {create_access_token(user.email, user.role, user.id)}", "X-Id": str(user.id)}


def _agreement(researcher: dict[str, str], status: str) -> int:
    with SessionLocal() as db:
        partner = Partner(name=f"Partner {uuid4().hex[:8]}", sector="Research")
        db.add(partner)
        db.flush()
        item = Agreement(title="Soil study", partner_id=partner.id, department="Research", researcher_id=int(researcher["X-Id"]),
                         status=status, start_date=date.today(), end_date=date.today() + timedelta(days=730))
        db.add(item)
        db.commit()
        return item.id


def _open_tasks(agreement_id: int) -> list[Notification]:
    with SessionLocal() as db:
        return db.scalars(select(Notification).where(
            Notification.agreement_id == agreement_id, Notification.event_type == "agreement.committee_needed",
            Notification.resolved_at.is_(None))).all()


def _save(agreement_id: int, headers, members):
    return client.put(f"/api/agreements/{agreement_id}/committee", headers=headers, json={"members": members})


def test_signed_upload_asks_the_researcher_and_saving_closes_the_task(monkeypatch):
    monkeypatch.setattr(type(service.settings), "storage_enabled", property(lambda _self: False))
    researcher, admin, me = _user("researcher"), _user("linkages_admin"), _user("me")
    agreement_id = _agreement(researcher, "awaiting_signatures")

    assert client.get(f"/api/agreements/{agreement_id}", headers=researcher).json()["can_edit_committee"] is False
    assert _save(agreement_id, researcher, MEMBERS).status_code == 409

    uploaded = client.post(f"/api/agreements/{agreement_id}/versions", headers=admin, files={"file": ("signed.pdf", PDF, "application/pdf")})
    assert uploaded.status_code == 200, uploaded.text
    assert uploaded.json()["status"] == "fully_executed"  # nothing waits for the committee
    tasks = _open_tasks(agreement_id)
    assert [task.user_id for task in tasks] == [int(researcher["X-Id"])] and tasks[0].requires_action

    saved = _save(agreement_id, researcher, MEMBERS)
    assert saved.status_code == 200, saved.text
    assert [item["name"] for item in saved.json()["committee_members"]] == ["Dr. Jane Wanjiru", "Peter Otieno"]
    assert _open_tasks(agreement_id) == []

    # Everyone who can open the agreement sees the list; saving again replaces it.
    seen = client.get(f"/api/agreements/{agreement_id}", headers=me).json()
    assert len(seen["committee_members"]) == 2 and seen["can_edit_committee"] is False
    assert len(_save(agreement_id, researcher, MEMBERS[:1]).json()["committee_members"]) == 1


def test_only_the_owning_researcher_saves_a_valid_committee():
    researcher = _user("researcher")
    agreement_id = _agreement(researcher, "fully_executed")
    assert _save(agreement_id, _user("researcher"), MEMBERS).status_code == 404
    for role in ("linkages_admin", "legal", "me"):
        assert _save(agreement_id, _user(role), MEMBERS).status_code == 403
    assert _save(agreement_id, researcher, []).status_code == 422
    assert _save(agreement_id, researcher, [{"name": "Jane", "email": "not-an-email"}]).status_code == 422
    assert _save(agreement_id, researcher, [MEMBERS[0], {"name": "Again", "email": "JANE@jkuat.example.org"}]).status_code == 422
    assert _save(_agreement(researcher, "archived"), researcher, MEMBERS).status_code == 409


def test_partner_types_and_industry_domain():
    admin = _user("linkages_admin")
    types = [item["label"] for item in client.get("/api/reference-data?category=partner_type", headers=admin).json()]
    assert types == ["Unclassified", "University", "National Government / GoK", "County Government", "Parastatal", "Industry / Private Sector", "Other"]

    def create(**values):
        return client.post("/api/partners", headers=admin, json={"name": f"P {uuid4().hex[:8]}", "sector": "General", **values})

    industry = {"partner_type": "Industry / Private Sector"}
    assert create(**industry).status_code == 409
    assert create(**industry, industry_domain="Other").status_code == 409
    assert create(**industry, industry_domain="ict").json()["industry_domain"] == "ICT"
    assert create(**industry, industry_domain="Aerospace").json()["industry_domain"] == "Aerospace"
    assert create(partner_type="Parastatal", industry_domain="ICT").json()["industry_domain"] is None
    assert create(partner_type="NGO / Development Partner").status_code == 409


def test_a_partner_under_a_retired_type_can_still_be_edited():
    admin = _user("linkages_admin")
    with SessionLocal() as db:
        partner = Partner(name=f"NGO {uuid4().hex[:8]}", sector="Climate", partner_type="NGO / Development Partner")
        db.add(partner)
        db.commit()
        partner_id, name = partner.id, partner.name
    body = {"name": name, "sector": "Climate action", "partner_type": "NGO / Development Partner"}
    assert client.put(f"/api/partners/{partner_id}", headers=admin, json=body).json()["sector"] == "Climate action"
    assert client.put(f"/api/partners/{partner_id}", headers=admin, json={**body, "partner_type": "International Organisation"}).status_code == 409


def test_an_industry_partner_recorded_before_domains_gets_one_when_edited():
    admin = _user("linkages_admin")
    with SessionLocal() as db:
        partner = Partner(name=f"Firm {uuid4().hex[:8]}", sector="Building", partner_type="Industry / Private Sector")
        db.add(partner)
        db.commit()
        partner_id, name = partner.id, partner.name
    body = {"name": name, "sector": "Building", "partner_type": "Industry / Private Sector"}
    assert client.put(f"/api/partners/{partner_id}", headers=admin, json=body).status_code == 409
    assert client.put(f"/api/partners/{partner_id}", headers=admin, json={**body, "industry_domain": "Construction"}).status_code == 200


def test_a_proposal_for_a_new_industry_partner_names_the_industry():
    with SessionLocal() as db:
        from app.modules.configuration.service import list_schools
        school = list_schools(db)[0]
    researcher = _user("researcher")
    body = {"proposed_name": "Acme Builders", "proposed_country": "Kenya", "proposed_type": "Industry / Private Sector",
            "title": "Housing study", "purpose": "A joint study of low-cost housing.", "school": school}
    assert client.post("/api/partners/clearance-requests", headers=researcher, json=body).status_code == 409
    sent = client.post("/api/partners/clearance-requests", headers=researcher, json={**body, "proposed_industry_domain": "construction"})
    assert sent.status_code == 201, sent.text
    assert sent.json()["proposed_industry_domain"] == "Construction"


def test_the_researchers_classification_carries_through_for_linkages_to_confirm(monkeypatch):
    monkeypatch.setattr(service.google_drive, "copy_template", lambda *args, **kwargs: f"doc-{uuid4().hex[:8]}")
    monkeypatch.setattr(service.google_drive, "create_folder", lambda *args, **kwargs: "folder")
    monkeypatch.setattr(service, "reconcile_drive_access", lambda *args, **kwargs: {})
    researcher, admin = _user("researcher"), _user("linkages_admin")
    with SessionLocal() as db:
        from app.models import Template
        from app.modules.configuration.service import list_schools
        db.add(Template(document_type="MoU", master_doc_id="master", is_active=True, uploaded_by_id=int(admin["X-Id"])))
        db.commit()
        school = list_schools(db)[0]

    def agreement_for(partner_type: str) -> dict:
        name = f"Partner {uuid4().hex[:8]}"
        title = f"Study {uuid4().hex[:6]}"
        asked = client.post("/api/partners/clearance-requests", headers=researcher, json={
            "proposed_name": name, "proposed_country": "Kenya", "proposed_type": partner_type, "proposed_website": "they have none, ask Jane",
            "title": title, "purpose": "A joint study of soil health.", "school": school})
        assert asked.status_code == 201, asked.text
        assert asked.json()["proposed_website"] == "they have none, ask Jane"
        partner = client.post("/api/partners", headers=admin, json={"name": name, "sector": partner_type, "partner_type": partner_type}).json()
        path = f"/api/partners/clearance-requests/{asked.json()['id']}/action"
        assert client.post(path, headers=admin, json={"action": "approve", "matched_partner_id": partner["id"]}).status_code == 200
        made = client.post("/api/agreements", headers=researcher, json={
            "title": title, "department": school, "partner_id": partner["id"], "document_type": "MoU", "term_months": 24,
            "start_date": "2026-12-19", "end_date": "2028-12-19", "clearance_request_id": asked.json()["id"],
            "drafting_contact_email": "jane@partner.example.org"})
        assert made.status_code == 201, made.text
        sent = client.post(f"/api/agreements/{made.json()['id']}/transition", headers=researcher, json={"action": "submit"})
        assert sent.status_code == 200, sent.text
        return sent.json()

    # Linkages only has to send it on.
    item = agreement_for("Parastatal")
    assert item["partnership_category"] == "Parastatal" and item["classified_by"] is None
    path = f"/api/agreements/{item['id']}"
    confirmed = client.post(f"{path}/transition", headers=admin, json={"action": "submit_to_director"})
    assert confirmed.status_code == 200, confirmed.text
    assert confirmed.json()["partnership_category"] == "Parastatal"
    assert confirmed.json()["classified_by"]["id"] == int(admin["X-Id"])

    # ...or corrects it first, from the same list of types.
    path = f"/api/agreements/{agreement_for('University')['id']}"
    assert client.patch(path, headers=admin, json={"partnership_category": "NGO / development partner"}).status_code == 400
    assert client.patch(path, headers=admin, json={"partnership_category": "County Government"}).json()["partnership_category"] == "County Government"

    # "Unclassified" is not an answer; Linkages still has to choose.
    item = agreement_for("Unclassified")
    assert item["partnership_category"] is None
    assert client.post(f"/api/agreements/{item['id']}/transition", headers=admin, json={"action": "submit_to_director"}).status_code == 409
