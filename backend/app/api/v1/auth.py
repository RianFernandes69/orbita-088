from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy import select

from app.api.access_dependencies import (
    Database,
    Identity,
    protect_origin,
    session_profile,
)
from app.api.performance import MeasuredRoute
from app.core.access import (
    COOKIE,
    DUMMY_HASH,
    PASSWORDS,
    digest,
    hash_password,
    verifies,
)
from app.core.performance import timed
from app.models.access import LoginSession, User
from app.schemas.access import Login, PasswordChange, UserView
from app.services.access import allow_login, audit, issue_session, now, revoke_sessions

# FRONTEIRA HTTP


class PrivateRoute(MeasuredRoute):
    body_limit = 16_384

    def get_route_handler(self):
        handler = super().get_route_handler()

        async def handle(request: Request) -> Response:
            if request.method in {"POST", "PATCH", "DELETE"}:
                protect_origin(request)
                body = bytearray()
                async for chunk in request.stream():
                    if len(body) + len(chunk) > self.body_limit:
                        raise HTTPException(413)
                    body.extend(chunk)

                async def receive():
                    return {
                        "type": "http.request",
                        "body": bytes(body),
                        "more_body": False,
                    }

                request = Request(request.scope, receive)
            return await handler(request)

        return handle


router = APIRouter(prefix="/auth", tags=["Autenticação"], route_class=PrivateRoute)


def set_session(
    response: Response, request: Request, token: str, lifetime: int
) -> None:
    response.set_cookie(
        COOKIE,
        token,
        max_age=lifetime,
        httponly=True,
        secure=request.app.state.settings.auth_secure_cookie,
        samesite="strict",
        path="/api/v1",
    )


# ROTAS


@router.post("/login", response_model=UserView)
@timed("auth_ms")
def login(payload: Login, request: Request, response: Response, db: Database):
    client = request.client.host if request.client else "unknown"
    if not allow_login(db, client):
        raise HTTPException(429, headers={"Retry-After": "60"})
    user = db.scalar(select(User).where(User.email == payload.email).with_for_update())
    valid = verifies(user.password_hash if user else DUMMY_HASH, payload.password)
    if not valid or not user or not user.active:
        audit(db, "login_invalid", request.state.request_id, success=False)
        db.commit()
        raise HTTPException(401)
    if PASSWORDS.check_needs_rehash(user.password_hash):
        user.password_hash = hash_password(payload.password)
    user.last_login_at = now()
    if COOKIE in request.cookies:
        # A sessão anterior só pode ser revogada pelo próprio titular.
        old = request.cookies[COOKIE]
        previous = (
            db.get(LoginSession, digest(old))
            if len(old) == 43 and old.isascii()
            else None
        )
        if previous and previous.user_id == user.id:
            db.delete(previous)
    token, lifetime = issue_session(db, user)
    audit(db, "login", request.state.request_id, actor=user.id)
    db.flush()
    profile = UserView.model_validate(user)
    db.commit()
    set_session(response, request, token, lifetime)
    return profile


@router.get("/me", response_model=UserView)
def me(user: Annotated[User, Depends(session_profile)]):
    return user


@router.post("/logout", status_code=204)
def logout(identity: Identity, request: Request, response: Response, db: Database):
    user, session = identity
    db.delete(session)
    audit(db, "logout", request.state.request_id, actor=user.id)
    db.commit()
    response.delete_cookie(
        COOKIE,
        path="/api/v1",
        httponly=True,
        samesite="strict",
        secure=request.app.state.settings.auth_secure_cookie,
    )


@router.post("/refresh", status_code=204)
def refresh(identity: Identity, request: Request, response: Response, db: Database):
    user, session = identity
    if session.deadline <= now():
        raise HTTPException(401)
    token, lifetime = issue_session(db, user, session.deadline)
    db.delete(session)
    db.commit()
    set_session(response, request, token, lifetime)


@router.post("/change-password", status_code=204)
def change_password(
    payload: PasswordChange,
    identity: Identity,
    request: Request,
    response: Response,
    db: Database,
):
    user, _ = identity
    if not verifies(user.password_hash, payload.current_password):
        audit(
            db,
            "password_change_denied",
            request.state.request_id,
            actor=user.id,
            success=False,
        )
        db.commit()
        raise HTTPException(401)
    user.password_hash = hash_password(payload.new_password)
    user.password_changed_at = now()
    revoke_sessions(db, user)
    audit(db, "password_changed", request.state.request_id, actor=user.id)
    db.commit()
    response.delete_cookie(
        COOKIE,
        path="/api/v1",
        httponly=True,
        samesite="strict",
        secure=request.app.state.settings.auth_secure_cookie,
    )
