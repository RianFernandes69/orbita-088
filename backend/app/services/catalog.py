from pathlib import Path
from uuid import UUID

from fastapi import HTTPException, Request
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from sqlalchemy.orm.exc import StaleDataError

from app.models.access import User
from app.models.catalog import Category, Product
from app.schemas.catalog import IMAGE_ROOT
from app.services.access import audit

# PERSISTÊNCIA E AUDITORIA


def find(db: Session, model: type[Category] | type[Product], key: UUID):
    record = db.get(model, key)
    if record is None:
        raise HTTPException(404)
    return record


def check_revision(record: Category | Product, revision: int) -> None:
    if record.revision != revision:
        raise HTTPException(409)


def image_path(asset: str) -> Path | None:
    for part in asset.split("/"):
        if part in {"", ".", ".."}:
            return None
    try:
        path = (IMAGE_ROOT / asset).resolve()
        if path.is_relative_to(IMAGE_ROOT) and path.is_file():
            return path
    except OSError:
        pass
    return None


def save(
    db: Session, record: Category | Product, actor: User, request: Request, action: str
) -> None:
    try:
        db.flush()
        audit(
            db,
            action,
            request.state.request_id,
            actor=actor.id,
            catalog_resource=record.id,
        )
        db.commit()
    except (IntegrityError, StaleDataError):
        db.rollback()
        raise HTTPException(409) from None


def validated_category(db: Session, category_id: UUID) -> Category:
    category = db.scalar(select(Category).where(Category.id == category_id))
    if category is None:
        raise HTTPException(422)
    return category
