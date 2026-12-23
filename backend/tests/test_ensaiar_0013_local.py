from contextlib import nullcontext

import pytest

from tools import ensaiar_0013_local as ensaio


def test_pause_restores_on_success_and_failure(monkeypatch):
    state = ensaio.EXPECTED.copy()
    calls = []
    monkeypatch.setattr(ensaio, "role_states", lambda _db: state.copy())
    monkeypatch.setattr(ensaio, "writer_sessions", lambda _db: 0)

    def change(_db, changes):
        calls.append(changes)
        state.update(changes)

    monkeypatch.setattr(ensaio, "change_logins", change)
    for fail in (False, True):
        context = pytest.raises(RuntimeError) if fail else nullcontext()
        with context:
            with ensaio.pause_writers(object()):
                assert state == {ensaio.OWNER: False, ensaio.RUNTIME: False,
                                 ensaio.OLD_RUNTIME: False, ensaio.READER: True}
                if fail:
                    raise RuntimeError("synthetic")
        assert state == ensaio.EXPECTED
    assert len(calls) == 4
    assert all(ensaio.OLD_RUNTIME not in change for change in calls)


def test_existing_sessions_block_and_restore(monkeypatch):
    state = ensaio.EXPECTED.copy()
    monkeypatch.setattr(ensaio, "role_states", lambda _db: state.copy())
    monkeypatch.setattr(ensaio, "writer_sessions", lambda _db: 1)
    monkeypatch.setattr(ensaio, "change_logins", lambda _db, changes: state.update(changes))
    with pytest.raises(ensaio.Stop):
        with ensaio.pause_writers(object()):
            pytest.fail("write sessions were not drained")
    assert state == ensaio.EXPECTED


def test_unexpected_state_no_mutation(monkeypatch):
    state = ensaio.EXPECTED.copy()
    state[ensaio.OLD_RUNTIME] = True
    monkeypatch.setattr(ensaio, "role_states", lambda _db: state)
    monkeypatch.setattr(ensaio, "change_logins", lambda *_: pytest.fail("unexpected mutation"))
    with pytest.raises(ensaio.Stop):
        with ensaio.pause_writers(object()):
            pytest.fail("unexpected initial state")


def test_local_migration_does_not_inherit_remote_urls(monkeypatch):
    monkeypatch.setenv("MISSION_CONTROL_DATABASE_URL", "fixture-remote")
    monkeypatch.setenv("ORB_TRANSFER_SOURCE_URL", "fixture-source")
    calls = []
    monkeypatch.setattr(ensaio, "run", lambda args, *, env: calls.append((args, env)))
    url = "postgresql+psycopg://fixture@127.0.0.1:55493/postgres"
    ensaio.migrate_local(url, ensaio.FINAL)
    assert len(calls) == 2
    for _, env in calls:
        assert env["MISSION_CONTROL_DATABASE_URL"] == url
        assert env["MISSION_CONTROL_MIGRATION_DATABASE_URL"] == url
        assert "ORB_TRANSFER_SOURCE_URL" not in env


def test_reader_secret_vault_precedence(monkeypatch):
    monkeypatch.setattr(ensaio, "vault_reader", lambda: "synthetic-vault")
    monkeypatch.setattr(ensaio, "secret_prompt", lambda _: pytest.fail("unexpected prompt"))
    assert ensaio.read_reader_password() == ("synthetic-vault", False)


def test_reader_reset_requires_explicit_confirmation(monkeypatch):
    monkeypatch.setattr(ensaio, "vault_reader", lambda: None)
    monkeypatch.setattr(ensaio, "secret_prompt", lambda _: "")
    monkeypatch.setattr("builtins.input", lambda _: "NAO")
    with pytest.raises(ensaio.Stop):
        ensaio.read_reader_password()


def test_remote_url_encodes_password_and_exact_project(monkeypatch):
    from os import environ
    from tools.transfer_database import connection_options

    for name in tuple(environ):
        if name.upper().startswith("PG"):
            monkeypatch.delenv(name)
    url = ensaio.remote_url(ensaio.READER, "synthetic:a/b@c", "C:/test fixture.crt")
    params, identity = connection_options(url)
    assert params["password"] == "synthetic:a/b@c"
    assert params["sslmode"] == "verify-full"
    assert params["user"] == ensaio.READER + "." + ensaio.PROJECT
    assert identity.endswith("@" + ensaio.PROJECT)


def test_reset_dedicated_credential_without_changing_login(monkeypatch, capsys):
    state = ensaio.EXPECTED.copy()
    vault = {}
    monkeypatch.setattr(ensaio, "role_states", lambda _db: state.copy())

    def credential(value=None):
        if value:
            vault["secret"] = value
        return vault.get("secret")

    monkeypatch.setattr(ensaio, "vault_reader", credential)

    class Pgconn:
        def encrypt_password(self, passwd, role, algorithm):
            assert passwd == b"synthetic-password"
            assert role == ensaio.READER.encode("ascii")
            assert algorithm == b"scram-sha-256"
            return b"synthetic-verifier"

    class Admin:
        pgconn = Pgconn()

        def transaction(self):
            return nullcontext()

        def execute(self, statement):
            text = statement.as_string()
            assert text.startswith('ALTER ROLE "mission_control_backup_reader" PASSWORD ')
            assert "synthetic-password" not in text

    ensaio.reset_reader_password(Admin(), "synthetic-password")
    assert state == ensaio.EXPECTED
    assert vault["secret"] == "synthetic-password"
    assert "synthetic-verifier" not in capsys.readouterr().out


