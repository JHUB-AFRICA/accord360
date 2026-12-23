"""Add clearance-first collaboration intake requests."""

from alembic import op
import sqlalchemy as sa

revision = "20261209_partner_clearance_requests"
down_revision = "20261209_agreement_term_months"
branch_labels = None
depends_on = None

def upgrade() -> None:
    op.create_table("partner_clearance_requests",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("matched_partner_id", sa.Integer(), sa.ForeignKey("partners.id")),
        sa.Column("requester_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("proposed_name", sa.String(240), nullable=False), sa.Column("proposed_country", sa.String(100)), sa.Column("proposed_type", sa.String(120)), sa.Column("proposed_website", sa.String(500)),
        sa.Column("contact_name", sa.String(160)), sa.Column("contact_role", sa.String(160)), sa.Column("contact_email", sa.String(200)), sa.Column("aliases", sa.Text()), sa.Column("identity_evidence", sa.Text()),
        sa.Column("title", sa.String(300), nullable=False), sa.Column("purpose", sa.Text(), nullable=False), sa.Column("proposed_instrument", sa.String(120)), sa.Column("status", sa.String(40), nullable=False, server_default="requested"),
        sa.Column("admin_comment", sa.Text()), sa.Column("director_comment", sa.Text()), sa.Column("reviewed_by_id", sa.Integer(), sa.ForeignKey("users.id")), sa.Column("created_agreement_id", sa.Integer(), sa.ForeignKey("agreements.id"), unique=True),
        sa.Column("created_at", sa.DateTime(), nullable=False), sa.Column("updated_at", sa.DateTime(), nullable=False))
    op.create_index("ix_partner_clearance_requests_status", "partner_clearance_requests", ["status"])
    op.create_index("ix_partner_clearance_requests_requester_id", "partner_clearance_requests", ["requester_id"])
    with op.batch_alter_table("agreements") as batch:
        batch.add_column(sa.Column("clearance_request_id", sa.Integer(), nullable=True))
        batch.create_foreign_key("fk_agreements_clearance_request", "partner_clearance_requests", ["clearance_request_id"], ["id"])
        batch.create_unique_constraint("uq_agreements_clearance_request", ["clearance_request_id"])

def downgrade() -> None:
    with op.batch_alter_table("agreements") as batch:
        batch.drop_constraint("uq_agreements_clearance_request", type_="unique")
        batch.drop_constraint("fk_agreements_clearance_request", type_="foreignkey")
        batch.drop_column("clearance_request_id")
    op.drop_table("partner_clearance_requests")
