"""Registra a minimização de dados sem remover valores financeiros."""

import sqlalchemy as sa
from alembic import op

revision = "0011_privacy_redaction"
down_revision = "0010_establishment_settings"
branch_labels = None
depends_on = None


def upgrade() -> None:
    for table in ("admin_orders", "order_reviews"):
        op.add_column(table, sa.Column("privacy_redacted_at", sa.DateTime(timezone=True)))


def downgrade() -> None:
    for table in ("order_reviews", "admin_orders"):
        op.drop_column(table, "privacy_redacted_at")
