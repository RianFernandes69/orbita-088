from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.db.session import DatabaseUnavailable


def check_database(session: Session) -> None:
    try:
        session.execute(text("SET LOCAL statement_timeout = '3s'"))
        session.execute(text("SELECT 1"))
    except SQLAlchemyError as exc:
        raise DatabaseUnavailable from exc
