from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy import delete, select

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
from app.core.http import error_response
from app.core.performance import timed
from app.models.access import LoginSession, User, UserMfa
from app.schemas.access import Login, MfaConfirm, MfaDisable, MfaPassword, PasswordChange, UserView
from app.services.access import allow_attempt, allow_login, audit, issue_session, now, revoke_sessions
from app.services.mfa import confirm_setup, start_setup, verify_factor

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
    factor = db.get(UserMfa, user.id)
    if factor is not None and not payload.second_factor:
        return error_response(request.state.request_id, 428, "mfa_required", "Informe o código do autenticador ou de recuperação.")
    if factor is not None and not verify_factor(request, factor, payload.second_factor):
        audit(db, "mfa_login_denied", request.state.request_id, actor=user.id, success=False)
        db.commit()
        return error_response(request.state.request_id, 401, "mfa_invalid", "Código inválido, expirado ou já utilizado.")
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


def limit_mfa_changes(request: Request, db: Database) -> None:
    client = request.client.host if request.client else "unknown"
    if not allow_attempt(db, client, namespace="mfa_changes:", global_limit=60, client_limit=8):
        raise HTTPException(429, headers={"Retry-After": "60"})


def verify_mfa_password(payload: MfaPassword, user: User, request: Request, db: Database) -> None:
    if not verifies(user.password_hash, payload.current_password):
        audit(db, "mfa_change_denied", request.state.request_id, actor=user.id, success=False)
        db.commit()
        raise HTTPException(401)


def refresh_after_mfa_change(user: User, request: Request, response: Response, db: Database, action: str) -> None:
    revoke_sessions(db, user)
    token, lifetime = issue_session(db, user)
    audit(db, action, request.state.request_id, actor=user.id)
    db.commit()
    set_session(response, request, token, lifetime)


@router.get("/mfa")
def mfa_status(request: Request, db: Database, user: Annotated[User, Depends(session_profile)]):
    return {"enabled": db.get(UserMfa, user.id) is not None, "available": request.app.state.settings.mfa_key is not None}


@router.post("/sessions/end-others", status_code=204)
def end_other_sessions(identity: Identity, request: Request, db: Database):
    user, current = identity
    db.execute(delete(LoginSession).where(LoginSession.user_id == user.id, LoginSession.digest != current.digest))
    audit(db, "other_sessions_revoked", request.state.request_id, actor=user.id)
    db.commit()


@router.post("/mfa/setup", dependencies=[Depends(limit_mfa_changes)])
def mfa_setup(payload: MfaPassword, identity: Identity, request: Request, db: Database):
    user, session = identity
    verify_mfa_password(payload, user, request, db)
    if db.get(UserMfa, user.id) is not None:
        raise HTTPException(409)
    result = start_setup(request, user, session)
    audit(db, "mfa_setup_started", request.state.request_id, actor=user.id)
    db.commit()
    return result


@router.post("/mfa/enable", dependencies=[Depends(limit_mfa_changes)])
def mfa_enable(payload: MfaConfirm, identity: Identity, request: Request, response: Response, db: Database):
    user, session = identity
    verify_mfa_password(payload, user, request, db)
    if db.get(UserMfa, user.id) is not None:
        raise HTTPException(409)
    result = confirm_setup(request, user, session, payload.setup, payload.code)
    if result is None:
        audit(db, "mfa_change_denied", request.state.request_id, actor=user.id, success=False)
        db.commit()
        return error_response(request.state.request_id, 401, "mfa_invalid", "Código inválido ou expirado.")
    factor, recovery = result
    db.add(factor)
    refresh_after_mfa_change(user, request, response, db, "mfa_enabled")
    return {"recovery_codes": recovery}


@router.post("/mfa/disable", status_code=204, dependencies=[Depends(limit_mfa_changes)])
def mfa_disable(payload: MfaDisable, identity: Identity, request: Request, response: Response, db: Database):
    user, _ = identity
    verify_mfa_password(payload, user, request, db)
    factor = db.get(UserMfa, user.id)
    if factor is None:
        raise HTTPException(409)
    if not verify_factor(request, factor, payload.code):
        audit(db, "mfa_change_denied", request.state.request_id, actor=user.id, success=False)
        db.commit()
        return error_response(request.state.request_id, 401, "mfa_invalid", "Código inválido, expirado ou já utilizado.")
    db.delete(factor)
    refresh_after_mfa_change(user, request, response, db, "mfa_disabled")
