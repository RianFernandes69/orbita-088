"""Add employee invitations without changing existing accounts."""
from alembic import op
import sqlalchemy as sa

revision = "0016_employee_invitations"
down_revision = "0015_fk_indexes_search_path"
branch_labels = None
depends_on = None

TABLE = "admin_employee_invitations"


def upgrade():
    op.create_table(
        TABLE,
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("token_digest", sa.String(64), nullable=False, unique=True),
        sa.Column("email", sa.String(254), nullable=False),
        sa.Column("issuer_id", sa.Uuid(), sa.ForeignKey("admin_users.id"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("accepted_at", sa.DateTime(timezone=True)),
        sa.Column("accepted_user_id", sa.Uuid(), sa.ForeignKey("admin_users.id")),
        sa.Column("revoked_at", sa.DateTime(timezone=True)),
        sa.CheckConstraint("email = lower(btrim(email))", name="ck_employee_invite_email"),
        sa.CheckConstraint("expires_at > created_at", name="ck_employee_invite_expiry"),
        sa.CheckConstraint(
            "NOT (accepted_at IS NOT NULL AND revoked_at IS NOT NULL) "
            "AND ((accepted_at IS NULL) = (accepted_user_id IS NULL))",
            name="ck_employee_invite_state",
        ),
    )
    for column in ("email", "issuer_id", "accepted_user_id"):
        op.create_index(f"ix_{TABLE}_{column}", TABLE, [column])


def downgrade():
    # Não apagar convites emitidos silenciosamente.
    if op.get_bind().execute(sa.text(f"SELECT EXISTS (SELECT 1 FROM {TABLE})")).scalar():
        raise RuntimeError("Há convites registrados; preserve os dados antes do downgrade.")
    op.drop_table(TABLE)
