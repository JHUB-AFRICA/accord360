"""Store the requested agreement duration independently of activation dates."""

from alembic import op
import sqlalchemy as sa


revision = "20261209_agreement_term_months"
down_revision = "20261208_exception_consumption"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("agreements") as batch:
        batch.add_column(sa.Column("term_months", sa.Integer(), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("agreements") as batch:
        batch.drop_column("term_months")
