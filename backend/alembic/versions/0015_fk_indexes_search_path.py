"""Restrict trigger name resolution and index referencing foreign keys."""

from alembic import op

revision = "0015_fk_indexes_search_path"
down_revision = "0014_review_status_changed"
branch_labels = None
depends_on = None

INDEXES = (
    ("admin_audit", "actor_id"),
    ("admin_audit", "resource_id"),
    ("admin_order_events", "actor_id"),
    ("admin_orders", "created_by"),
    ("catalog_menu_releases", "actor_id"),
)


def upgrade():
    op.execute("ALTER FUNCTION protect_admin_order_number() SET search_path = pg_catalog, pg_temp")
    for table, column in INDEXES:
        op.create_index(f"ix_{table}_{column}", table, [column])


def downgrade():
    for table, column in reversed(INDEXES):
        op.drop_index(f"ix_{table}_{column}", table_name=table)
    op.execute("ALTER FUNCTION protect_admin_order_number() RESET search_path")
