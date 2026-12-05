from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.catalog import Category, Product
from app.models.merchandising import Offer
from app.schemas.merchandising import Combo, Promotion
from app.services.merchandising import promotion_price


def visible_groups(groups: list[dict]) -> list[dict]:
    result = []
    for group in groups:
        if not group["active"]:
            continue
        options = [
            {"name": option["name"], "surcharge_cents": option["surcharge_cents"]}
            for option in group["options"]
            if option["active"]
        ]
        result.append(
            {
                "name": group["name"],
                "kind": group["kind"],
                "minimum": group["minimum"],
                "maximum": group["maximum"],
                "options": options,
            }
        )
    return result


def compile_catalog(db: Session) -> dict:
    products = [
        {
            "id": str(product.id),
            "category_id": str(category.id),
            "name": product.name,
            "description": product.description,
            "image": product.image,
            "price_cents": product.price_cents,
            "groups": {
                "product": visible_groups(product.groups),
                "category": visible_groups(category.groups),
            },
        }
        for product, category in db.execute(
            select(Product, Category)
            .join(Category)
            .where(Product.active, Category.active)
            .order_by(Category.position, Product.position, Product.name, Product.id)
        )
    ]
    product_ids = {item["id"] for item in products}
    category_ids = {item["category_id"] for item in products}
    categories = [
        {"id": str(category.id), "name": category.name}
        for category in db.scalars(
            select(Category)
            .where(Category.active)
            .order_by(Category.position, Category.name)
        )
        if str(category.id) in category_ids
    ]
    offers = list(
        db.scalars(
            select(Offer)
            .where(Offer.active, Offer.archived_at.is_(None))
            .order_by(Offer.id)
        )
    )
    promotions = []
    combos = []
    for offer in offers:
        if offer.kind == "promotion":
            config = Promotion.model_validate(offer.configuration)
            if config.ends_at <= datetime.now(UTC):
                continue
            promotions.append(
                {
                    "id": str(offer.id),
                    "name": offer.name,
                    "mode": config.mode,
                    "amount": config.amount,
                    "starts_at": config.starts_at.isoformat(),
                    "ends_at": config.ends_at.isoformat(),
                    "product_ids": [
                        str(key)
                        for key in config.product_ids
                        if str(key) in product_ids
                    ],
                    "category_ids": [
                        str(key)
                        for key in config.category_ids
                        if str(key) in category_ids
                    ],
                }
            )
        elif offer.kind == "combo":
            combo = Combo.model_validate(offer.configuration)
            if any(str(item.product_id) not in product_ids for item in combo.fixed):
                continue
            choices = [
                {
                    "name": group.name,
                    "options": [
                        option.model_dump(mode="json")
                        for option in group.options
                        if str(option.product_id) in product_ids
                    ],
                }
                for group in combo.groups
            ]
            if any(not group["options"] for group in choices):
                continue
            combos.append(
                {
                    "id": str(offer.id),
                    "name": combo.name,
                    "description": combo.description,
                    "image": combo.image,
                    "price_cents": combo.price_cents,
                    "fixed": [item.model_dump(mode="json") for item in combo.fixed],
                    "groups": choices,
                }
            )
    return {
        "categories": categories,
        "products": products,
        "combos": combos,
        "promotions": promotions,
    }


def priced_catalog(snapshot: dict, at: datetime) -> dict:
    promotions = [
        item
        for item in snapshot["promotions"]
        if datetime.fromisoformat(item["starts_at"])
        <= at
        < datetime.fromisoformat(item["ends_at"])
    ]
    products = []
    for product in snapshot["products"]:
        base = product["price_cents"]
        candidates = [
            (
                promotion_price(base, rule["mode"], rule["amount"]),
                rule["starts_at"],
                rule["id"],
                rule["name"],
            )
            for rule in promotions
            if product["id"] in rule["product_ids"]
            or product["category_id"] in rule["category_ids"]
        ]
        winner = min(candidates, default=None)
        products.append(
            {
                **product,
                "effective_cents": winner[0] if winner else base,
                "promotion": winner[3] if winner else None,
            }
        )
    return {
        "categories": snapshot["categories"],
        "products": products,
        "combos": snapshot["combos"],
    }
