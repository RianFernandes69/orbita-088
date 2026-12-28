from datetime import UTC, datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy import DateTime, Integer, case, cast, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm.exc import StaleDataError

from app.api.access_dependencies import Database, has_permission, require
from app.api.v1.auth import PrivateRoute
from app.models.access import User
from app.models.catalog import Product
from app.models.merchandising import Offer
from app.schemas.merchandising import (
    Archive,
    Combo,
    ComboEdit,
    Promotion,
    PromotionEdit,
)
from app.services.catalog import check_revision, find, save
from app.services.merchandising import (
    best_promotion,
    combo_preview,
    combo_product_ids,
    combo_products,
    promotion_preview,
    promotion_state,
    update_targets,
)

# ROTAS DO CATÁLOGO


class OfferRoute(PrivateRoute):
    body_limit = 256 * 1024


router = APIRouter(prefix="/admin/catalog", tags=["Ofertas"], route_class=OfferRoute)
Owner = Annotated[User, Depends(require("catalog:write"))]
PromotionEditor = Annotated[User, Depends(require("catalog:write", "catalog:promotions"))]

Kind = Literal["promotions", "combos"]
Status = Literal["all", "active", "inactive", "scheduled", "ended", "archived"]
Search = Annotated[str, Query(max_length=120)]
Limit = Annotated[int, Query(ge=1, le=50)]
Offset = Annotated[int, Query(ge=0, le=100_000)]
KINDS = {"promotions": "promotion", "combos": "combo"}


def require_offer_kind(kind: Kind, actor: User) -> None:
    if kind == "combos" and not has_permission(actor, "catalog:write"):
        raise HTTPException(403)


def state_expression(kind: Kind, now: datetime):
    rules = [(Offer.archived_at.is_not(None), "archived")]
    if kind == "promotions":
        rules.append(
            (
                cast(Offer.configuration["ends_at"].astext, DateTime(timezone=True))
                <= now,
                "ended",
            )
        )
    rules.append((~Offer.active, "inactive"))
    if kind == "promotions":
        rules.append(
            (
                cast(Offer.configuration["starts_at"].astext, DateTime(timezone=True))
                > now,
                "scheduled",
            )
        )
    return case(*rules, else_="active")


@router.get("/offers/{kind}")
def offers(
    kind: Kind,
    actor: PromotionEditor,
    db: Database,
    q: Search = "",
    status: Status = "all",
    sort: Literal["name", "recent", "position"] = "name",
    limit: Limit = 20,
    offset: Offset = 0,
):
    require_offer_kind(kind, actor)
    state = state_expression(kind, datetime.now(UTC))
    rows = select(Offer, state).where(Offer.kind == KINDS[kind])
    if term := q.strip():
        rows = rows.where(Offer.name.icontains(term, autoescape=True))
    if status != "all":
        rows = rows.where(state == status)
    total = db.scalar(select(func.count()).select_from(rows.subquery()))
    order = {
        "name": func.lower(Offer.name),
        "recent": cast(Offer.configuration["starts_at"].astext, DateTime(timezone=True))
        .desc()
        .nulls_last(),
        "position": cast(Offer.configuration["position"].astext, Integer)
        .asc()
        .nulls_last(),
    }
    page = db.execute(
        rows.order_by(order[sort], func.lower(Offer.name), Offer.id)
        .offset(offset)
        .limit(limit)
    ).all()
    combos = {
        offer.id: Combo.model_validate(offer.configuration)
        for offer, _ in page if offer.kind == "combo"
    }
    catalog = combo_products(db, {key for combo in combos.values() for key in combo_product_ids(combo)})
    return {
        "total": total,
        "items": [
            view(
                offer, current,
                combo_preview(db, combos[offer.id], catalog=catalog) if offer.id in combos else None,
            )
            for offer, current in page
        ],
    }


def view(offer: Offer, state: str, summary: dict | None) -> dict:
    return {
        **offer.configuration,
        "id": offer.id,
        "active": offer.active,
        "revision": offer.revision,
        "state": state,
        "summary": summary,
        "archived_at": offer.archived_at,
    }


def persist(
    kind: Kind,
    actor: Owner,
    db: Database,
    request: Request,
    payload: Promotion | Combo,
    key: UUID | None = None,
    revision: int | None = None,
):
    creating = key is None
    if creating:
        offer = Offer(kind=KINDS[kind])
        db.add(offer)
    else:
        offer = find(db, Offer, key)
        if offer.kind != KINDS[kind]:
            raise HTTPException(404)
        check_revision(offer, revision)
        if offer.archived_at:
            raise HTTPException(409)
    offer.name = payload.name
    offer.active = payload.active
    offer.configuration = payload.model_dump(mode="json", exclude={"revision"})
    if not creating:
        offer.revision += 1
    try:
        db.flush()
        update_targets(db, offer, payload)
        save(
            db,
            offer,
            actor,
            request,
            f"catalog_{offer.kind}_{'created' if creating else 'updated'}",
        )
    except (IntegrityError, StaleDataError):
        db.rollback()
        raise HTTPException(409) from None
    state = (
        promotion_state(offer, datetime.now(UTC))
        if kind == "promotions"
        else ("active" if offer.active else "inactive")
    )
    summary = combo_preview(db, payload) if isinstance(payload, Combo) else None
    return view(offer, state, summary)


@router.post("/offers/promotions", status_code=201)
def create_promotion(payload: Promotion, actor: PromotionEditor, db: Database, request: Request):
    return persist("promotions", actor, db, request, payload)


@router.patch("/offers/promotions/{key}")
def edit_promotion(
    key: UUID, payload: PromotionEdit, actor: PromotionEditor, db: Database, request: Request
):
    return persist("promotions", actor, db, request, payload, key, payload.revision)


@router.post("/offers/combos", status_code=201)
def create_combo(payload: Combo, actor: Owner, db: Database, request: Request):
    return persist("combos", actor, db, request, payload)


@router.patch("/offers/combos/{key}")
def edit_combo(
    key: UUID, payload: ComboEdit, actor: Owner, db: Database, request: Request
):
    return persist("combos", actor, db, request, payload, key, payload.revision)


@router.post("/offers/{kind}/{key}/archive", status_code=204)
def archive_offer(
    kind: Kind,
    key: UUID,
    payload: Archive,
    actor: PromotionEditor,
    db: Database,
    request: Request,
):
    require_offer_kind(kind, actor)
    offer = find(db, Offer, key, lock=True)
    if offer.kind != KINDS[kind]:
        raise HTTPException(404)
    check_revision(offer, payload.revision)
    if offer.archived_at or (
        kind == "promotions" and promotion_state(offer, datetime.now(UTC)) != "ended"
    ):
        raise HTTPException(409)
    offer.archived_at = datetime.now(UTC)
    offer.active = False
    offer.revision += 1
    save(db, offer, actor, request, f"catalog_{offer.kind}_archived")


@router.post("/offers/promotions/preview")
def preview_promotion(payload: Promotion, _: PromotionEditor, db: Database):
    return promotion_preview(db, payload)


@router.post("/offers/combos/preview")
def preview_combo(payload: Combo, _: Owner, db: Database):
    return combo_preview(db, payload, strict=True)


@router.get("/products/{key}/promotion")
def product_promotion(key: UUID, _: PromotionEditor, db: Database):
    return best_promotion(db, find(db, Product, key))
