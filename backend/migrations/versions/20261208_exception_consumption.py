"""Link an approved relationship exception to one created agreement."""
from alembic import op
import sqlalchemy as sa
revision = "20261208_exception_consumption"
down_revision = "20261208_relationship_exceptions"
branch_labels = None
depends_on = None
def upgrade() -> None:
    with op.batch_alter_table("agreements") as batch:
        batch.add_column(sa.Column("relationship_exception_id", sa.Integer(), nullable=True))
        batch.create_foreign_key("fk_agreements_relationship_exception", "relationship_exceptions", ["relationship_exception_id"], ["id"])
        batch.create_unique_constraint("uq_agreements_relationship_exception", ["relationship_exception_id"])
def downgrade() -> None:
    with op.batch_alter_table("agreements") as batch:
        batch.drop_constraint("uq_agreements_relationship_exception", type_="unique")
        batch.drop_constraint("fk_agreements_relationship_exception", type_="foreignkey")
        batch.drop_column("relationship_exception_id")
