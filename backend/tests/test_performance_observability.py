import json
from uuid import UUID

import pytest

from app.core.observability import logger
from app.main import create_app
from tests.test_catalog import ORIGIN, PASSWORD, create_account


@pytest.mark.postgres
@pytest.mark.anyio
async def test_sampled_timings_are_correlated_and_internal(access, api_client, monkeypatch):
    original, engine = access
    email = create_account(engine, "OWNER")
    app = create_app(original.state.settings.model_copy(update={"performance_sample_percent": 100}))
    events = []
    monkeypatch.setattr(logger, "log", lambda level, message: events.append(json.loads(message)))

    async with api_client(app) as client:
        ready = await client.get("/api/v1/health/ready")
        login = await client.post(
            "/api/v1/auth/login", headers=ORIGIN, json={"email": email, "password": PASSWORD}
        )
        profile = await client.get("/api/v1/auth/me?private=private-value")
        assert ready.status_code == login.status_code == profile.status_code == 200

    by_id = {event["request_id"]: event for event in events if event["event"] == "request_completed"}
    for response in (ready, login, profile):
        request_id = response.headers["X-Request-ID"]
        assert UUID(request_id).version == 4
        assert "Server-Timing" not in response.headers
        assert by_id[request_id]["timings"]["response_build_ms"] >= 0
    ready_timings = by_id[ready.headers["X-Request-ID"]]["timings"]
    assert ready_timings["db_connection_opens"] == ready_timings["db_checkouts"] == 1
    assert ready_timings["db_connect_ms"] > 0
    login_timings = by_id[login.headers["X-Request-ID"]]["timings"]
    assert login_timings["auth_ms"] >= login_timings["password_verify_ms"] > 0
    assert login_timings["db_commit_ms"] > 0
    assert login_timings["db_query_ms"] > 0
    assert by_id[profile.headers["X-Request-ID"]]["timings"]["sql_count"] == 1
    first = by_id[ready.headers["X-Request-ID"]]
    assert first["first_api_request"] is True
    assert by_id[login.headers["X-Request-ID"]]["first_api_request"] is False
    startup = next(event for event in events if event["event"] == "application_started")
    assert startup["instance_id"] == first["instance_id"]
    serialized = json.dumps(events)
    assert all(value not in serialized for value in (email, PASSWORD, "private-value", "SELECT", "postgresql"))
