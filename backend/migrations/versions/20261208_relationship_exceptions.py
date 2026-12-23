"""Create a durable audit trail for blocked repeat-partnership requests."""

from alembic import op
import sqlalchemy as sa

revision = "20261208_relationship_exceptions"
down_revision = "20261208_partner_geography"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "relationship_exceptions",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("partner_id", sa.Integer(), sa.ForeignKey("partners.id"), nullable=False),
        sa.Column("requester_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("title", sa.String(300), nullable=False),
        sa.Column("agreement_instrument", sa.String(120), nullable=False),
        sa.Column("department", sa.String(180), nullable=False),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column("status", sa.String(40), nullable=False, server_default="requested"),
        sa.Column("admin_comment", sa.Text()), sa.Column("director_comment", sa.Text()),
        sa.Column("reviewed_by_id", sa.Integer(), sa.ForeignKey("users.id")),
        sa.Column("created_agreement_id", sa.Integer(), sa.ForeignKey("agreements.id"), unique=True),
        sa.Column("created_at", sa.DateTime(), nullable=False), sa.Column("updated_at", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_relationship_exceptions_partner_id", "relationship_exceptions", ["partner_id"])
    op.create_index("ix_relationship_exceptions_requester_id", "relationship_exceptions", ["requester_id"])
    op.create_index("ix_relationship_exceptions_status", "relationship_exceptions", ["status"])


def downgrade() -> None:
    op.drop_table("relationship_exceptions")
