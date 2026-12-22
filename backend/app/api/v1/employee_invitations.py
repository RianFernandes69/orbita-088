"""Convites de funcionário: emissão autenticada e aceitação transacional."""
from datetime import timedelta
from secrets import token_urlsafe
from uuid import UUID

from fastapi import APIRouter, HTTPException, Request
from sqlalchemy import select

from app.api.access_dependencies import Database
from app.api.v1.admin import Limit, MUTATION, Offset, Reader, Writer, require_team_scope
from app.api.v1.auth import PrivateRoute
from app.core.access import digest, hash_password
from app.models.access import EmployeeInvitation, User
from app.schemas.access import InvitationAccept, InvitationCreate, InvitationIssued, InvitationView
from app.services.access import allow_attempt, audit, lock_administration, now

admin = APIRouter(prefix="/admin/employee-invitations", route_class=PrivateRoute, tags=["Equipe"])
public = APIRouter(prefix="/auth/employee-invitations", route_class=PrivateRoute, tags=["Equipe"])
LIFETIME = timedelta(hours=48)


def view(invite: EmployeeInvitation) -> InvitationView:
    status = (
        "accepted" if invite.accepted_at is not None else
        "revoked" if invite.revoked_at is not None else
        "expired" if invite.expires_at <= now() else "pending"
    )
    return InvitationView(
        id=invite.id, email=invite.email, name=invite.name, role=invite.role, created_at=invite.created_at,
        expires_at=invite.expires_at, status=status,
    )


@admin.get("", response_model=list[InvitationView])
def list_invitations(actor: Reader, db: Database, limit: Limit = 25, offset: Offset = 0):
    query = select(EmployeeInvitation)
    if actor.role != "OWNER":
        query = query.where(EmployeeInvitation.role == "EMPLOYEE")
    records = db.scalars(query.order_by(
        EmployeeInvitation.created_at.desc(), EmployeeInvitation.id.desc()
    ).limit(limit).offset(offset)).all()
    return [view(record) for record in records]


@admin.post("", response_model=InvitationIssued, status_code=201, dependencies=MUTATION)
def create_invitation(payload: InvitationCreate, actor: Writer, db: Database, request: Request):
    require_team_scope(actor, payload.role)
    if db.scalar(select(User.id).where(User.email == payload.email)):
        raise HTTPException(409)
    current = now()
    pending = db.scalar(select(EmployeeInvitation.id).where(
        EmployeeInvitation.email == payload.email,
        EmployeeInvitation.accepted_at.is_(None),
        EmployeeInvitation.revoked_at.is_(None),
        EmployeeInvitation.expires_at > current,
    ).limit(1))
    if pending:
        raise HTTPException(409)
    token = token_urlsafe(32)
    invite = EmployeeInvitation(
        token_digest=digest(token), email=payload.email, issuer_id=actor.id,
        name=payload.name, role=payload.role,
        created_at=current, expires_at=current + LIFETIME,
    )
    db.add(invite)
    db.flush()
    result = InvitationIssued(**view(invite).model_dump(), token=token)
    audit(db, "employee_invite_created", request.state.request_id, actor=actor.id)
    db.commit()
    return result


@admin.post("/{invitation_id}/revoke", response_model=InvitationView, dependencies=MUTATION)
def revoke_invitation(invitation_id: UUID, actor: Writer, db: Database, request: Request):
    invite = db.get(EmployeeInvitation, invitation_id, with_for_update=True)
    if invite is None:
        raise HTTPException(404)
    require_team_scope(actor, invite.role)
    if view(invite).status != "pending":
        raise HTTPException(409)
    invite.revoked_at = now()
    audit(db, "employee_invite_revoked", request.state.request_id, actor=actor.id)
    result = view(invite)
    db.commit()
    return result


@public.post("/accept", status_code=204)
def accept_invitation(payload: InvitationAccept, db: Database, request: Request):
    client = request.client.host if request.client else "unknown"
    if not allow_attempt(db, client, namespace="employee_invite:", global_limit=60, client_limit=6):
        raise HTTPException(429, headers={"Retry-After": "60"})
    # Mesma ordem de bloqueio usada pelas mutações administrativas. A criação da
    # conta e o consumo do convite são uma única transação.
    lock_administration(db)
    invite = db.scalar(select(EmployeeInvitation).where(
        EmployeeInvitation.token_digest == digest(payload.token)
    ).with_for_update())
    if invite is None or view(invite).status != "pending" or invite.email != payload.email:
        raise HTTPException(409)
    issuer = db.get(User, invite.issuer_id, with_for_update=True)
    if issuer is None or not issuer.active or issuer.role not in {"OWNER", "MANAGER"}:
        raise HTTPException(409)
    if invite.role == "MANAGER" and issuer.role != "OWNER":
        raise HTTPException(409)
    if db.scalar(select(User.id).where(User.email == invite.email)):
        raise HTTPException(409)
    user = User(name=payload.name, email=invite.email, role=invite.role,
                password_hash=hash_password(payload.password))
    db.add(user)
    db.flush()
    invite.accepted_at = now()
    invite.accepted_user_id = user.id
    audit(db, "employee_invite_accepted", request.state.request_id,
          actor=user.id, resource=user.id)
    db.commit()
