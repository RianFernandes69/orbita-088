from datetime import UTC, datetime, timedelta
from secrets import token_urlsafe
from uuid import UUID

from sqlalchemy import case, delete, func, literal, or_, select, text, union_all
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.core.access import digest
from app.core.performance import timed
from app.models.access import AuditEvent, LoginBucket, LoginSession, User

# SESSÕES E AUDITORIA

IDLE = timedelta(minutes=20)
ABSOLUTE = timedelta(hours=8)
WINDOW_SECONDS = 60


def now() -> datetime:
    return datetime.now(UTC)


def audit(
    db: Session,
    action: str,
    request_id: str | None,
    *,
    actor: UUID | None = None,
    resource: UUID | None = None,
    catalog_resource: UUID | None = None,
    review_order: UUID | None = None,
    review: UUID | None = None,
    order: UUID | None = None,
    success: bool = True,
) -> None:
    db.add(
        AuditEvent(
            action=action,
            request_id=request_id,
            actor_id=actor,
            resource_id=resource,
            catalog_resource_id=catalog_resource,
            review_order_id=review_order,
            review_id=review,
            order_id=order,
            success=success,
        )
    )


def issue_session(
    db: Session, user: User, deadline: datetime | None = None
) -> tuple[str, int]:
    current = now()
    deadline = deadline or current + ABSOLUTE
    expiration = min(current + IDLE, deadline)
    token = token_urlsafe(32)
    db.add(
        LoginSession(
            digest=digest(token),
            user_id=user.id,
            expires_at=expiration,
            deadline=deadline,
        )
    )
    return token, max(0, int((expiration - current).total_seconds()))


def revoke_sessions(db: Session, user: User) -> None:
    db.execute(delete(LoginSession).where(LoginSession.user_id == user.id))


def lock_administration(db: Session) -> None:
    db.execute(text("SELECT pg_advisory_xact_lock(880092)"))


def is_last_owner(db: Session, user: User) -> bool:
    if user.role != "OWNER" or not user.active:
        return False
    owners = db.scalar(
        select(func.count()).select_from(User).where(User.role == "OWNER", User.active)
    )
    return owners == 1


# LIMITE TRANSACIONAL DE TENTATIVAS


def allow_login(db: Session, client: str) -> bool:
    return allow_attempt(db, client, namespace="", global_limit=120, client_limit=12)


@timed("rate_limit_ms")
def allow_attempt(
    db: Session, client: str, *, namespace: str, global_limit: int, client_limit: int
) -> bool:
    window = int(now().timestamp()) // WINDOW_SECONDS
    global_key = digest(namespace + "global")
    client_key = digest(namespace + "ip:" + client)
    candidates = union_all(
        select(literal(global_key).label("key"), literal(0).label("position")),
        select(literal(client_key), literal(1)),
    ).subquery()
    statement = insert(LoginBucket).from_select(
        ("key", "window", "attempts"),
        select(candidates.c.key, literal(window), literal(1)).order_by(candidates.c.position),
    )
    limit = case((LoginBucket.key == global_key, global_limit), else_=client_limit)
    stored = db.scalars(statement.on_conflict_do_update(
        index_elements=[LoginBucket.key],
        set_={
            "window": window,
            "attempts": case(
                (LoginBucket.window < window, 1),
                else_=LoginBucket.attempts + 1,
            ),
        },
        where=or_(
            LoginBucket.window < window,
            (LoginBucket.window == window) & (LoginBucket.attempts < limit),
        ),
    ).returning(LoginBucket.key)).all()
    if len(stored) != 2:
        # O limitador é a primeira operação da sessão nestas rotas.
        # Desfaz ambos os contadores se qualquer limite recusar a tentativa.
        db.rollback()
        return False
    # Mantém somente as janelas recentes, sem reter o histórico de IP.
    expired = (
        select(LoginBucket.key)
        .where(LoginBucket.window < window - 2)
        .with_for_update(skip_locked=True)
    )
    db.execute(delete(LoginBucket).where(LoginBucket.key.in_(expired)))
    db.commit()
    return True
