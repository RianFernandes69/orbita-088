from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy import (
    BigInteger,
    Boolean,
    false,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Identity,
    String,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base

STATES = (
    "pending",
    "confirmed",
    "preparing",
    "ready",
    "out_for_delivery",
    "completed",
    "cancelled",
)


def format_order_code(number: int) -> str:
    return f"ORB-{number:06d}"


class Order(Base):
    __tablename__ = "admin_orders"
    __table_args__ = (
        CheckConstraint(
            "status IN ('pending','confirmed','preparing','ready','out_for_delivery','completed','cancelled')",
            name="ck_order_status",
        ),
        CheckConstraint(
            "fulfillment IN ('pickup','delivery') AND (fulfillment = 'delivery' OR (delivery_cents = 0 AND address IS NULL AND status <> 'out_for_delivery'))",
            name="ck_order_fulfillment",
        ),
        CheckConstraint(
            "subtotal_cents >= 0 AND delivery_cents >= 0 AND discount_cents BETWEEN 0 AND subtotal_cents AND total_cents = subtotal_cents + delivery_cents - discount_cents",
            name="ck_order_amounts",
        ),
        CheckConstraint(
            "revision > 0 AND (status = 'completed') = (completed_at IS NOT NULL)",
            name="ck_order_revision",
        ),
        CheckConstraint("deleted_at IS NULL OR is_test", name="ck_order_test_deletion"),
        Index("ix_admin_orders_created", "created_at", "id"),
        Index("ix_admin_orders_status_completed", "status", "completed_at"),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    number: Mapped[int] = mapped_column(BigInteger, Identity(always=True), unique=True)
    idempotency_key: Mapped[UUID] = mapped_column(unique=True)
    fingerprint: Mapped[str] = mapped_column(String(64))
    external_reference: Mapped[str | None] = mapped_column(String(120), unique=True)
    created_by: Mapped[UUID | None] = mapped_column(
        ForeignKey("admin_users.id", ondelete="RESTRICT"), index=True
    )
    customer: Mapped[str] = mapped_column(String(120))
    phone: Mapped[str | None] = mapped_column(String(24))
    address: Mapped[str | None] = mapped_column(String(400))
    fulfillment: Mapped[str] = mapped_column(String(12))
    payment: Mapped[str] = mapped_column(String(12))
    note: Mapped[str] = mapped_column(String(600))
    status: Mapped[str] = mapped_column(String(24))
    revision: Mapped[int] = mapped_column(default=1)
    items: Mapped[list[dict]] = mapped_column(JSONB)
    subtotal_cents: Mapped[int] = mapped_column(BigInteger)
    delivery_cents: Mapped[int] = mapped_column(BigInteger)
    discount_cents: Mapped[int] = mapped_column(BigInteger)
    total_cents: Mapped[int] = mapped_column(BigInteger)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    is_test: Mapped[bool] = mapped_column(Boolean, server_default=false())
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    privacy_redacted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    @property
    def code(self) -> str:
        return format_order_code(self.number)


class OrderEvent(Base):
    __tablename__ = "admin_order_events"
    __table_args__ = (
        Index(
            "ix_admin_order_events_order_revision", "order_id", "revision", unique=True
        ),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    order_id: Mapped[UUID] = mapped_column(
        ForeignKey("admin_orders.id", ondelete="RESTRICT")
    )
    actor_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("admin_users.id", ondelete="RESTRICT"), index=True
    )
    action: Mapped[str | None] = mapped_column(String(24))
    previous: Mapped[str | None] = mapped_column(String(24))
    status: Mapped[str] = mapped_column(String(24))
    revision: Mapped[int]
    reason: Mapped[str] = mapped_column(String(400))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
