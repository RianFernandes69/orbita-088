from dataclasses import dataclass
from datetime import UTC, datetime
from hashlib import sha256
from json import dumps
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.access import PERMISSIONS
from app.models.access import User
from app.models.catalog import Category, Product
from app.models.merchandising import Offer
from app.schemas.merchandising import Combo
from app.schemas.orders import CatalogLine, OptionSelection, OrderLine, QuoteInput
from app.services.merchandising import best_promotions

MAX_ORDER_CENTS = 99_999_999


def signature(value: dict) -> str:
    return sha256(
        dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode()
    ).hexdigest()


def option_snapshot(
    product: Product, category: Category, selections: list[OptionSelection], preset=None
):
    groups = {
        (source, index): group
        for source, collection in (
            ("product", product.groups),
            ("category", category.groups),
        )
        for index, group in enumerate(collection)
        if group["active"]
    }
    selected = {
        (selection.source, selection.group): selection.options
        for selection in selections
    }
    if len(selected) != len(selections) or selected.keys() - groups.keys():
        raise HTTPException(422)
    included = None
    if preset and preset.variation:
        included = next(
            (
                key
                for key, group in groups.items()
                if group["kind"] == "variation"
                and group["name"] == preset.variant_group
                and any(
                    option["active"] and option["name"] == preset.variation
                    for option in group["options"]
                )
            ),
            None,
        )
        if included is None:
            raise HTTPException(409)
        if included in selected and selected[included] != [preset.variation]:
            raise HTTPException(422)
        selected[included] = [preset.variation]
    snapshot = []
    extra = 0
    for key, group in groups.items():
        chosen = selected.get(key, [])
        active = {
            option["name"]: option for option in group["options"] if option["active"]
        }
        if (
            not group["minimum"] <= len(chosen) <= group["maximum"]
            or len(set(chosen)) != len(chosen)
            or set(chosen) - active.keys()
        ):
            raise HTTPException(422)
        for name in chosen:
            cents = active[name]["surcharge_cents"]
            snapshot.append(
                {
                    "group": group["name"],
                    "source": key[0],
                    "kind": group["kind"],
                    "name": name,
                    "surcharge_cents": cents,
                    "included": key == included,
                }
            )
            if key != included:
                extra += cents
    return snapshot, extra


@dataclass
class PricingCatalog:
    products: dict
    combos: dict


def catalog_for_order(db: Session, lines: list[OrderLine]) -> PricingCatalog:
    combo_ids = {line.catalog_id for line in lines if line.kind == "combo"}
    combos = (
        {
            offer.id: (offer, Combo.model_validate(offer.configuration))
            for offer in db.scalars(
                select(Offer)
                .where(Offer.id.in_(combo_ids), Offer.kind == "combo")
                .order_by(Offer.id)
                .with_for_update(read=True)
            )
        }
        if combo_ids
        else {}
    )
    product_ids = {line.catalog_id for line in lines if line.kind == "product"}
    for _, combo in combos.values():
        product_ids.update(option.product_id for option in combo.fixed)
        product_ids.update(
            option.product_id for group in combo.groups for option in group.options
        )
    products = {
        product.id: (product, category)
        for product, category in db.execute(
            select(Product, Category)
            .join(Category)
            .where(Product.id.in_(product_ids))
            .order_by(Product.id)
            .with_for_update(read=True, of=(Product, Category))
        )
    }
    return PricingCatalog(products, combos)


def available_product(catalog: PricingCatalog, key: UUID) -> tuple[Product, Category]:
    result = catalog.products.get(key)
    if not result or not result[0].active or not result[1].active:
        raise HTTPException(409)
    return result


def combo_components(catalog: PricingCatalog, combo: Combo, line: CatalogLine):
    supplied = {
        (choice.group, choice.option): choice.selections for choice in line.components
    }
    allowed = {(-1, index) for index in range(len(combo.fixed))}
    picked = [(-1, index, option) for index, option in enumerate(combo.fixed)]
    if len(supplied) != len(line.components):
        raise HTTPException(422)
    for index, group in enumerate(combo.groups):
        options = [
            option
            for g, option in supplied
            if g == index and option < len(group.options)
        ]
        if len(options) != 1:
            raise HTTPException(422)
        selected = options[0]
        allowed.add((index, selected))
        picked.append((index, selected, group.options[selected]))
    if supplied.keys() - allowed:
        raise HTTPException(422)
    subtotal = 0
    snapshot = []
    for group, index, option in picked:
        product, category = available_product(catalog, option.product_id)
        choices, extra = option_snapshot(
            product, category, supplied.get((group, index), []), option
        )
        subtotal += extra * option.quantity
        snapshot.append(
            {
                "catalog_id": str(product.id),
                "name": product.name,
                "category": category.name,
                "quantity": option.quantity,
                "base_cents": product.price_cents,
                "choices": choices,
                "group": combo.groups[group].name if group >= 0 else None,
            }
        )
    return snapshot, subtotal


def price_order(
    db: Session, actor: User, payload: QuoteInput, *, at: datetime | None = None
) -> dict:
    if payload.discount_cents and "orders:discount" not in PERMISSIONS.get(
        actor.role, ()
    ):
        raise HTTPException(403)
    free_delivery = payload.fulfillment == "delivery" and payload.delivery_cents == 0
    if free_delivery != payload.free_delivery_confirmed:
        raise HTTPException(422, detail="invalid_delivery_confirmation")
    catalog = catalog_for_order(db, payload.lines)
    relevant = {
        line.catalog_id: available_product(catalog, line.catalog_id)[0]
        for line in payload.lines
        if line.kind == "product"
    }
    promotions = best_promotions(db, relevant, at or datetime.now(UTC), lock=True)
    items = []
    for line in payload.lines:
        choices = components = []
        promotion_id = None
        if line.kind == "product":
            product, category = available_product(catalog, line.catalog_id)
            if product.revision != line.revision:
                raise HTTPException(409)
            name, base = product.name, product.price_cents
            choices, extra = option_snapshot(product, category, line.selections)
            promotion = promotions.get(product.id)
            if promotion:
                promotion_id = str(promotion["id"])
            unit = (promotion["price_cents"] if promotion else base) + extra
        else:
            match = catalog.combos.get(line.catalog_id)
            if (
                not match
                or not match[0].active
                or match[0].archived_at
                or match[0].revision != line.revision
            ):
                raise HTTPException(409)
            _, combo = match
            name, base = combo.name, combo.price_cents
            components, extra = combo_components(catalog, combo, line)
            unit = base + extra
        items.append(
            {
                "kind": line.kind,
                "catalog_id": str(line.catalog_id),
                "name": name,
                "quantity": line.quantity,
                "note": line.note,
                "base_cents": base,
                "unit_cents": unit,
                "line_cents": line.quantity * unit,
                "promotion_id": promotion_id,
                "choices": choices,
                "components": components,
            }
        )
    subtotal = sum(line["line_cents"] for line in items)
    total = subtotal - payload.discount_cents + payload.delivery_cents
    if payload.discount_cents > subtotal or max(subtotal, total) > MAX_ORDER_CENTS:
        raise HTTPException(422)
    quote = {
        "items": items,
        "subtotal_cents": subtotal,
        "delivery_cents": payload.delivery_cents,
        "discount_cents": payload.discount_cents,
        "total_cents": total,
    }
    return {**quote, "quote_token": signature(quote)}
