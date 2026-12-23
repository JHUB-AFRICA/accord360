"""Track the background Google Doc setup on each agreement.

Existing agreements already have their Doc (or never will), so they start as
"ready"; only new agreements and renewals go through pending -> ready.
"""

from alembic import op
import sqlalchemy as sa


revision = "20261223_drive_setup_status"
down_revision = "20261219_category_partner_type"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("agreements") as batch:
        batch.add_column(sa.Column("drive_status", sa.String(length=20), nullable=False, server_default="ready"))
        batch.add_column(sa.Column("drive_error", sa.String(length=300), nullable=True))
        batch.add_column(sa.Column("drive_source_doc_id", sa.String(length=120), nullable=True))
        batch.add_column(sa.Column("drive_attempts", sa.Integer(), nullable=False, server_default="0"))
        batch.add_column(sa.Column("drive_claimed_at", sa.DateTime(), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("agreements") as batch:
        batch.drop_column("drive_claimed_at")
        batch.drop_column("drive_attempts")
        batch.drop_column("drive_source_doc_id")
        batch.drop_column("drive_error")
        batch.drop_column("drive_status")
