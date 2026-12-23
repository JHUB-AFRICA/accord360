import os

os.environ["ENVIRONMENT"] = "test"
os.environ["DATABASE_URL"] = "sqlite:///./test_accord360.db"

from datetime import date
from uuid import uuid4

from fastapi.testclient import TestClient

from app.db.session import SessionLocal
from app.main import app
from app.modules.agreements.expiry import run_daily_expiry_check
from app.modules.agreements.models import Agreement, ProgressSubmission, ProgressWorkspace
from app.modules.agreements.progress_schedule import overdue_reports, period_key, quarter_bounds, quarter_of, schedule_for, send_progress_reminders
from app.modules.partners.models import Partner
from app.modules.templates.models import Template
from app.modules.users.models import User
from app.modules.workflows.models import Notification

client = TestClient(app)


def _login(email, password):
    token = client.post("/api/auth/login", json={"email": email, "password": password}).json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def test_quarters_follow_the_july_to_june_financial_year():
    assert quarter_of(date(2026, 8, 15)) == (2026, 1)
    assert quarter_of(date(2026, 12, 31)) == (2026, 2)
    assert quarter_of(date(2027, 2, 1)) == (2026, 3)
    assert quarter_of(date(2027, 6, 30)) == (2026, 4)
    assert quarter_bounds(2026, 1) == (date(2026, 7, 1), date(2026, 9, 30))
    assert quarter_bounds(2026, 2) == (date(2026, 10, 1), date(2026, 12, 31))
    assert quarter_bounds(2026, 3) == (date(2027, 1, 1), date(2027, 3, 31))
    assert quarter_bounds(2026, 4) == (date(2027, 4, 1), date(2027, 6, 30))
    assert period_key(2026, 1) == "FY2026/27 Q1"


def _agreement(status="fully_executed", start=date(2026, 8, 1), end=date(2028, 8, 1)):
    with SessionLocal() as db:
        researcher = db.query(User).filter_by(email="researcher@accord360.app").one()
        partner = Partner(name=f"Progress partner {uuid4().hex[:6]}", sector="Research")
        db.add(partner)
        db.flush()
        agreement = Agreement(
            title=f"Progress {uuid4().hex[:6]}", department="COETEC", partner_id=partner.id, researcher_id=researcher.id,
            status=status, agreement_instrument="MoU", start_date=start, end_date=end,
        )
        db.add(agreement)
        db.commit()
        return agreement.id


def test_schedule_states_and_reminders_are_sent_once_per_quarter():
    agreement_id = _agreement()
    with SessionLocal() as db:
        agreement = db.get(Agreement, agreement_id)
        rows = schedule_for(agreement, date(2026, 11, 20))
        assert [(row["period"], row["status"]) for row in rows] == [("FY2026/27 Q1", "overdue"), ("FY2026/27 Q2", "in_progress")]
        assert rows[0]["due_date"] == date(2026, 10, 30)
        assert schedule_for(agreement, date(2026, 10, 17))[0]["status"] == "due_soon"
        assert schedule_for(agreement, date(2026, 10, 15))[0]["status"] == "open"

        send_progress_reminders(db, date(2026, 10, 20))
        send_progress_reminders(db, date(2026, 10, 21))
        db.commit()
        due = db.query(Notification).filter_by(agreement_id=agreement_id, event_type="progress.due").all()
        assert len(due) == 1 and due[0].requires_action and due[0].action_url.endswith("period=FY2026/27 Q1")

        send_progress_reminders(db, date(2026, 11, 2))
        db.commit()
        db.refresh(due[0])
        assert due[0].resolved_at is not None
        assert db.query(Notification).filter_by(agreement_id=agreement_id, event_type="progress.overdue").count() == 1
        assert db.query(Notification).filter_by(agreement_id=agreement_id, event_type="progress.overdue_watch").count() >= 1
        me = db.query(User).filter_by(role="me").first()
        assert any(row["agreement_id"] == agreement_id for row in overdue_reports(db, me, date(2026, 11, 2)))


def test_researcher_picks_a_listed_quarter_and_submitting_clears_its_reminder(monkeypatch):
    agreement_id = _agreement(start=date(2025, 8, 1))  # before reporting began: only quarters from July 2026 count
    researcher = _login("researcher@accord360.app", "Researcher@123")
    with SessionLocal() as db:
        template = db.query(Template).first()
        if template is None:
            template = Template(document_type="Progress Report", master_doc_id="sheet", is_active=False, uploaded_by_id=db.query(User).first().id)
            db.add(template)
            db.flush()
        db.add(ProgressWorkspace(agreement_id=agreement_id, template_id=template.id, spreadsheet_file_id=f"sheet-{uuid4().hex}", status="ready"))
        send_progress_reminders(db, date.today())
        db.commit()
    from app.integrations import google_drive
    monkeypatch.setattr(google_drive, "get_file_metadata", lambda file_id: {"modifiedTime": "2026-01-01T00:00:00Z"})
    monkeypatch.setattr(google_drive, "export_spreadsheet_xlsx", lambda file_id: b"xlsx")
    from app.modules.agreements import service
    monkeypatch.setattr(service, "_grant_drive_access", lambda *args, **kwargs: None)

    schedule = client.get(f"/api/agreements/{agreement_id}/progress-schedule", headers=researcher).json()
    assert schedule[0]["period"] == "FY2026/27 Q1" and schedule[0]["status"] == "overdue"
    bad = client.post(f"/api/agreements/{agreement_id}/progress-submissions", headers=researcher,
                      json={"reporting_period": "FY2025/26 Q1", "idempotency_key": uuid4().hex})
    assert bad.status_code == 400
    ok = client.post(f"/api/agreements/{agreement_id}/progress-submissions", headers=researcher,
                     json={"reporting_period": "FY2026/27 Q1", "note": "Done", "idempotency_key": uuid4().hex})
    assert ok.status_code == 201, ok.text
    after = client.get(f"/api/agreements/{agreement_id}/progress-schedule", headers=researcher).json()
    assert after[0]["status"] == "submitted"
    with SessionLocal() as db:
        open_q1 = db.query(Notification).filter(
            Notification.agreement_id == agreement_id, Notification.dedupe_key.like("progress.%:FY2026/27 Q1"),
            Notification.resolved_at.is_(None),
        ).count()
        assert open_q1 == 0
        assert db.query(ProgressSubmission).filter_by(agreement_id=agreement_id).count() == 1


def test_open_tasks_filter_lists_only_unfinished_actions():
    researcher = _login("researcher@accord360.app", "Researcher@123")
    items = client.get("/api/notifications?open_tasks=true&limit=50", headers=researcher).json()["items"]
    assert all(item["requires_action"] and item["resolved_at"] is None for item in items)


def test_daily_check_reports_progress_reminders():
    from app.modules.agreements.expiry import LOCK_KEY
    from app.modules.configuration.models import ConfigurationValue
    with SessionLocal() as db:
        db.query(ConfigurationValue).filter_by(key=LOCK_KEY).delete()
        db.commit()
        result = run_daily_expiry_check(db, today=date(2031, 1, 1))
    assert result["ran"] and "progress_reminders" in result
