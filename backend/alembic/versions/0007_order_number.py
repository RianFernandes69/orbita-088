"""Numeração pública dos pedidos."""

import sqlalchemy as sa
from alembic import op

revision = "0007_order_number"
down_revision = "0006_public_menu"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "admin_orders",
        sa.Column("number", sa.BigInteger(), sa.Identity(always=True), nullable=False),
    )
    op.create_unique_constraint("uq_admin_orders_number", "admin_orders", ["number"])


def downgrade() -> None:
    if (
        op.get_bind()
        .execute(sa.text("SELECT EXISTS (SELECT 1 FROM admin_orders)"))
        .scalar()
    ):
        raise RuntimeError("Preserve os códigos emitidos antes de reverter a migração.")
    op.drop_column("admin_orders", "number")
