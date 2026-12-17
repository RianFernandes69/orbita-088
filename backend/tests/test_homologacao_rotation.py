from unittest.mock import MagicMock, Mock
from uuid import uuid4

import pytest

from tools import homologacao_rotation as rotation


def test_owner_rotation_revokes_sessions_and_can_resume(monkeypatch):
    db = MagicMock()
    user = uuid4()
    db.execute.return_value.fetchone.return_value = (user, "hash-original")
    monkeypatch.setattr(rotation, "verifies", lambda stored, entered: stored == "hash-original" and entered == "senha-original")
    monkeypatch.setattr(rotation, "hash_password", Mock(return_value="hash-novo"))
    assert rotation.rotate_owner(db, "owner@example.test", "senha-original", "senha-nova-123") == (str(user), "owner@example.test")
    statements = db.execute.call_args_list
    assert "DELETE FROM mission_control.admin_sessions" in statements[2].args[0]
    assert "senha-nova-123" not in repr(statements)
    db.reset_mock()
    monkeypatch.setattr(rotation, "verifies", lambda stored, entered: entered == "senha-nova-123")
    rotation.rotate_owner(db, "owner@example.test", "senha-original", "senha-nova-123")
    db.execute.assert_called_once()


def test_runtime_retirement_stops_if_old_role_is_still_in_use():
    db = MagicMock()
    db.execute.return_value.fetchone.return_value = (True,)
    db.execute.return_value.fetchall.return_value = [(123, "start", "change", False)]
    with pytest.raises(rotation.RotationError, match="sessões abertas"):
        rotation.retire_runtime(db, "mission_control_runtime")
    assert not any("ALTER" in str(call.args[0]) for call in db.execute.call_args_list)


def test_database_owner_uses_scram_verifier_instead_of_plain_password():
    db = MagicMock()
    db.execute.return_value.fetchone.return_value = (True,)
    db.execute.return_value.fetchall.return_value = []
    db.pgconn.encrypt_password.return_value = b"fixture-verifier"
    password = "dummy-fixed-meets-minimum-length"
    rotation.rotate_database_owner(db, "mission_control_owner", password)
    db.pgconn.encrypt_password.assert_called_once_with(password.encode(), b"mission_control_owner", b"scram-sha-256")
    assert password not in repr(db.execute.call_args_list)
    assert "fixture-verifier" in repr(db.execute.call_args_list[-1])


@pytest.mark.parametrize("role", ["mission_control_owner", "mission_control_runtime"])
def test_drain_requires_authorization_and_checks_exact_session(monkeypatch, role):
    db = MagicMock()
    residual = [(468658, "backend-start", "state-change", True)]
    reconnected = [(468659, "new-start", "new-state", True)]
    snapshots = Mock(side_effect=[residual, residual, residual, reconnected, [], []])
    monkeypatch.setattr(rotation.time, "sleep", Mock())
    monkeypatch.setattr(rotation, "role_sessions", snapshots)
    db.execute.return_value.fetchone.return_value = (True,)
    denied, approved = Mock(return_value=False), Mock(return_value=True)
    with pytest.raises(rotation.RotationError, match="autorização"):
        rotation.drain_pooler_residuals(db, role, denied)
    db.execute.assert_not_called()
    assert rotation.drain_pooler_residuals(db, role, approved) == 1
    approved.assert_called_once_with(role, (468658,))
    statements = [call.args for call in db.execute.call_args_list if "pg_terminate_backend" in call.args[0]]
    (statement, params), = statements
    assert params == (role, 468658, "backend-start", "state-change")
    for guard in ("usename = %s", "backend_start = %s", "state_change = %s", "state = 'idle'",
                  "xact_start IS NULL", "datname = current_database()", "application_name = 'Supavisor'"):
        assert guard in statement


@pytest.mark.parametrize("after", [[(1, "start", "changed", False)], [(2, "start", "state", True)]])
def test_never_signals_session_if_inventory_changes_after_confirmation(monkeypatch, after):
    db = MagicMock()
    views = Mock(side_effect=[[(1, "start", "state", True)], after])
    monkeypatch.setattr(rotation, "role_sessions", views)
    with pytest.raises(rotation.RotationError, match="mudaram"):
        rotation.drain_pooler_residuals(db, "mission_control_owner", Mock(return_value=True))
    db.execute.assert_not_called()


def test_active_or_unknown_session_blocks_all_termination(monkeypatch):
    db = MagicMock()
    monkeypatch.setattr(rotation, "role_sessions", Mock(return_value=[
        (1, "start", "state", True), (2, "start", "state", False),
    ]))
    authorize = Mock(return_value=True)
    with pytest.raises(rotation.RotationError, match="Nenhuma sessão foi encerrada"):
        rotation.drain_pooler_residuals(db, "mission_control_runtime", authorize)
    authorize.assert_not_called()
    db.execute.assert_not_called()


def test_owner_rechecks_zero_sessions_immediately_before_alter(monkeypatch):
    db = MagicMock()
    db.execute.return_value.fetchone.return_value = (True,)
    monkeypatch.setattr(rotation, "role_sessions", Mock(return_value=[(3, "start", "state", False)]))
    with pytest.raises(rotation.RotationError, match="ainda tem sessões"):
        rotation.rotate_database_owner(db, "mission_control_owner", "dummy-fixed-meets-minimum-length")
    db.pgconn.encrypt_password.assert_not_called()
    assert not any("ALTER" in str(call.args[0]) for call in db.execute.call_args_list)


