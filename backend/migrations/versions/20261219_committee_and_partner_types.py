"""Agreement committee members, and the revised list of partner types with an
industry domain for private-sector partners.

Partners recorded under a retired type keep it until Linkages reclassifies them.
"""

from datetime import datetime

from alembic import op
import sqlalchemy as sa


revision = "20261219_committee_partner_types"
down_revision = "20261217_renewal_state"
branch_labels = None
depends_on = None

RETIRED = ("Research Institution", "NGO / Development Partner", "International Organisation")
ORDER = ("Unclassified", "University", "National Government / GoK", "County Government", "Parastatal", "Industry / Private Sector", "Other")
DOMAINS = (
    ("ict", "ICT"), ("construction", "Construction"), ("manufacturing", "Manufacturing"),
    ("agriculture", "Agriculture and agribusiness"), ("health", "Health and pharmaceuticals"),
    ("energy", "Energy"), ("finance", "Finance and insurance"), ("transport", "Transport and logistics"),
    ("water", "Water and environment"), ("mining", "Mining"), ("tourism", "Tourism and hospitality"),
    ("media", "Media and creative industries"),
)

reference_data = sa.table(
    "reference_data",
    sa.column("category", sa.String), sa.column("code", sa.String), sa.column("label", sa.String),
    sa.column("value", sa.Text), sa.column("is_active", sa.Boolean), sa.column("sort_order", sa.Integer),
    sa.column("created_at", sa.DateTime), sa.column("updated_at", sa.DateTime),
)


def upgrade() -> None:
    op.create_table(
        "agreement_committee_members",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("agreement_id", sa.Integer(), sa.ForeignKey("agreements.id"), nullable=False),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("email", sa.String(length=200), nullable=False),
        sa.Column("added_by_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_agreement_committee_members_agreement_id", "agreement_committee_members", ["agreement_id"])
    with op.batch_alter_table("partners") as batch:
        batch.add_column(sa.Column("industry_domain", sa.String(length=120), nullable=True))
        batch.create_index("ix_partners_industry_domain", ["industry_domain"])
    with op.batch_alter_table("partner_clearance_requests") as batch:
        batch.add_column(sa.Column("proposed_industry_domain", sa.String(length=120), nullable=True))

    types = reference_data.c.category == "partner_type"
    op.execute(reference_data.update().where(types, reference_data.c.label.in_(RETIRED)).values(is_active=False))
    # The app seeds the same rows at startup; clear them so this also works on
    # a database the new code has already started against.
    op.execute(reference_data.delete().where(reference_data.c.category == "industry_domain"))
    op.execute(reference_data.delete().where(types, sa.or_(reference_data.c.code == "partner_type_10", reference_data.c.label == "Parastatal")))
    now = datetime.utcnow()
    op.bulk_insert(reference_data, [
        {"category": category, "code": code, "label": label, "value": label, "is_active": True, "sort_order": index, "created_at": now, "updated_at": now}
        for category, code, label, index in [
            ("partner_type", "partner_type_10", "Parastatal", 5),
            *[("industry_domain", code, label, index) for index, (code, label) in enumerate(DOMAINS, start=1)],
        ]
    ])
    for index, label in enumerate(ORDER, start=1):
        op.execute(reference_data.update().where(types, reference_data.c.label == label).values(sort_order=index))


def downgrade() -> None:
    op.execute("UPDATE partners SET partner_type = 'Unclassified' WHERE partner_type = 'Parastatal'")
    op.execute(reference_data.delete().where(reference_data.c.category == "industry_domain"))
    op.execute(reference_data.delete().where(reference_data.c.category == "partner_type", reference_data.c.code == "partner_type_10"))
    op.execute(reference_data.update().where(reference_data.c.category == "partner_type", reference_data.c.label.in_(RETIRED)).values(is_active=True))
    with op.batch_alter_table("partner_clearance_requests") as batch:
        batch.drop_column("proposed_industry_domain")
    with op.batch_alter_table("partners") as batch:
        batch.drop_index("ix_partners_industry_domain")
        batch.drop_column("industry_domain")
    op.drop_index("ix_agreement_committee_members_agreement_id", table_name="agreement_committee_members")
    op.drop_table("agreement_committee_members")
