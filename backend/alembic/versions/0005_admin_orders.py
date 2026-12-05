"""Pedidos administrativos e seu histórico."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0005_admin_orders"
down_revision = "0004_merchandising"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "admin_orders",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("idempotency_key", sa.Uuid(), nullable=False, unique=True),
        sa.Column("fingerprint", sa.String(64), nullable=False),
        sa.Column("external_reference", sa.String(120), unique=True),
        sa.Column(
            "created_by",
            sa.Uuid(),
            sa.ForeignKey("admin_users.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("customer", sa.String(120), nullable=False),
        sa.Column("phone", sa.String(24)),
        sa.Column("address", sa.String(400)),
        sa.Column("fulfillment", sa.String(12), nullable=False),
        sa.Column("payment", sa.String(12), nullable=False),
        sa.Column("note", sa.String(600), nullable=False),
        sa.Column("status", sa.String(24), nullable=False),
        sa.Column("revision", sa.Integer(), nullable=False),
        sa.Column("items", postgresql.JSONB(), nullable=False),
        *(
            sa.Column(name, sa.BigInteger(), nullable=False)
            for name in (
                "subtotal_cents",
                "delivery_cents",
                "discount_cents",
                "total_cents",
            )
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column("completed_at", sa.DateTime(timezone=True)),
        sa.CheckConstraint(
            "status IN ('pending','confirmed','preparing','ready','out_for_delivery','completed','cancelled')",
            name="ck_order_status",
        ),
        sa.CheckConstraint(
            "fulfillment IN ('pickup','delivery') AND (fulfillment = 'delivery' OR (delivery_cents = 0 AND address IS NULL AND status <> 'out_for_delivery'))",
            name="ck_order_fulfillment",
        ),
        sa.CheckConstraint(
            "subtotal_cents >= 0 AND delivery_cents >= 0 AND discount_cents BETWEEN 0 AND subtotal_cents AND total_cents = subtotal_cents + delivery_cents - discount_cents",
            name="ck_order_amounts",
        ),
        sa.CheckConstraint(
            "revision > 0 AND (status = 'completed') = (completed_at IS NOT NULL)",
            name="ck_order_revision",
        ),
    )
    op.create_index("ix_admin_orders_created", "admin_orders", ["created_at", "id"])
    op.create_index(
        "ix_admin_orders_status_completed", "admin_orders", ["status", "completed_at"]
    )
    op.create_table(
        "admin_order_events",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "order_id",
            sa.Uuid(),
            sa.ForeignKey("admin_orders.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "actor_id",
            sa.Uuid(),
            sa.ForeignKey("admin_users.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("previous", sa.String(24)),
        sa.Column("status", sa.String(24), nullable=False),
        sa.Column("revision", sa.Integer(), nullable=False),
        sa.Column("reason", sa.String(400), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
    )
    op.create_index(
        "ix_admin_order_events_order_revision",
        "admin_order_events",
        ["order_id", "revision"],
        unique=True,
    )


def downgrade() -> None:
    if (
        op.get_bind()
        .execute(sa.text("SELECT EXISTS (SELECT 1 FROM admin_orders)"))
        .scalar()
    ):
        raise RuntimeError("O downgrade exige um catálogo de pedidos vazio.")
    op.drop_table("admin_order_events")
    op.drop_table("admin_orders")
