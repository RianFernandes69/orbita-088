"""Allow moderated reviews without a purchase and store half-star ratings."""

from alembic import op
import sqlalchemy as sa

revision = "0013_open_reviews"
down_revision = "0012_test_orders"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("admin_audit", sa.Column("review_id", sa.Uuid(), nullable=True))
    op.add_column("order_reviews", sa.Column("id", sa.Uuid(), nullable=True))
    op.execute("UPDATE order_reviews SET id = order_id")
    op.alter_column("order_reviews", "id", nullable=False, server_default=sa.text("gen_random_uuid()"))
    op.drop_constraint("order_reviews_pkey", "order_reviews", type_="primary")
    op.create_primary_key("order_reviews_pkey", "order_reviews", ["id"])
    op.create_unique_constraint("uq_order_reviews_order_id", "order_reviews", ["order_id"])
    op.alter_column("order_reviews", "order_id", nullable=True)
    op.drop_constraint("ck_review_rating", "order_reviews", type_="check")
    op.alter_column("order_reviews", "rating", type_=sa.Numeric(2, 1), existing_type=sa.Integer())
    op.create_check_constraint(
        "ck_review_rating", "order_reviews", "rating BETWEEN 0.5 AND 5 AND mod(rating, 0.5) = 0"
    )


def downgrade():
    bind = op.get_bind()
    if bind.scalar(sa.text(
        "SELECT EXISTS (SELECT 1 FROM order_reviews WHERE order_id IS NULL OR rating <> trunc(rating))"
    )):
        raise RuntimeError("O downgrade descartaria avaliações abertas ou notas de meia estrela.")
    op.drop_constraint("ck_review_rating", "order_reviews", type_="check")
    op.alter_column("order_reviews", "rating", type_=sa.Integer(), existing_type=sa.Numeric(2, 1))
    op.create_check_constraint("ck_review_rating", "order_reviews", "rating BETWEEN 1 AND 5")
    op.alter_column("order_reviews", "order_id", nullable=False)
    op.drop_constraint("uq_order_reviews_order_id", "order_reviews", type_="unique")
    op.drop_constraint("order_reviews_pkey", "order_reviews", type_="primary")
    op.create_primary_key("order_reviews_pkey", "order_reviews", ["order_id"])
    op.drop_column("order_reviews", "id")
    op.drop_column("admin_audit", "review_id")
