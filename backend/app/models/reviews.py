from datetime import datetime
from uuid import UUID

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, String, func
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
        CheckConstraint("rating BETWEEN 1 AND 5", name="ck_review_rating"),
        CheckConstraint(
            "status IN ('pending','published','rejected','hidden')",
            name="ck_review_status",
        ),
        Index("ix_review_status_created", "status", "created_at"),
        Index("ix_review_created", "created_at"),
    )

    order_id: Mapped[UUID] = mapped_column(
        ForeignKey("admin_orders.id", ondelete="RESTRICT"), primary_key=True
    )
    privacy_redacted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    rating: Mapped[int]
    name: Mapped[str] = mapped_column(String(60))
    comment: Mapped[str] = mapped_column(String(1000))
    reply: Mapped[str] = mapped_column(String(1000))
    status: Mapped[str] = mapped_column(String(12))
    revision: Mapped[int]
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
