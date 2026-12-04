import os
from contextlib import asynccontextmanager
from uuid import uuid4

import httpx
import pytest
from sqlalchemy import create_engine
from sqlalchemy.engine import make_url
from sqlalchemy.schema import CreateSchema, DropSchema

from app.core.config import Settings
from app.core.diagnostics import safe_traceback
from app.db.base import Base
from app.main import create_app

# RELATÓRIOS DE TESTE


def pytest_configure(config):
    if (
        config.getoption("capture") != "fd"
        or config.getini("log_cli")
        or config.getoption("log_cli_level")
        or config.getoption("log_file")
        or config.getini("log_file")
        or config.getoption("usepdb")
        or config.getoption("trace")
        or config.getoption("fulltrace")
        or config.getoption("debug")
    ):
        raise pytest.UsageError("Mantenha a captura protegida dos testes habilitada.")


@pytest.hookimpl(wrapper=True, tryfirst=True)
def pytest_runtest_makereport(item, call):
    report = yield
    if report.failed and call.excinfo is not None:
        report.longrepr = safe_traceback(call.excinfo.value)
    report.sections.clear()
    return report


@pytest.hookimpl(wrapper=True, tryfirst=True)
def pytest_make_collect_report(collector):
    report = yield
    if report.failed:
        crash = getattr(report.longrepr, "reprcrash", None)
        location = f"{crash.path}:{crash.lineno}" if crash else collector.nodeid
        report.longrepr = f"{location}: falha durante a coleta de testes"
    report.sections.clear()
    return report


# FIXTURES


@pytest.fixture
def anyio_backend():
    return "asyncio"


@pytest.fixture
def api_client():
    @asynccontextmanager
    async def open_client(app):
        async with app.router.lifespan_context(app):
            transport = httpx.ASGITransport(app=app)
            async with httpx.AsyncClient(
                transport=transport, base_url="http://test"
            ) as client:
                yield client

    return open_client


@pytest.fixture
def access():
    value = os.getenv("MISSION_CONTROL_TEST_DATABASE_URL")
    if not value:
        pytest.skip("Banco PostgreSQL de teste ausente")
    schema = f"access_{uuid4().hex}"
    base_url = make_url(value)
    engine = create_engine(base_url, hide_parameters=True)
    with engine.begin() as connection:
        connection.execute(CreateSchema(schema))
    url = base_url.update_query_dict({"options": f"-csearch_path={schema}"})
    scoped = create_engine(url, hide_parameters=True)
    try:
        Base.metadata.create_all(scoped)
        config = Settings(
            _env_file=None,
            database_url=url.render_as_string(hide_password=False),
            auth_origin="http://localhost:5173",
            auth_secure_cookie=False,
        )
        yield create_app(config), scoped
    finally:
        scoped.dispose()
        with engine.begin() as connection:
            connection.execute(DropSchema(schema, cascade=True))
        engine.dispose()
