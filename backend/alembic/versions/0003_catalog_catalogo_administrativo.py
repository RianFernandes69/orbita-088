"""catalogo_administrativo

Revision ID: 0003_catalog
Revises: 0002_access
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0003_catalog"
down_revision: str | Sequence[str] | None = "0002_access"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "catalog_categories",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.Column("active", sa.Boolean(), nullable=False),
        sa.Column("groups", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("revision", sa.Integer(), nullable=False),
        sa.CheckConstraint(
            "position >= 0 AND revision > 0", name="ck_catalog_category_order_revision"
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("name"),
    )
    op.create_table(
        "catalog_products",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("category_id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("description", sa.String(length=1500), nullable=False),
        sa.Column("image", sa.String(length=220), nullable=True),
        sa.Column("price_cents", sa.Integer(), nullable=False),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.Column("active", sa.Boolean(), nullable=False),
        sa.Column("groups", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("source_id", sa.Integer(), nullable=True),
        sa.Column("revision", sa.Integer(), nullable=False),
        sa.CheckConstraint(
            "position >= 0 AND revision > 0", name="ck_catalog_product_order_revision"
        ),
        sa.CheckConstraint(
            "price_cents BETWEEN 0 AND 9999999", name="ck_catalog_product_price"
        ),
        sa.ForeignKeyConstraint(
            ["category_id"], ["catalog_categories.id"], ondelete="RESTRICT"
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("source_id"),
    )
    op.create_index(
        op.f("ix_catalog_products_category_id"),
        "catalog_products",
        ["category_id"],
        unique=False,
    )
    op.add_column(
        "admin_audit", sa.Column("catalog_resource_id", sa.Uuid(), nullable=True)
    )


def downgrade() -> None:
    op.execute("""
        DO $$
        BEGIN
            LOCK TABLE catalog_categories, catalog_products, admin_audit IN ACCESS EXCLUSIVE MODE;
            IF EXISTS (SELECT 1 FROM catalog_categories)
                OR EXISTS (SELECT 1 FROM catalog_products)
                OR EXISTS (SELECT 1 FROM admin_audit WHERE catalog_resource_id IS NOT NULL)
            THEN
                RAISE EXCEPTION 'O catálogo contém dados. Preserve-os antes de reverter a migration.';
            END IF;
        END $$;
    """)
    op.drop_column("admin_audit", "catalog_resource_id")
    op.drop_index(
        op.f("ix_catalog_products_category_id"), table_name="catalog_products"
    )
    op.drop_table("catalog_products")
    op.drop_table("catalog_categories")
