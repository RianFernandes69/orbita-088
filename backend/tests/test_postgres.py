import os
from uuid import uuid4

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import text
from sqlalchemy.engine import make_url
from sqlalchemy.exc import DBAPIError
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
            ).scalar_one() == "0015_fk_indexes_search_path"
        async with api_client(create_app(settings)) as client:
            response = await client.get("/api/v1/health/ready")
        assert response.status_code == 200
        assert response.json() == {"status": "ok"}
    finally:
        engine.dispose()


@pytest.mark.postgres
def test_legacy_orders_and_financial_history_survive_upgrade(monkeypatch):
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
        order_history = "SELECT to_jsonb(o) - 'number' - 'privacy_redacted_at' - 'is_test' - 'deleted_at' FROM admin_orders o ORDER BY id"
        event_history = "SELECT to_jsonb(e) - 'action' FROM admin_order_events e ORDER BY id"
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
                    "status, revision, items, subtotal_cents, delivery_cents, discount_cents, total_cents, completed_at) "
                    "VALUES (:id, :id, 'fixture', :owner, 'Pedido existente', 'delivery', 'pix', 'Fixture', "
                    ":status, 2, '[]', 2300, 500, 300, 2500, "
                    "CASE WHEN CAST(:status AS varchar) = 'completed' THEN now() ELSE NULL END)"
                ),
                [{"id": older, "owner": owner, "status": "completed"},
                 {"id": newer, "owner": owner, "status": "cancelled"}],
            )
            connection.execute(
                text("INSERT INTO admin_order_events (id, order_id, actor_id, status, revision, reason) "
                     "VALUES (:id, :order, :owner, :status, 2, 'Histórico QA')"),
                [{"id": uuid4(), "order": older, "owner": owner, "status": "completed"},
                 {"id": uuid4(), "order": newer, "owner": owner, "status": "cancelled"}],
            )
            original_orders = connection.execute(text(order_history)).scalars().all()
            original_events = connection.execute(text(event_history)).scalars().all()
        command.upgrade(config, "0007_order_number")
        with scoped.connect() as connection:
            codes = connection.execute(
                text("SELECT id, number FROM admin_orders ORDER BY id")
            ).all()
        assert {code.id for code in codes} == {older, newer}
        assert len({code.number for code in codes}) == 2
        assert all(code.number > 0 for code in codes)
        command.upgrade(config, "0008_reviews")
        with scoped.begin() as connection:
            connection.execute(text(
                "INSERT INTO order_reviews (order_id, name, rating, comment, reply, status, revision) "
                "VALUES (:id, 'Cliente histórico', 4, '', '', 'published', 3)"
            ), {"id": older})
        command.upgrade(config, "0009_order_number_immutable")
        command.upgrade(config, "head")
        command.check(config)
        with pytest.raises(DBAPIError) as rejected:
            with scoped.begin() as connection:
                connection.execute(
                    text("UPDATE admin_orders SET number = DEFAULT WHERE id = :id"),
                    {"id": older},
                )
        # Algumas versões rejeitam a reatribuição da identidade antes do trigger.
        assert rejected.value.orig.sqlstate in {"23514", "428C9"}
        with pytest.raises(DBAPIError) as changed:
            with scoped.begin() as connection:
                connection.execute(
                    text("UPDATE admin_orders SET number = number + 100 WHERE id = :id"),
                    {"id": older},
                )
        assert changed.value.orig.sqlstate == "428C9"
        with scoped.connect() as connection:
            assert connection.execute(
                text("SELECT id, number FROM admin_orders ORDER BY id")
            ).all() == codes
            assert connection.execute(text(order_history)).scalars().all() == original_orders
            assert connection.execute(text(event_history)).scalars().all() == original_events
            assert connection.execute(text(
                "SELECT id, order_id, name, rating, status, revision, status_changed_at FROM order_reviews"
            )).one() == (older, older, "Cliente histórico", 4, "published", 3, None)
            assert connection.execute(
                text("SELECT count(*) FROM admin_orders WHERE is_test OR deleted_at IS NOT NULL")
            ).scalar_one() == 0
            assert connection.execute(
                text("SELECT version_num FROM alembic_version")
            ).scalar_one() == "0015_fk_indexes_search_path"
        with scoped.begin() as connection:
            connection.execute(
                text("UPDATE admin_orders SET is_test = true WHERE id = :id"),
                {"id": older},
            )
        with pytest.raises(SystemExit, match="RuntimeError"):
            command.downgrade(config, "0011_privacy_redaction")
        with scoped.connect() as connection:
            assert connection.execute(
                text("SELECT version_num FROM alembic_version")
            ).scalar_one() == "0015_fk_indexes_search_path"
            assert connection.execute(
                text("SELECT is_test FROM admin_orders WHERE id = :id"), {"id": older}
            ).scalar_one() is True
    finally:
        scoped.dispose()
        with base.begin() as connection:
            connection.execute(DropSchema(schema, cascade=True))
        base.dispose()
