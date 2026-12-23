"""Store agreement-specific drafting contact details."""

from alembic import op
import sqlalchemy as sa

revision = "20261209_agreement_drafting_contact"
down_revision = "20261209_partner_clearance_requests"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("agreements") as batch:
        batch.add_column(sa.Column("drafting_contact_name", sa.String(160), nullable=True))
        batch.add_column(sa.Column("drafting_contact_email", sa.String(200), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("agreements") as batch:
        batch.drop_column("drafting_contact_email")
        batch.drop_column("drafting_contact_name")
