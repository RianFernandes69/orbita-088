from datetime import UTC, date, datetime
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy import Date, String, cast, func, or_, select, update
from sqlalchemy.orm import aliased
from sqlalchemy.exc import IntegrityError

from app.api.access_dependencies import Database, require
from app.api.v1.auth import PrivateRoute
from app.core.access import hash_password
from app.models.access import AuditEvent, EmployeeInvitation, User, UserMfa
from app.models.catalog import Category, Product
from app.models.merchandising import Offer
from app.models.orders import Order, format_order_code
from app.schemas.merchandising import FORTALEZA
from app.schemas.access import AuditView, Role, UserCreate, UserEdit, UserView
from app.services.access import (
    audit,
    is_last_owner,
    lock_administration,
    revoke_sessions,
)

# AUTORIZAÇÃO E PAGINAÇÃO

router = APIRouter(prefix="/admin", tags=["Administração"], route_class=PrivateRoute)
Reader = Annotated[User, Depends(require("users:read"))]
Writer = Annotated[User, Depends(require("users:write"))]
Auditor = Annotated[User, Depends(require("audit:read"))]
Limit = Annotated[int, Query(ge=1, le=100)]
Offset = Annotated[int, Query(ge=0, le=100_000)]


def serialize_admin(db: Database) -> None:
    lock_administration(db)


MUTATION = [Depends(serialize_admin)]


def get_user(db: Database, user_id: UUID, lock: bool = False) -> User:
    user = db.get(User, user_id, with_for_update=lock)
    if not user or user.deleted_at is not None:
        raise HTTPException(404)
    return user


def require_team_scope(actor: User, role: str, *, delegated: bool = False) -> None:
    if actor.role != "OWNER" and (role != "EMPLOYEE" or delegated):
        raise HTTPException(403)


def commit_user(db: Database) -> None:
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        if getattr(exc.orig, "sqlstate", None) == "23505":
            raise HTTPException(409) from None
        raise


# ROTAS DE GERENCIAMENTO


@router.get("/users", response_model=list[UserView])
def users(
    actor: Reader, db: Database, limit: Limit = 25, offset: Offset = 0,
    q: Annotated[str, Query(max_length=254)] = "", active: bool | None = None, role: Role | None = None,
):
    query = select(User).where(User.deleted_at.is_(None))
    if actor.role != "OWNER":
        query = query.where(User.role == "EMPLOYEE", User.delegated_permissions == [])
    if role is not None:
        query = query.where(User.role == role)
    if active is not None:
        query = query.where(User.active.is_(active))
    term = q.strip()
    if term:
        query = query.where(or_(User.name.icontains(term, autoescape=True),
                                User.email.icontains(term, autoescape=True)))
    return db.scalars(query.order_by(User.created_at, User.id).limit(limit).offset(offset)).all()


@router.get("/users/{user_id}", response_model=UserView)
def user_details(user_id: UUID, actor: Reader, db: Database):
    user = get_user(db, user_id)
    require_team_scope(actor, user.role, delegated=bool(user.delegated_permissions))
    return user


@router.post("/users", response_model=UserView, status_code=201, dependencies=MUTATION)
def create_user(payload: UserCreate, actor: Writer, db: Database, request: Request):
    require_team_scope(actor, payload.role)
    user = User(
        name=payload.name,
        email=payload.email,
        role=payload.role,
        password_hash=hash_password(payload.password),
    )
    db.add(user)
    try:
        db.flush()
    except IntegrityError as exc:
        db.rollback()
        if getattr(exc.orig, "sqlstate", None) == "23505":
            raise HTTPException(409) from None
        raise
    audit(
        db, "user_created", request.state.request_id, actor=actor.id, resource=user.id
    )
    db.commit()
    return user


@router.patch("/users/{user_id}", response_model=UserView, dependencies=MUTATION)
def edit_user(
    user_id: UUID, payload: UserEdit, actor: Writer, db: Database, request: Request
):
    user = get_user(db, user_id, lock=True)
    if (
        payload.role is not None
        and payload.role != user.role
        and is_last_owner(db, user)
    ):
        raise HTTPException(409)
    require_team_scope(actor, user.role, delegated=bool(user.delegated_permissions))
    if payload.role is not None and payload.role != user.role:
        require_team_scope(actor, payload.role)
        if actor.id == user.id:
            raise HTTPException(403)
    next_role = payload.role or user.role
    grants = user.delegated_permissions
    if payload.delegated_permissions is not None:
        if actor.role != "OWNER" or next_role != "EMPLOYEE":
            raise HTTPException(403)
        grants = sorted(set(payload.delegated_permissions))
    if next_role != "EMPLOYEE":
        grants = []
    permissions_changed = grants != user.delegated_permissions
    restricted = (
        permissions_changed
        or (payload.email is not None and payload.email != user.email)
        or (payload.role is not None and payload.role != user.role)
    )
    if restricted:
        revoke_sessions(db, user)
    if payload.role is not None and payload.role != user.role:
        audit(
            db,
            "role_changed",
            request.state.request_id,
            actor=actor.id,
            resource=user.id,
        )
    if permissions_changed:
        user.delegated_permissions = grants
        audit(db, "permissions_changed", request.state.request_id, actor=actor.id, resource=user.id)
    for field in ("name", "email", "role"):
        value = getattr(payload, field)
        if value is not None:
            setattr(user, field, value)
    audit(db, "user_edited", request.state.request_id, actor=actor.id, resource=user.id)
    commit_user(db)
    return user


