"""Protege os números públicos de pedidos já emitidos."""

from alembic import op

revision = "0009_order_number_immutable"
down_revision = "0008_reviews"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        CREATE FUNCTION protect_admin_order_number() RETURNS trigger
        LANGUAGE plpgsql AS $$
        BEGIN
            RAISE EXCEPTION 'O número público do pedido é imutável.'
                USING ERRCODE = 'check_violation';
        END;
        $$
        """
    )
    op.execute(
        """
        CREATE TRIGGER admin_order_number_immutable
        AFTER UPDATE ON admin_orders
        FOR EACH ROW WHEN (OLD.number IS DISTINCT FROM NEW.number)
        EXECUTE FUNCTION protect_admin_order_number()
        """
    )


def downgrade() -> None:
    op.execute("DROP TRIGGER admin_order_number_immutable ON admin_orders")
    op.execute("DROP FUNCTION protect_admin_order_number()")
