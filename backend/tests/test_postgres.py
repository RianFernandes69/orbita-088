import os

import pytest
from sqlalchemy import text

from app.core.config import Settings
from app.db.session import build_engine
from app.main import create_app


@pytest.mark.postgres
@pytest.mark.anyio
async def test_postgres_readiness_after_migration(api_client):
    url = os.getenv("MISSION_CONTROL_TEST_DATABASE_URL")
    if not url:
        pytest.skip("MISSION_CONTROL_TEST_DATABASE_URL ausente")
    settings = Settings(_env_file=None, database_url=url)
    engine = build_engine(settings)
    try:
        with engine.connect() as connection:
            assert connection.execute(
                text("SELECT version_num FROM alembic_version")
            ).scalar_one()
        async with api_client(create_app(settings)) as client:
            response = await client.get("/api/v1/health/ready")
        assert response.status_code == 200
        assert response.json() == {"status": "ok"}
    finally:
        engine.dispose()
