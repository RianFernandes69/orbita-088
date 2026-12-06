"""Convites, avaliações verificadas e vínculo com auditoria."""

import sqlalchemy as sa
from alembic import op

revision = "0008_reviews"
down_revision = "0007_order_number"
branch_labels = None
depends_on = None


def order_key():
    return sa.Column(
        "order_id",
        sa.Uuid(),
        sa.ForeignKey("admin_orders.id", ondelete="RESTRICT"),
        primary_key=True,
    )


def upgrade() -> None:
    op.create_table(
        "order_review_invitations",
        order_key(),
        sa.Column("digest", sa.String(64), unique=True, nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_table(
        "order_reviews",
        order_key(),
        sa.Column("rating", sa.Integer(), nullable=False),
        sa.Column("name", sa.String(60), nullable=False),
        sa.Column("comment", sa.String(1000), nullable=False),
        sa.Column("reply", sa.String(1000), nullable=False),
        sa.Column("status", sa.String(12), nullable=False),
        sa.Column("revision", sa.Integer(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.CheckConstraint("rating BETWEEN 1 AND 5", name="ck_review_rating"),
        sa.CheckConstraint(
            "status IN ('pending','published','rejected','hidden')",
            name="ck_review_status",
        ),
    )
    op.create_index(
        "ix_review_status_created", "order_reviews", ["status", "created_at"]
    )
    op.create_index("ix_review_created", "order_reviews", ["created_at"])
    op.add_column("admin_audit", sa.Column("review_order_id", sa.Uuid()))


def downgrade() -> None:
    if (
        op.get_bind()
        .execute(
            sa.text(
                "SELECT EXISTS (SELECT 1 FROM order_reviews UNION ALL SELECT 1 FROM order_review_invitations)"
            )
        )
        .scalar()
    ):
        raise RuntimeError(
            "Preserve as avaliações e os convites antes de reverter a migração."
        )
    op.drop_column("admin_audit", "review_order_id")
    op.drop_table("order_reviews")
    op.drop_table("order_review_invitations")
