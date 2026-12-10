import logging
from time import perf_counter
from uuid import uuid4

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.datastructures import MutableHeaders
from starlette.exceptions import HTTPException
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.core.observability import error_location, log_event, postgres_sqlstate
from app.core.performance import RequestPerformance, performance
from app.db.session import DatabaseUnavailable
from app.schemas.errors import ErrorResponse

# RESPOSTAS HTTP


class RecentAuthenticationRequired(Exception):
    pass


def error_response(
    request_id: str,
    status: int,
    code: str,
    message: str,
    headers: dict[str, str] | None = None,
) -> JSONResponse:
    body = ErrorResponse(code=code, message=message, request_id=request_id)
    return JSONResponse(body.model_dump(), status_code=status, headers=headers)


# MIDDLEWARES


class RequestLoggingMiddleware:
    def __init__(
        self, app: ASGIApp, sample_percent: int = 0, instance_id: str | None = None,
    ) -> None:
        self.app = app
        self.sample_percent = sample_percent
        self.instance_id = instance_id
        self.first_api_request = True

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        generated = uuid4()
        request_id = generated.hex
        token = None
        sample = None
        first_api_request = False
        if self.sample_percent and scope["path"].startswith("/api/v1/"):
            first_api_request = self.first_api_request
            self.first_api_request = False
            if first_api_request or generated.int % 100 < self.sample_percent:
                sample = RequestPerformance()
                token = performance.set(sample)
        scope.setdefault("state", {})["request_id"] = request_id
        start = perf_counter()
        status = 500

        async def send_with_id(message: Message) -> None:
            nonlocal status
            if message["type"] == "http.response.start":
                status = message["status"]
                headers = MutableHeaders(scope=message)
                headers["X-Request-ID"] = request_id
                if scope["path"].startswith(("/api/v1/auth/", "/api/v1/admin/")):
                    headers["Cache-Control"] = "no-store"
            await send(message)

        try:
            await self.app(scope, receive, send_with_id)
        finally:
            if token is not None:
                performance.reset(token)
            route = scope.get("route")
            timings = (
                {
                    "timings": sample.fields(),
                    "instance_id": self.instance_id,
                    "first_api_request": first_api_request,
                }
                if sample is not None else {}
            )
            log_event(
                logging.INFO,
                "request_completed",
                request_id=request_id,
                method=scope["method"],
                route=getattr(route, "path", None),
                status=status,
                duration_ms=round((perf_counter() - start) * 1000, 2),
                **timings,
            )


class ErrorMiddleware:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        response_started = False

        async def track_start(message: Message) -> None:
            nonlocal response_started
            if message["type"] == "http.response.start":
                response_started = True
            await send(message)

        try:
            await self.app(scope, receive, track_start)
        except Exception as exc:
            request_id = scope["state"]["request_id"]
            log_event(
                logging.ERROR,
                "unexpected_error",
                request_id=request_id,
                error_type=type(exc).__name__,
                sqlstate=postgres_sqlstate(exc),
                location=error_location(exc),
            )
            if response_started:
                # Encerra a resposta em andamento sem registrar a exceção original.
                raise RuntimeError(f"Response interrupted ({request_id})") from None
            response = error_response(
                request_id, 500, "internal_error", "Erro interno da aplicação."
            )
            await response(scope, receive, send)


# TRATAMENTO DE EXCEÇÕES


def register_exception_handlers(app: FastAPI) -> None:
    @app.exception_handler(HTTPException)
    async def http_error(request: Request, exc: HTTPException) -> JSONResponse:
        return error_response(
            request.state.request_id,
            exc.status_code,
            f"http_{exc.status_code}",
            "A requisição não pôde ser atendida.",
            headers=exc.headers,
        )

    @app.exception_handler(RecentAuthenticationRequired)
    async def recent_authentication(request: Request, _: RecentAuthenticationRequired):
        return error_response(
            request.state.request_id,
            403,
            "recent_auth_required",
            "Entre novamente para confirmar esta operação.",
        )

    @app.exception_handler(RequestValidationError)
    async def validation_error(
        request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        return error_response(
            request.state.request_id,
            422,
            "validation_error",
            "Dados da requisição inválidos.",
        )

    @app.exception_handler(DatabaseUnavailable)
    async def database_error(
        request: Request, exc: DatabaseUnavailable
    ) -> JSONResponse:
        cause = exc.__cause__
        log_event(
            logging.WARNING,
            "database_unavailable",
            request_id=request.state.request_id,
            error_type=type(cause).__name__ if cause else type(exc).__name__,
            sqlstate=postgres_sqlstate(cause or exc),
            location=error_location(cause or exc),
        )
        return error_response(
            request.state.request_id,
            503,
            "database_unavailable",
            "Banco de dados indisponível.",
        )
