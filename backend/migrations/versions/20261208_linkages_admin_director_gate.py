"""Split Linkages Admin and Director review, with intake classification.

Existing in-flight Linkages reviews deliberately restart at the Admin gate so
no record can bypass the new Director-to-Legal control.
"""

from datetime import datetime

from alembic import op
import sqlalchemy as sa


revision = "20261208_linkages_gate"
# The signed-agreement storage migration is the existing repository head.
down_revision = "98baa758a675"
branch_labels = None
depends_on = None


def _replace_status(old: str, new: str) -> None:
    for table, column in (("agreements", "status"), ("workflow_events", "from_stage"), ("workflow_events", "to_stage")):
        op.execute(sa.text(f"UPDATE {table} SET {column} = :new WHERE {column} = :old").bindparams(old=old, new=new))


def upgrade() -> None:
    with op.batch_alter_table("agreements") as batch:
        batch.add_column(sa.Column("agreement_instrument", sa.String(length=120), nullable=False, server_default="MoU"))
        batch.add_column(sa.Column("partnership_category", sa.String(length=120), nullable=True))
        batch.add_column(sa.Column("classification_note", sa.Text(), nullable=True))
        batch.add_column(sa.Column("classified_by_id", sa.Integer(), nullable=True))
        batch.add_column(sa.Column("classified_at", sa.DateTime(), nullable=True))
        batch.create_foreign_key("fk_agreements_classified_by", "users", ["classified_by_id"], ["id"])
        batch.create_index("ix_agreements_partnership_category", ["partnership_category"])
        batch.create_index("ix_agreements_agreement_instrument", ["agreement_instrument"])

    # Every existing Linkages user becomes an operational Admin. Directors are
    # provisioned explicitly by an authorised office user after deployment.
    op.execute("UPDATE users SET role = 'linkages_admin' WHERE role = 'linkages'")
    _replace_status("linkages_review", "linkages_admin_review")
    reference_data = sa.table(
        "reference_data",
        sa.column("category", sa.String), sa.column("code", sa.String), sa.column("label", sa.String),
        sa.column("value", sa.Text), sa.column("is_active", sa.Boolean), sa.column("sort_order", sa.Integer),
        sa.column("created_at", sa.DateTime), sa.column("updated_at", sa.DateTime),
    )
    now = datetime.utcnow()
    op.bulk_insert(reference_data, [
        {"category": "partnership_category", "code": "university", "label": "University partnership", "value": "University partnership", "is_active": True, "sort_order": 1, "created_at": now, "updated_at": now},
        {"category": "partnership_category", "code": "industry", "label": "Industry partnership", "value": "Industry partnership", "is_active": True, "sort_order": 2, "created_at": now, "updated_at": now},
        {"category": "partnership_category", "code": "government_research", "label": "Government / research institution", "value": "Government / research institution", "is_active": True, "sort_order": 3, "created_at": now, "updated_at": now},
        {"category": "partnership_category", "code": "ngo_development", "label": "NGO / development partner", "value": "NGO / development partner", "is_active": True, "sort_order": 4, "created_at": now, "updated_at": now},
        {"category": "partnership_category", "code": "other", "label": "Other", "value": "Other", "is_active": True, "sort_order": 5, "created_at": now, "updated_at": now},
    ])


def downgrade() -> None:
    _replace_status("linkages_admin_review", "linkages_review")
    op.execute("UPDATE users SET role = 'linkages' WHERE role = 'linkages_admin'")
    with op.batch_alter_table("agreements") as batch:
        batch.drop_index("ix_agreements_agreement_instrument")
        batch.drop_column("agreement_instrument")
        batch.drop_index("ix_agreements_partnership_category")
        batch.drop_constraint("fk_agreements_classified_by", type_="foreignkey")
        batch.drop_column("classified_at")
        batch.drop_column("classified_by_id")
        batch.drop_column("classification_note")
        batch.drop_column("partnership_category")
