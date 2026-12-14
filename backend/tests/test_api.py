import json
from uuid import UUID

import pytest
from pydantic import ValidationError
from sqlalchemy.exc import OperationalError

from app.core.config import Settings
from app.core.observability import logger
from app.db.session import get_session
from app.main import create_app

# CONFIGURAÇÃO DOS TESTES


pytestmark = pytest.mark.anyio


@pytest.fixture
def settings():
    return Settings(
        _env_file=None, database_url=None, cors_origins=[], docs_enabled=False
    )


# SAÚDE E TRATAMENTO DE ERROS


async def test_liveness_and_request_ids(settings, api_client):
    async with api_client(create_app(settings)) as client:
        status = await client.get(
            "/status", headers={"X-Request-ID": "client-supplied"}
        )
        live = await client.get("/api/v1/health/live")
    assert status.json() == live.json() == {"status": "ok"}
    assert status.status_code == live.status_code == 200
    assert UUID(status.headers["X-Request-ID"]).version == 4
    assert status.headers["X-Request-ID"] != live.headers["X-Request-ID"]


async def test_readiness_without_database(settings, api_client):
    async with api_client(create_app(settings)) as client:
        response = await client.get("/api/v1/health/ready")
    assert response.status_code == 503
    assert response.json()["code"] == "database_unavailable"
    assert response.json()["request_id"] == response.headers["X-Request-ID"]


async def test_readiness_hides_database_error(settings, api_client):
    class UnavailableSession:
        def execute(self, statement):
            raise OperationalError("SELECT 1", {}, ValueError("private-value"))

    app = create_app(settings)
    app.dependency_overrides[get_session] = UnavailableSession
    async with api_client(app) as client:
        response = await client.get("/api/v1/health/ready")
    assert response.status_code == 503
    assert "private-value" not in response.text


async def test_errors_are_redacted(settings, api_client):
    app = create_app(settings)

    @app.get("/validate")
    def validate(number: int):
        return number

    @app.get("/fail")
    def fail():
        raise ValueError("private-value")

    async with api_client(app) as client:
        failure = await client.get("/fail")
        invalid = await client.get("/validate", params={"number": "private-value"})
        missing = await client.get("/private-value")
        wrong_method = await client.post("/status")

    assert [
        response.status_code for response in (failure, invalid, missing, wrong_method)
    ] == [500, 422, 404, 405]
    assert wrong_method.headers["Allow"] == "GET"
    for response in (failure, invalid, missing, wrong_method):
        assert response.json()["request_id"] == response.headers["X-Request-ID"]
        assert "private-value" not in response.text


async def test_structured_error_logs(settings, api_client, monkeypatch):
    records = []
    monkeypatch.setattr(
        logger, "log", lambda level, payload: records.append(json.loads(payload))
    )
    app = create_app(settings)

    @app.get("/fail")
    def fail():
        raise ValueError("private-value")

    async with api_client(app) as client:
        response = await client.get("/fail")
    error, access = records
    assert error["event"] == "unexpected_error"
    assert error["location"][-1]["function"] == "fail"
    assert (
        error["request_id"] == access["request_id"] == response.headers["X-Request-ID"]
    )
    assert access["status"] == 500
    assert "private-value" not in str(records)


# CORS, DOCUMENTAÇÃO E CONFIGURAÇÕES


async def test_cors_allowlist_and_preflight(settings, api_client):
    origin = "https://admin.example.test"
    app = create_app(settings.model_copy(update={"cors_origins": [origin]}))
    async with api_client(app) as client:
        allowed = await client.get("/status", headers={"Origin": origin})
        denied = await client.get(
            "/status", headers={"Origin": "https://other.example.test"}
        )
        preflight = await client.options(
            "/status",
            headers={"Origin": origin, "Access-Control-Request-Method": "GET"},
        )
    assert allowed.headers["Access-Control-Allow-Origin"] == origin
    assert allowed.headers["Access-Control-Expose-Headers"] == "X-Request-ID"
    assert "Access-Control-Allow-Credentials" not in allowed.headers
    assert "Access-Control-Allow-Origin" not in denied.headers
    assert preflight.status_code == 200
    assert "X-Request-ID" in preflight.headers


async def test_docs_toggle(settings, api_client):
    async with api_client(create_app(settings)) as client:
        assert (await client.get("/docs")).status_code == 404
        assert (await client.get("/openapi.json")).status_code == 404
    async with api_client(
        create_app(settings.model_copy(update={"docs_enabled": True}))
    ) as client:
        assert (await client.get("/docs")).status_code == 200
        schema = (await client.get("/openapi.json")).json()
    assert schema["info"]["version"] == "9.8.12"
    assert "503" in schema["paths"]["/api/v1/health/ready"]["get"]["responses"]


@pytest.mark.parametrize(
    "origin",
    [
        "*",
        "ftp://example.test",
        "https://example.test/",
        "https://user@example.test",
        "https://example.test:abc",
    ],
)
def test_rejects_unsafe_origins(origin):
    with pytest.raises(ValidationError):
        Settings(_env_file=None, cors_origins=[origin])


def test_rejects_wrong_database_driver():
    with pytest.raises(ValidationError, match=r"postgresql\+psycopg") as error:
        Settings(_env_file=None, database_url="sqlite://private-value/db")
    assert "private-value" not in str(error.value)
