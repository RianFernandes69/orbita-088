from uuid import UUID, uuid4

from sqlalchemy import CheckConstraint, ForeignKey, String
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base

# CATÁLOGO ADMINISTRATIVO


class Category(Base):
    __tablename__ = "catalog_categories"
    __table_args__ = (
        CheckConstraint(
            "position >= 0 AND revision > 0", name="ck_catalog_category_order_revision"
        ),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    name: Mapped[str] = mapped_column(String(120), unique=True)
    position: Mapped[int]
    active: Mapped[bool]
    groups: Mapped[list[dict]] = mapped_column(JSONB)
    revision: Mapped[int] = mapped_column(default=1)

    __mapper_args__ = {"version_id_col": revision}


class Product(Base):
    __tablename__ = "catalog_products"
    __table_args__ = (
        CheckConstraint(
            "price_cents BETWEEN 0 AND 9999999", name="ck_catalog_product_price"
        ),
        CheckConstraint(
            "position >= 0 AND revision > 0", name="ck_catalog_product_order_revision"
        ),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    category_id: Mapped[UUID] = mapped_column(
        ForeignKey("catalog_categories.id", ondelete="RESTRICT"), index=True
    )
    name: Mapped[str] = mapped_column(String(120))
    description: Mapped[str] = mapped_column(String(1500))
    image: Mapped[str | None] = mapped_column(String(220))
    price_cents: Mapped[int]
    position: Mapped[int]
    active: Mapped[bool]
    groups: Mapped[list[dict]] = mapped_column(JSONB)
    source_id: Mapped[int | None] = mapped_column(unique=True)
    revision: Mapped[int] = mapped_column(default=1)

    __mapper_args__ = {"version_id_col": revision}
