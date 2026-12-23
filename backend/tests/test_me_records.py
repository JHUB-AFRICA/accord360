"""M&E's records: every agreement, partner and researcher, filterable."""
from __future__ import annotations

import os
from datetime import date
from pathlib import Path
from uuid import uuid4

_TEST_DB = Path("test_me_records.db")
if _TEST_DB.exists():
    _TEST_DB.unlink()
os.environ["DATABASE_URL"] = f"sqlite:///{_TEST_DB}"
os.environ["ENVIRONMENT"] = "test"
os.environ["SEED_DEMO_DATA"] = "false"

from fastapi.testclient import TestClient

from app.core.security import hash_password
from app.db.session import SessionLocal
from app.main import app
from app.models import Agreement, Partner, User

client = TestClient(app)
PASSWORD = "Records@12345"


def _user(role: str, active: bool = True) -> tuple[int, dict[str, str]]:
    email = f"records-{role}-{uuid4().hex[:8]}@accord360.app"
    with SessionLocal() as db:
        user = User(full_name=f"Records {role}", email=email, password_hash=hash_password(PASSWORD), role=role)
        db.add(user)
        db.commit()
        user_id = user.id
    token = client.post("/api/auth/login", json={"email": email, "password": PASSWORD}).json()["access_token"]
    if not active:
        with SessionLocal() as db:
            db.get(User, user_id).is_active = False
            db.commit()
    return user_id, {"Authorization": f"Bearer {token}"}


def _agreement(researcher_id: int, start: date, status: str = "fully_executed") -> int:
    with SessionLocal() as db:
        partner = Partner(name=f"Records Partner {uuid4().hex[:8]}", sector="Research")
        db.add(partner)
        db.flush()
        item = Agreement(title=f"Records {uuid4().hex[:6]}", department="COPAS", partner_id=partner.id, researcher_id=researcher_id,
                         status=status, start_date=start, end_date=date(start.year + 2, start.month, 1))
        db.add(item)
        db.commit()
        return item.id


def test_me_filters_by_researcher_and_financial_year_and_downloads_the_same():
    first, _ = _user("researcher")
    second, _ = _user("researcher")
    _, me = _user("me")
    july = _agreement(first, date(2025, 7, 1))       # financial year 2025/26
    june = _agreement(first, date(2025, 6, 30))      # financial year 2024/25
    other = _agreement(second, date(2026, 6, 30))    # financial year 2025/26
    ids = lambda **query: {row["id"] for row in client.get("/api/agreements", headers=me, params=query).json()}
    assert ids(researcher_id=first) == {july, june}
    assert ids(financial_year=2025) >= {july, other} and june not in ids(financial_year=2025)
    assert ids(researcher_id=first, financial_year=2024) == {june}
    csv = client.get("/api/reports/agreements.csv", headers=me, params={"researcher_id": first, "financial_year": 2025}).text
    titles = [line.split(",")[0] for line in csv.splitlines()[4:] if line]
    assert len(titles) == 1


def test_me_sees_researchers_including_those_who_left_but_researchers_cannot():
    left, _ = _user("researcher", active=False)
    _, me = _user("me")
    _, researcher = _user("researcher")
    active_only = {person["id"] for person in client.get("/api/users/researchers", headers=me).json()}
    everyone = {person["id"] for person in client.get("/api/users/researchers", headers=me, params={"include_inactive": True}).json()}
    assert left not in active_only and left in everyone
    assert client.get("/api/users/researchers", headers=researcher).status_code == 403
    assert client.get("/api/partners", headers=me).status_code == 200
