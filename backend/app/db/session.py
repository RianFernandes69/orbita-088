from collections.abc import Iterator

import certifi
from fastapi import Request
from psycopg import sql
from sqlalchemy import create_engine, event
from sqlalchemy.engine import Engine, make_url
from sqlalchemy.orm import Session
from sqlalchemy.pool import NullPool

from app.core.config import Settings
from app.core.database_ca import database_ca_file, decode_database_ca


class DatabaseUnavailable(Exception):
    pass


# CONEXÃO E SESSÃO


def build_engine(settings: Settings, *, migration: bool = False) -> Engine | None:
    migration_source = settings.migration_database_url if migration else None
    source = migration_source or settings.database_url
    if source is None:
        return None

    url = make_url(source.get_secret_value())
    connect_args = {"connect_timeout": 3}

    if url.host in {"localhost", "127.0.0.1", "::1"}:
        connect_args["hostaddr"] = "127.0.0.1" if url.host == "localhost" else url.host
    else:
        connect_args["gssencmode"] = "disable"

    ca = settings.database_ca_pem_base64 if migration_source is None else None
    if ca is not None:
        if url.query.get("sslmode") != "verify-full" or "sslrootcert" in url.query:
            raise ValueError("A CA do runtime exige sslmode=verify-full e URL sem sslrootcert.")
        connect_args["gssencmode"] = "disable"
        connect_args["sslrootcert"] = database_ca_file(decode_database_ca(ca.get_secret_value()))
    elif url.host not in {"localhost", "127.0.0.1", "::1"}:
        if url.query.get("sslmode") == "verify-full" and "sslrootcert" not in url.query:
            connect_args["sslrootcert"] = certifi.where()

    if not settings.database_prepare_statements:
        connect_args["prepare_threshold"] = None

    pool = (
        {"poolclass": NullPool}
        if migration
        else {
            "pool_size": settings.database_pool_size,
            "max_overflow": settings.database_max_overflow,
            "pool_timeout": 3,
        }
    )
    measure = settings.performance_sample_percent and not migration
    if measure:
        from app.db.performance import MeasuredPool, instrument_engine

        pool["poolclass"] = MeasuredPool
    engine = create_engine(
        url,
        pool_pre_ping=True,
        connect_args=connect_args,
        hide_parameters=True,
        echo=False,
        echo_pool=False,
        **pool,
    )
    if settings.database_schema is not None:
        schema = sql.Identifier(settings.database_schema)

        @event.listens_for(engine, "connect", insert=True)
        def set_schema(connection, _):
            previous = connection.autocommit
            connection.autocommit = True
            try:
                with connection.cursor() as cursor:
                    # Explicitar pg_temp por último evita que tabelas temporárias sombreiem o esquema.
                    cursor.execute(sql.SQL("SET search_path TO {}, pg_temp").format(schema))
                    cursor.execute("SELECT current_schema()")
                    if cursor.fetchone() != (settings.database_schema,):
                        raise ValueError("O esquema configurado não existe ou não está acessível.")
            finally:
                connection.autocommit = previous

    if measure:
        instrument_engine(engine)
    return engine


def get_session(request: Request) -> Iterator[Session]:
    factory = request.app.state.session_factory

    if factory is None:
        raise DatabaseUnavailable

    with factory() as session:
        yield session
