from datetime import datetime
from decimal import Decimal
from uuid import UUID, uuid4

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, Numeric, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class ReviewInvitation(Base):
    __tablename__ = "order_review_invitations"

    order_id: Mapped[UUID] = mapped_column(
        ForeignKey("admin_orders.id", ondelete="RESTRICT"), primary_key=True
    )
    digest: Mapped[str] = mapped_column(String(64), unique=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class Review(Base):
    __tablename__ = "order_reviews"
    __table_args__ = (
        CheckConstraint("rating BETWEEN 0.5 AND 5 AND mod(rating, 0.5) = 0", name="ck_review_rating"),
        CheckConstraint(
            "status IN ('pending','published','rejected','hidden')",
            name="ck_review_status",
        ),
        Index("ix_review_status_created", "status", "created_at"),
        Index("ix_review_created", "created_at"),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4, server_default=func.gen_random_uuid())
    order_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("admin_orders.id", ondelete="RESTRICT"), unique=True
    )
    privacy_redacted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    status_changed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    rating: Mapped[Decimal] = mapped_column(Numeric(2, 1))
    name: Mapped[str] = mapped_column(String(60))
    comment: Mapped[str] = mapped_column(String(1000))
    reply: Mapped[str] = mapped_column(String(1000))
    status: Mapped[str] = mapped_column(String(12))
    revision: Mapped[int]
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
