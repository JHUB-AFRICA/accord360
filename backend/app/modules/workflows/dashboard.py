from __future__ import annotations

from collections import Counter
from datetime import date, timedelta

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from ...access import apply_agreement_scope
from ...db.session import get_db
from ...deps import get_current_user
from ...models import Agreement, AuditLog, User
from ..partners.models import PartnerClearanceRequest, RelationshipException
from ..workflows.models import WorkflowEvent
from ..agreements.models import AGREEMENT_STATUSES

router = APIRouter(prefix="/dashboard", tags=["Dashboard"])

ROLE_WORKSPACES = {
    "researcher": {
        "role_label": "JKUAT Researcher",
        "eyebrow": "Researcher workspace",
        "title": "My collaboration agreements",
        "description": "Propose agreements, track their status and submit quarterly progress updates once executed.",
        "permission_summary": "You can see only agreements where you are the Researcher.",
        "capabilities": ["Propose agreements", "Track own agreements", "Submit progress updates"],
        "guidance": [
            "Fill the structured form to propose a new agreement.",
            "Track review/correction progress on your drafts.",
            "Submit quarterly progress updates once the agreement is fully executed.",
        ],
        "queue_title": "My agreements needing attention",
        "queue_description": "Only agreements where you are the Researcher are shown.",
        "primary_action": {"label": "New agreement request", "path": "/agreements/new"},
    },
    "linkages_admin": {
        "role_label": "Linkages Admin",
        "eyebrow": "Linkages intake and operations",
        "title": "Agreement intake control centre",
        "description": "Classify submissions, return incomplete work, prepare Director decisions and coordinate signing.",
        "permission_summary": "You can see all office agreements. Only the Director can send work to Legal.",
        "capabilities": ["Classify submissions", "Return corrections", "Submit to Director", "Coordinate signing", "Upload final signed scan"],
        "guidance": [
            "Classify each submitted agreement before escalating it.",
            "Send satisfactory work to the Director for the Legal decision.",
            "Move approved agreements into signing.",
            "Upload the final signed scan once execution is complete.",
        ],
        "queue_title": "Linkages Admin queue",
        "queue_description": "Agreements awaiting classification, correction handling, or signing work.",
        "primary_action": {"label": "View submissions", "path": "/agreements?status=linkages_admin_review"},
    },
    "director_linkages": {
        "role_label": "Director of Linkages",
        "eyebrow": "Linkages portfolio and decisions",
        "title": "Director of Linkages Workspace",
        "description": "Oversee the institutional portfolio and make the final Linkages decision before work reaches Legal.",
        "permission_summary": "You can see the full office portfolio and are the only role that can send an agreement to Legal.",
        "capabilities": ["Approve Legal hand-offs", "Return work to Admin", "Decide relationship exceptions", "Oversee the portfolio"],
        "guidance": [
            "Review Admin-classified agreements awaiting your decision.",
            "Return incomplete work to the Admin with clear instructions.",
            "Send only satisfactory agreements to Legal.",
        ],
        "queue_title": "Awaiting Director decision",
        "queue_description": "Classified agreements that need a Director decision before Legal review.",
        "primary_action": {"label": "View Director queue", "path": "/agreements?status=director_linkages_review"},
    },
    "legal": {
        "role_label": "Legal Office Reviewer",
        "eyebrow": "Legal workspace",
        "title": "Draft review and verification",
        "description": "Comment on drafts, request corrections and verify corrected versions.",
        "permission_summary": "You can see all agreements and act on Legal-owned status transitions. You never upload files.",
        "capabilities": ["Comment on drafts", "Request corrections", "Verify corrections", "Approve for signing"],
        "guidance": [
            "Review drafts pending legal review.",
            "Request corrections or approve for signing.",
            "Verify corrected drafts resubmitted by Linkages.",
        ],
        "queue_title": "Legal review queue",
        "queue_description": "Agreements currently pending Legal review or verification.",
        "primary_action": None,
    },
    "me": {
        "role_label": "M&E Officer",
        "eyebrow": "Implementation accountability",
        "title": "Monitoring and evaluation workspace",
        "description": "Monitor progress updates, expiry alerts, and update or archive expired agreements.",
        "permission_summary": "You can see all agreements' status/progress data and act on Expired-status agreements.",
        "capabilities": ["Monitor progress updates", "Track expiry alerts", "Renew or archive expired agreements"],
        "guidance": [
            "Review quarterly progress updates across all agreements.",
            "Watch for expiry alerts ahead of the end date.",
            "Update (renew) or archive agreements once they expire.",
        ],
        "queue_title": "Expired agreements requiring action",
        "queue_description": "Agreements in Expired status awaiting an Update or Archive decision.",
        "primary_action": None,
    },
    "dvc_rpe": {
        "role_label": "DVC RPE",
        "eyebrow": "Executive overview",
        "title": "Partnerships at a glance",
        "description": "A read-only view of the University's agreements: what is in force, what is moving, and what needs renewing.",
        "permission_summary": "You can see every agreement and its progress. This view is read-only.",
        "capabilities": ["View the portfolio", "Open any agreement read-only", "Export and print"],
        "guidance": [],
        "queue_title": "",
        "queue_description": "",
        "primary_action": None,
    },
}


