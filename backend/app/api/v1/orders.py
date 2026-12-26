from datetime import UTC, date, datetime, time, timedelta
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from sqlalchemy import Date, Integer, String, case, cast, extract, func, or_, select, text, tuple_
from sqlalchemy.engine import Connection

from app.api.access_dependencies import Database, require
from app.api.v1.auth import PrivateRoute
from app.core.access import PERMISSIONS
from app.models.access import User
from app.models.catalog import Category, Product
from app.models.merchandising import Offer
from app.models.orders import STATES, Order, format_order_code
from app.schemas.merchandising import FORTALEZA, Combo
from app.schemas.orders import OrderInput, QuoteInput, Status, StatusInput, TestOrderInput
from app.services.access import audit
from app.services.catalog_photos import photo_response
from app.services.order_pricing import price_order
from app.services.orders import (
    TERMINAL_STATUSES,
    can_read_order_pii,
    create_order,
    details,
    find_order,
    manage_test_order,
    order_number,
    order_summary,
    transition,
)


class OrderRoute(PrivateRoute):
    body_limit = 128 * 1024


router = APIRouter(prefix="/admin/orders", tags=["Pedidos"], route_class=OrderRoute)
Operator = Annotated[User, Depends(require("orders:operate"))]
TestOwner = Annotated[
    User, Depends(require("orders:test", max_auth_age=timedelta(minutes=15)))
]
Search = Annotated[str, Query(max_length=120)]
Limit = Annotated[int, Query(ge=1, le=100)]
Offset = Annotated[int, Query(ge=0, le=100_000)]


@router.get("")
def list_orders(
    actor: Operator,
    db: Database,
    q: Search = "",
    status: Status | Literal["active"] | None = None,
    fulfillment: Literal["pickup", "delivery"] | None = None,
    limit: Limit = 15,
    offset: Offset = 0,
):
    orders = select(Order).where(Order.deleted_at.is_(None))
    if term := q.strip():
        number = order_number(term)
        if number is not None and term.upper().startswith("ORB-"):
            orders = orders.where(Order.number == number)
        else:
            filters = [Order.number == number]
            if can_read_order_pii(actor):
                filters.extend([
                    Order.customer.icontains(term, autoescape=True),
                    Order.phone.contains(term, autoescape=True),
                    Order.external_reference.icontains(term, autoescape=True),
                    cast(Order.id, String).startswith(term, autoescape=True),
                ])
            else:
                filters.append(
                    Order.status.not_in(TERMINAL_STATUSES)
                    & func.substring(Order.customer, "^[^[:space:]]+").icontains(term, autoescape=True)
                )
            orders = orders.where(or_(*filters))
    if status == "active":
        orders = orders.where(Order.status.not_in(TERMINAL_STATUSES))
    elif status:
        orders = orders.where(Order.status == status)
    if fulfillment:
        orders = orders.where(Order.fulfillment == fulfillment)
    return {
        "total": db.scalar(select(func.count()).select_from(orders.subquery())),
        "items": [
            order_summary(order, actor)
            for order in db.scalars(
                orders.order_by(Order.created_at.desc(), Order.id.desc())
                .limit(limit)
                .offset(offset)
            )
        ],
    }


def product_entry(product: Product, category: Category) -> dict:
    return {
        "kind": "product",
        "id": product.id,
        "revision": product.revision,
        "name": product.name,
        "image": bool(product.image),
        "category_id": category.id,
        "category_name": category.name,
        "price_cents": product.price_cents,
        "available": product.active and category.active,
        "groups": {"product": product.groups, "category": category.groups},
    }


@router.get("/catalog/products/{key}/image")
def order_product_image(key: UUID, _: Operator, db: Database):
    asset = db.scalar(
        select(Product.image)
        .join(Category)
        .where(Product.id == key, Product.active, Category.active)
    )
    if not asset:
        raise HTTPException(404)
    return photo_response(db, asset)


@router.get("/catalog/combos/{key}/image")
def order_combo_image(key: UUID, _: Operator, db: Database):
    offer = db.scalar(
        select(Offer).where(
            Offer.id == key,
            Offer.kind == "combo",
            Offer.active,
            Offer.archived_at.is_(None),
        )
    )
    if not offer or not (asset := Combo.model_validate(offer.configuration).image):
        raise HTTPException(404)
    return photo_response(db, asset)


