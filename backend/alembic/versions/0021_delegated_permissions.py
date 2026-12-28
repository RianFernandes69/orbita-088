"""Allow owners to delegate selected catalogue capabilities to employees."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0021_delegated_permissions"
down_revision = "0020_public_order_origin"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        "admin_users",
        sa.Column("delegated_permissions", postgresql.JSONB(), nullable=False, server_default="[]"),
    )
    op.create_check_constraint(
        "ck_admin_delegated_permissions",
        "admin_users",
        "jsonb_typeof(delegated_permissions) = 'array' AND "
        "delegated_permissions <@ '[\"catalog:prices\",\"catalog:promotions\","
        "\"catalog:availability\",\"catalog:publish\"]'::jsonb AND "
        "(role = 'EMPLOYEE' OR delegated_permissions = '[]'::jsonb)",
    )


def downgrade():
    op.drop_constraint("ck_admin_delegated_permissions", "admin_users", type_="check")
    op.drop_column("admin_users", "delegated_permissions")