def _load_scoped_agreements(db: Session, user: User) -> list[Agreement]:
    stmt = select(Agreement).options(
        selectinload(Agreement.partner),
        selectinload(Agreement.researcher),
        selectinload(Agreement.workflow_events),
    )
    return list(db.scalars(apply_agreement_scope(stmt, user)).all())


def _is_queue_item(agreement: Agreement, user: User) -> bool:
    role = user.role
    if role == "researcher":
        return agreement.researcher_id == user.id and agreement.status in {
            "returned_to_researcher",
            "expired",
        }
    if role == "linkages_admin":
        return agreement.status in {"linkages_admin_review", "approved_for_signing", "awaiting_signatures"}
    if role == "director_linkages":
        return agreement.status == "director_linkages_review"
    if role == "legal":
        return agreement.status == "legal_review"
    if role == "me":
        return agreement.status == "expired"
    return False


def _stage_entered_at(agreement: Agreement):
    """Return when the agreement entered its current stage.

    Workflow delay is deliberately based on the stage transition, rather than
    ``updated_at``: an edit, a Drive reconciliation, or a notification must
    never make a stalled agreement look fresh again. Legacy rows without a
    transition event retain their existing update time as a safe fallback.
    """
    matching = [event.created_at for event in agreement.workflow_events if event.to_stage == agreement.status]
    return max(matching, default=agreement.updated_at or agreement.created_at)


def _stage_age_days(agreement: Agreement, today: date) -> int:
    entered = _stage_entered_at(agreement)
    return max(0, (today - entered.date()).days) if entered else 0


def _relationship_guidance_queue(db: Session, user: User) -> list[dict]:
    """Small role-specific dashboard queue; detailed review stays on its page."""
    status = {"linkages_admin": "requested", "director_linkages": "director_review"}.get(user.role)
    if not status:
        return []
    rows = db.scalars(
        select(RelationshipException)
        .options(selectinload(RelationshipException.partner), selectinload(RelationshipException.requester))
        .where(RelationshipException.status == status)
        .order_by(RelationshipException.updated_at.asc())
    ).all()
    today = date.today()
    return [
        {
            "id": item.id,
            "partner": item.partner.name,
            "title": item.title,
            "department": item.department,
            "requester": item.requester.full_name,
            "status": item.status,
            "updated_at": item.updated_at.isoformat(),
            "waiting_days": max(0, (today - item.updated_at.date()).days),
        }
        for item in rows
    ]


def _clearance_queue(db: Session, user: User) -> list[dict]:
    """Partner and collaboration requests needing the current role's decision."""
    status = {"linkages_admin": "requested", "director_linkages": "director_review"}.get(user.role)
    if not status:
        return []
    rows = db.scalars(
        select(PartnerClearanceRequest)
        .options(selectinload(PartnerClearanceRequest.matched_partner), selectinload(PartnerClearanceRequest.requester))
        .where(PartnerClearanceRequest.status == status)
        .order_by(PartnerClearanceRequest.updated_at.asc())
    ).all()
    today = date.today()
    return [{
        "id": item.id,
        "partner": item.matched_partner.name if item.matched_partner else item.proposed_name,
        "title": item.title,
        "requester": item.requester.full_name,
        "status": item.status,
        "updated_at": item.updated_at.isoformat(),
        "waiting_days": max(0, (today - item.updated_at.date()).days),
    } for item in rows]


