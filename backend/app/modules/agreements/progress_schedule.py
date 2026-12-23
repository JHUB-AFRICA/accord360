"""Quarterly progress reports on the JKUAT financial year.

The year runs July to June: Q1 is July to September, Q2 October to December,
Q3 January to March, Q4 April to June. A signed agreement owes one report for
each quarter it is in force, due 30 days after the quarter ends. The
Researcher is reminded two weeks before the due date and again once it is
overdue; M&E sees every overdue report.
"""

from __future__ import annotations

from datetime import date, timedelta

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.access import ensure_can_view_agreement
from app.core.config import settings
from app.modules.users.models import User
from app.modules.workflows.service import notify_roles, notify_user
from app.modules.workflows.models import Notification
from app.timeutils import utc_now

from .models import Agreement, ProgressSubmission

DUE_AFTER_DAYS = 30
REMIND_BEFORE_DAYS = 14
REPORTING_STATUSES = {"fully_executed", "expired"}
QUARTER_MONTHS = {1: "Jul–Sep", 2: "Oct–Dec", 3: "Jan–Mar", 4: "Apr–Jun"}


def quarter_of(day: date) -> tuple[int, int]:
    """(financial year start, quarter) for a date: 15 Aug 2026 -> (2026, 1)."""
    if day.month >= 7:
        return day.year, (day.month - 7) // 3 + 1
    return day.year - 1, (day.month - 1) // 3 + 3


def quarter_bounds(fy: int, quarter: int) -> tuple[date, date]:
    first_month = 7 + (quarter - 1) * 3
    year = fy if first_month <= 12 else fy + 1
    month = first_month if first_month <= 12 else first_month - 12
    start = date(year, month, 1)
    next_start = date(year + (month + 3 > 12), (month + 2) % 12 + 1, 1)
    return start, next_start - timedelta(days=1)


def period_key(fy: int, quarter: int) -> str:
    return f"FY{fy}/{str(fy + 1)[-2:]} Q{quarter}"


def period_label(fy: int, quarter: int) -> str:
    start, _ = quarter_bounds(fy, quarter)
    months = QUARTER_MONTHS[quarter]
    return f"Q{quarter} {months} {start.year} (FY {fy}/{str(fy + 1)[-2:]})"


def _next(fy: int, quarter: int) -> tuple[int, int]:
    return (fy, quarter + 1) if quarter < 4 else (fy + 1, 1)


def reports_from() -> date:
    try:
        return date.fromisoformat(settings.progress_reports_from)
    except ValueError:
        return date(2026, 7, 1)


def _reporting_start(agreement: Agreement) -> date | None:
    starts = [term.start_date for term in agreement.terms] + ([agreement.start_date] if agreement.start_date else [])
    return max(min(starts), reports_from()) if starts else None


def schedule_for(agreement: Agreement, today: date | None = None, submitted: set[str] | None = None) -> list[dict]:
    """Every quarter this agreement owes a report for, up to the current one."""
    today = today or date.today()
    start = _reporting_start(agreement)
    if agreement.status not in REPORTING_STATUSES or not start or not agreement.end_date:
        return []
    if submitted is None:
        submitted = {item.reporting_period for item in agreement.progress_submissions}
    last_day = min(agreement.end_date, today)
    rows = []
    fy, quarter = quarter_of(start)
    while True:
        q_start, q_end = quarter_bounds(fy, quarter)
        if q_start > last_day:
            break
        due = q_end + timedelta(days=DUE_AFTER_DAYS)
        key = period_key(fy, quarter)
        if key in submitted:
            state = "submitted"
        elif today > due:
            state = "overdue"
        elif today >= due - timedelta(days=REMIND_BEFORE_DAYS):
            state = "due_soon"
        elif today > q_end:
            state = "open"
        else:
            state = "in_progress"
        rows.append({
            "period": key, "label": period_label(fy, quarter), "starts": q_start, "ends": q_end,
            "due_date": due, "status": state, "days_overdue": max(0, (today - due).days),
        })
        fy, quarter = _next(fy, quarter)
    return rows


def ensure_reportable_period(agreement: Agreement, period: str) -> str:
    choices = {row["period"] for row in schedule_for(agreement, submitted=set())}
    period = period.strip()
    if period not in choices:
        raise HTTPException(status_code=400, detail="Choose one of this agreement's reporting quarters")
    return period


