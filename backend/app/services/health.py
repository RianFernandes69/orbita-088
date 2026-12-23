from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.db.session import DatabaseUnavailable


def check_database(session: Session) -> None:
    try:
        session.execute(text("SET LOCAL statement_timeout = '3s'"))
        # Valida os contratos de leitura da V9.8.8 sem consultar linhas.
        session.execute(text("""
            SELECT admin_orders.is_test, admin_orders.deleted_at,
                   admin_order_events.action, admin_audit.order_id
            FROM admin_orders, admin_order_events, admin_audit
            LIMIT 0
        """))
        session.execute(text("SELECT expires_at FROM admin_employee_invitations LIMIT 0"))
        session.execute(text("SELECT user_id FROM admin_user_mfa LIMIT 0"))
    except SQLAlchemyError as exc:
        raise DatabaseUnavailable from exc
