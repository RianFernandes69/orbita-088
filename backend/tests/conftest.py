from contextlib import asynccontextmanager

import httpx
import pytest

from app.core.diagnostics import safe_traceback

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
