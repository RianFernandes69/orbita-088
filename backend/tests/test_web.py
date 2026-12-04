import httpx
import pytest

from app.core.config import Settings
from app.main import create_app

# INTERFACE ADMINISTRATIVA


@pytest.mark.anyio
async def test_dashboard_shell_requires_client_session_check():
    app = create_app(Settings(_env_file=None))
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://127.0.0.1"
    ) as client:
        response = await client.get("/mission-control/dashboard")
        assert response.status_code == 200
        assert response.headers["Cache-Control"] == "no-store"
        assert "frame-ancestors 'none'" in response.headers["Content-Security-Policy"]
        assert "script-src 'self'" in response.headers["Content-Security-Policy"]
        assert 'id="console" hidden' in response.text
        assert 'id="session-gate"' in response.text

        for path in (
            "css/dashboard.css",
            "css/select.css",
            "css/form-controls.css",
            "js/form-controls.js",
            "css/catalog.css",
            "js/dashboard-catalog.js",
            "js/catalog-groups.js",
            "js/money-field.js",
            "js/dashboard.js",
            "js/dashboard-team.js",
            "js/dashboard-ui.js",
        ):
            assert (
                await client.get(f"/mission-control/assets/{path}")
            ).status_code == 200
