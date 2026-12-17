"""Simula ou executa manutenção de dados conforme política aprovada."""

import argparse
import json
from datetime import UTC, date, datetime, time
from uuid import UUID

from sqlalchemy import delete, func, or_, select, update
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.diagnostics import safe_traceback
from app.db.session import build_engine
from app.models.access import LoginSession
from app.models.orders import Order, OrderEvent
from app.models.reviews import Review, ReviewInvitation
from app.schemas.merchandising import FORTALEZA


def cutoff(day: date) -> datetime:
    return datetime.combine(day, time.min, FORTALEZA).astimezone(UTC)


def maintain(
    db: Session,
    *,
    orders_before: date | None,
    reviews_before: date | None,
    purge_expired: bool,
    held_orders: set[UUID],
    apply: bool,
    batch: int = 500,
) -> dict[str, int]:
    now = datetime.now(UTC)
    counts: dict[str, int] = {}

    if orders_before is not None:
        terminal_at = (
            select(func.max(OrderEvent.created_at))
            .where(OrderEvent.order_id == Order.id, OrderEvent.status == "cancelled")
            .scalar_subquery()
        )
        orders = select(Order).where(
            Order.privacy_redacted_at.is_(None),
            (
                (Order.status == "completed") & (Order.completed_at < cutoff(orders_before))
                | (Order.status == "cancelled") & (terminal_at < cutoff(orders_before))
            ),
            Order.id.not_in(held_orders),
        )
        if apply:
            rows = list(db.scalars(orders.order_by(Order.id).limit(batch).with_for_update(skip_locked=True)))
            for order in rows:
                order.customer = "Cliente"
                order.phone = order.address = order.external_reference = None
                order.note = ""
                order.items = [{**item, "note": ""} for item in order.items]
                # Invalida a repetição da carga anterior sem reutilizar sua chave.
                order.fingerprint = "redacted:" + order.id.hex
                order.privacy_redacted_at = now
            if rows:
                db.execute(
                    update(OrderEvent)
                    .where(OrderEvent.order_id.in_([order.id for order in rows]))
                    .values(reason="")
                )
            counts["orders"] = len(rows)
        else:
            counts["orders"] = db.scalar(select(func.count()).select_from(orders.subquery()))

    if reviews_before is not None:
        reviews = select(Review).where(
            Review.privacy_redacted_at.is_(None),
            Review.created_at < cutoff(reviews_before),
            or_(Review.order_id.is_(None), Review.order_id.not_in(held_orders)),
        )
        if apply:
            rows = list(db.scalars(
                reviews.order_by(Review.id).limit(batch).with_for_update(skip_locked=True)
            ))
            for review in rows:
                review.name = "Cliente"
                review.comment = review.reply = ""
                review.status = "hidden"
                review.revision += 1
                review.privacy_redacted_at = now
            counts["reviews"] = len(rows)
        else:
            counts["reviews"] = db.scalar(select(func.count()).select_from(reviews.subquery()))

    if purge_expired:
        for label, model, expires in (
            ("sessions", LoginSession, LoginSession.expires_at),
            ("invitations", ReviewInvitation, ReviewInvitation.expires_at),
        ):
            if apply:
                counts[label] = db.execute(delete(model).where(expires <= now)).rowcount
            else:
                counts[label] = db.scalar(
                    select(func.count()).select_from(model).where(expires <= now)
                )
    return counts


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--orders-before", type=date.fromisoformat)
    parser.add_argument("--reviews-before", type=date.fromisoformat)
    parser.add_argument("--hold-order", type=UUID, action="append", default=[])
    parser.add_argument("--purge-expired", action="store_true")
    parser.add_argument("--apply", action="store_true")
    options = parser.parse_args()
    if not (options.orders_before or options.reviews_before or options.purge_expired):
        parser.error("Informe o escopo autorizado para a operação.")
    try:
        engine = build_engine(Settings())
        if engine is None:
            raise ValueError("Banco não configurado.")
        with Session(engine) as db:
            counts = maintain(
                db,
                orders_before=options.orders_before,
                reviews_before=options.reviews_before,
                purge_expired=options.purge_expired,
                held_orders=set(options.hold_order),
                apply=options.apply,
            )
            if options.apply:
                db.commit()
        print(json.dumps({"mode": "apply" if options.apply else "dry-run", **counts}))
    except Exception as exc:
        raise SystemExit(safe_traceback(exc)) from None


if __name__ == "__main__":
    main()
