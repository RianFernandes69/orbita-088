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

# INICIALIZAÇÃO DA API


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

    app = FastAPI(
        title="Órbita 088 — Mission Control",
        version="9.1.0",
        lifespan=lifespan,
        docs_url="/docs" if config.docs_enabled else None,
        redoc_url=None,
        openapi_url="/openapi.json" if config.docs_enabled else None,
    )
    app.include_router(router)
    register_exception_handlers(app)
    app.add_middleware(ErrorMiddleware)
    if config.cors_origins:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=config.cors_origins,
            allow_methods=["GET"],
            allow_credentials=False,
            expose_headers=["X-Request-ID"],
        )
    app.add_middleware(RequestLoggingMiddleware)
    return app


app = create_app()
