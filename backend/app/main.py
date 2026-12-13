import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from time import perf_counter
from uuid import uuid4

_MODULE_STARTED = perf_counter()

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import sessionmaker

from app.api.router import router
from app.core.config import Settings
from app.core.http import (
    ErrorMiddleware,
    RequestLoggingMiddleware,
    register_exception_handlers,
)
from app.core.observability import log_event
from app.db.session import build_engine
from app.homologacao import mount_homologacao
from app.version import VERSION
from app.web_routes import mount_web_assets
from app.web_routes import router as web_router

# ==================== INICIALIZAÇÃO DA API ====================


def create_app(settings: Settings | None = None) -> FastAPI:
    started = perf_counter()
    config = settings if settings is not None else Settings()
    instance_id = uuid4().hex if config.performance_sample_percent else None

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        lifespan_started = perf_counter()
        engine = build_engine(config)
        options = {}
        if config.performance_sample_percent:
            from app.db.performance import MeasuredSession

            options["class_"] = MeasuredSession
        app.state.session_factory = sessionmaker(engine, **options) if engine is not None else None
        if config.performance_sample_percent:
            log_event(
                logging.INFO, "application_started", instance_id=instance_id,
                lifespan_ms=round((perf_counter() - lifespan_started) * 1000, 3),
            )

        try:
            yield
        finally:
            if engine is not None:
                engine.dispose()

    # ==================== APLICAÇÃO ====================

    app = FastAPI(
        title="Órbita 088 — Mission Control",
        version=VERSION,
        lifespan=lifespan,
        docs_url="/docs" if config.docs_enabled else None,
        redoc_url=None,
        openapi_url="/openapi.json" if config.docs_enabled else None,
    )

    app.state.settings = config
    app.state.performance_instance_id = instance_id

    # ==================== ROTAS ====================

    app.include_router(router)

    # Interface administrativa
    app.include_router(web_router)
    mount_web_assets(app)
    mount_homologacao(app)

    # ==================== TRATAMENTO DE ERROS ====================

    register_exception_handlers(app)
    app.add_middleware(ErrorMiddleware)

    # ==================== SEGURANÇA E CORS ====================

    if (
        config.auth_origin
        and config.cors_origins
        and config.cors_origins != [config.auth_origin]
    ):
        raise ValueError(
            "Com autenticação, configure apenas a origem administrativa em CORS."
        )

    if config.cors_origins or config.auth_origin:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=list(
                dict.fromkeys(
                    config.cors_origins
                    + ([config.auth_origin] if config.auth_origin else [])
                )
            ),
            allow_methods=["GET", "POST", "PATCH"] if config.auth_origin else ["GET"],
            allow_headers=["X-Mission-Control"] if config.auth_origin else [],
            allow_credentials=config.auth_origin is not None,
            expose_headers=["X-Request-ID"],
        )

    # ==================== OBSERVABILIDADE ====================

    app.add_middleware(
        RequestLoggingMiddleware,
        sample_percent=config.performance_sample_percent,
        instance_id=instance_id,
    )
    if config.performance_sample_percent:
        log_event(
            logging.INFO, "application_configured", instance_id=instance_id,
            configure_ms=round((perf_counter() - started) * 1000, 3),
        )

    return app


app = create_app()
if app.state.settings.performance_sample_percent:
    log_event(
        logging.INFO, "application_imported", instance_id=app.state.performance_instance_id,
        import_ms=round((perf_counter() - _MODULE_STARTED) * 1000, 3),
    )
