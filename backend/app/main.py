from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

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
from app.db.session import build_engine
from app.homologacao import mount_homologacao
from app.web_routes import mount_web_assets
from app.web_routes import router as web_router

# ==================== INICIALIZAÇÃO DA API ====================


def create_app(settings: Settings | None = None) -> FastAPI:
    config = settings if settings is not None else Settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        engine = build_engine(config)
        app.state.session_factory = sessionmaker(engine) if engine is not None else None

        try:
            yield
        finally:
            if engine is not None:
                engine.dispose()

    # ==================== APLICAÇÃO ====================

    app = FastAPI(
        title="Órbita 088 — Mission Control",
        version="9.5.1",
        lifespan=lifespan,
        docs_url="/docs" if config.docs_enabled else None,
        redoc_url=None,
        openapi_url="/openapi.json" if config.docs_enabled else None,
    )

    app.state.settings = config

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

    app.add_middleware(RequestLoggingMiddleware)

    return app


app = create_app()