def agreement_schedule(db: Session, user: User, agreement_id: int) -> list[dict]:
    agreement = db.get(Agreement, agreement_id)
    if not agreement:
        raise HTTPException(status_code=404, detail="Agreement not found")
    ensure_can_view_agreement(user, agreement)
    return schedule_for(agreement)


def overdue_reports(db: Session, user: User, today: date | None = None) -> list[dict]:
    """Overdue reports across the agreements this user can see."""
    if user.role not in {"me", "linkages_admin", "director_linkages", "researcher", "dvc_rpe"}:
        raise HTTPException(status_code=403, detail="You are not allowed to view progress reports")
    statement = select(Agreement).where(Agreement.status.in_(REPORTING_STATUSES)).options(
        selectinload(Agreement.terms), selectinload(Agreement.progress_submissions),
        selectinload(Agreement.researcher), selectinload(Agreement.partner),
    )
    if user.role == "researcher":
        statement = statement.where(Agreement.researcher_id == user.id)
    rows = []
    for agreement in db.scalars(statement).all():
        for row in schedule_for(agreement, today):
            if row["status"] == "overdue":
                rows.append({
                    **row, "agreement_id": agreement.id, "title": agreement.title,
                    "partner_name": agreement.partner.name if agreement.partner else None,
                    "researcher_name": agreement.researcher.full_name if agreement.researcher else None,
                })
    return sorted(rows, key=lambda row: -row["days_overdue"])


def send_progress_reminders(db: Session, today: date) -> int:
    """Daily: remind the Researcher two weeks before a report is due and once
    it is overdue. Each reminder is sent once (dedupe key per quarter)."""
    sent = 0
    agreements = db.scalars(select(Agreement).where(Agreement.status.in_(REPORTING_STATUSES)).options(
        selectinload(Agreement.terms), selectinload(Agreement.progress_submissions), selectinload(Agreement.researcher),
    )).all()
    for agreement in agreements:
        researcher = agreement.researcher
        for row in schedule_for(agreement, today):
            if row["status"] not in {"due_soon", "overdue"}:
                continue
            period, due = row["period"], f"{row['due_date']:%d %B %Y}"
            link = f"/agreements/{agreement.id}?tab=progress&period={period}"
            if row["status"] == "due_soon" and researcher and researcher.is_active:
                notify_user(
                    db, researcher, f"Progress report due: {period}",
                    f"{agreement.title}: the {row['label']} progress report is due on {due}. Click to update it.",
                    agreement.id, "warning", event_type="progress.due", category="deadline", severity="warning",
                    requires_action=True, action_url=link, dedupe_key=f"progress.due:{agreement.id}:{period}",
                )
                sent += 1
            elif row["status"] == "overdue":
                _resolve_period(db, agreement.id, period, {"progress.due"})
                if researcher and researcher.is_active:
                    notify_user(
                        db, researcher, f"Progress report overdue: {period}",
                        f"{agreement.title}: the {row['label']} progress report was due on {due} and has not been submitted. Click to update it.",
                        agreement.id, "critical", event_type="progress.overdue", category="deadline", severity="critical",
                        requires_action=True, action_url=link, dedupe_key=f"progress.overdue:{agreement.id}:{period}",
                    )
                notify_roles(
                    db, {"me"}, f"Progress report overdue: {period}",
                    f"{agreement.title}: {researcher.full_name if researcher else 'the Researcher'} has not submitted the {row['label']} report (due {due}).",
                    agreement.id, "warning", event_type="progress.overdue_watch", category="deadline", severity="warning",
                    action_url=link, dedupe_key=f"progress.overdue:{agreement.id}:{period}:me",
                )
                sent += 1
    return sent


def _resolve_period(db: Session, agreement_id: int, period: str, event_types: set[str]) -> None:
    """Close the reminders for one quarter only; other quarters stay open."""
    now = utc_now()
    keys = [f"{event}:{agreement_id}:{period}" for event in event_types]
    rows = db.scalars(select(Notification).where(
        Notification.agreement_id == agreement_id, Notification.event_type.in_(event_types),
        Notification.dedupe_key.in_(keys), Notification.resolved_at.is_(None),
    )).all()
    for row in rows:
        row.resolved_at = now
        if not row.is_read:
            row.is_read, row.read_at = True, now


def resolve_period_reminders(db: Session, agreement_id: int, period: str) -> None:
    _resolve_period(db, agreement_id, period, {"progress.due", "progress.overdue"})
