from pathlib import Path
from uuid import UUID

from fastapi import HTTPException, Request
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from sqlalchemy.orm.exc import StaleDataError

from app.models.access import User
from app.models.catalog import Category, Product
from app.models.merchandising import Offer
from app.schemas.catalog import IMAGE_ROOT
from app.services.access import audit
from app.services.catalog_images import LIBRARY, asset_key, image_asset, lock_image
from app.services.official_photos import OFFICIAL_REFERENCES

# PERSISTÊNCIA E AUDITORIA


def find(db: Session, model: type[Category] | type[Product] | type[Offer], key: UUID, *, lock: bool = False):
    record = db.get(model, key, with_for_update=lock)
    if record is None:
        raise HTTPException(404)
    return record


def check_revision(record: Category | Product | Offer, revision: int) -> None:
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
    db: Session,
    record: Category | Product | Offer,
    actor: User,
    request: Request,
    action: str,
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


def validate_image(db: Session, image: str | None) -> None:
    if image is None:
        return
    if image.startswith(LIBRARY):
        key = asset_key(image)
        if key and image == image_asset(key) and lock_image(db, key):
            return
    elif image_path(image) or image in OFFICIAL_REFERENCES:
        return
    raise HTTPException(422)
