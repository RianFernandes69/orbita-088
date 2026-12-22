"""Retain employee references after account deletion."""
from alembic import op
import sqlalchemy as sa

revision = "0017_employee_deletion"
down_revision = "0016_employee_invitations"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("admin_users", sa.Column("deleted_at", sa.DateTime(timezone=True)))


def downgrade():
    op.drop_column("admin_users", "deleted_at")