@router.get("/catalog")
def order_catalog(
    _: Operator,
    db: Database,
    kind: Literal["product", "combo"] = "product",
    q: Search = "",
    limit: Limit = 30,
    offset: Offset = 0,
):
    term = q.strip()
    if kind == "product":
        query = (
            select(Product, Category)
            .join(Category)
            .where(
                Product.active,
                Category.active,
                Product.name.icontains(term, autoescape=True),
            )
        )
        return {
            "total": db.scalar(select(func.count()).select_from(query.subquery())),
            "catalog_count": db.scalar(select(func.count()).select_from(Product)),
            "items": [
                product_entry(p, c)
                for p, c in db.execute(
                    query.order_by(
                        Category.position,
                        Category.name,
                        Category.id,
                        Product.position,
                        Product.name,
                        Product.id,
                    )
                    .limit(limit)
                    .offset(offset)
                )
            ],
        }

    query = select(Offer).where(
        Offer.kind == "combo",
        Offer.active,
        Offer.archived_at.is_(None),
        Offer.name.icontains(term, autoescape=True),
    )
    offers = [
        (offer, Combo.model_validate(offer.configuration))
        for offer in db.scalars(
            query.order_by(Offer.name, Offer.id).limit(limit).offset(offset)
        )
    ]
    keys = {option.product_id for _, combo in offers for option in combo.fixed}
    keys.update(
        option.product_id
        for _, combo in offers
        for group in combo.groups
        for option in group.options
    )
    products = {
        p.id: product_entry(p, c)
        for p, c in db.execute(
            select(Product, Category).join(Category).where(Product.id.in_(keys))
        )
    }

    def option_entry(option):
        return {"product": products.get(option.product_id), **option.model_dump()}

    return {
        "total": db.scalar(select(func.count()).select_from(query.subquery())),
        "items": [
            {
                "kind": "combo",
                "id": offer.id,
                "revision": offer.revision,
                "name": offer.name,
                "image": bool(combo.image),
                "price_cents": combo.price_cents,
                "fixed": [option_entry(option) for option in combo.fixed],
                "groups": [
                    {
                        "name": group.name,
                        "options": [option_entry(option) for option in group.options],
                    }
                    for group in combo.groups
                ],
            }
            for offer, combo in offers
        ],
    }


def start_metrics_snapshot(db: Database) -> None:
    # Dependência da rota executada antes da autorização e da primeira consulta.
    db.connection(execution_options={"isolation_level": "REPEATABLE READ"})


@router.get("/metrics", dependencies=[Depends(start_metrics_snapshot)])
def metrics(
    actor: Operator,
    db: Database,
    period: Literal["today", "yesterday", "week", "month30", "month", "custom"] = "today",
    start: date | None = None,
    end: date | None = None,
):
    today = datetime.now(FORTALEZA).date()
    if period == "custom":
        if (
            not start
            or not end
            or end < start
            or (end - start).days > 365
            or start < date(1900, 1, 1)
            or end == date.max
        ):
            raise HTTPException(422)
    else:
        start = {
            "today": today,
            "yesterday": today - timedelta(days=1),
            "week": today - timedelta(days=6),
            "month30": today - timedelta(days=29),
            "month": today.replace(day=1),
        }[period]
        end = start if period == "yesterday" else today
    finance = "orders:finance" in PERMISSIONS.get(actor.role, ())
    return period_metrics(db.connection(), start, end, finance)


