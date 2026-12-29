from datetime import UTC, datetime
from typing import Annotated, Literal
from uuid import UUID
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.responses import JSONResponse
from pydantic import Field, StringConstraints
from sqlalchemy import select, text, update
from sqlalchemy.dialects.postgresql import insert

from app.api.access_dependencies import Database
from app.api.v1.auth import PrivateRoute
from app.api.access_dependencies import require
from app.models.access import User
from app.models.orders import Order, OrderEvent
from app.models.public_menu import MenuRelease
from app.schemas.access import Input
from app.schemas.catalog import Asset
from app.schemas.orders import CatalogLine
from app.services.access import allow_attempt, audit
from app.services.catalog_photos import photo_response
from app.services.delivery_address import AddressLookupUnavailable, address_matches_tiangua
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
    if request.app.state.settings.public_orders_enabled:
        body["direct_orders"] = True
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



class PublicOrderLine(PublicQuoteLine):
    note: Annotated[str, StringConstraints(strip_whitespace=True, max_length=500)] = ""


class PublicAddress(Input):
    city: Literal["tiangua"]
    region: Literal["centro", "proximos", "distantes"]
    street: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=150)]
    number: Annotated[str, StringConstraints(strip_whitespace=True, pattern=r"(?i)^(?:[0-9]+ ?[a-z]?|s/n)$", max_length=20)]
    district: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=100)]
    reference: Annotated[str, StringConstraints(strip_whitespace=True, max_length=200)] = ""


class AddressCheck(Input):
    street: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=150)]
    district: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=100)]


@quotes.post("/address-check")
def check_public_address(payload: AddressCheck, _: PublicEnabled, db: Database, request: Request):
    if not request.app.state.settings.public_orders_enabled:
        raise HTTPException(404)
    client = request.client.host if request.client else "unknown"
    if not allow_attempt(db, client, namespace="public-address:", global_limit=360, client_limit=60):
        raise HTTPException(429, headers={"Retry-After": "60"})
    try:
        matches = address_matches_tiangua(payload.street, payload.district)
    except AddressLookupUnavailable:
        raise HTTPException(503) from None
    return {"matches": matches}


class PublicOrder(Input):
    release_id: UUID
    attempt: UUID
    customer: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=100)]
    phone: Annotated[str, StringConstraints(pattern=r"^(?:55)?[1-9][0-9]{9,10}$")]
    fulfillment: Literal["pickup", "delivery"]
    payment: Literal["pix", "credit", "debit", "cash"]
    address: PublicAddress | None = None
    expected_total_cents: Annotated[int, Field(strict=True, ge=0, le=99_999_999)]
    cash_given_cents: Annotated[int, Field(strict=True, ge=1, le=100_000)] | None = None
    lines: Annotated[list[PublicOrderLine], Field(min_length=1, max_length=30)]


@quotes.post("/orders")
def submit_public_order(payload: PublicOrder, _: PublicEnabled, db: Database, request: Request):
    settings = request.app.state.settings
    if not settings.public_orders_enabled:
        raise HTTPException(404)
    client = request.client.host if request.client else "unknown"
    if not allow_attempt(db, client, namespace="public-order:", global_limit=240, client_limit=48):
        raise HTTPException(429, headers={"Retry-After": "60"})

    fingerprint = signature(payload.model_dump(mode="json", exclude={"attempt"}))
    lookup = select(Order).where(Order.idempotency_key == payload.attempt)

    def receipt(order: Order | None, status_code: int = 200):
        if (
            order is None or order.created_by is not None or order.deleted_at is not None
            or order.privacy_redacted_at is not None or order.fingerprint != fingerprint
        ):
            raise HTTPException(409)
        return JSONResponse(
            {"code": order.code, "total_cents": order.total_cents},
            status_code=status_code, headers={"Cache-Control": "no-store"},
        )

    if saved := db.scalar(lookup):
        return receipt(saved)

    at = datetime.now(UTC)
    hour = at.astimezone(ZoneInfo("America/Fortaleza")).hour
    if not (hour >= 18 or hour < 2):
        return JSONResponse({"code": "store_closed"}, status_code=409, headers={"Cache-Control": "no-store"})

    address = payload.address
    if (payload.fulfillment == "delivery") != (address is not None):
        raise HTTPException(422)
    delivery = {"centro": 500, "proximos": 700, "distantes": 1000}[address.region] if address else 0
    release = db.scalar(select(MenuRelease).where(MenuRelease.active).with_for_update(read=True))
    if not release:
        raise HTTPException(503)
    if release.id != payload.release_id:
        raise HTTPException(409, detail="catalog_release_changed")
    quote = quote_catalog(release.catalog, payload.lines, at)
    total = quote["subtotal_cents"] + delivery
    if total > 99_999_999 or total != payload.expected_total_cents or any(
        line.expected_unit_cents != item["unit_cents"]
        for line, item in zip(payload.lines, quote["items"], strict=True)
    ):
        raise HTTPException(409, detail="catalog_price_changed")

    cash = payload.cash_given_cents
    if cash is not None and (payload.payment != "cash" or cash < total):
        raise HTTPException(422)
    note = f"Troco para R$ {cash // 100},{cash % 100:02d}" if cash is not None else ""
    formatted_address = None
    if address:
        try:
            address_matches = address_matches_tiangua(address.street, address.district)
        except AddressLookupUnavailable:
            return JSONResponse({"code": "address_lookup_unavailable"}, status_code=503)
        if not address_matches:
            return JSONResponse({"code": "address_not_verified"}, status_code=422)
        formatted_address = f"{address.street}, {address.number} · {address.district} · Tianguá — CE"
        if address.reference:
            formatted_address += f" · Referência: {address.reference}"
        if len(formatted_address) > 400:
            raise HTTPException(422)

    items = [
        {**item, "kind": line.kind, "note": line.note}
        for line, item in zip(payload.lines, quote["items"], strict=True)
    ]
    record = db.scalar(
        insert(Order).values(
            idempotency_key=payload.attempt, fingerprint=fingerprint,
            external_reference=f"WEB-{payload.attempt.hex}", created_by=None,
            customer=payload.customer, phone=payload.phone, fulfillment=payload.fulfillment,
            payment=payload.payment, address=formatted_address, note=note,
            status="pending", revision=1, is_test=settings.public_orders_test_mode,
            items=items, subtotal_cents=quote["subtotal_cents"], delivery_cents=delivery,
            discount_cents=0, total_cents=total,
        ).on_conflict_do_nothing().returning(Order)
    )
    if record is None:
        return receipt(db.scalar(lookup))

    db.add(OrderEvent(
        order_id=record.id, actor_id=None, status="pending", revision=1, reason="",
        action="test_created" if record.is_test else None,
    ))
    result = receipt(record, 201)
    db.commit()
    return result


public.include_router(quotes)


@public.get("/images/{asset:path}")
def photo(asset: Asset, _: PublicEnabled, db: Database):
    if not db.scalar(
        select(MenuRelease.id).where(MenuRelease.assets.contains([asset])).limit(1)
    ):
        raise HTTPException(404)
    return photo_response(db, asset, cache="public, max-age=86400")
