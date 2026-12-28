from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy import JSON, CheckConstraint, DateTime, FetchedValue, ForeignKey, Index, String, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base

# CONTAS E SESSÕES


class User(Base):
    __tablename__ = "admin_users"
    __table_args__ = (
        CheckConstraint("role IN ('OWNER', 'MANAGER', 'EMPLOYEE')", name="ck_admin_role"),
        CheckConstraint("email = lower(btrim(email))", name="ck_admin_email"),
        CheckConstraint(
            "jsonb_typeof(delegated_permissions) = 'array' AND "
            "delegated_permissions <@ '[\"catalog:prices\",\"catalog:promotions\",\"catalog:availability\",\"catalog:publish\"]'::jsonb AND "
            "(role = 'EMPLOYEE' OR delegated_permissions = '[]'::jsonb)",
            name="ck_admin_delegated_permissions",
        ),
    )

    __mapper_args__ = {"eager_defaults": True}

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    name: Mapped[str] = mapped_column(String(120))
    email: Mapped[str] = mapped_column(String(254), unique=True)
    password_hash: Mapped[str] = mapped_column(String(256))
    role: Mapped[str] = mapped_column(String(12))
    delegated_permissions: Mapped[list[str]] = mapped_column(JSONB, default=list, server_default="[]")
    active: Mapped[bool] = mapped_column(default=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        server_onupdate=FetchedValue(),
    )
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    password_changed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class UserMfa(Base):
    __tablename__ = "admin_user_mfa"

    user_id: Mapped[UUID] = mapped_column(ForeignKey("admin_users.id", ondelete="CASCADE"), primary_key=True)
    encrypted_secret: Mapped[str] = mapped_column(String(256))
    last_timecode: Mapped[int] = mapped_column()
    recovery_digests: Mapped[list[str]] = mapped_column(JSON)


class LoginSession(Base):
    __tablename__ = "admin_sessions"

    digest: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[UUID] = mapped_column(ForeignKey("admin_users.id"), index=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    deadline: Mapped[datetime] = mapped_column(DateTime(timezone=True))


# AUDITORIA E LIMITE DE LOGIN


class AuditEvent(Base):
    __tablename__ = "admin_audit"
    __table_args__ = (Index("ix_admin_audit_time", "created_at", "id"),)

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    actor_id: Mapped[UUID | None] = mapped_column(ForeignKey("admin_users.id"), index=True)
    resource_id: Mapped[UUID | None] = mapped_column(ForeignKey("admin_users.id"), index=True)
    catalog_resource_id: Mapped[UUID | None]
    review_order_id: Mapped[UUID | None]
    review_id: Mapped[UUID | None]
    order_id: Mapped[UUID | None]
    action: Mapped[str] = mapped_column(String(48))
    success: Mapped[bool]
    request_id: Mapped[str | None] = mapped_column(String(32))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class LoginBucket(Base):
    __tablename__ = "admin_login_limits"

    key: Mapped[str] = mapped_column(String(64), primary_key=True)
    window: Mapped[int] = mapped_column(index=True)
    attempts: Mapped[int] = mapped_column(
        CheckConstraint("attempts > 0", name="ck_login_attempts")
    )


class EmployeeInvitation(Base):
    __tablename__ = "admin_employee_invitations"
    __table_args__ = (
        CheckConstraint("email = lower(btrim(email))", name="ck_employee_invite_email"),
        CheckConstraint("role IN ('MANAGER', 'EMPLOYEE')", name="ck_employee_invite_role"),
        CheckConstraint("expires_at > created_at", name="ck_employee_invite_expiry"),
        CheckConstraint(
            "NOT (accepted_at IS NOT NULL AND revoked_at IS NOT NULL) "
            "AND ((accepted_at IS NULL) = (accepted_user_id IS NULL))",
            name="ck_employee_invite_state",
        ),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    token_digest: Mapped[str] = mapped_column(String(64), unique=True)
    email: Mapped[str] = mapped_column(String(254), index=True)
    name: Mapped[str | None] = mapped_column(String(120))
    role: Mapped[str] = mapped_column(String(12), default="EMPLOYEE", server_default="EMPLOYEE")
    issuer_id: Mapped[UUID] = mapped_column(ForeignKey("admin_users.id"), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    accepted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    accepted_user_id: Mapped[UUID | None] = mapped_column(ForeignKey("admin_users.id"), index=True)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
