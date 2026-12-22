from datetime import date, timedelta
from decimal import Decimal
from secrets import token_urlsafe
from typing import Annotated, Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, Response
from pydantic import Field, StringConstraints, field_validator
from sqlalchemy import Date, cast, func, or_, select
from sqlalchemy.dialects.postgresql import insert

from app.api.access_dependencies import Database, require
from app.api.v1.auth import PrivateRoute
from app.api.v1.public_menu import PublicEnabled
from app.core.access import digest
from app.models.access import User
from app.models.orders import Order, format_order_code
from app.models.reviews import Review, ReviewInvitation
from app.schemas.access import Input
from app.schemas.merchandising import FORTALEZA
from app.services.access import allow_attempt, audit, now
from app.services.orders import find_order, order_number

Operator = Annotated[User, Depends(require("orders:operate"))]
Reader = Annotated[User, Depends(require("reviews:read"))]
Manager = Annotated[User, Depends(require("reviews:manage"))]
Rating = Annotated[Decimal, Field(ge=Decimal("0.5"), le=5, multiple_of=Decimal("0.5"))]
ReviewText = Annotated[
    str,
    StringConstraints(strip_whitespace=True, max_length=1000, pattern=r"^[^\x00]*$"),
]
Status = Literal["pending", "published", "rejected", "hidden"]

admin = APIRouter(
    prefix="/admin/reviews", tags=["Avaliações"], route_class=PrivateRoute
)
public = APIRouter(prefix="/reviews", tags=["Avaliações"], route_class=PrivateRoute)


class Submission(Input):
    token: Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9_-]{43}$")] | None = None
    rating: Rating
    name: Annotated[
        str,
        StringConstraints(
            strip_whitespace=True, max_length=60, pattern=r"^[^\x00]*$"
        ),
    ] = ""
    comment: ReviewText = ""

    @field_validator("rating", mode="before")
    @classmethod
    def numeric_rating(cls, value):
        if type(value) not in (int, float):
            raise ValueError("A nota deve ser numérica.")
        return value


class Moderation(Input):
    status: Status
    revision: Annotated[int, Field(ge=1)]
    reply: ReviewText = ""


def public_fields(review: Review) -> dict:
    return {
        "name": review.name or "Cliente anônimo",
        "rating": float(review.rating),
        "verified_purchase": review.order_id is not None,
        "comment": review.comment,
        "reply": review.reply,
    }


def commercial_review():
    return or_(Review.order_id.is_(None), Review.order_id.in_(select(Order.id).where(Order.is_test.is_(False))))


