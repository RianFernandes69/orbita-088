import os
from uuid import uuid4

import psycopg
import pytest
from sqlalchemy import create_engine
from sqlalchemy.engine import make_url
from sqlalchemy.schema import CreateSchema, DropSchema

from app.core.access import verifies
from app.db.base import Base
from tools.homologacao_qa_accounts import QAAccountError, QAAccounts


@pytest.fixture
def qa_database():
    value = os.getenv("MISSION_CONTROL_TEST_DATABASE_URL")
    if not value:
        pytest.skip("Banco PostgreSQL de teste ausente")
    url = make_url(value)
    assert url.host == "127.0.0.1" and not url.query, "Use PostgreSQL descartável local."
    engine = create_engine(url, hide_parameters=True)
    with engine.begin() as conn:
        conn.execute(CreateSchema("mission_control"))
        conn.exec_driver_sql("SET LOCAL search_path TO mission_control")
        Base.metadata.create_all(conn)
    try:
        with psycopg.connect(url.set(drivername="postgresql").render_as_string(hide_password=False), autocommit=True) as db:
            yield db
    finally:
        with engine.begin() as conn:
            conn.execute(DropSchema("mission_control", cascade=True))
        engine.dispose()


@pytest.mark.postgres
def test_qa_accounts_reuse_identity_rotate_hash_and_revoke_only_their_sessions(qa_database):
    db = qa_database
    accounts = QAAccounts(db, str(uuid4()))
    unrelated = uuid4()
    db.execute(
        """INSERT INTO mission_control.admin_users (id, name, email, password_hash, role, active)
           VALUES (%s, 'Outro', 'owner@example.test', 'fixture', 'OWNER', true)""",
        (unrelated,),
    )

    def add_session(user_id):
        db.execute(
            """INSERT INTO mission_control.admin_sessions (digest, user_id, expires_at, deadline)
               VALUES (%s, %s, now(), now())""",
            (uuid4().hex, user_id),
        )

    add_session(unrelated)
    creds = {}
    with accounts.exclusive():
        accounts.provision(creds)
        previous_password = creds["owner"][1]
        for role in ("OWNER", "EMPLOYEE"):
            user_id, email, _ = accounts.identity(role)
            row = db.execute(
                "SELECT email, role, password_hash, active FROM mission_control.admin_users WHERE id = %s",
                (user_id,),
            ).fetchone()
            assert row[:2] == (email, role) and row[3] is True
            assert verifies(row[2], creds[role.lower()][1])
            add_session(user_id)
        accounts.provision(creds)
        assert previous_password != creds["owner"][1]
        assert db.execute("SELECT count(*) FROM mission_control.admin_sessions").fetchone() == (1,)
        add_session(accounts.identity("OWNER")[0])
        assert accounts.retire() == {"contas_inativas": 2, "sessoes_revogadas_no_banco": 1}
        assert accounts.retire() == {"contas_inativas": 2, "sessoes_revogadas_no_banco": 0}
    assert db.execute("SELECT id FROM mission_control.admin_users WHERE active").fetchall() == [(unrelated,)]
    assert db.execute("SELECT user_id FROM mission_control.admin_sessions").fetchall() == [(unrelated,)]


@pytest.mark.postgres
def test_never_adopts_or_disables_unowned_account(qa_database):
    db = qa_database
    accounts = QAAccounts(db, str(uuid4()))
    user_id, email, name = accounts.identity("EMPLOYEE")
    db.execute(
        """INSERT INTO mission_control.admin_users (id, name, email, password_hash, role, active)
           VALUES (%s, %s, %s, 'fixture', 'EMPLOYEE', true)""",
        (user_id, name, email),
    )
    with accounts.exclusive():
        with pytest.raises(QAAccountError, match="sem prova"):
            accounts.provision({})
        with pytest.raises(QAAccountError, match="sem prova"):
            accounts.retire()
    assert db.execute("SELECT id, active FROM mission_control.admin_users").fetchall() == [(user_id, True)]


@pytest.mark.postgres
def test_runtime_identity_matches_blocking_backend_without_custom_application_name(qa_database):
    from tools.homologacao_rotation import prove_runtime_login

    db = qa_database
    accounts = QAAccounts(db, str(uuid4()))
    accounts.provision({})
    accounts.retire()
    url = make_url(os.environ["MISSION_CONTROL_TEST_DATABASE_URL"]).set(drivername="postgresql")

    def probe(email):
        with psycopg.connect(url.render_as_string(hide_password=False), application_name="Supavisor") as connection:
            row = connection.execute(
                "SELECT active FROM mission_control.admin_users WHERE email=%s FOR UPDATE", (email,),
            ).fetchone()
            assert row == (False,)

    prove_runtime_login(db, db, accounts, url.username, probe)
    assert db.execute("SELECT count(*) FROM mission_control.admin_users WHERE active").fetchone() == (0,)