def _metrics_for_role(db: Session, user: User, agreements: list[Agreement], queue: list[Agreement]) -> list[dict]:
    role = user.role
    fully_executed = sum(1 for a in agreements if a.status == "fully_executed")
    expired = sum(1 for a in agreements if a.status == "expired")

    if role == "researcher":
        return [
            {"label": "My agreements", "value": len(agreements), "note": "Records where you are the Researcher", "icon": "agreements", "tone": "green", "statuses": []},
            {"label": "Needing my attention", "value": len(queue), "note": "Corrections or renewal-related items", "icon": "pending", "tone": "blue", "statuses": ["returned_to_researcher", "expired"]},
            {"label": "Fully executed", "value": fully_executed, "note": "Signed and in force", "icon": "complete", "tone": "green", "statuses": ["fully_executed"]},
            {"label": "Expired", "value": expired, "note": "Awaiting M&E action", "icon": "risk", "tone": "orange", "statuses": ["expired"]},
        ]
    if role == "linkages_admin":
        approved = sum(1 for a in agreements if a.status == "approved_for_signing")
        return [
            {"label": "Approved by Legal", "value": approved, "note": "Ready to start signing", "icon": "complete", "tone": "green", "statuses": ["approved_for_signing"]},
            {"label": "Admin queue", "value": len(queue), "note": "Records requiring Linkages Admin action", "icon": "pending", "tone": "blue", "statuses": ["linkages_admin_review", "approved_for_signing", "awaiting_signatures"]},
            {"label": "Portfolio", "value": len(agreements), "note": "All agreements", "icon": "agreements", "tone": "green", "statuses": []},
            {"label": "Fully executed", "value": fully_executed, "note": "Signed and in force", "icon": "complete", "tone": "green", "statuses": ["fully_executed"]},
            {"label": "Expired", "value": expired, "note": "Awaiting M&E renewal/archive", "icon": "risk", "tone": "orange", "statuses": ["expired"]},
        ]
    if role == "director_linkages":
        return [
            {"label": "Director decisions", "value": len(queue), "note": "Awaiting your Legal-routing decision", "icon": "pending", "tone": "blue", "statuses": ["director_linkages_review"]},
            {"label": "Portfolio", "value": len(agreements), "note": "All Linkages office agreements", "icon": "agreements", "tone": "green", "statuses": []},
            {"label": "Approved by Legal", "value": sum(1 for a in agreements if a.status == "approved_for_signing"), "note": "Ready for signing", "icon": "complete", "tone": "green", "statuses": ["approved_for_signing"]},
            {"label": "Fully executed", "value": fully_executed, "note": "Signed and in force", "icon": "complete", "tone": "green", "statuses": ["fully_executed"]},
        ]
    if role == "legal":
        return [
            {"label": "Legal queue", "value": len(queue), "note": "Drafts currently requiring Legal action", "icon": "legal", "tone": "blue", "statuses": ["legal_review"]},
            {"label": "Portfolio", "value": len(agreements), "note": "All agreements", "icon": "agreements", "tone": "green", "statuses": []},
            {"label": "Fully executed", "value": fully_executed, "note": "Signed and in force", "icon": "complete", "tone": "green", "statuses": ["fully_executed"]},
        ]
    if role == "me":
        return [
            {"label": "Expired, needs action", "value": len(queue), "note": "Update or archive", "icon": "pending", "tone": "orange", "statuses": ["expired"]},
            {"label": "Portfolio", "value": len(agreements), "note": "All agreements", "icon": "agreements", "tone": "green", "statuses": []},
            {"label": "Fully executed", "value": fully_executed, "note": "Signed and in force", "icon": "complete", "tone": "green", "statuses": ["fully_executed"]},
        ]
    if role == "dvc_rpe":
        pipeline = ["draft_generated", "linkages_admin_review", "director_linkages_review", "legal_review", "returned_to_researcher", "approved_for_signing", "awaiting_signatures"]
        today = date.today()
        ending = sum(1 for a in agreements if a.status == "fully_executed" and a.end_date and today <= a.end_date <= today + timedelta(days=180))
        signed_this_year = sum(1 for a in agreements if (_executed_on(a) or date.min).year == today.year)
        return [
            {"label": "In force", "value": fully_executed, "note": "Signed and active", "icon": "complete", "tone": "green", "statuses": ["fully_executed"]},
            {"label": "In the pipeline", "value": sum(1 for a in agreements if a.status in pipeline), "note": "Being drafted, reviewed or signed", "icon": "pending", "tone": "blue", "statuses": pipeline},
            {"label": f"Signed in {today.year}", "value": signed_this_year, "note": "Fully executed this year", "icon": "signing", "tone": "green", "statuses": []},
            {"label": "Ending within 6 months", "value": ending, "note": "Up for renewal", "icon": "risk", "tone": "orange", "statuses": ["fully_executed"]},
            {"label": "Expired", "value": expired, "note": "Awaiting renewal or archive", "icon": "risk", "tone": "orange", "statuses": ["expired"]},
        ]
    return [
        {"label": "Portfolio", "value": len(agreements), "note": "Visible agreements", "icon": "agreements", "tone": "green", "statuses": []},
    ]


