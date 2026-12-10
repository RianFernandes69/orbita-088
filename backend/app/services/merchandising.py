from datetime import UTC, datetime
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import delete, or_, select
from sqlalchemy.orm import Session

from app.models.catalog import Category, Product
from app.models.merchandising import Offer, OfferTarget
from app.schemas.merchandising import Combo, Promotion
from app.services.catalog import validate_image

# REGRAS COMERCIAIS


def matches_promotion(payload: Promotion):
    return or_(
        Product.id.in_(payload.product_ids),
        Product.category_id.in_(payload.category_ids),
    )


def promotion_price(cents: int, mode: str, amount: int) -> int:
    if mode == "percent":
        return (cents * (100 - amount) + 50) // 100
    if mode == "fixed":
        return max(0, cents - amount)
    return min(cents, amount)


def promotion_state(record: Offer, now: datetime) -> str:
    if record.archived_at:
        return "archived"
    config = record.configuration
    if datetime.fromisoformat(config["ends_at"]) <= now:
        return "ended"
    if not record.active:
        return "inactive"
    return (
        "scheduled" if datetime.fromisoformat(config["starts_at"]) > now else "active"
    )


def promotion_preview(db: Session, payload: Promotion, limit: int = 20) -> list[dict]:
    records = db.execute(
        select(Product.id, Product.name, Product.price_cents)
        .where(matches_promotion(payload))
        .order_by(Product.name, Product.id)
        .limit(limit)
    )
    return [
        {
            "id": key,
            "name": name,
            "original_cents": cents,
            "final_cents": promotion_price(cents, payload.mode, payload.amount),
        }
        for key, name, cents in records
    ]


def component_price(product: Product, category: Category, component) -> int | None:
    if not component.variation:
        return product.price_cents * component.quantity
    for group in (*product.groups, *category.groups):
        if (
            group["kind"] == "variation"
            and group["active"]
            and group["name"] == component.variant_group
        ):
            for option in group["options"]:
                if option["active"] and option["name"] == component.variation:
                    return (
                        product.price_cents + option["surcharge_cents"]
                    ) * component.quantity
    return None


def combo_product_ids(payload: Combo) -> set[UUID]:
    return {
        option.product_id
        for options in (payload.fixed, *(group.options for group in payload.groups))
        for option in options
    }


def combo_products(db: Session, ids: set[UUID]) -> dict[UUID, tuple[Product, Category]]:
    if not ids:
        return {}
    return {
        product.id: (product, category)
        for product, category in db.execute(
            select(Product, Category).join(Category).where(Product.id.in_(ids))
        )
    }


def combo_preview(
    db: Session, payload: Combo, *, strict: bool = False,
    catalog: dict[UUID, tuple[Product, Category]] | None = None,
) -> dict:
    groups = [payload.fixed, *(group.options for group in payload.groups)]
    ids = combo_product_ids(payload)
    if catalog is None:
        catalog = combo_products(db, ids)
    if strict and not ids.issubset(catalog):
        raise HTTPException(422)
    minimum = maximum = 0
    available = True
    for index, options in enumerate(groups):
        prices = []
        for option in options:
            if entry := catalog.get(option.product_id):
                product, category = entry
                price = component_price(product, category, option)
                if strict and price is None:
                    raise HTTPException(422)
                if price is not None and product.active and category.active:
                    prices.append(price)
        if index == 0:
            available &= len(prices) == len(options)
            minimum += sum(prices)
            maximum += sum(prices)
        elif prices:
            minimum += min(prices)
            maximum += max(prices)
        else:
            available = False
    return {
        "available": available,
        "original_min_cents": minimum if available else None,
        "original_max_cents": maximum if available else None,
        "savings_min_cents": minimum - payload.price_cents if available else None,
        "savings_max_cents": maximum - payload.price_cents if available else None,
    }


def update_targets(db: Session, offer: Offer, payload: Promotion | Combo) -> None:
    if isinstance(payload, Promotion):
        product_ids, category_ids = set(payload.product_ids), set(payload.category_ids)
        for keys, model in ((product_ids, Product), (category_ids, Category)):
            if (
                keys
                and set(db.scalars(select(model.id).where(model.id.in_(keys)))) != keys
            ):
                raise HTTPException(422)
    else:
        combo_preview(db, payload, strict=True)
        validate_image(db, payload.image)
        product_ids = {option.product_id for option in payload.fixed}
        product_ids.update(
            option.product_id for group in payload.groups for option in group.options
        )
        category_ids = set()
    db.execute(delete(OfferTarget).where(OfferTarget.offer_id == offer.id))
    db.add_all(OfferTarget(offer_id=offer.id, product_id=key) for key in product_ids)
    db.add_all(OfferTarget(offer_id=offer.id, category_id=key) for key in category_ids)


def best_promotions(
    db: Session, products: dict[UUID, Product], at: datetime, *, lock: bool = False
) -> dict[UUID, dict]:
    if not products:
        return {}
    categories = {product.category_id for product in products.values()}
    by_category: dict[UUID, list[Product]] = {}
    for product in products.values():
        by_category.setdefault(product.category_id, []).append(product)
    query = (
        select(Offer, OfferTarget.product_id, OfferTarget.category_id)
        .join(OfferTarget)
        .where(
            Offer.kind == "promotion",
            Offer.active,
            Offer.archived_at.is_(None),
            or_(
                OfferTarget.product_id.in_(products),
                OfferTarget.category_id.in_(categories),
            ),
        )
        .order_by(Offer.id)
    )
    if lock:
        query = query.with_for_update(read=True, of=Offer)
    best = {}
    for offer, product_id, category_id in db.execute(query):
        if promotion_state(offer, at) != "active":
            continue
        matched = (
            (products[product_id],) if product_id else by_category.get(category_id, ())
        )
        config = offer.configuration
        for product in matched:
            cents = promotion_price(
                product.price_cents, config["mode"], config["amount"]
            )
            candidate = (cents, config["starts_at"], offer.id)
            if product.id not in best or candidate < best[product.id]:
                best[product.id] = candidate
    return {
        product_id: {"id": offer_id, "price_cents": cents}
        for product_id, (cents, _, offer_id) in best.items()
    }


def best_promotion(
    db: Session, product: Product, now: datetime | None = None
) -> dict | None:
    return best_promotions(db, {product.id: product}, now or datetime.now(UTC)).get(
        product.id
    )