@pytest.mark.postgres
def test_0013_backup_restore_upgrade_to_0016(tmp_path, monkeypatch):
    import os
    from uuid import uuid4
    from alembic import command
    from alembic.config import Config
    from sqlalchemy import create_engine, text
    from sqlalchemy.engine import make_url
    from sqlalchemy.schema import CreateSchema, DropSchema
    from tools import transfer_database as transfer

    value = os.getenv("MISSION_CONTROL_TEST_DATABASE_URL")
    if not value:
        pytest.skip("PostgreSQL descartável ausente")
    url = make_url(value)
    assert url.host == "127.0.0.1" and url.password and not url.query
    source, target = ("ens_" + uuid4().hex for _ in range(2))
    engine = create_engine(url, hide_parameters=True)
    with engine.begin() as db:
        db.execute(CreateSchema(source))
        db.execute(CreateSchema(target))
    try:
        config = Config("alembic.ini")
        monkeypatch.setenv("MISSION_CONTROL_MIGRATION_DATABASE_URL", value)
        for schema in (source, target):
            monkeypatch.setenv("MISSION_CONTROL_DATABASE_SCHEMA", schema)
            command.upgrade(config, ensaio.BASE)
        with engine.begin() as db:
            db.execute(text(f"INSERT INTO {source}.admin_users (id,name,email,password_hash,role,active) "
                            "VALUES (:id,'Fixture','fixture@example.test','fixture','OWNER',true)"),
                       {"id": uuid4()})
        monkeypatch.setattr(transfer, "REVISION", ensaio.BASE)
        monkeypatch.setattr(transfer, "TARGET_SCHEMA", target)
        monkeypatch.setattr(transfer, "TABLES", tuple(t for t in transfer.TABLES if t != "admin_employee_invitations"))
        monkeypatch.setenv("ORB_TRANSFER_SOURCE_URL", value)
        monkeypatch.setenv("ORB_TRANSFER_TARGET_URL", value)
        monkeypatch.setenv("ORB_TRANSFER_TARGET_MARKER", uuid4().hex)
        folder = tmp_path / "backup"
        identity = f"{url.host}:{url.port or 5432}/{url.database}"
        transfer.backup(folder, source)
        transfer.inspect_backup(folder)
        transfer.prepare_target(identity)
        transfer.transfer(folder, identity, ensaio.LIMIT, restore=True)
        transfer.transfer(folder, identity, ensaio.LIMIT, restore=False)
        command.upgrade(config, ensaio.FINAL)
        with engine.begin() as db:
            assert db.scalar(text(f"SELECT count(*) FROM {target}.admin_users")) == 1
            assert db.scalar(text(f"SELECT version_num FROM {target}.alembic_version")) == ensaio.FINAL
    finally:
        with engine.begin() as db:
            db.execute(DropSchema(source, cascade=True))
            db.execute(DropSchema(target, cascade=True))
        engine.dispose()


def test_reader_preflight_never_pauses_writers(monkeypatch):
    state = ensaio.EXPECTED.copy()
    calls = []
    monkeypatch.setattr(ensaio, "role_states", lambda _: state.copy())

    def change(_, changes):
        calls.append(changes)
        state.update(changes)
    monkeypatch.setattr(ensaio, "change_logins", change)
    with pytest.raises(RuntimeError):
        with ensaio.enable_reader_only(object()):
            assert state == {**ensaio.EXPECTED, ensaio.READER: True}
            raise RuntimeError("fixture")
    assert calls == [{ensaio.READER: True}, {ensaio.READER: False}]
    assert state == ensaio.EXPECTED


def test_auth_rejection_offers_one_narrow_rotation(monkeypatch):
    calls = []

    def preflight(_, url):
        calls.append("preflight")
        if len(calls) == 1:
            raise ensaio.transfer.TransferError("Transferência interrompida: autenticação.")

    monkeypatch.setattr(ensaio, "reader_preflight", preflight)
    monkeypatch.setattr(ensaio, "reset_reader_password", lambda _, p, *, replace: calls.append(("reset", replace)))
    monkeypatch.setattr("builtins.input", lambda _: "REDEFINIR LEITORA")
    url = ensaio.verify_or_reset_reader(object(), "fixture", False, "fixture-ca")
    assert calls == ["preflight", ("reset", True), "preflight"]
    assert ensaio.READER in url


def test_non_auth_failure_never_rotates(monkeypatch):
    def preflight(*_):
        raise ensaio.transfer.TransferError("Transferência interrompida: SQL (SQLSTATE 42501).")
    monkeypatch.setattr(ensaio, "reader_preflight", preflight)
    monkeypatch.setattr(ensaio, "reset_reader_password", lambda *_: pytest.fail("unexpected reset"))
    with pytest.raises(ensaio.transfer.TransferError):
        ensaio.verify_or_reset_reader(object(), "fixture", False, "fixture-ca")
