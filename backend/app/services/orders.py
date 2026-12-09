from datetime import UTC, datetime
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import select, text
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.core.access import PERMISSIONS
from app.models.access import User
from app.models.orders import Order, OrderEvent
from app.schemas.orders import OrderInput, StatusInput
from app.services.order_pricing import price_order, signature

TRANSITIONS = {
    "pending": ("confirmed", "cancelled"),
    "confirmed": ("preparing", "cancelled"),
    "preparing": ("ready", "cancelled"),
    "ready": ("completed", "cancelled"),
    "out_for_delivery": ("completed", "cancelled"),
}
SUMMARY = (
    "id",
    "customer",
    "status",
    "fulfillment",
    "payment",
    "total_cents",
    "created_at",
    "revision",
)


def next_status(order: Order) -> tuple[str, ...]:
    if order.status == "ready" and order.fulfillment == "delivery":
        return ("out_for_delivery", "cancelled")
    return TRANSITIONS.get(order.status, ())


def find_order(db: Session, key: UUID, *, lock: bool = False) -> Order:
    order = db.get(Order, key, with_for_update=lock)
    if not order:
        raise HTTPException(404)
    return order


def order_number(term: str) -> int | None:
    code = term.upper().removeprefix("ORB-").lstrip("0")
    if code.isascii() and code.isdecimal() and len(code) <= 19:
        number = int(code)
        if number <= 2**63 - 1:
            return number
    return None


TERMINAL_STATUSES = ("completed", "cancelled")


def can_read_order_pii(actor: User) -> bool:
    return "orders:read_pii" in PERMISSIONS.get(actor.role, ())


def order_summary(order: Order, actor: User) -> dict:
    summary = {key: getattr(order, key) for key in SUMMARY}
    if not can_read_order_pii(actor):
        summary["customer"] = (
            "Cliente" if order.status in TERMINAL_STATUSES else order.customer.split(maxsplit=1)[0]
        )
    return {**summary, "code": order.code}


def details(db: Session, order: Order, actor: User) -> dict:
    privileged = can_read_order_pii(actor)
    operational = order.status not in TERMINAL_STATUSES
    dispatch = order.fulfillment == "delivery" and order.status in {"ready", "out_for_delivery"}
    history = db.execute(
        select(OrderEvent, User.name)
        .join(User, User.id == OrderEvent.actor_id)
        .where(OrderEvent.order_id == order.id)
        .order_by(OrderEvent.revision)
    )
    return {
        **order_summary(order, actor),
        "phone": order.phone if privileged or dispatch else None,
        "address": order.address if privileged or dispatch else None,
        "note": order.note if privileged or operational else "",
        "external_reference": order.external_reference if privileged else None,
        "items": order.items if privileged or operational else [
            {**item, "note": ""} for item in order.items
        ],
        "completed_at": order.completed_at,
        "subtotal_cents": order.subtotal_cents,
        "delivery_cents": order.delivery_cents,
        "discount_cents": order.discount_cents,
        "next_statuses": next_status(order),
        "history": [
            {
                "previous": event.previous,
                "status": event.status,
                "revision": event.revision,
                "reason": event.reason if privileged or operational else "",
                "created_at": event.created_at,
                "actor": name,
            }
            for event, name in history
        ],
    }


def create_order(db: Session, actor: User, payload: OrderInput) -> tuple[Order, bool]:
    request = payload.model_dump(
        mode="json", exclude={"idempotency_key", "quote_token"}
    )
    fingerprint = signature(request)
    lookup = select(Order).where(Order.idempotency_key == payload.idempotency_key)

    def replay(saved: Order | None) -> tuple[Order, bool]:
        if (
            not saved
            or saved.created_by != actor.id
            or saved.fingerprint != fingerprint
        ):
            raise HTTPException(409)
        return saved, False

    if saved := db.scalar(lookup):
        return replay(saved)

    # Também serializa inserções de promoções ainda ausentes da consulta.
    db.execute(text("LOCK TABLE catalog_offers, catalog_offer_targets IN SHARE MODE"))
    quote = price_order(db, actor, payload)
    if quote.pop("quote_token") != payload.quote_token:
        raise HTTPException(409)
    fields = payload.model_dump(
        include={
            "external_reference",
            "customer",
            "phone",
            "address",
            "fulfillment",
            "payment",
            "note",
        }
    )
    record = db.scalar(
        insert(Order)
        .values(
            idempotency_key=payload.idempotency_key,
            created_by=actor.id,
            fingerprint=fingerprint,
            status="pending",
            revision=1,
            **fields,
            **quote,
        )
        .on_conflict_do_nothing()
        .returning(Order)
    )
    if record is None:
        return replay(db.scalar(lookup))
    db.add(
        OrderEvent(
            order_id=record.id,
            actor_id=actor.id,
            status="pending",
            revision=1,
            reason="",
        )
    )
    db.commit()
    return record, True


def transition(db: Session, actor: User, key: UUID, payload: StatusInput) -> Order:
    order = find_order(db, key, lock=True)
    if order.revision != payload.revision or payload.status not in next_status(order):
        raise HTTPException(409)
    if payload.status == "cancelled" and not payload.reason:
        raise HTTPException(422)
    previous = order.status
    order.status = payload.status
    order.revision += 1
    if order.status == "completed":
        order.completed_at = datetime.now(UTC)
    db.add(
        OrderEvent(
            order_id=order.id,
            actor_id=actor.id,
            previous=previous,
            status=order.status,
            revision=order.revision,
            reason=payload.reason,
        )
    )
    db.commit()
    return order
