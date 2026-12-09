import os
from uuid import uuid4

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import text
from sqlalchemy.engine import make_url
from sqlalchemy.exc import IntegrityError
from sqlalchemy.schema import CreateSchema, DropSchema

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
            ).scalar_one() == "0010_establishment_settings"
        async with api_client(create_app(settings)) as client:
            response = await client.get("/api/v1/health/ready")
        assert response.status_code == 200
        assert response.json() == {"status": "ok"}
    finally:
        engine.dispose()


@pytest.mark.postgres
def test_existing_orders_survive_number_and_review_migrations(monkeypatch):
    url = os.getenv("MISSION_CONTROL_TEST_DATABASE_URL")
    if not url:
        pytest.skip("MISSION_CONTROL_TEST_DATABASE_URL ausente")
    schema = f"migration_{uuid4().hex}"
    scoped_url = make_url(url).update_query_dict({"options": f"-csearch_path={schema}"})
    base = build_engine(Settings(_env_file=None, database_url=url))
    scoped = build_engine(
        Settings(_env_file=None, database_url=scoped_url.render_as_string(hide_password=False))
    )
    with base.begin() as connection:
        connection.execute(CreateSchema(schema))
    try:
        monkeypatch.setenv(
            "MISSION_CONTROL_DATABASE_URL", scoped_url.render_as_string(hide_password=False)
        )
        config = Config("alembic.ini")
        command.upgrade(config, "0006_public_menu")
        owner, older, newer = uuid4(), uuid4(), uuid4()
        with scoped.begin() as connection:
            connection.execute(
                text(
                    "INSERT INTO admin_users (id, name, email, password_hash, role, active) "
                    "VALUES (:id, 'Teste', 'teste@example.test', 'fixture', 'OWNER', true)"
                ),
                {"id": owner},
            )
            connection.execute(
                text(
                    "INSERT INTO admin_orders "
                    "(id, idempotency_key, fingerprint, created_by, customer, fulfillment, payment, note, "
                    "status, revision, items, subtotal_cents, delivery_cents, discount_cents, total_cents) "
                    "VALUES (:id, :id, 'fixture', :owner, 'Pedido existente', 'pickup', 'pix', '', "
                    "'pending', 1, '[]', 1200, 0, 0, 1200)"
                ),
                [{"id": older, "owner": owner}, {"id": newer, "owner": owner}],
            )
        command.upgrade(config, "0007_order_number")
        with scoped.connect() as connection:
            codes = connection.execute(
                text("SELECT id, number FROM admin_orders ORDER BY id")
            ).all()
        assert {code.id for code in codes} == {older, newer}
        assert len({code.number for code in codes}) == 2
        assert all(code.number > 0 for code in codes)
        command.upgrade(config, "0008_reviews")
        command.upgrade(config, "0009_order_number_immutable")
        command.upgrade(config, "0010_establishment_settings")
        command.check(config)
        with pytest.raises(IntegrityError) as rejected:
            with scoped.begin() as connection:
                connection.execute(
                    text("UPDATE admin_orders SET number = DEFAULT WHERE id = :id"),
                    {"id": older},
                )
        assert rejected.value.orig.sqlstate == "23514"
        with scoped.connect() as connection:
            assert connection.execute(
                text("SELECT id, number FROM admin_orders ORDER BY id")
            ).all() == codes
            assert connection.execute(
                text("SELECT version_num FROM alembic_version")
            ).scalar_one() == "0010_establishment_settings"
    finally:
        scoped.dispose()
        with base.begin() as connection:
            connection.execute(DropSchema(schema, cascade=True))
        base.dispose()
