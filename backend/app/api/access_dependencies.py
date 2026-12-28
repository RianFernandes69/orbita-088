from datetime import timedelta
from typing import Annotated

from fastapi import Depends, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.access import COOKIE, PERMISSIONS, digest
from app.core.http import RecentAuthenticationRequired
from app.core.performance import timed
from app.db.session import get_session
from app.models.access import LoginSession, User
from app.services.access import ABSOLUTE, audit, now

# AUTENTICAÇÃO E AUTORIZAÇÃO

Database = Annotated[Session, Depends(get_session)]


def protect_origin(request: Request) -> None:
    origin = request.app.state.settings.auth_origin
    if (
        origin is None
        or request.headers.get("origin") != origin
        or request.headers.get("x-mission-control") != "1"
    ):
        raise HTTPException(403)


@timed("auth_ms")
def current_session(request: Request, db: Database) -> tuple[User, LoginSession]:
    if request.app.state.settings.auth_origin is None:
        raise HTTPException(401)
    token = request.cookies.get(COOKIE, "")
    if len(token) != 43 or not token.isascii():
        raise HTTPException(401)
    key = digest(token)
    user = db.scalar(
        select(User)
        .join(LoginSession, LoginSession.user_id == User.id)
        .where(LoginSession.digest == key)
        .with_for_update(of=User)
    )
    if user is None:
        raise HTTPException(401)
    # A sessão pode ter sido renovada enquanto aguardávamos a trava do usuário.
    session = db.get(LoginSession, key)
    if (
        not user.active
        or not session
        or min(session.expires_at, session.deadline) <= now()
    ):
        audit(
            db, "session_denied", request.state.request_id, actor=user.id, success=False
        )
        db.commit()
        raise HTTPException(401)
    return user, session


@timed("auth_ms")
def read_session(request: Request, db: Database) -> tuple[User, LoginSession]:
    token = request.cookies.get(COOKIE, "")
    if (
        request.app.state.settings.auth_origin is None
        or len(token) != 43
        or not token.isascii()
    ):
        raise HTTPException(401)
    result = db.execute(
        select(User, LoginSession)
        .join(LoginSession, LoginSession.user_id == User.id)
        .where(LoginSession.digest == digest(token))
    ).one_or_none()
    if not result:
        raise HTTPException(401)
    user, session = result
    if not user.active or min(session.expires_at, session.deadline) <= now():
        audit(
            db, "session_denied", request.state.request_id, actor=user.id, success=False
        )
        db.commit()
        raise HTTPException(401)
    return user, session


def session_profile(request: Request, db: Database) -> User:
    return read_session(request, db)[0]


def authorization_session(request: Request, db: Database) -> tuple[User, LoginSession]:
    if request.method in {"GET", "HEAD"}:
        return read_session(request, db)
    return current_session(request, db)


Identity = Annotated[tuple[User, LoginSession], Depends(current_session)]


def has_permission(user: User, permission: str) -> bool:
    return permission in PERMISSIONS.get(user.role, ()) or (
        user.role == "EMPLOYEE" and permission in user.delegated_permissions
    )


def require(permission: str, *alternatives: str, max_auth_age: timedelta | None = None):
    def authorize(
        request: Request,
        db: Database,
        identity: Annotated[tuple[User, LoginSession], Depends(authorization_session)],
    ) -> User:
        user, session = identity
        if not any(has_permission(user, candidate) for candidate in (permission, *alternatives)):
            audit(
                db,
                "access_denied",
                request.state.request_id,
                actor=user.id,
                success=False,
            )
            db.commit()
            raise HTTPException(403)
        # Refresh preserva o prazo absoluto do login original.
        if (
            max_auth_age is not None
            and now() - (session.deadline - ABSOLUTE) > max_auth_age
        ):
            audit(
                db,
                "recent_auth_required",
                request.state.request_id,
                actor=user.id,
                success=False,
            )
            db.commit()
            raise RecentAuthenticationRequired
        return user

    return authorize
