from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.routing import APIRoute
from sqlalchemy import func, select

from app.api.access_dependencies import Database, protect_origin
from app.api.v1.auth import PrivateRoute
from app.api.v1.catalog import Owner
from app.models.merchandising import CatalogImage
from app.schemas.catalog import IMAGE_ROOT, Asset
from app.services.access import audit
from app.services.catalog_images import (
    UPLOAD_LIMIT,
    image_asset,
    image_storage,
    lock_image,
    prepare_image,
    safe_name,
    usage,
)
from app.services.official_photos import OFFICIAL_IMAGES


class UploadRoute(APIRoute):
    def get_route_handler(self):
        handler = super().get_route_handler()

        async def handle(request: Request):
            protect_origin(request)
            return await handler(request)

        return handle


router = APIRouter(
    prefix="/admin/catalog/library", tags=["Imagens"], route_class=PrivateRoute
)
upload_router = APIRouter(
    prefix="/admin/catalog/library", tags=["Imagens"], route_class=UploadRoute
)


def view(record: CatalogImage, used: bool) -> dict:
    return {
        "asset": image_asset(record.id),
        "id": record.id,
        "name": record.name,
        "width": record.width,
        "height": record.height,
        "used": used,
        "managed": True,
    }


@router.get("")
def library(
    _: Owner,
    db: Database,
    q: Annotated[str, Query(max_length=120)] = "",
    source: Annotated[str, Query(pattern="^(library|project)$")] = "library",
    limit: Annotated[int, Query(ge=1, le=60)] = 24,
    offset: Annotated[int, Query(ge=0, le=100_000)] = 0,
):
    if source == "project":
        items = sorted(
            (
                p
                for folder in ("produtos", "categorias", "v811")
                for p in (IMAGE_ROOT / folder).glob("*")
                if p.is_file()
                and p.suffix in {".png", ".webp", ".jpg", ".jpeg"}
                and q.strip().casefold() in p.stem.casefold()
            ),
            key=lambda p: (p.stem.casefold(), p.parent.name, p.suffix),
        )
        by_path = {p.relative_to(IMAGE_ROOT).as_posix(): p for p in items}
        for asset in OFFICIAL_IMAGES:
            p = IMAGE_ROOT / asset
            if q.strip().casefold() in p.stem.casefold():
                by_path.setdefault(asset, p)
        items = sorted(
            by_path.values(), key=lambda p: (p.stem.casefold(), p.parent.name, p.suffix)
        )
        page = []
        for item in items[offset : offset + limit]:
            asset = item.relative_to(IMAGE_ROOT).as_posix()
            page.append(
                {
                    "asset": asset,
                    "name": item.stem,
                    "managed": False,
                    "used": db.scalar(select(usage(asset))),
                }
            )
        return {"total": len(items), "items": page}
    rows = select(CatalogImage).where(
        CatalogImage.name.icontains(q.strip(), autoescape=True)
    )
    total = db.scalar(select(func.count()).select_from(rows.subquery()))
    records = db.scalars(
        rows.order_by(func.lower(CatalogImage.name), CatalogImage.id)
        .offset(offset)
        .limit(limit)
    )
    return {
        "total": total,
        "items": [
            view(record, db.scalar(select(usage(image_asset(record.id)))))
            for record in records
        ],
    }


async def upload_payload(request: Request) -> bytes:
    body = bytearray()
    async for chunk in request.stream():
        if len(body) + len(chunk) > UPLOAD_LIMIT:
            raise HTTPException(413)
        body.extend(chunk)
    return bytes(body)


@upload_router.post(
    "",
    status_code=201,
    openapi_extra={
        "requestBody": {
            "required": True,
            "content": {
                "application/octet-stream": {
                    "schema": {"type": "string", "format": "binary"}
                }
            },
        }
    },
)
def upload(
    actor: Owner,
    db: Database,
    request: Request,
    body: Annotated[bytes, Depends(upload_payload)],
    name: Annotated[str, Query(max_length=180)] = "Imagem",
):
    record, created = image_storage(db).add(safe_name(name), prepare_image(body))
    if created:
        audit(
            db,
            "catalog_image_uploaded",
            request.state.request_id,
            actor=actor.id,
            catalog_resource=record.id,
        )
    db.commit()
    return view(record, db.scalar(select(usage(image_asset(record.id)))))


@router.get("/usage/{asset:path}")
def image_usage(asset: Asset, _: Owner, db: Database):
    return {"used": db.scalar(select(usage(asset)))}


@router.delete("/{key}", status_code=204)
def remove(key: UUID, actor: Owner, db: Database, request: Request):
    record = lock_image(db, key)
    if record is None:
        raise HTTPException(404)
    if db.scalar(select(usage(image_asset(key)))):
        raise HTTPException(409)
    image_storage(db).remove(record)
    audit(
        db,
        "catalog_image_deleted",
        request.state.request_id,
        actor=actor.id,
        catalog_resource=key,
    )
    db.commit()
