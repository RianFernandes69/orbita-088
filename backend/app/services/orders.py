from datetime import UTC, datetime
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import func, select, text, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.core.access import PERMISSIONS
from app.models.access import User
from app.models.orders import Order, OrderEvent
from app.models.reviews import ReviewInvitation
from app.schemas.orders import OrderInput, StatusInput, TestOrderInput
from app.services.access import audit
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
    "is_test",
)


def next_status(order: Order) -> tuple[str, ...]:
    if order.status == "ready" and order.fulfillment == "delivery":
        return ("out_for_delivery", "cancelled")
    return TRANSITIONS.get(order.status, ())


def find_order(db: Session, key: UUID, *, lock: bool = False) -> Order:
    order = db.get(Order, key, with_for_update=lock)
    if not order or order.deleted_at is not None:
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
        .outerjoin(User, User.id == OrderEvent.actor_id)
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
                "action": event.action,
                "previous": event.previous,
                "status": event.status,
                "revision": event.revision,
                "reason": event.reason if privileged or (operational and event.action is None) else "",
                "created_at": event.created_at,
                "actor": name or "Cardápio Órbita",
            }
            for event, name in history
        ],
    }


def create_order(
    db: Session, actor: User, payload: OrderInput, request_id: str | None = None
) -> tuple[Order, bool]:
    request = payload.model_dump(
        mode="json", exclude={"idempotency_key", "quote_token"}
    )
    if payload.is_test and "orders:test" not in PERMISSIONS.get(actor.role, ()):
        audit(db, "access_denied", request_id, actor=actor.id, success=False)
        db.commit()
        raise HTTPException(403)
    if not payload.is_test:
        request.pop("is_test")  # Mantém a assinatura de pedidos anteriores à V9.8.8.
    # Preserva a assinatura de reenvios anteriores à confirmação de gratuidade.
    if not payload.free_delivery_confirmed:
        request.pop("free_delivery_confirmed")
    fingerprint = signature(request)
    lookup = select(Order).where(Order.idempotency_key == payload.idempotency_key)

    def replay(saved: Order | None) -> tuple[Order, bool]:
        if (
            not saved
            or saved.deleted_at is not None
            or saved.created_by != actor.id
            or saved.fingerprint != fingerprint
        ):
            raise HTTPException(409)
        return saved, False

    if saved := db.scalar(lookup.with_for_update()):
        return replay(saved)

    # A referência única no PostgreSQL arbitra inclusive inserções concorrentes.
    if not payload.external_reference or not any(c.isalnum() for c in payload.external_reference):
        raise HTTPException(422, detail="order_reference_required")

    reference = payload.external_reference.upper()
    if reference.startswith("ORB-") and (number := order_number(reference)) is not None:
        if db.scalar(select(Order.id).where(Order.number == number, Order.created_by.is_(None))) is not None:
            raise HTTPException(409, detail="order_already_registered")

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
            is_test=payload.is_test,
            status="pending",
            revision=1,
            **fields,
            **quote,
        )
        .on_conflict_do_nothing()
        .returning(Order)
    )
    if record is None:
        return replay(db.scalar(lookup.with_for_update()))
    db.add(
        OrderEvent(
            order_id=record.id,
            actor_id=actor.id,
            status="pending",
            revision=1,
            reason="",
            action="test_created" if payload.is_test else None,
        )
    )
    if record.is_test:
        audit(db, "order_test_created", request_id, actor=actor.id, order=record.id)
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


def manage_test_order(
    db: Session, actor: User, key: UUID, payload: TestOrderInput, *, remove: bool
) -> tuple[Order, bool]:
    order = db.get(Order, key, with_for_update=True)
    if order is None or (order.deleted_at is not None and not remove):
        raise HTTPException(404)

    action = "test_deleted" if remove else "test_classified"
    if order.revision == payload.revision + 1 and order.is_test and (
        (order.deleted_at is not None) == remove
    ):
        event = db.scalar(select(OrderEvent).where(
            OrderEvent.order_id == key,
            OrderEvent.revision == order.revision,
            OrderEvent.action == action,
            OrderEvent.actor_id == actor.id,
            OrderEvent.reason == payload.reason,
        ))
        if event is not None:
            return order, False
    if order.deleted_at is not None:
        raise HTTPException(404)
    if order.revision != payload.revision or order.is_test != remove:
        raise HTTPException(409)

    order.is_test = True
    order.revision += 1
    changed_at = datetime.now(UTC)
    if remove:
        order.deleted_at = changed_at
    db.execute(
        update(ReviewInvitation)
        .where(ReviewInvitation.order_id == key)
        .values(expires_at=func.least(ReviewInvitation.expires_at, changed_at))
    )
    db.add(OrderEvent(
        order_id=order.id,
        actor_id=actor.id,
        previous=order.status,
        status=order.status,
        revision=order.revision,
        reason=payload.reason,
        action=action,
    ))
    return order, True
