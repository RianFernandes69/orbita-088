"""Classifica e arquiva pedidos de teste sem apagar referências."""

import sqlalchemy as sa
from alembic import op

revision = "0012_test_orders"
down_revision = "0011_privacy_redaction"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("admin_orders", sa.Column("is_test", sa.Boolean(), server_default=sa.false(), nullable=False))
    op.add_column("admin_orders", sa.Column("deleted_at", sa.DateTime(timezone=True)))
    op.create_check_constraint("ck_order_test_deletion", "admin_orders", "deleted_at IS NULL OR is_test")
    op.add_column("admin_order_events", sa.Column("action", sa.String(24)))
    op.add_column("admin_audit", sa.Column("order_id", sa.Uuid()))


def downgrade() -> None:
    if op.get_bind().execute(sa.text("SELECT EXISTS (SELECT 1 FROM admin_orders WHERE is_test)")).scalar():
        raise RuntimeError("A reversão descartaria a classificação e a auditoria de pedidos de teste.")
    op.drop_column("admin_audit", "order_id")
    op.drop_column("admin_order_events", "action")
    op.drop_constraint("ck_order_test_deletion", "admin_orders", type_="check")
    op.drop_column("admin_orders", "deleted_at")
    op.drop_column("admin_orders", "is_test")