def indicators(db: Database, filters: list) -> dict:
    distribution = dict.fromkeys((step / 2 if step % 2 else step // 2 for step in range(1, 11)), 0)
    for rating, count in db.execute(
        select(Review.rating, func.count()).where(*filters).group_by(Review.rating)
    ):
        distribution[float(rating)] = count
    total = sum(distribution.values())
    return {
        "total": total,
        "average": sum(rating * count for rating, count in distribution.items()) / total
        if total
        else None,
        "distribution": distribution,
    }


@admin.post("/invitations/{order_id}", status_code=201)
def invite(
    order_id: UUID, actor: Operator, db: Database, request: Request, response: Response
):
    order = find_order(db, order_id, lock=True)
    if order.is_test or order.status != "completed" or db.scalar(select(Review.id).where(Review.order_id == order_id)):
        raise HTTPException(409)
    token = token_urlsafe(32)
    db.merge(
        ReviewInvitation(
            order_id=order_id,
            digest=digest(token),
            expires_at=now() + timedelta(days=30),
        )
    )
    audit(
        db,
        "review_invited",
        request.state.request_id,
        actor=actor.id,
        review_order=order_id,
    )
    db.commit()
    response.headers["Cache-Control"] = "no-store"
    return {"token": token}


@public.post("", status_code=201)
def submit(
    payload: Submission, _: PublicEnabled, db: Database, request: Request,
    idempotency_key: Annotated[UUID | None, Header()] = None,
):
    client = request.client.host if request.client else "unknown"
    if not allow_attempt(
        db, client, namespace="reviews:" if payload.token else "reviews-open:",
        global_limit=120 if payload.token else 30, client_limit=8 if payload.token else 3,
    ):
        raise HTTPException(429, headers={"Retry-After": "60"})
    if payload.token is None:
        db.execute(insert(Review).values(
            id=idempotency_key or uuid4(), order_id=None,
            name=payload.name, rating=payload.rating, comment=payload.comment,
            reply="", status="pending", revision=1, status_changed_at=now(),
        ).on_conflict_do_nothing(index_elements=[Review.id]))
        db.commit()
        return {"status": "pending"}
    key = digest(payload.token)
    order_id = db.scalar(
        select(ReviewInvitation.order_id).where(ReviewInvitation.digest == key)
    )
    if not order_id:
        raise HTTPException(422)
    order = db.get(Order, order_id, with_for_update=True)
    invitation = db.get(ReviewInvitation, order_id)
    if (
        order is None
        or order.is_test
        or order.status != "completed"
        or invitation is None
        or invitation.digest != key
        or invitation.expires_at <= now()
        or db.scalar(select(Review.id).where(Review.order_id == order_id)) is not None
    ):
        raise HTTPException(422)
    db.add(
        Review(
            id=order_id,
            order_id=order_id,
            name=payload.name,
            rating=payload.rating,
            comment=payload.comment,
            reply="",
            status="pending",
            status_changed_at=now(),
            revision=1,
        )
    )
    db.delete(invitation)
    db.commit()
    return {"status": "pending"}


@public.get("")
def published(
    _: PublicEnabled,
    db: Database,
    response: Response,
    offset: Annotated[int, Query(ge=0, le=100_000)] = 0,
):
    response.headers["Cache-Control"] = "no-store"
    filters = [Review.status == "published", commercial_review()]
    records = db.scalars(
        select(Review)
        .where(*filters)
        .order_by(Review.created_at.desc(), Review.id)
        .offset(offset)
        .limit(20)
    )
    return {
        **indicators(db, filters),
        "items": [public_fields(review) for review in records],
    }


@admin.get("")
def list_reviews(
    _: Reader,
    db: Database,
    status: Status | None = None,
    rating: Rating | None = None,
    start: date | None = None,
    end: date | None = None,
    q: Annotated[str, Query(max_length=120)] = "",
    offset: Annotated[int, Query(ge=0, le=100_000)] = 0,
):
    day = cast(func.timezone(FORTALEZA.key, Review.created_at), Date)
    filters = [commercial_review()]
    if status:
        filters.append(Review.status == status)
    if rating:
        filters.append(Review.rating == rating)
    if start and end and start > end:
        raise HTTPException(422)
    if start:
        filters.append(day >= start)
    if end:
        filters.append(day <= end)
    if term := q.strip():
        matching_orders = select(Order.id).where(Order.number == order_number(term))
        filters.append(
            or_(
                Review.name.icontains(term, autoescape=True),
                Review.comment.icontains(term, autoescape=True),
                Review.order_id.in_(matching_orders),
            )
        )
    records = db.execute(
        select(Review, Order.number)
        .outerjoin(Order)
        .where(*filters)
        .order_by(Review.created_at.desc(), Review.id)
        .offset(offset)
        .limit(20)
    )
    evolution = db.execute(
        select(day, func.count(), func.avg(Review.rating))
        .where(*filters)
        .group_by(day)
        .order_by(day.desc())
        .limit(90)
    )
    return {
        **indicators(db, filters),
        "pending": db.scalar(select(func.count()).where(*filters, Review.status == "pending")),
        "evolution": [
            {"date": d, "total": n, "average": float(avg)}
            for d, n, avg in reversed(evolution.all())
        ],
        "items": [
            {
                **public_fields(review),
                "id": review.id,
                "order_id": review.order_id,
                "code": format_order_code(number) if number is not None else None,
                "status": review.status,
                "revision": review.revision,
                "created_at": review.created_at,
            }
            for review, number in records
        ],
    }


@admin.patch("/{review_id}")
def moderate(
    review_id: UUID, payload: Moderation, actor: Manager, db: Database, request: Request
):
    order_id = db.execute(select(Review.order_id).where(Review.id == review_id)).one_or_none()
    if order_id is None:
        raise HTTPException(404)
    order_id = order_id[0]
    if order_id is not None and find_order(db, order_id, lock=True).is_test:
        raise HTTPException(404)
    review = db.get(Review, review_id, with_for_update=True)
    if not review:
        raise HTTPException(404)
    if review.revision != payload.revision:
        raise HTTPException(409)
    if review.status != payload.status:
        review.status_changed_at = now()
    review.status = payload.status
    review.reply = payload.reply
    review.revision += 1
    audit(
        db,
        "review_" + payload.status,
        request.state.request_id,
        actor=actor.id,
        review=review_id,
        review_order=order_id,
    )
    db.commit()
    return {"revision": review.revision}