def set_active(
    user_id: UUID, active: bool, actor: User, db: Database, request: Request
) -> User:
    user = get_user(db, user_id, lock=True)
    require_team_scope(actor, user.role, delegated=bool(user.delegated_permissions))
    if not active and is_last_owner(db, user):
        raise HTTPException(409)
    if user.active != active:
        user.active = active
        revoke_sessions(db, user)
        audit(
            db,
            "user_activated" if active else "user_deactivated",
            request.state.request_id,
            actor=actor.id,
            resource=user.id,
        )
    db.commit()
    return user


@router.post(
    "/users/{user_id}/deactivate", response_model=UserView, dependencies=MUTATION
)
def deactivate(user_id: UUID, actor: Writer, db: Database, request: Request):
    return set_active(user_id, False, actor, db, request)


@router.post(
    "/users/{user_id}/activate", response_model=UserView, dependencies=MUTATION
)
def activate(user_id: UUID, actor: Writer, db: Database, request: Request):
    return set_active(user_id, True, actor, db, request)


@router.delete("/users/{user_id}", status_code=204, dependencies=MUTATION)
def delete_user(user_id: UUID, actor: Writer, db: Database, request: Request):
    user = get_user(db, user_id, lock=True)
    if actor.role != "OWNER" or user.id == actor.id or (user.role == "OWNER" and user.active):
        raise HTTPException(403)
    revoke_sessions(db, user)
    user.active = False
    deleted_at = datetime.now(UTC)
    db.execute(
        update(EmployeeInvitation)
        .where(
            EmployeeInvitation.email == user.email,
            EmployeeInvitation.accepted_at.is_(None),
            EmployeeInvitation.revoked_at.is_(None),
            EmployeeInvitation.expires_at > deleted_at,
        )
        .values(revoked_at=deleted_at)
    )
    factor = db.get(UserMfa, user.id)
    if factor is not None:
        db.delete(factor)
    user.deleted_at = deleted_at
    user.name = "Conta excluída"
    user.email = f"deleted:{user.id}"
    user.password_hash = ""
    user.last_login_at = None
    audit(db, "user_deleted", request.state.request_id, actor=actor.id, resource=user.id)
    db.commit()


@router.get("/audit", response_model=list[AuditView])
def audit_events(
    _: Auditor, db: Database, limit: Limit = 25, offset: Offset = 0,
    q: Annotated[str, Query(max_length=120)] = "",
    action: Annotated[str, Query(max_length=48)] = "",
    actor: Annotated[str, Query(max_length=120)] = "",
    success: bool | None = None, start: date | None = None, end: date | None = None,
):
    if start and end and start > end:
        raise HTTPException(422)
    responsible = aliased(User)
    target = aliased(User)
    resource = func.coalesce(target.name, Product.name, Category.name, Offer.name)
    order_text = cast(Order.number, String)
    order_code = func.concat("ORB-", func.lpad(order_text, func.greatest(6, func.length(order_text)), "0"))
    day = cast(func.timezone(FORTALEZA.key, AuditEvent.created_at), Date)
    query = (
        select(AuditEvent, responsible.name, resource, Order.number)
        .outerjoin(responsible, responsible.id == AuditEvent.actor_id)
        .outerjoin(target, target.id == AuditEvent.resource_id)
        .outerjoin(Product, Product.id == AuditEvent.catalog_resource_id)
        .outerjoin(Category, Category.id == AuditEvent.catalog_resource_id)
        .outerjoin(Offer, Offer.id == AuditEvent.catalog_resource_id)
        .outerjoin(Order, Order.id == func.coalesce(AuditEvent.order_id, AuditEvent.review_order_id))
    )
    if term := q.strip():
        query = query.where(or_(
            AuditEvent.action.icontains(term, autoescape=True),
            responsible.name.icontains(term, autoescape=True),
            resource.icontains(term, autoescape=True),
            AuditEvent.request_id.icontains(term, autoescape=True),
            *(cast(column, String).icontains(term, autoescape=True) for column in (
                AuditEvent.id, AuditEvent.actor_id, AuditEvent.resource_id,
                AuditEvent.catalog_resource_id, AuditEvent.review_order_id, AuditEvent.review_id, AuditEvent.order_id,
            )),
            Order.number.is_not(None) & order_code.icontains(term, autoescape=True),
        ))
    if action:
        query = query.where(AuditEvent.action == action)
    if actor.strip():
        query = query.where(responsible.name.icontains(actor.strip(), autoescape=True))
    if success is not None:
        query = query.where(AuditEvent.success == success)
    if start:
        query = query.where(day >= start)
    if end:
        query = query.where(day <= end)
    return [
        AuditView.model_validate(event).model_copy(update={
            "actor_name": name,
            "resource_name": format_order_code(number) if number is not None else label,
        })
        for event, name, label, number in db.execute(
            query.order_by(AuditEvent.created_at.desc(), AuditEvent.id.desc()).limit(limit).offset(offset)
        )
    ]
