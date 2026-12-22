"""Add manager accounts and invite roles without changing legacy accounts."""

from alembic import op
import sqlalchemy as sa

revision = "0018_management_roles"
down_revision = "0017_employee_deletion"
branch_labels = None
depends_on = None


def upgrade():
    op.drop_constraint("ck_admin_role", "admin_users", type_="check")
    op.create_check_constraint("ck_admin_role", "admin_users", "role IN ('OWNER', 'MANAGER', 'EMPLOYEE')")
    op.add_column("admin_employee_invitations", sa.Column("name", sa.String(120), nullable=True))
    op.add_column("admin_employee_invitations", sa.Column("role", sa.String(12), nullable=False, server_default="EMPLOYEE"))
    op.create_check_constraint("ck_employee_invite_role", "admin_employee_invitations", "role IN ('MANAGER', 'EMPLOYEE')")


def downgrade():
    manager_exists = op.get_bind().execute(sa.text(
        "SELECT EXISTS (SELECT 1 FROM admin_users WHERE role = 'MANAGER') "
        "OR EXISTS (SELECT 1 FROM admin_employee_invitations WHERE role = 'MANAGER')"
    )).scalar_one()
    if manager_exists:
        raise RuntimeError("O retorno à revisão 0017 requer preservar as contas e convites de gerente.")
    op.drop_constraint("ck_employee_invite_role", "admin_employee_invitations", type_="check")
    op.drop_column("admin_employee_invitations", "role")
    op.drop_column("admin_employee_invitations", "name")
    op.drop_constraint("ck_admin_role", "admin_users", type_="check")
    op.create_check_constraint("ck_admin_role", "admin_users", "role IN ('OWNER', 'EMPLOYEE')")
