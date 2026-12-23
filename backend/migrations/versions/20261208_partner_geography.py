"""Add controlled partner geography and classification fields.

Existing partners remain valid. Known legacy classifications are normalised;
anything else is retained for Linkages' data-quality review.
"""

from datetime import datetime

from alembic import op
import sqlalchemy as sa


revision = "20261208_partner_geography"
down_revision = "20261208_linkages_gate"
branch_labels = None
depends_on = None


PARTNER_TYPES = (
    "Unclassified", "University", "National Government / GoK", "County Government",
    "Research Institution", "Industry / Private Sector", "NGO / Development Partner",
    "International Organisation", "Other",
)

COUNTRIES = (
    ("KE", "Kenya", "Africa", "East Africa"), ("UG", "Uganda", "Africa", "East Africa"),
    ("TZ", "Tanzania", "Africa", "East Africa"), ("RW", "Rwanda", "Africa", "East Africa"),
    ("ET", "Ethiopia", "Africa", "East Africa"), ("ZA", "South Africa", "Africa", "Southern Africa"),
    ("NG", "Nigeria", "Africa", "West Africa"), ("EG", "Egypt", "Africa", "North Africa"),
    ("DE", "Germany", "Europe", "Western Europe"), ("GB", "United Kingdom", "Europe", "Northern Europe"),
    ("FR", "France", "Europe", "Western Europe"), ("US", "United States", "North America", "Northern America"),
    ("CA", "Canada", "North America", "Northern America"), ("JP", "Japan", "Asia", "East Asia"),
    ("CN", "China", "Asia", "East Asia"), ("IN", "India", "Asia", "South Asia"),
    ("KR", "South Korea", "Asia", "East Asia"), ("SG", "Singapore", "Asia", "South-Eastern Asia"),
    ("AE", "United Arab Emirates", "Asia", "Western Asia"), ("AU", "Australia", "Oceania", "Australia and New Zealand"),
)


def upgrade() -> None:
    with op.batch_alter_table("partners") as batch:
        batch.add_column(sa.Column("country_code", sa.String(length=2), nullable=True))
        batch.add_column(sa.Column("region", sa.String(length=80), nullable=True))
        batch.add_column(sa.Column("sub_region", sa.String(length=100), nullable=True))
        batch.create_index("ix_partners_country_code", ["country_code"])
        batch.create_index("ix_partners_region", ["region"])

    op.execute("UPDATE partners SET partner_type = 'Unclassified' WHERE partner_type = 'Institution'")
    op.execute("UPDATE partners SET partner_type = 'Research Institution' WHERE partner_type = 'Government Research Institution'")
    op.execute("UPDATE partners SET partner_type = 'Industry / Private Sector' WHERE partner_type = 'Private Sector'")
    op.execute("UPDATE partners SET partner_type = 'NGO / Development Partner' WHERE partner_type = 'NGO'")
    for code, country, region, sub_region in COUNTRIES:
        op.execute(
            sa.text("UPDATE partners SET country_code = :code, region = :region, sub_region = :sub_region WHERE country = :country")
            .bindparams(code=code, country=country, region=region, sub_region=sub_region)
        )

    reference_data = sa.table(
        "reference_data",
        sa.column("category", sa.String), sa.column("code", sa.String), sa.column("label", sa.String),
        sa.column("value", sa.Text), sa.column("is_active", sa.Boolean), sa.column("sort_order", sa.Integer),
        sa.column("created_at", sa.DateTime), sa.column("updated_at", sa.DateTime),
    )
    now = datetime.utcnow()
    rows = [
        {"category": "partner_type", "code": f"partner_type_{index}", "label": label, "value": label, "is_active": True, "sort_order": index, "created_at": now, "updated_at": now}
        for index, label in enumerate(PARTNER_TYPES, start=1)
    ]
    rows.extend(
        {"category": "partner_country", "code": code, "label": country, "value": f"{region}|{sub_region}", "is_active": True, "sort_order": index, "created_at": now, "updated_at": now}
        for index, (code, country, region, sub_region) in enumerate(COUNTRIES, start=1)
    )
    op.bulk_insert(reference_data, rows)


def downgrade() -> None:
    op.execute("DELETE FROM reference_data WHERE category IN ('partner_type', 'partner_country')")
    with op.batch_alter_table("partners") as batch:
        batch.drop_index("ix_partners_region")
        batch.drop_index("ix_partners_country_code")
        batch.drop_column("sub_region")
        batch.drop_column("region")
        batch.drop_column("country_code")