@pytest.mark.postgres
def test_drain_only_confirmed_idle_pooler_backend_in_postgres():
    import os
    import time

    import psycopg
    from psycopg import sql
    from sqlalchemy.engine import make_url

    value = os.getenv("MISSION_CONTROL_TEST_DATABASE_URL")
    if not value:
        pytest.skip("Banco PostgreSQL de teste ausente")
    url = make_url(value)
    assert url.host == "127.0.0.1" and not url.query, "Use PostgreSQL descartável local."
    url = url.set(drivername="postgresql")
    role = "mission_control_owner"
    password = uuid4().hex
    with psycopg.connect(url.render_as_string(hide_password=False), autocommit=True) as admin:
        admin.execute(sql.SQL("CREATE ROLE {} LOGIN PASSWORD {}").format(sql.Identifier(role), sql.Literal(password)))
        idle = busy = None
        try:
            dsn = url.set(username=role, password=password).render_as_string(hide_password=False)
            idle = psycopg.connect(dsn, application_name="Supavisor", autocommit=True)
            busy = psycopg.connect(dsn, application_name="Supavisor")
            busy.execute("SELECT 1").fetchone()
            authorize = Mock(return_value=True)
            with pytest.raises(rotation.RotationError, match="em transação"):
                rotation.drain_pooler_residuals(admin, role, authorize)
            authorize.assert_not_called()
            assert idle.execute("SELECT 1").fetchone() == (1,)
            busy.close()
            for _ in range(20):
                if all(row[0] == idle.info.backend_pid for row in rotation.role_sessions(admin, role)):
                    break
                time.sleep(0.05)
            assert rotation.drain_pooler_residuals(admin, role, authorize) == 1
            authorize.assert_called_once_with(role, (idle.info.backend_pid,))
            assert admin.execute("SELECT 1").fetchone() == (1,)
        finally:
            if busy is not None:
                busy.close()
            if idle is not None:
                idle.close()
            admin.execute(sql.SQL("DROP ROLE {}").format(sql.Identifier(role)))


def test_wait_times_out_without_signalling_new_sessions(monkeypatch):
    db = MagicMock()
    monkeypatch.setattr(rotation, "role_sessions", Mock(return_value=[(1, "start", "state", True)]))
    clock = [0]

    def sleep(seconds):
        clock[0] += seconds

    monkeypatch.setattr(rotation.time, "monotonic", lambda: clock[0])
    monkeypatch.setattr(rotation.time, "sleep", sleep)
    with pytest.raises(rotation.RotationError, match="não estabilizou"):
        rotation.wait_for_no_sessions(db, "mission_control_runtime", timeout=2)
    assert clock[0] == 2
    db.execute.assert_not_called()


def test_active_reconnection_stops_waiting(monkeypatch):
    db = MagicMock()
    monkeypatch.setattr(rotation, "role_sessions", Mock(side_effect=[[], [(1, "start", "state", False)]]))
    monkeypatch.setattr(rotation.time, "sleep", Mock())
    with pytest.raises(rotation.RotationError, match="sessão ativa"):
        rotation.wait_for_no_sessions(db, "mission_control_owner")
    db.execute.assert_not_called()


def test_runtime_successor_reuses_only_owned_role_and_does_not_rotate_on_resume():
    db = MagicMock()
    db.execute.return_value.fetchone.return_value = ("our-marker",)
    rotation.provision_runtime_successor(db, "mission_control_runtime_test", "fixture", "our-marker")
    db.pgconn.encrypt_password.assert_not_called()
    with pytest.raises(rotation.RotationError, match="outro ensaio"):
        rotation.provision_runtime_successor(db, "mission_control_runtime_test", "fixture", "other-marker")
    db.pgconn.encrypt_password.assert_not_called()


def test_idle_successor_is_not_enough_to_prove_preview_login():
    from threading import Event

    lock = MagicMock()
    released = Event()

    class RowLock:
        def __enter__(self):
            return self

        def __exit__(self, *exc):
            released.set()

    lock.transaction.return_value = RowLock()
    lock.execute.return_value.fetchone.return_value = (123,)
    accounts = Mock()
    accounts.existing.return_value = (uuid4(), "qa@orbita.invalid", "QA", "OWNER", False, True)
    db = MagicMock()
    db.execute.return_value.fetchone.return_value = (False,)

    def probe(email):
        assert email == "qa@orbita.invalid"
        assert released.wait(10)

    # Force a short observation window while keeping the simulated request alive.
    with pytest.MonkeyPatch.context() as patch:
        clock = iter([0, 0, 6])
        patch.setattr(rotation.time, "monotonic", lambda: next(clock))
        patch.setattr(rotation.time, "sleep", Mock())
        with pytest.raises(rotation.RotationError, match="não foi observado"):
            rotation.prove_runtime_login(db, lock, accounts, "mission_control_runtime_test", probe)
    statement, parameters = db.execute.call_args.args
    assert "pg_blocking_pids" in statement
    assert parameters == ("mission_control_runtime_test", 123)


def test_blocks_third_runtime_before_password_generation():
    db = MagicMock()
    db.execute.return_value.fetchone.side_effect = [None, (1,)]
    with pytest.raises(rotation.RotationError, match="Já existe sucessora"):
        rotation.provision_runtime_successor(db, "mission_control_runtime_new", "fixture", "new")
    db.pgconn.encrypt_password.assert_not_called()
    assert db.execute.call_count == 3
