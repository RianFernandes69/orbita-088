"""Allow a public order and its creation event to have no staff actor."""

from alembic import op
import sqlalchemy as sa

revision = "0016_public_order_origin"
down_revision = "0015_fk_indexes_search_path"
branch_labels = None
depends_on = None


def upgrade():
    op.alter_column("admin_orders", "created_by", nullable=True)
    op.alter_column("admin_order_events", "actor_id", nullable=True)


def downgrade():
    connection = op.get_bind()
    has_public_orders = connection.scalar(
        sa.text("SELECT EXISTS (SELECT 1 FROM admin_orders WHERE created_by IS NULL)")
    )
    if has_public_orders:
        raise RuntimeError("A migração não pode ser revertida enquanto houver pedidos do cardápio.")
    op.alter_column("admin_order_events", "actor_id", nullable=False)
    op.alter_column("admin_orders", "created_by", nullable=False)
