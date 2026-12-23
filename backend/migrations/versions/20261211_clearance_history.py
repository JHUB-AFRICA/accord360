"""Add immutable history for partner clearance decisions."""

from alembic import op
import sqlalchemy as sa


revision = "20261211_clearance_history"
down_revision = "20261209_agreement_drafting_contact"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "partner_clearance_events",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("clearance_request_id", sa.Integer(), sa.ForeignKey("partner_clearance_requests.id"), nullable=False),
        sa.Column("action", sa.String(80), nullable=False),
        sa.Column("from_status", sa.String(40)),
        sa.Column("to_status", sa.String(40), nullable=False),
        sa.Column("comment", sa.Text()),
        sa.Column("actor_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_partner_clearance_events_request", "partner_clearance_events", ["clearance_request_id"])


def downgrade() -> None:
    op.drop_index("ix_partner_clearance_events_request", table_name="partner_clearance_events")
    op.drop_table("partner_clearance_events")
