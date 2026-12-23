"""Categorise agreements with the partner types instead of a second list.

Labels with no exact match take the type on the partner's record; if that is
not on the list either (an NGO, for example), the agreement keeps its label.
"""

from alembic import op
import sqlalchemy as sa


revision = "20261219_category_partner_type"
down_revision = "20261219_committee_partner_types"
branch_labels = None
depends_on = None

TYPES = ("University", "National Government / GoK", "County Government", "Parastatal", "Industry / Private Sector")


def upgrade() -> None:
    agreements = sa.table("agreements", sa.column("partner_id", sa.Integer), sa.column("partnership_category", sa.String))
    partners = sa.table("partners", sa.column("id", sa.Integer), sa.column("partner_type", sa.String))
    category = agreements.c.partnership_category
    for old, new in (("University partnership", "University"), ("Industry partnership", "Industry / Private Sector")):
        op.execute(agreements.update().where(category == old).values(partnership_category=new))
    partner_type = sa.select(partners.c.partner_type).where(partners.c.id == agreements.c.partner_id).scalar_subquery()
    op.execute(agreements.update().where(
        category.in_(("Government / research institution", "NGO / development partner")), partner_type.in_(TYPES),
    ).values(partnership_category=partner_type))
    op.execute("UPDATE reference_data SET is_active = false WHERE category = 'partnership_category'")


def downgrade() -> None:
    op.execute("UPDATE reference_data SET is_active = true WHERE category = 'partnership_category'")
    op.execute("UPDATE agreements SET partnership_category = 'University partnership' WHERE partnership_category = 'University'")
    op.execute("UPDATE agreements SET partnership_category = 'Industry partnership' WHERE partnership_category = 'Industry / Private Sector'")
    op.execute("UPDATE agreements SET partnership_category = 'Government / research institution' WHERE partnership_category IN ('National Government / GoK', 'County Government', 'Parastatal')")