def _executed_on(agreement: Agreement) -> date | None:
    """When the agreement was fully executed (latest signing, for renewals)."""
    dates = [event.created_at.date() for event in agreement.workflow_events if event.to_stage == "fully_executed"]
    return max(dates, default=None)


@router.get("/workspace")
def workspace(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    agreements = _load_scoped_agreements(db, user)
    queue = [a for a in agreements if _is_queue_item(a, user)]
    queue.sort(key=lambda a: a.updated_at)
    queue = queue[:25]
    # Which queued agreements were last moved by Legal returning them to
    # Linkages (vs. a fresh Researcher submission) — one lookup, not N.
    returned_ids: set[int] = set()
    review_ids = [a.id for a in queue if a.status == "linkages_admin_review"]
    if review_ids:
        latest = (
            select(WorkflowEvent.agreement_id, func.max(WorkflowEvent.id).label("last_id"))
            .where(WorkflowEvent.agreement_id.in_(review_ids))
            .group_by(WorkflowEvent.agreement_id)
            .subquery()
        )
        returned_ids = set(
            db.scalars(
                select(WorkflowEvent.agreement_id)
                .join(latest, WorkflowEvent.id == latest.c.last_id)
                .where(WorkflowEvent.action.in_(["return_to_linkages_admin", "return_to_linkages"]))
            ).all()
        )
    config = ROLE_WORKSPACES.get(user.role, ROLE_WORKSPACES["me"]).copy()
    config["role"] = user.role
    config["metrics"] = _metrics_for_role(db, user, agreements, queue)
    config["relationship_guidance_queue"] = _relationship_guidance_queue(db, user)
    config["clearance_queue"] = _clearance_queue(db, user)
    config["queue"] = [
        {
            "id": a.id,
            "title": a.title,
            "partner": a.partner.name,
            "status": a.status,
            "department": a.department,
            "renewal_round": a.renewal_round,
            "researcher": a.researcher.full_name if a.researcher else None,
            "updated_at": a.updated_at.isoformat() if a.updated_at else None,
            "stage_entered_at": _stage_entered_at(a).isoformat() if _stage_entered_at(a) else None,
            "stage_age_days": _stage_age_days(a, date.today()),
            "workflow_delayed": _stage_age_days(a, date.today()) >= 7,
            "returned_by_legal": a.id in returned_ids,
        }
        for a in queue
    ]
    return config


def _monthly_created(agreements: list[Agreement], months: int = 6) -> list[dict]:
    """Agreements created per month, oldest to newest, zero-filled so the
    trend line is always `months` points long even with no data yet."""
    today = date.today().replace(day=1)
    buckets: dict[str, int] = {}
    cursor = today
    for _ in range(months):
        buckets[cursor.strftime("%Y-%m")] = 0
        cursor = (cursor.replace(day=1) - timedelta(days=1)).replace(day=1)
    for agreement in agreements:
        key = agreement.created_at.strftime("%Y-%m")
        if key in buckets:
            buckets[key] += 1
    ordered_keys = sorted(buckets.keys())
    return [{"month": key, "count": buckets[key]} for key in ordered_keys]


def _portfolio_breakdown(agreements: list[Agreement]) -> dict:
    """Director-ready portfolio composition with counts that can be drilled
    into using the agreement register's category/instrument filters."""
    categories = sorted({a.partnership_category or "Unclassified" for a in agreements})
    instruments = sorted({a.agreement_instrument or "Unspecified" for a in agreements})
    matrix = []
    for category in categories:
        row = {"category": category, "total": 0}
        for instrument in instruments:
            value = sum(1 for a in agreements if (a.partnership_category or "Unclassified") == category and (a.agreement_instrument or "Unspecified") == instrument)
            row[instrument] = value
            row["total"] += value
        matrix.append(row)
    today = date.today()
    expiry_90 = today + timedelta(days=90)
    expiry_180 = today + timedelta(days=180)
    active = [item for item in agreements if item.status == "fully_executed"]
    pipeline_statuses = {"draft_generated", "linkages_admin_review", "director_linkages_review", "legal_review", "returned_to_researcher", "approved_for_signing", "awaiting_signatures"}
    pipeline = [item for item in agreements if item.status in pipeline_statuses]
    bottleneck_statuses = [
        ("linkages_admin_review", "With Linkages Admin"),
        ("director_linkages_review", "Awaiting Director decision"),
        ("legal_review", "With Legal"),
        ("awaiting_signatures", "Awaiting signatures"),
    ]
    bottlenecks = []
    for status, label in bottleneck_statuses:
        rows = [item for item in agreements if item.status == status]
        if not rows:
            continue
        ages = [_stage_age_days(item, today) for item in rows]
        bottlenecks.append({"status": status, "label": label, "count": len(rows), "delayed_count": sum(age >= 7 for age in ages), "oldest_days": max(ages, default=0)})
    strategic: dict[int, list[Agreement]] = {}
    for item in active:
        strategic.setdefault(item.partner_id, []).append(item)
    strategic_partners = []
    for partner_id, rows in strategic.items():
        if len(rows) < 2:
            continue
        partner = rows[0].partner
        strategic_partners.append({
            "partner_id": partner_id,
            "name": partner.name,
            "partner_type": partner.partner_type or "Unclassified",
            "country": partner.country or "Not classified",
            "region": partner.region or "Not classified",
            "active_count": len(rows),
            "instruments": sorted({item.agreement_instrument or "Unspecified" for item in rows}),
        })
    strategic_partners.sort(key=lambda item: (-item["active_count"], item["name"]))
    expiring_30 = [item for item in active if item.end_date and today <= item.end_date <= today + timedelta(days=30)]
    expiring_90 = [item for item in active if item.end_date and today + timedelta(days=31) <= item.end_date <= expiry_90]
    expiring_180 = [item for item in active if item.end_date and today + timedelta(days=91) <= item.end_date <= expiry_180]
    return {
        "instruments": instruments,
        "matrix": matrix,
        "by_partner_category": [{"name": category, "value": sum(1 for a in agreements if (a.partnership_category or "Unclassified") == category)} for category in categories],
        "by_agreement_instrument": [{"name": instrument, "value": sum(1 for a in agreements if (a.agreement_instrument or "Unspecified") == instrument)} for instrument in instruments],
        "lifecycle": {
            "total": len(agreements),
            "active": len(active),
            "pipeline": len(pipeline),
            "renewal_watch": len(expiring_30) + len(expiring_90) + len(expiring_180),
            "expiring_30": len(expiring_30),
            "expiring_31_90": len(expiring_90),
            "expiring_91_180": len(expiring_180),
            "expired": sum(1 for item in agreements if item.status == "expired"),
            "unclassified_partners": sum(1 for item in agreements if not item.partner.classification_complete),
        },
        "bottlenecks": bottlenecks,
        "strategic_partners": strategic_partners[:5],
    }


@router.get("/stats")
def stats(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    agreements = _load_scoped_agreements(db, user)
    status_counts = Counter(a.status for a in agreements)
    department_counts = Counter(a.department for a in agreements)
    recent = sorted(agreements, key=lambda a: a.updated_at, reverse=True)[:6]
    portfolio = _portfolio_breakdown(agreements)

    today = date.today()
    executed = sorted(((a, _executed_on(a)) for a in agreements if _executed_on(a)), key=lambda pair: pair[1], reverse=True)
    ending = sorted((a for a in agreements if a.status == "fully_executed" and a.end_date and today <= a.end_date <= today + timedelta(days=180)), key=lambda a: a.end_date)

    def brief(a: Agreement) -> dict:
        return {"id": a.id, "title": a.title, "partner": a.partner.name, "status": a.status, "department": a.department,
                "agreement_instrument": a.agreement_instrument, "end_date": a.end_date.isoformat() if a.end_date else None}

    return {
        "recently_executed": [{**brief(a), "executed_on": on.isoformat()} for a, on in executed[:6]],
        "ending_soon": [{**brief(a), "days_left": (a.end_date - today).days} for a in ending[:6]],
        "kpis": {
            "total_agreements": len(agreements),
            "fully_executed": status_counts.get("fully_executed", 0),
            "expired": status_counts.get("expired", 0),
            "archived": status_counts.get("archived", 0),
        },
        "by_status": [
            {"status": status, "name": status.replace("_", " ").capitalize(), "value": status_counts.get(status, 0)}
            for status in AGREEMENT_STATUSES
        ],
        "by_department": [{"name": key, "value": value} for key, value in department_counts.items()],
        "monthly_created": _monthly_created(agreements),
        "portfolio": portfolio,
        "recent_agreements": [
            {
                "id": a.id,
                "title": a.title,
                "partner": a.partner.name,
                "status": a.status,
                "updated_at": a.updated_at,
            }
            for a in recent
        ],
    }
