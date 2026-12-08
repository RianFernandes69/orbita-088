from dataclasses import dataclass
from hashlib import sha256
from io import BytesIO
from pathlib import PurePosixPath
from typing import Protocol
from uuid import UUID, uuid4
from warnings import catch_warnings, simplefilter

from fastapi import HTTPException
from PIL import Image, ImageOps, UnidentifiedImageError
from sqlalchemy import exists, or_, select
from sqlalchemy.orm import Session

from app.models.catalog import Product
from app.models.merchandising import CatalogImage, Offer
from app.models.public_menu import MenuRelease

UPLOAD_LIMIT = 8 * 1024 * 1024
FORMATS = ("JPEG", "PNG", "WEBP")
LIBRARY = "biblioteca/"


@dataclass(frozen=True)
class PreparedImage:
    digest: str
    width: int
    height: int
    content: bytes


class ImageStorage(Protocol):
    def read(self, key: UUID) -> bytes | None: ...
    def add(self, name: str, image: PreparedImage) -> tuple[CatalogImage, bool]: ...
    def remove(self, image: CatalogImage) -> None: ...


class DatabaseImageStorage:
    def __init__(self, database: Session):
        self.database = database

    def read(self, key: UUID) -> bytes | None:
        return self.database.scalar(
            select(CatalogImage.content).where(CatalogImage.id == key)
        )

    def add(self, name: str, image: PreparedImage) -> tuple[CatalogImage, bool]:
        from sqlalchemy.dialects.postgresql import insert

        key = uuid4()
        record = self.database.scalars(
            insert(CatalogImage)
            .values(
                id=key,
                name=name,
                digest=image.digest,
                width=image.width,
                height=image.height,
                content=image.content,
            )
            .on_conflict_do_update(
                index_elements=[CatalogImage.digest], set_={"digest": image.digest}
            )
            .returning(CatalogImage)
        ).one()
        return record, record.id == key

    def remove(self, image: CatalogImage) -> None:
        self.database.delete(image)


def image_storage(db: Session) -> ImageStorage:
    return DatabaseImageStorage(db)


def prepare_image(data: bytes) -> PreparedImage:
    if not data or len(data) > UPLOAD_LIMIT:
        raise HTTPException(413 if data else 422)
    try:
        with catch_warnings():
            simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(BytesIO(data), formats=FORMATS) as source:
                if source.width * source.height > 24_000_000 or max(source.size) > 8192:
                    raise HTTPException(413)
                if getattr(source, "n_frames", 1) != 1:
                    raise HTTPException(422)
                source.load()
                photo = ImageOps.exif_transpose(source).convert(
                    "RGBA" if source.has_transparency_data else "RGB"
                )
                photo.info.clear()
                photo.thumbnail((1920, 1920), Image.Resampling.LANCZOS)
                output = BytesIO()
                photo.save(output, "WEBP", quality=85, method=4)
                content = output.getvalue()
                return PreparedImage(
                    sha256(content).hexdigest(), photo.width, photo.height, content
                )
    except (Image.DecompressionBombWarning, Image.DecompressionBombError):
        raise HTTPException(413) from None
    except (UnidentifiedImageError, OSError, ValueError, SyntaxError):
        raise HTTPException(422) from None


def safe_name(name: str) -> str:
    return (
        "".join(
            c
            for c in PurePosixPath(name.replace("\\", "/")).stem
            if c.isalnum() or c in " _-"
        ).strip()[:120]
        or "Imagem"
    )


def asset_key(asset: str) -> UUID | None:
    try:
        return UUID(asset.removeprefix(LIBRARY).removesuffix(".webp"))
    except ValueError:
        return None


def image_asset(key: UUID) -> str:
    return f"{LIBRARY}{key}.webp"


def usage(asset: str):
    return or_(
        exists().where(MenuRelease.assets.contains([asset])),
        exists().where(Product.image == asset),
        exists().where(
            Offer.kind == "combo", Offer.configuration["image"].astext == asset
        ),
    )


def lock_image(db: Session, key: UUID | None) -> CatalogImage | None:
    return (
        db.scalar(select(CatalogImage).where(CatalogImage.id == key).with_for_update())
        if key
        else None
    )
