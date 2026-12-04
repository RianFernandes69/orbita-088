from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.api.access_dependencies import Database, require
from app.api.v1.auth import PrivateRoute
from app.core.access import hash_password
from app.models.access import AuditEvent, User
from app.schemas.access import AuditView, UserCreate, UserEdit, UserView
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
    if not user:
        raise HTTPException(404)
    return user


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
def users(_: Reader, db: Database, limit: Limit = 25, offset: Offset = 0):
    return db.scalars(
        select(User).order_by(User.created_at, User.id).limit(limit).offset(offset)
    ).all()


@router.get("/users/{user_id}", response_model=UserView)
def user_details(user_id: UUID, _: Reader, db: Database):
    return get_user(db, user_id)


@router.post("/users", response_model=UserView, status_code=201, dependencies=MUTATION)
def create_user(payload: UserCreate, actor: Writer, db: Database, request: Request):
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
    restricted = (
        payload.email is not None
        and payload.email != user.email
        or payload.role is not None
        and payload.role != user.role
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


@router.get("/audit", response_model=list[AuditView])
def audit_events(_: Auditor, db: Database, limit: Limit = 25, offset: Offset = 0):
    return db.scalars(
        select(AuditEvent)
        .order_by(AuditEvent.created_at.desc(), AuditEvent.id.desc())
        .limit(limit)
        .offset(offset)
    ).all()
