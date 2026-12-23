"""Store optional account MFA without changing existing login credentials."""

from alembic import op
import sqlalchemy as sa

revision = "0019_user_mfa"
down_revision = "0018_management_roles"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "admin_user_mfa",
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("admin_users.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("encrypted_secret", sa.String(256), nullable=False),
        sa.Column("last_timecode", sa.Integer(), nullable=False),
        sa.Column("recovery_digests", sa.JSON(), nullable=False),
    )


def downgrade():
    if op.get_bind().execute(sa.text("SELECT EXISTS (SELECT 1 FROM admin_user_mfa)")).scalar_one():
        raise RuntimeError("O retorno exige preservar as contas com MFA ativo.")
    op.drop_table("admin_user_mfa")
