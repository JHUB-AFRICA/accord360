"""Renewals: the decision for the current term, the renewal count, and a
record of each signed term."""

from alembic import op
import sqlalchemy as sa


revision = "20261217_renewal_state"
down_revision = "20261215_partner_input"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("agreements") as batch:
        batch.add_column(sa.Column("renewal_state", sa.String(length=40), nullable=True))
        batch.add_column(sa.Column("renewal_round", sa.Integer(), nullable=False, server_default="0"))
    with op.batch_alter_table("agreement_versions") as batch:
        batch.add_column(sa.Column("term_number", sa.Integer(), nullable=False, server_default="1"))
    op.create_table(
        "agreement_terms",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("agreement_id", sa.Integer(), sa.ForeignKey("agreements.id"), nullable=False),
        sa.Column("number", sa.Integer(), nullable=False),
        sa.Column("start_date", sa.Date(), nullable=False),
        sa.Column("end_date", sa.Date(), nullable=False),
        sa.Column("doc_id", sa.String(length=200), nullable=True),
        sa.Column("signed_version_id", sa.Integer(), sa.ForeignKey("agreement_versions.id"), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.UniqueConstraint("agreement_id", "number", name="uq_agreement_term_number"),
    )
    op.create_index("ix_agreement_terms_agreement_id", "agreement_terms", ["agreement_id"])


def downgrade() -> None:
    op.drop_index("ix_agreement_terms_agreement_id", table_name="agreement_terms")
    op.drop_table("agreement_terms")
    with op.batch_alter_table("agreement_versions") as batch:
        batch.drop_column("term_number")
    with op.batch_alter_table("agreements") as batch:
        batch.drop_column("renewal_round")
        batch.drop_column("renewal_state")
