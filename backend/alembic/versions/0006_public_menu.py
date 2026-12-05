"""Snapshots para publicação controlada do catálogo."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0006_public_menu"
down_revision = "0005_admin_orders"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "catalog_menu_releases",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "actor_id",
            sa.Uuid(),
            sa.ForeignKey("admin_users.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("active", sa.Boolean(), nullable=False),
        sa.Column("digest", sa.String(64), nullable=False),
        sa.Column("catalog", postgresql.JSONB(), nullable=False),
        sa.Column("assets", postgresql.JSONB(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
    )
    op.create_index(
        "uq_catalog_menu_active",
        "catalog_menu_releases",
        ["active"],
        unique=True,
        postgresql_where=sa.text("active"),
    )


def downgrade() -> None:
    if (
        op.get_bind()
        .execute(sa.text("SELECT EXISTS (SELECT 1 FROM catalog_menu_releases)"))
        .scalar()
    ):
        raise RuntimeError(
            "Preserve o histórico de publicação antes de reverter a migração."
        )
    op.drop_table("catalog_menu_releases")
