"""store signed agreements in drive

Revision ID: 98baa758a675
Revises: 20261126_progress_workspaces
Create Date: 2026-12-02 11:36:45.063694
"""
from alembic import op
import sqlalchemy as sa

revision = "98baa758a675"
down_revision = "20261126_progress_workspaces"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Existing signed documents were stored in the S3-compatible store.
    # The server default permits the non-null column to be added safely to
    # databases that already have agreement-version rows.
    op.add_column(
        "agreement_versions",
        sa.Column("storage_provider", sa.String(length=30), nullable=False, server_default="object_storage"),
    )
    op.add_column("agreements", sa.Column("signed_documents_folder_id", sa.String(length=120), nullable=True))


def downgrade() -> None:
    op.drop_column("agreements", "signed_documents_folder_id")
    op.drop_column("agreement_versions", "storage_provider")
