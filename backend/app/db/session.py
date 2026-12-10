from collections.abc import Iterator

import certifi
from fastapi import Request
from sqlalchemy import create_engine
from sqlalchemy.engine import Engine, make_url
from sqlalchemy.orm import Session

from app.core.config import Settings


class DatabaseUnavailable(Exception):
    pass


# CONEXÃO E SESSÃO


def build_engine(settings: Settings) -> Engine | None:
    if settings.database_url is None:
        return None

    url = make_url(settings.database_url.get_secret_value())
    connect_args = {"connect_timeout": 3}

    if url.host in {"localhost", "127.0.0.1", "::1"}:
        connect_args["hostaddr"] = "127.0.0.1" if url.host == "localhost" else url.host
    else:
        connect_args["gssencmode"] = "disable"

        if url.query.get("sslmode") == "verify-full":
            if "sslrootcert" not in url.query:
                connect_args["sslrootcert"] = certifi.where()

    pool = {}
    if settings.performance_sample_percent:
        from app.db.performance import MeasuredPool, instrument_engine

        pool["poolclass"] = MeasuredPool
    engine = create_engine(
        url,
        pool_pre_ping=True,
        pool_timeout=3,
        connect_args=connect_args,
        hide_parameters=True,
        echo=False,
        echo_pool=False,
        **pool,
    )
    if settings.performance_sample_percent:
        instrument_engine(engine)
    return engine


def get_session(request: Request) -> Iterator[Session]:
    factory = request.app.state.session_factory

    if factory is None:
        raise DatabaseUnavailable

    with factory() as session:
        yield session
