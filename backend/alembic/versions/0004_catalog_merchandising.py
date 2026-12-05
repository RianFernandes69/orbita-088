"""Ofertas, vínculos do catálogo e biblioteca de imagens."""

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "0004_merchandising"
down_revision = "0003_catalog"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "catalog_images",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("digest", sa.String(64), nullable=False, unique=True),
        sa.Column("width", sa.Integer(), nullable=False),
        sa.Column("height", sa.Integer(), nullable=False),
        sa.Column("content", sa.LargeBinary(), nullable=False),
    )
    op.create_table(
        "catalog_offers",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("kind", sa.String(12), nullable=False, index=True),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("active", sa.Boolean(), nullable=False),
        sa.Column("archived_at", sa.DateTime(timezone=True)),
        sa.Column("configuration", postgresql.JSONB(), nullable=False),
        sa.Column("revision", sa.Integer(), nullable=False),
        sa.CheckConstraint(
            "kind IN ('promotion', 'combo')", name="ck_catalog_offer_kind"
        ),
        sa.CheckConstraint("revision > 0", name="ck_catalog_offer_revision"),
    )
    links = (
        ("offer_id", "catalog_offers.id", "CASCADE"),
        ("product_id", "catalog_products.id", "RESTRICT"),
        ("category_id", "catalog_categories.id", "RESTRICT"),
    )
    op.create_table(
        "catalog_offer_targets",
        sa.Column("id", sa.Uuid(), primary_key=True),
        *(
            sa.Column(
                key,
                sa.Uuid(),
                sa.ForeignKey(target, ondelete=rule),
                nullable=key != "offer_id",
                index=True,
            )
            for key, target, rule in links
        ),
        sa.CheckConstraint(
            "(product_id IS NULL) <> (category_id IS NULL)",
            name="ck_catalog_offer_target_type",
        ),
    )


def downgrade() -> None:
    # Preserve dados comerciais caso a revisão já tenha sido usada.
    for table in ("catalog_offer_targets", "catalog_offers", "catalog_images"):
        if (
            op.get_bind()
            .execute(sa.text(f"SELECT EXISTS (SELECT 1 FROM {table})"))
            .scalar()
        ):
            raise RuntimeError("O downgrade exige tabelas V9.4 vazias.")
        op.drop_table(table)
