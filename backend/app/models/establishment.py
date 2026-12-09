from sqlalchemy import CheckConstraint, String, Time
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base
from datetime import time


class Establishment(Base):
    __tablename__ = "establishment_settings"
    __table_args__ = (CheckConstraint("id = 1", name="only_establishment"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    revision: Mapped[int]
    name: Mapped[str] = mapped_column(String(120))
    city: Mapped[str] = mapped_column(String(120))
    whatsapp: Mapped[str] = mapped_column(String(13))
    opens_at: Mapped[time] = mapped_column(Time)
    closes_at: Mapped[time] = mapped_column(Time)