def period_metrics(db: Connection, start: date, end: date, finance: bool) -> dict:
    def midnight(day):
        return datetime.combine(day, time.min, FORTALEZA).astimezone(UTC)

    duration = (end - start).days + 1
    previous_start = start - timedelta(days=duration)
    since, until, previous_since = midnight(start), midnight(end + timedelta(days=1)), midnight(previous_start)
    commercial = Order.is_test.is_(False)
    in_period = (commercial, Order.created_at >= since, Order.created_at < until)
    previous_period = (commercial, Order.created_at >= previous_since, Order.created_at < since)
    local_created = func.timezone(FORTALEZA.key, Order.created_at)
    created_day = cast(local_created, Date)
    hour = cast(extract("hour", local_created), Integer)
    dimensions = [created_day, Order.status, hour, Order.fulfillment]
    if finance:
        dimensions.append(Order.payment)
    distributions = [{} for _ in dimensions]
    for *values, count in db.execute(
        select(*dimensions, func.count()).where(*in_period).group_by(
            func.grouping_sets(*(tuple_(dimension) for dimension in dimensions))
        )
    ):
        # Todas as dimensões são NOT NULL. GROUPING SETS preenche as demais com NULL.
        for distribution, value in zip(distributions, values, strict=True):
            if value is not None:
                distribution[value] = count
                break
    order_days, statuses, hours, fulfillment = distributions[:4]
    counts = dict.fromkeys(STATES, 0) | statuses
    daily = [
        {"date": day, "orders": order_days.get(day, 0)}
        for day in (start + timedelta(days=offset) for offset in range(duration))
    ]
    previous_total, previous_cancelled = db.execute(
        select(func.count(), func.count().filter(Order.status == "cancelled")).where(*previous_period)
    ).one()
    recent = db.execute(
        select(Order.id, Order.number, Order.status, Order.created_at)
        .where(*in_period)
        .order_by(Order.created_at.desc(), Order.id.desc())
        .limit(5)
    )
    result = {
        "total": sum(counts.values()),
        "period": {"start": start, "end": end, "timezone": FORTALEZA.key},
        "previous": {
            "start": previous_start, "end": start - timedelta(days=1),
            "total": previous_total,
            "cancellation_rate": previous_cancelled / previous_total if previous_total else None,
        },
        "cancellation_rate": counts["cancelled"] / sum(counts.values()) if any(counts.values()) else None,
        "daily": daily,
        "hours": hours,
        "fulfillment": fulfillment,
        "counts": counts,
        "recent": [
            {
                "id": key,
                "code": format_order_code(number),
                "status": status,
                "created_at": created,
            }
            for key, number, status, created in recent
        ],
    }
    if finance:
        completion = (commercial, Order.status == "completed")
        completed_day = cast(func.timezone(FORTALEZA.key, Order.completed_at), Date)
        bucket = case((Order.completed_at >= since, completed_day))
        revenue_days = {}
        last_completed = last_revenue = 0
        for day, count, revenue in db.execute(
            select(bucket, func.count(), func.sum(Order.total_cents))
            .where(*completion, Order.completed_at >= previous_since, Order.completed_at < until)
            .group_by(bucket)
        ):
            if day is None:
                last_completed, last_revenue = count, int(revenue)
            else:
                revenue_days[day] = (count, int(revenue))
        for row in daily:
            row["completed"], row["revenue_cents"] = revenue_days.get(row["date"], (0, 0))
        completed = sum(row["completed"] for row in daily)
        revenue = sum(row["revenue_cents"] for row in daily)
        result["previous"].update(
            completed=last_completed, revenue_cents=int(last_revenue),
            average_cents=(2 * int(last_revenue) + last_completed) // (2 * last_completed) if last_completed else 0,
        )
        products = db.execute(
            text("""
                WITH totals AS (
                    SELECT item->>'kind' AS kind, item->>'catalog_id' AS catalog_id,
                        (array_agg(item->>'name' ORDER BY completed_at DESC, number DESC,
                            line.position DESC))[1] AS name,
                        sum((item->>'quantity')::integer) AS quantity,
                        sum((item->>'line_cents')::bigint) AS revenue_cents
                    FROM admin_orders
                    CROSS JOIN LATERAL (
                        SELECT entry.item, entry.position
                        FROM jsonb_array_elements(items) WITH ORDINALITY AS entry(item, position)
                        -- Expõe um limite ao planejador sem descartar itens do snapshot.
                        LIMIT jsonb_array_length(items)
                    ) AS line
                    WHERE NOT is_test AND status = 'completed'
                        AND completed_at >= :since AND completed_at < :until
                    GROUP BY 1, 2
                ), ranked AS (
                    SELECT *, row_number() OVER (ORDER BY quantity DESC, name, catalog_id, kind) AS by_quantity,
                        row_number() OVER (ORDER BY revenue_cents DESC, name, catalog_id, kind) AS by_revenue
                    FROM totals
                )
                SELECT name, quantity, revenue_cents, by_quantity, by_revenue
                FROM ranked WHERE by_quantity <= 10 OR by_revenue <= 10
            """),
            {"since": since, "until": until},
        ).mappings().all()

        def ranking(column):
            return [
                {"name": row["name"], "quantity": row["quantity"], "revenue_cents": int(row["revenue_cents"])}
                for row in sorted(products, key=lambda row: row[column])
                if row[column] <= 10
            ]

        result.update(
            revenue_cents=revenue,
            reconciled_cents=None,
            payment=distributions[4],
            completed=completed,
            top_products=ranking("by_quantity"),
            top_product_revenue=ranking("by_revenue"),
            average_cents=(2 * revenue + completed) // (2 * completed)
            if completed
            else 0,
        )
    return result


@router.post("/quote")
def quote_order(payload: QuoteInput, actor: Operator, db: Database):
    return price_order(db, actor, payload)


@router.post("", status_code=201)
def register_order(
    payload: OrderInput, actor: Operator, db: Database, response: Response, request: Request
):
    order, created = create_order(db, actor, payload, request.state.request_id)
    if not created:
        response.status_code = 200
    return details(db, order, actor)


@router.get("/{order_id}")
def detail_order(order_id: UUID, actor: Operator, db: Database):
    return details(db, find_order(db, order_id), actor)


@router.patch("/{order_id}/status")
def change_status(order_id: UUID, payload: StatusInput, actor: Operator, db: Database):
    return details(db, transition(db, actor, order_id, payload), actor)


@router.patch("/{order_id}/test")
def classify_test(order_id: UUID, payload: TestOrderInput, actor: TestOwner, db: Database, request: Request):
    order, changed = manage_test_order(db, actor, order_id, payload, remove=False)
    if changed:
        audit(db, "order_test_classified", request.state.request_id, actor=actor.id, order=order.id)
    result = details(db, order, actor)
    if changed:
        db.commit()
    return result


@router.post("/{order_id}/test/delete", status_code=204)
def delete_test(order_id: UUID, payload: TestOrderInput, actor: TestOwner, db: Database, request: Request):
    order, changed = manage_test_order(db, actor, order_id, payload, remove=True)
    if changed:
        audit(db, "order_test_deleted", request.state.request_id, actor=actor.id, order=order.id)
        db.commit()
