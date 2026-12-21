import json
import os
from datetime import UTC, datetime, timedelta
from uuid import uuid4

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session
from sqlalchemy.schema import CreateSchema, DropSchema

from app.core.config import Settings
from app.db.session import build_engine
from app.privacy_maintenance import maintain
from tools.transfer_database import TABLES, TransferError, backup, inspect_backup, prepare_target, transfer


@pytest.mark.postgres
def test_transfer_restores_app_only_and_verifies_data(tmp_path, monkeypatch):
    url = os.getenv("MISSION_CONTROL_TEST_DATABASE_URL")
    if not url:
        pytest.skip("Banco PostgreSQL de teste ausente")
    destination = os.getenv("MISSION_CONTROL_TEST_TRANSFER_TARGET_URL", url)
    for endpoint in map(make_url, (url, destination)):
        if endpoint.host not in {"localhost", "127.0.0.1", "::1"} or endpoint.query:
            pytest.fail("O ensaio exige PostgreSQL descartável local.")
    target_url = make_url(destination)
    # Nomes exclusivos permitem executar junto dos demais testes.
    rollback = "transfer_" + uuid4().hex
    source = "transfer_" + uuid4().hex
    target = "transfer_" + uuid4().hex
    marker = uuid4().hex
    base = build_engine(Settings(_env_file=None, database_url=url))
    target_engine = build_engine(Settings(_env_file=None, database_url=destination))
    monkeypatch.setattr("tools.transfer_database.TARGET_SCHEMA", target)
    monkeypatch.setenv("ORB_TRANSFER_SOURCE_URL", url)
    monkeypatch.setenv("ORB_TRANSFER_TARGET_URL", destination)
    monkeypatch.setenv("ORB_TRANSFER_TARGET_MARKER", marker)
    identity = f"{target_url.host}:{target_url.port or 5432}/{target_url.database}"
    config = Config("alembic.ini")

    with base.begin() as conn:
        conn.execute(CreateSchema(source))
    with target_engine.begin() as conn:
        conn.execute(CreateSchema(target))
    try:
        for schema, dsn in ((source, url), (target, destination)):
            monkeypatch.setenv("MISSION_CONTROL_MIGRATION_DATABASE_URL", dsn)
            monkeypatch.setenv("MISSION_CONTROL_DATABASE_SCHEMA", schema)
            command.upgrade(config, "head")
            command.check(config)
        owner, order, image = uuid4(), uuid4(), uuid4()
        with base.begin() as conn:
            conn.execute(text(f"CREATE TABLE {source}.managed_fixture (id int)"))
            conn.execute(
                text(f"""
                INSERT INTO {source}.admin_users (id, name, email, password_hash, role, active)
                VALUES (:id, 'Demonstração', 'teste@example.test', 'fixture', 'OWNER', true)
            """),
                {"id": owner},
            )
            conn.execute(
                text(f"""
                INSERT INTO {source}.admin_employee_invitations
                    (id, token_digest, email, issuer_id, expires_at)
                VALUES (:invite, :digest, 'convite@example.test', :owner, now() + interval '1 day')
            """),
                {"invite": uuid4(), "digest": "a" * 64, "owner": owner},
            )
            conn.execute(
                text(f"""
                INSERT INTO {source}.catalog_images (id, name, digest, width, height, content)
                VALUES (:id, 'Amostra', 'digest-qa', 1, 1, decode('000aff', 'hex'))
            """),
                {"id": image},
            )
            conn.execute(
                text(f"""
                INSERT INTO {source}.admin_orders
                (id, idempotency_key, fingerprint, created_by, customer, fulfillment, payment, note,
                 status, revision, items, subtotal_cents, delivery_cents, discount_cents, total_cents, completed_at)
                VALUES (:id, :id, 'fixture', :owner, 'Demonstração', 'delivery', 'pix', 'Fixture',
                 'completed', 2, '[]', 2300, 500, 300, 2500, now())
            """),
                {"id": order, "owner": owner},
            )
            conn.execute(
                text(f"""
                INSERT INTO {source}.admin_sessions (digest, user_id, expires_at, deadline)
                VALUES ('sessao-ficticia', :owner, now() + interval '10 minutes', now() + interval '4 hours')
            """),
                {"owner": owner},
            )
            conn.execute(
                text(f"""
                INSERT INTO {source}.admin_order_events (id, order_id, actor_id, status, revision, reason)
                VALUES (:event, :order, :owner, 'completed', 2, 'Fixture')
            """),
                {"event": uuid4(), "order": order, "owner": owner},
            )
            conn.execute(
                text(f"""
                INSERT INTO {source}.order_reviews (order_id, rating, name, comment, reply, status, revision, status_changed_at)
                VALUES (:order, 4, 'QA', 'Fixture', '', 'hidden', 1, now() - interval '100 days')
            """),
                {"order": order},
            )
            conn.execute(
                text(f"""
                INSERT INTO {source}.admin_audit (id, actor_id, order_id, action, success)
                VALUES (:event, :owner, :order, 'transfer_fixture', true)
            """),
                {"event": uuid4(), "order": order, "owner": owner},
            )
            conn.execute(
                text(f"ALTER SEQUENCE {source}.admin_orders_number_seq RESTART WITH 25")
            )
            conn.execute(
                text(f"UPDATE {source}.establishment_settings SET revision = 2")
            )

            conn.execute(
                text(f"""
                INSERT INTO {source}.catalog_categories (id, name, position, active, groups, revision)
                VALUES (:id, 'Categoria QA', 0, true, '[]', 1)
            """),
                {"id": image},
            )
            conn.execute(
                text(f"""
                INSERT INTO {source}.catalog_products
                    (id, category_id, name, description, price_cents, position, active, groups, revision)
                VALUES (:id, :id, 'Produto QA', '', 5400, 0, true, '[]', 1)
            """),
                {"id": image},
            )
            conn.execute(
                text(f"""
                INSERT INTO {source}.order_review_invitations (order_id, digest, expires_at)
                VALUES (:order, 'convite-ficticio', now() + interval '1 day')
            """),
                {"order": order},
            )

        path = tmp_path / "artifact"
        backup(path, source)
        inspect_backup(path)
        prepare_target(identity)
        prepare_target(identity)
        assert len(TABLES) + 1 == 17
        assert not (path / "managed_fixture.csv").exists()
        with pytest.raises(TransferError, match="identidade"):
            transfer(path, "wrong:5432/other", 500_000_000, restore=True)
        monkeypatch.setenv("ORB_TRANSFER_TARGET_MARKER", "f" * 32)
        with pytest.raises(TransferError, match="marcador"):
            transfer(path, identity, 500_000_000, restore=True)
        monkeypatch.setenv("ORB_TRANSFER_TARGET_MARKER", marker)

        with target_engine.begin() as conn:
            conn.execute(
                text(f"""
                INSERT INTO {target}.admin_users (id, name, email, password_hash, role, active)
                VALUES (:id, 'Sentinela', 'sentinela@example.test', 'fixture', 'OWNER', true)
            """),
                {"id": owner},
            )
        with pytest.raises(TransferError, match="possui registros"):
            transfer(path, identity, 500_000_000, restore=True)
        with target_engine.begin() as conn:
            assert (
                conn.scalar(text(f"SELECT name FROM {target}.admin_users"))
                == "Sentinela"
            )
            conn.execute(
                text(f"DELETE FROM {target}.admin_users WHERE id=:id"), {"id": owner}
            )

        image_file = path / "catalog_images.csv"
        original = image_file.read_bytes()
        image_file.write_bytes(original.replace(b"Amostra", b"Alterada"))
        with pytest.raises(TransferError, match="corrompido"):
            transfer(path, identity, 500_000_000, restore=True)
        image_file.write_bytes(original)
        with pytest.raises(TransferError, match="limite"):
            transfer(path, identity, 1, restore=True)

        # A falha aqui ocorre depois de todos os COPYs e do ALTER SEQUENCE.
        manifest_path = path / "manifest.json"
        original_manifest = manifest_path.read_text(encoding="utf-8")
        invalid = json.loads(original_manifest)
        invalid["finance"][0][-1] += 1
        manifest_path.write_text(json.dumps(invalid), encoding="utf-8")
        with pytest.raises(TransferError, match="financeira"):
            transfer(path, identity, 500_000_000, restore=True)
        with target_engine.connect() as conn:
            assert conn.scalar(text(f"SELECT count(*) FROM {target}.admin_users")) == 0
            assert conn.scalar(text(f"SELECT count(*) FROM {target}.admin_orders")) == 0
            assert (
                conn.scalar(
                    text(f"SELECT revision FROM {target}.establishment_settings")
                )
                == 1
            )
            assert conn.execute(
                text(
                    f"SELECT last_value, is_called FROM {target}.admin_orders_number_seq"
                )
            ).one() == (1, False)
        manifest_path.write_text(original_manifest, encoding="utf-8")

        transfer(path, identity, 500_000_000, restore=True)
        transfer(path, identity, 500_000_000, restore=False)
        with pytest.raises(TransferError, match="marcador"):
            transfer(path, identity, 500_000_000, restore=True)
        with target_engine.connect() as conn:
            assert (
                conn.scalar(text(f"SELECT total_cents FROM {target}.admin_orders"))
                == 2500
            )
            assert (
                conn.scalar(
                    text(f"SELECT revision FROM {target}.establishment_settings")
                )
                == 2
            )
            assert (
                conn.scalar(text(f"SELECT content FROM {target}.catalog_images"))
                == b"\x00\x0a\xff"
            )
            assert (
                conn.scalar(text(f"SELECT password_hash FROM {target}.admin_users"))
                == "fixture"
            )
            assert (
                conn.scalar(text(f"SELECT digest FROM {target}.admin_sessions"))
                == "sessao-ficticia"
            )
            assert (
                conn.scalar(text(f"SELECT order_id FROM {target}.admin_order_events"))
                == order
            )
            assert conn.scalar(text(f"SELECT rating FROM {target}.order_reviews")) == 4
            assert (
                conn.scalar(
                    text(f"SELECT digest FROM {target}.order_review_invitations")
                )
                == "convite-ficticio"
            )
            assert (
                conn.scalar(text(f"SELECT price_cents FROM {target}.catalog_products"))
                == 5400
            )
            assert (
                conn.scalar(text(f"SELECT order_id FROM {target}.admin_audit")) == order
            )
            assert (
                conn.scalar(text(f"SELECT nextval('{target}.admin_orders_number_seq')"))
                == 25
            )
        # A copia precede a minimizacao. Antes de liberar o destino restaurado,
        # reaplique o escopo aprovado e compare o resultado e o financeiro.
        cutoff = datetime.now(UTC).date() + timedelta(days=2)
        options = dict(orders_before=cutoff, reviews_before=cutoff, purge_expired=False,
                       held_orders=set())
        for endpoint, schema in ((url, source), (destination, target)):
            scoped = build_engine(Settings(_env_file=None, database_url=endpoint, database_schema=schema))
            try:
                with Session(scoped) as db:
                    assert db.scalar(text("SELECT customer FROM admin_orders")) == "Demonstração"
                    assert db.scalar(text("SELECT comment FROM order_reviews")) == "Fixture"
                    assert maintain(db, **options, apply=False) == {"orders": 1, "reviews": 1}
                    assert maintain(db, **options, apply=True) == {"orders": 1, "reviews": 1}
                    db.commit()
                    assert maintain(db, **options, apply=True) == {"orders": 0, "reviews": 0}
                    assert db.execute(text(
                        "SELECT customer, note, subtotal_cents, delivery_cents, discount_cents, total_cents "
                        "FROM admin_orders"
                    )).one() == ("Cliente", "", 2300, 500, 300, 2500)
                    assert db.execute(text("SELECT comment, rating FROM order_reviews")).one() == ("", 4)
            finally:
                scoped.dispose()
        # Simula uma escrita no destino ativo antes de retornar para um schema novo.
        with target_engine.begin() as conn:
            conn.execute(text(f"UPDATE {target}.catalog_products SET price_cents = 5500"))
        with base.begin() as conn:
            conn.execute(CreateSchema(rollback))
            conn.execute(text(f"COMMENT ON SCHEMA {rollback} IS 'orbita-transfer:{marker}'"))
        monkeypatch.setenv("MISSION_CONTROL_MIGRATION_DATABASE_URL", url)
        monkeypatch.setenv("MISSION_CONTROL_DATABASE_SCHEMA", rollback)
        command.upgrade(config, "head")
        command.check(config)
        monkeypatch.setattr("tools.transfer_database.TARGET_SCHEMA", rollback)
        monkeypatch.setenv("ORB_TRANSFER_SOURCE_URL", destination)
        monkeypatch.setenv("ORB_TRANSFER_TARGET_URL", url)
        return_path = tmp_path / "rollback"
        backup(return_path, target)
        initial = make_url(url)
        origin = f"{initial.host}:{initial.port or 5432}/{initial.database}"
        transfer(return_path, origin, 500_000_000, restore=True)
        transfer(return_path, origin, 500_000_000, restore=False)
        with base.begin() as conn:
            assert conn.scalar(text(f"SELECT price_cents FROM {rollback}.catalog_products")) == 5500
            assert conn.scalar(text(f"SELECT total_cents FROM {rollback}.admin_orders")) == 2500
            assert conn.scalar(text(f"SELECT nextval('{rollback}.admin_orders_number_seq')")) == 26
    finally:
        with base.begin() as conn:
            conn.execute(DropSchema(rollback, cascade=True, if_exists=True))
        with target_engine.begin() as conn:
            conn.execute(DropSchema(target, cascade=True))
        with base.begin() as conn:
            conn.execute(DropSchema(source, cascade=True))
        target_engine.dispose()
        base.dispose()
