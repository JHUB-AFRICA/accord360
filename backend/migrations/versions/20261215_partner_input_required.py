"""Record when a returned agreement needs the external partner's input."""

from alembic import op
import sqlalchemy as sa


revision = "20261215_partner_input"
down_revision = "20261211_clearance_history"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("agreements") as batch:
        batch.add_column(sa.Column("partner_input_required", sa.Boolean(), nullable=False, server_default=sa.false()))


def downgrade() -> None:
    with op.batch_alter_table("agreements") as batch:
        batch.drop_column("partner_input_required")
