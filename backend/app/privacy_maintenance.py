"""Simula ou executa manutenção de dados conforme política aprovada."""

import argparse
import hashlib
import json
from datetime import UTC, date, datetime, time
from uuid import UUID

from sqlalchemy import delete, func, or_, select, update
from sqlalchemy.orm import Session
from sqlalchemy.engine import make_url

from app.core.config import Settings
from app.core.diagnostics import safe_traceback
from app.db.session import build_engine
from app.models.access import AuditEvent, LoginSession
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
    held_reviews: set[UUID] | None = None,
    published_before: date | None = None,
    audit_before: date | None = None,
    manifest: dict | None = None,
) -> dict[str, int]:
    now = datetime.now(UTC)
    counts: dict[str, int] = {}
    if batch < 1:
        raise ValueError("Limite de lote inválido.")
    held_reviews = held_reviews or set()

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
        if apply or manifest is not None:
            selection = orders.order_by(Order.id).limit(batch)
            if apply:
                selection = selection.with_for_update(skip_locked=True)
            rows = list(db.scalars(selection))
            if manifest is not None:
                manifest["orders"] = [(str(row.id), row.revision) for row in rows]
        if apply:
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
            Review.status.in_(("rejected", "hidden")),
            Review.status_changed_at < cutoff(reviews_before),
            Review.id.not_in(held_reviews),
            or_(Review.order_id.is_(None), Review.order_id.not_in(held_orders)),
        )
        if apply or manifest is not None:
            selection = reviews.order_by(Review.id).limit(batch)
            if apply:
                selection = selection.with_for_update(skip_locked=True)
            rows = list(db.scalars(selection))
            if manifest is not None:
                manifest["reviews"] = [(str(row.id), row.revision) for row in rows]
        if apply:
            for review in rows:
                review.name = "Cliente"
                review.comment = review.reply = ""
                if review.status != "hidden":
                    review.status_changed_at = now
                review.status = "hidden"
                review.revision += 1
                review.privacy_redacted_at = now
            counts["reviews"] = len(rows)
        else:
            counts["reviews"] = db.scalar(select(func.count()).select_from(reviews.subquery()))

    if published_before is not None:
        counts["published_for_review"] = db.scalar(select(func.count()).select_from(Review).where(
            Review.status == "published",
            Review.status_changed_at < cutoff(published_before),
            Review.id.not_in(held_reviews),
            or_(Review.order_id.is_(None), Review.order_id.not_in(held_orders)),
        ))

    if audit_before is not None:
        counts["audit_for_review"] = db.scalar(
            select(func.count()).select_from(AuditEvent).where(AuditEvent.created_at < cutoff(audit_before))
        )

    if purge_expired:
        for label, model, expires in (
            ("sessions", LoginSession, LoginSession.expires_at),
            ("invitations", ReviewInvitation, ReviewInvitation.expires_at),
        ):
            key = model.__mapper__.primary_key[0]
            filters = [expires <= now]
            if model is ReviewInvitation:
                filters.append(key.not_in(held_orders))
            if apply or manifest is not None:
                candidates = select(key, expires).where(*filters).order_by(key).limit(batch)
                if apply:
                    candidates = candidates.with_for_update(skip_locked=True)
                rows = db.execute(candidates).all()
                if manifest is not None:
                    manifest[label] = [(str(identifier), expiration.isoformat()) for identifier, expiration in rows]
            if apply:
                counts[label] = db.execute(delete(model).where(key.in_([row[0] for row in rows]))).rowcount
            else:
                counts[label] = db.scalar(select(func.count()).select_from(model).where(*filters))
    return counts


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--orders-before", type=date.fromisoformat)
    parser.add_argument("--reviews-before", type=date.fromisoformat)
    parser.add_argument("--audit-before", type=date.fromisoformat)
    parser.add_argument("--published-before", type=date.fromisoformat)
    parser.add_argument("--hold-review", type=UUID, action="append", default=[])
    parser.add_argument("--hold-order", type=UUID, action="append", default=[])
    parser.add_argument("--purge-expired", action="store_true")
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--batch", type=int, default=500)
    parser.add_argument("--confirm-database")
    parser.add_argument("--confirm-manifest")
    parser.add_argument("--authorization-reference")
    options = parser.parse_args()
    if not (options.orders_before or options.reviews_before or options.published_before or options.audit_before or options.purge_expired):
        parser.error("Informe o escopo autorizado para a operação.")
    engine = None
    try:
        settings = Settings()
        if options.apply:
            if not (options.authorization_reference or "").strip():
                raise ValueError("Informe a referência da autorização administrativa específica.")
            if settings.database_url is None:
                raise ValueError("Banco não configurado.")
            url = make_url(settings.database_url.get_secret_value())
            if url.host not in {"localhost", "127.0.0.1", "::1"} or options.confirm_database != url.database:
                raise ValueError("A aplicação exige banco local isolado e confirmação explícita.")
        engine = build_engine(settings)
        if engine is None:
            raise ValueError("Banco não configurado.")
        manifest = {
            "database": str(engine.url),
            "schema": settings.database_schema,
            "orders_before": str(options.orders_before),
            "reviews_before": str(options.reviews_before),
            "published_before": str(options.published_before),
            "audit_before": str(options.audit_before),
            "purge_expired": options.purge_expired,
            "held_orders": sorted(map(str, options.hold_order)),
            "held_reviews": sorted(map(str, options.hold_review)),
            "batch": options.batch,
        }
        with Session(engine) as db:
            manifest["effective_database"] = db.scalar(select(func.current_database()))
            manifest["effective_schema"] = db.scalar(select(func.current_schema()))
            if manifest["effective_database"] != engine.url.database:
                raise ValueError("Identidade do banco divergente.")
            counts = maintain(
                db,
                orders_before=options.orders_before,
                reviews_before=options.reviews_before,
                purge_expired=options.purge_expired,
                held_orders=set(options.hold_order),
                apply=options.apply,
                batch=options.batch,
                held_reviews=set(options.hold_review),
                published_before=options.published_before,
                audit_before=options.audit_before,
                manifest=manifest,
            )
            digest = hashlib.sha256(json.dumps(manifest, sort_keys=True).encode()).hexdigest()
            if options.apply:
                if options.confirm_manifest != digest:
                    raise ValueError("Manifesto divergente ou sem confirmação. Transação revertida.")
                db.commit()
        selected = {name: len(manifest[name]) for name in ("orders", "reviews", "sessions", "invitations") if name in manifest}
        print(json.dumps({"mode": "apply" if options.apply else "dry-run", "manifest_sha256": digest,
                          "selected": selected, **counts}))
    except Exception as exc:
        raise SystemExit(safe_traceback(exc)) from None
    finally:
        if engine is not None:
            engine.dispose()


if __name__ == "__main__":
    main()
