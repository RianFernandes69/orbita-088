from datetime import UTC, datetime
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.responses import JSONResponse
from pydantic import Field, StringConstraints
from sqlalchemy import select, text, update

from app.api.access_dependencies import Database
from app.api.v1.auth import PrivateRoute
from app.api.access_dependencies import require
from app.models.access import User
from app.models.public_menu import MenuRelease
from app.schemas.access import Input
from app.schemas.catalog import Asset
from app.schemas.orders import CatalogLine
from app.services.access import audit
from app.services.catalog_photos import photo_response
from app.services.order_pricing import signature
from app.services.public_menu import compile_catalog, priced_catalog, quote_catalog

admin = APIRouter(
    prefix="/admin/catalog/publication", tags=["Publicação"], route_class=PrivateRoute
)
public = APIRouter(prefix="/catalog", tags=["Cardápio público"])


class Publish(Input):
    digest: Annotated[str, StringConstraints(pattern=r"^[a-f0-9]{64}$")]


Publisher = Annotated[User, Depends(require("catalog:publish"))]


def lock_publication(db: Database):
    db.execute(text("LOCK TABLE catalog_menu_releases IN SHARE ROW EXCLUSIVE MODE"))


def metadata(release: MenuRelease) -> dict:
    return {
        "id": str(release.id),
        "active": release.active,
        "created_at": release.created_at,
    }


@admin.get("/preview")
def preview(_: Publisher, db: Database):
    catalog = compile_catalog(db)
    return {
        "digest": signature(catalog),
        "catalog": priced_catalog(catalog, datetime.now(UTC)),
    }


@admin.get("")
def history(_: Publisher, db: Database):
    return [
        metadata(release)
        for release in db.scalars(
            select(MenuRelease)
            .order_by(MenuRelease.created_at.desc(), MenuRelease.id.desc())
            .limit(50)
        )
    ]


@admin.post("", status_code=201)
def publish(payload: Publish, actor: Publisher, db: Database, request: Request):
    lock_publication(db)
    db.execute(
        text(
            "LOCK TABLE catalog_categories, catalog_products, catalog_offers IN SHARE MODE"
        )
    )
    catalog = compile_catalog(db)
    digest = signature(catalog)
    if digest != payload.digest:
        raise HTTPException(409)
    if not catalog["products"]:
        raise HTTPException(422)
    active = db.scalar(select(MenuRelease).where(MenuRelease.active))
    if active and active.digest == digest:
        return metadata(active)
    owned_images = sorted(
        {
            item["image"]
            for item in catalog["products"] + catalog["combos"]
            if item["image"]
        }
    )
    db.execute(update(MenuRelease).where(MenuRelease.active).values(active=False))
    release = MenuRelease(
        actor_id=actor.id,
        active=True,
        digest=digest,
        catalog=catalog,
        assets=owned_images,
    )
    db.add(release)
    db.flush()
    audit(
        db,
        "catalog_published",
        request.state.request_id,
        actor=actor.id,
        catalog_resource=release.id,
    )
    db.commit()
    return metadata(release)


@admin.post("/{release_id}/restore")
def restore(release_id: UUID, actor: Publisher, db: Database, request: Request):
    lock_publication(db)
    release = db.get(MenuRelease, release_id)
    if not release:
        raise HTTPException(404)
    if not release.active:
        db.execute(update(MenuRelease).where(MenuRelease.active).values(active=False))
        release.active = True
        audit(
            db,
            "catalog_restored",
            request.state.request_id,
            actor=actor.id,
            catalog_resource=release.id,
        )
        db.commit()
    return metadata(release)


def public_catalog_enabled(request: Request):
    if not request.app.state.settings.public_catalog_enabled:
        raise HTTPException(404)


PublicEnabled = Annotated[None, Depends(public_catalog_enabled)]


@public.get("")
def current(_: PublicEnabled, db: Database, request: Request):
    release = db.scalar(select(MenuRelease).where(MenuRelease.active))
    if not release:
        raise HTTPException(503)
    body = {
        "release_id": str(release.id),
        **priced_catalog(release.catalog, datetime.now(UTC)),
    }
    etag = '"' + signature(body) + '"'
    headers = {"ETag": etag, "Cache-Control": "public, max-age=30, stale-if-error=600"}
    if etag in request.headers.get("if-none-match", "").split(", "):
        return Response(status_code=304, headers=headers)
    return JSONResponse(body, headers=headers)


class PublicQuoteLine(CatalogLine):
    expected_unit_cents: Annotated[int, Field(strict=True, ge=0, le=99_999_999)]


class PublicQuote(Input):
    release_id: UUID
    lines: Annotated[list[PublicQuoteLine], Field(min_length=1, max_length=30)]


# A cotação é somente leitura e roda na mesma origem da homologação.
class PublicQuoteRoute(PrivateRoute):
    body_limit = 128 * 1024


quotes = APIRouter(route_class=PublicQuoteRoute)


@quotes.post("/quote")
def quote(payload: PublicQuote, _: PublicEnabled, db: Database):
    release = db.scalar(select(MenuRelease).where(MenuRelease.active))
    if not release:
        raise HTTPException(503)
    if release.id != payload.release_id:
        raise HTTPException(409, detail="catalog_release_changed")
    result = quote_catalog(release.catalog, payload.lines, datetime.now(UTC))
    if any(
        line.expected_unit_cents != item["unit_cents"]
        for line, item in zip(payload.lines, result["items"], strict=True)
    ):
        return JSONResponse(
            {
                "detail": "catalog_price_changed",
                "release_id": str(release.id),
                **result,
            },
            status_code=409,
            headers={"Cache-Control": "no-store"},
        )
    return JSONResponse(
        {"release_id": str(release.id), **result},
        headers={"Cache-Control": "no-store"},
    )


public.include_router(quotes)


@public.get("/images/{asset:path}")
def photo(asset: Asset, _: PublicEnabled, db: Database):
    if not db.scalar(
        select(MenuRelease.id).where(MenuRelease.assets.contains([asset])).limit(1)
    ):
        raise HTTPException(404)
    return photo_response(db, asset, cache="public, max-age=86400")
