import os
from uuid import uuid4

from alembic import command
from alembic.config import Config
import psycopg
from psycopg import sql
import pytest
from sqlalchemy.engine import URL, make_url

from tools import supabase_staging as staging


def test_target_guard_accepts_only_explicit_staging_routes():
    project = "abcdefghijklmnopqrst"
    host = "aws-0-sa-east-1.pooler.supabase.com"
    url = URL.create(
        "postgresql+psycopg", username=f"{staging.RUNTIME}.{project}", password="example_only",
        host=host, port=5432, database="postgres", query={"sslmode": "verify-full"},
    )

    def check(target):
        return staging.checked_url(target.render_as_string(hide_password=False), project, staging.RUNTIME)

    assert check(url)["sslrootcert"]
    for target in (
        url.set(port=6543),
        url.update_query_dict({"sslmode": "require"}),
        url.update_query_dict({"hostaddr": "127.0.0.1"}),
        url.set(host="example.test"),
    ):
        with pytest.raises(staging.StageError):
            check(target)


@pytest.mark.postgres
def test_staging_provision_grants_and_diagnosis(monkeypatch):
    raw = os.getenv("MISSION_CONTROL_TEST_DATABASE_URL")
    if not raw:
        pytest.skip("Banco PostgreSQL de teste ausente")
    url = make_url(raw)
    if url.host != "127.0.0.1":
        pytest.skip("O ensaio de roles exige PostgreSQL descartável em loopback")
    suffix = uuid4().hex
    schema, owner, runtime = (f"stg_{kind}_{suffix}" for kind in ("schema", "owner", "runtime"))
    monkeypatch.setattr(staging, "SCHEMA", schema)
    monkeypatch.setattr(staging, "OWNER", owner)
    monkeypatch.setattr(staging, "RUNTIME", runtime)
    secret = uuid4().hex
    monkeypatch.setattr(staging, "hidden", lambda _: secret)
    owner_url = url.set(username=owner, password=secret)
    runtime_url = url.set(username=runtime, password=secret)

    def connect(target):
        return psycopg.connect(target.set(drivername="postgresql").render_as_string(hide_password=False), autocommit=True)

    with connect(url) as admin:
        try:
            staging.provision(admin)
            staging.provision(admin)
            monkeypatch.setenv("MISSION_CONTROL_MIGRATION_DATABASE_URL", owner_url.render_as_string(hide_password=False))
            monkeypatch.setenv("MISSION_CONTROL_DATABASE_SCHEMA", schema)
            command.upgrade(Config("alembic.ini"), staging.REVISION)
            with connect(owner_url) as owner_db, connect(runtime_url) as runtime_db:
                staging.grants(owner_db)
                staging.grants(owner_db)
                assert staging.diagnose(owner_db, runtime_db)["revision"] == staging.REVISION
                owner_db.execute(sql.SQL("GRANT USAGE ON SCHEMA {} TO PUBLIC").format(sql.Identifier(schema)))
                with pytest.raises(staging.StageError):
                    staging.diagnose(owner_db, runtime_db)
                staging.grants(owner_db)
        finally:
            admin.execute(sql.SQL("DROP SCHEMA IF EXISTS {} CASCADE").format(sql.Identifier(schema)))
            for role in (runtime, owner):
                if admin.execute("SELECT 1 FROM pg_roles WHERE rolname = %s", (role,)).fetchone():
                    identifier = sql.Identifier(role)
                    admin.execute(sql.SQL("DROP OWNED BY {}").format(identifier))
                    admin.execute(sql.SQL("DROP ROLE {}").format(identifier))
