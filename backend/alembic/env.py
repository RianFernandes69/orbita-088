from alembic import context
from app.core.config import Settings
from app.core.diagnostics import safe_traceback
from app.db.base import Base
from app.db.session import build_engine
from app.models import access, catalog, establishment, merchandising, orders, public_menu, reviews  # noqa: F401 — registra as tabelas no metadata

# EXECUÇÃO DAS MIGRAÇÕES


def run_migrations() -> None:
    supplied = context.config.attributes.get("connection")
    if supplied is not None:
        context.configure(connection=supplied, target_metadata=Base.metadata)
        with context.begin_transaction():
            context.run_migrations()
        return

    settings = Settings()
    if settings.database_url is None and settings.migration_database_url is None:
        raise SystemExit("Defina a URL de migrations ou a URL padrão para executar o Alembic.")

    if context.is_offline_mode():
        context.configure(
            dialect_name="postgresql",
            target_metadata=Base.metadata,
            literal_binds=True,
        )
        with context.begin_transaction():
            context.run_migrations()
        return

    engine = build_engine(settings, migration=True)
    try:
        with engine.connect() as connection:
            context.configure(connection=connection, target_metadata=Base.metadata)
            with context.begin_transaction():
                context.run_migrations()
    finally:
        engine.dispose()


try:
    run_migrations()
except Exception as exc:
    raise SystemExit(safe_traceback(exc)) from None
