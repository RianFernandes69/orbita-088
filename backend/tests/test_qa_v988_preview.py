import json
import os
from uuid import uuid4

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session
from sqlalchemy.schema import CreateSchema, DropSchema

from app.core.access import COOKIE, hash_password
from app.core.config import Settings
from app.core.observability import logger
from app.main import create_app
from app.models.access import User
from app.models.catalog import Category, Product
from app.services.access import issue_session
from tests.test_catalog import ORIGIN, PASSWORD


@pytest.mark.anyio
@pytest.mark.postgres
async def test_preview_routes_before_and_after_0012(api_client, monkeypatch):
    value = os.getenv("MISSION_CONTROL_TEST_DATABASE_URL")
    if not value:
        pytest.skip("PostgreSQL local descartável ausente")
    url = make_url(value)
    if url.drivername != "postgresql+psycopg" or url.host not in {"127.0.0.1", "::1"} or url.query:
        pytest.fail("Use PostgreSQL descartável em loopback, com URL sem parâmetros")

    schema = f"preview_{uuid4().hex}"
    engine = create_engine(url, hide_parameters=True)
    scoped_url = url.update_query_dict({"options": f"-csearch_path={schema}"})
    scoped = create_engine(scoped_url, hide_parameters=True)
    dsn = scoped_url.render_as_string(hide_password=False)
    monkeypatch.setenv("MISSION_CONTROL_DATABASE_URL", dsn)
    config = Config("alembic.ini")
    settings = Settings(
        _env_file=None,
        database_url=dsn,
        auth_origin="http://localhost:5173",
        auth_secure_cookie=False,
    )
    records = []
    monkeypatch.setattr(logger, "log", lambda level, payload: records.append(json.loads(payload)))

    with engine.begin() as db:
        db.execute(CreateSchema(schema))
    try:
        command.upgrade(config, "0011_privacy_redaction")
        user_id = uuid4()
        email = f"{user_id.hex}@example.test"
        with Session(scoped) as db:
            db.execute(
                text("INSERT INTO admin_users (id, name, email, password_hash, role, active) "
                     "VALUES (:id, 'Conta de teste', :email, :password, 'OWNER', true)"),
                {"id": user_id, "email": email, "password": hash_password(PASSWORD)},
            )
            token, _ = issue_session(db, User(id=user_id))
            category = Category(name="Categoria QA", position=0, active=True, groups=[])
            db.add(category)
            db.flush()
            db.add(Product(
                name="Produto QA", category_id=category.id, description="",
                price_cents=100, position=0, active=True, groups=[],
            ))
            db.commit()

        async with api_client(create_app(settings)) as client:
            client.cookies.set(COOKIE, token)
            product_path = "/api/v1/admin/catalog/products?grouped=true&sort=category&offset=0&limit=100"
            users_path = "/api/v1/admin/users?limit=21&offset=0"
            audit_path = "/api/v1/admin/audit?limit=21&offset=0"
            ready_path = "/api/v1/health/ready"
            products_before = await client.get(product_path)
            users_before = await client.get(users_path)
            audit = await client.get(audit_path)
            readiness = await client.get(ready_path)
            assert audit.status_code == 500
            assert products_before.status_code == users_before.status_code == 500
            assert readiness.status_code == 503
            for response in (products_before, users_before, audit, readiness):
                request_id = response.headers["X-Request-ID"]
                failure = next(record for record in records if record.get("request_id") == request_id)
                assert failure["sqlstate"] == "42703"
                assert token not in str(failure)
                assert schema not in response.text

            command.upgrade(config, "head")
            command.check(config)
            assert (await client.get(ready_path)).status_code == 200
            products = (await client.get(product_path)).json()
            assert products["total"] == 1
            assert products["items"][0]["name"] == "Produto QA"
            users = (await client.get(users_path)).json()
            assert users[0]["email"] == email
            assert "password_hash" not in users[0]

            client.cookies.clear()
            login = await client.post(
                "/api/v1/auth/login",
                headers=ORIGIN,
                json={"email": email, "password": PASSWORD},
            )
            assert login.status_code == 200
            audit = await client.get(audit_path + "&action=login&q=Conta")
            assert audit.status_code == 200
            assert audit.json()[0]["actor_name"] == "Conta de teste"

            for path in (
                "/api/v1/admin/orders",
                "/api/v1/admin/orders/metrics",
                "/api/v1/admin/catalog/categories",
                "/api/v1/admin/catalog/offers/promotions",
                "/api/v1/admin/catalog/offers/combos",
                "/api/v1/admin/catalog/library",
                "/api/v1/admin/catalog/publication",
                "/api/v1/admin/catalog/publication/preview",
                "/api/v1/admin/reviews",
                "/api/v1/admin/establishment",
            ):
                response = await client.get(path)
                assert response.status_code == 200, (path, response.status_code)
        command.downgrade(config, "0011_privacy_redaction")
        command.upgrade(config, "head")
        with scoped.connect() as db:
            assert db.scalar(text("SELECT version_num FROM alembic_version")) == "0021_delegated_permissions"
    finally:
        scoped.dispose()
        with engine.begin() as db:
            db.execute(DropSchema(schema, cascade=True))
        engine.dispose()
