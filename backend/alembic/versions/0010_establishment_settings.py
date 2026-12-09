"""Persiste os dados administrativos do estabelecimento."""

from datetime import time

from alembic import op
import sqlalchemy as sa

revision = "0010_establishment_settings"
down_revision = "0009_order_number_immutable"
branch_labels = None
depends_on = None


def upgrade():
    table = op.create_table(
        "establishment_settings",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("revision", sa.Integer(), nullable=False),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("city", sa.String(120), nullable=False),
        sa.Column("whatsapp", sa.String(13), nullable=False),
        sa.Column("opens_at", sa.Time(), nullable=False),
        sa.Column("closes_at", sa.Time(), nullable=False),
        sa.CheckConstraint("id = 1", name="only_establishment"),
    )
    # Valores publicados no cardápio V8.12.10.
    op.bulk_insert(table, [{
        "id": 1, "revision": 1, "name": "Órbita 088", "city": "Tianguá, Ceará",
        "whatsapp": "5588996344919", "opens_at": time(18), "closes_at": time(2),
    }])


def downgrade():
    op.drop_table("establishment_settings")
