"""DVC RPE executive oversight: sees everything, can change nothing, and gets
no Google Doc links or document downloads."""

from __future__ import annotations

import os
from datetime import date, timedelta
from pathlib import Path
from uuid import uuid4

TEST_DB = Path("test_dvc_rpe.db")
if TEST_DB.exists():
    TEST_DB.unlink()
os.environ["DATABASE_URL"] = f"sqlite:///{TEST_DB}"
os.environ["ENVIRONMENT"] = "test"
os.environ["SEED_DEMO_DATA"] = "false"

from fastapi.testclient import TestClient

from app.core.security import hash_password
from app.db.session import SessionLocal
from app.main import app
from app.models import Agreement, Partner, User
from app.modules.agreements.models import AgreementVersion

client = TestClient(app)
PASSWORD = "Password@123"


def _setup():
    suffix = uuid4().hex[:8]
    with SessionLocal() as db:
        researcher = User(full_name="Researcher", email=f"r-{suffix}@example.org", password_hash=hash_password(PASSWORD), role="researcher")
        dvc = User(full_name="DVC", email=f"dvc-{suffix}@example.org", password_hash=hash_password(PASSWORD), role="dvc_rpe")
        partner = Partner(name=f"Partner {suffix}", sector="Research", country="Kenya")
        db.add_all([researcher, dvc, partner])
        db.flush()
        drafting = Agreement(
            title=f"Drafting {suffix}", department="Computing", partner_id=partner.id, researcher_id=researcher.id,
            status="linkages_admin_review", start_date=date.today(), end_date=date.today() + timedelta(days=365), template_copy_doc_id="doc-1", template_copy_url="https://docs.google.com/document/d/doc-1/edit",
        )
        signed = Agreement(
            title=f"Signed {suffix}", department="Computing", partner_id=partner.id, researcher_id=researcher.id,
            status="fully_executed", start_date=date.today(), end_date=date.today() + timedelta(days=365),
        )
        db.add_all([drafting, signed])
        db.flush()
        version = AgreementVersion(agreement_id=signed.id, file="signed.pdf", original_filename="signed.pdf", is_final=True, uploaded_by_id=researcher.id, status_at_time="fully_executed")
        db.add(version)
        db.commit()
        ids = (drafting.id, signed.id, version.id, dvc.email)
    token = client.post("/api/auth/login", json={"email": ids[3], "password": PASSWORD}).json()["access_token"]
    return ids, {"Authorization": f"Bearer {token}"}


def test_dvc_reads_everything_without_doc_links():
    (drafting_id, signed_id, _, _), headers = _setup()
    listed = client.get("/api/agreements", headers=headers)
    assert listed.status_code == 200
    rows = {row["id"]: row for row in listed.json()}
    assert drafting_id in rows and signed_id in rows
    assert all(row.get("template_copy_url") is None for row in rows.values())

    detail = client.get(f"/api/agreements/{drafting_id}", headers=headers).json()
    assert detail["available_actions"] == []
    assert detail["template_copy_url"] is None
    assert detail["can_edit_committee"] is False

    workspace = client.get("/api/dashboard/workspace", headers=headers).json()
    assert workspace["eyebrow"] == "Executive overview"
    stats = client.get("/api/dashboard/stats", headers=headers).json()
    assert "recently_executed" in stats and "ending_soon" in stats


def test_dvc_cannot_change_anything_or_download_documents():
    (drafting_id, signed_id, version_id, _), headers = _setup()
    attempts = [
        client.post(f"/api/agreements/{drafting_id}/transition", headers=headers, json={"action": "submit_to_director"}),
        client.patch(f"/api/agreements/{drafting_id}", headers=headers, json={"title": "Changed"}),
        client.put(f"/api/agreements/{signed_id}/committee", headers=headers, json={"members": []}),
        client.post(f"/api/agreements/{signed_id}/renewal-decision", headers=headers, json={"action": "approve_renewal"}),
        client.get(f"/api/agreements/{signed_id}/versions/{version_id}/download", headers=headers),
        client.get("/api/partners/clearance-requests", headers=headers),
        client.post("/api/partners/clearance-requests", headers=headers, json={"proposed_name": "X Uni", "title": "T", "purpose": "P"}),
    ]
    for response in attempts:
        assert response.status_code in {400, 403, 404, 409, 422}, (response.request.method, response.request.url, response.status_code, response.text)
        assert response.status_code != 200
