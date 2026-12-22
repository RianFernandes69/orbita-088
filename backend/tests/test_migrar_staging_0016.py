import os

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url

from tools import ensaiar_0013_local as ensayo
from tools import migrar_staging_0016 as migration
from tools import transfer_database as transfer


@pytest.mark.postgres
def test_migration_checks_backup_and_grants_atomically(tmp_path, monkeypatch):
    value = os.getenv('MISSION_CONTROL_TEST_DATABASE_URL')
    if not value:
        pytest.skip('PostgreSQL descartável ausente')
    assert make_url(value).host == '127.0.0.1'
    engine = create_engine(value, hide_parameters=True)
    roles = [ensayo.OWNER, ensayo.RUNTIME, ensayo.OLD_RUNTIME, ensayo.READER, 'anon', 'authenticated', 'service_role']
    with engine.begin() as connection:
        for role in roles:
            connection.exec_driver_sql(f'CREATE ROLE {role} NOLOGIN')
        connection.exec_driver_sql(f'CREATE SCHEMA mission_control AUTHORIZATION {ensayo.OWNER}')
        connection.exec_driver_sql(f'SET LOCAL ROLE {ensayo.OWNER}')
        connection.exec_driver_sql('SET LOCAL search_path TO mission_control, pg_temp')
        connection.dialect.default_schema_name = 'mission_control'
        config = Config('alembic.ini')
        config.attributes['connection'] = connection
        command.upgrade(config, ensayo.BASE)
    try:
        monkeypatch.setattr(transfer, 'REVISION', ensayo.BASE)
        monkeypatch.setattr(transfer, 'TABLES', tuple(t for t in transfer.TABLES if t != 'admin_employee_invitations'))
        monkeypatch.setenv('ORB_TRANSFER_SOURCE_URL', value)
        folder = tmp_path / 'backup'
        transfer.backup(folder, 'mission_control')
        manifest = transfer.manifest_from(folder)
        stale = {**manifest, 'schema_sha256': 'invalid'}
        with pytest.raises(ensayo.Stop):
            with engine.begin() as connection:
                migration.upgrade_transaction(connection, stale)
        with engine.begin() as connection:
            assert connection.scalar(text('select version_num from mission_control.alembic_version')) == ensayo.BASE
        changed = {**manifest, 'tables': {**manifest['tables'], 'admin_users': {
            **manifest['tables']['admin_users'], 'sha256': 'changed'}}}
        with pytest.raises(transfer.TransferError):
            with engine.begin() as connection:
                migration.upgrade_transaction(connection, changed)
        with pytest.raises(RuntimeError, match='rollback fixture'):
            with engine.begin() as connection:
                migration.upgrade_transaction(connection, manifest)
                raise RuntimeError('rollback fixture')
        with engine.begin() as connection:
            assert connection.scalar(text('select version_num from mission_control.alembic_version')) == ensayo.BASE
            migration.upgrade_transaction(connection, manifest)
        with engine.begin() as connection:
            assert connection.scalar(text('select version_num from mission_control.alembic_version')) == ensayo.FINAL
            assert connection.scalar(text("select has_table_privilege('mission_control_runtime_1c21002ca25e','mission_control.admin_employee_invitations','UPDATE')"))
    finally:
        with engine.begin() as connection:
            connection.exec_driver_sql('DROP SCHEMA mission_control CASCADE')
            for role in reversed(roles):
                connection.exec_driver_sql(f'DROP ROLE {role}')
        engine.dispose()


@pytest.mark.postgres
def test_owner_set_option_restored_for_non_superuser():
    value = os.getenv('MISSION_CONTROL_TEST_DATABASE_URL')
    if not value:
        pytest.skip('PostgreSQL descartável ausente')
    assert make_url(value).host == '127.0.0.1'
    engine = create_engine(value, hide_parameters=True)
    with engine.begin() as connection:
        connection.exec_driver_sql('CREATE ROLE mission_control_owner NOLOGIN')
        connection.exec_driver_sql('CREATE ROLE fixture_migration_admin LOGIN CREATEROLE')
        connection.exec_driver_sql('GRANT mission_control_owner TO fixture_migration_admin WITH ADMIN TRUE, INHERIT FALSE, SET FALSE')
        connection.exec_driver_sql('SET SESSION AUTHORIZATION fixture_migration_admin')
        connection.exec_driver_sql('GRANT mission_control_owner TO fixture_migration_admin WITH ADMIN FALSE, INHERIT TRUE, SET FALSE GRANTED BY fixture_migration_admin')
        connection.exec_driver_sql('RESET SESSION AUTHORIZATION')
    try:
        with engine.begin() as connection:
            db = connection.connection.driver_connection
            db.execute('SET SESSION AUTHORIZATION fixture_migration_admin')
            before = migration.owner_memberships(db, 'fixture_migration_admin')
            assert not db.execute("SELECT pg_has_role('fixture_migration_admin', 'mission_control_owner', 'SET')").fetchone()[0]
            state = migration.enter_owner(db, 'fixture_migration_admin')
            assert db.execute('SELECT current_user').fetchone()[0] == 'mission_control_owner'
            migration.leave_owner(db, 'fixture_migration_admin', state)
            assert migration.owner_memberships(db, 'fixture_migration_admin') == before
            db.execute('RESET SESSION AUTHORIZATION')
        with pytest.raises(RuntimeError, match='rollback fixture'):
            with engine.begin() as connection:
                db = connection.connection.driver_connection
                db.execute('SET SESSION AUTHORIZATION fixture_migration_admin')
                migration.enter_owner(db, 'fixture_migration_admin')
                raise RuntimeError('rollback fixture')
        with engine.begin() as connection:
            assert not connection.scalar(text("SELECT pg_has_role('fixture_migration_admin', 'mission_control_owner', 'SET')"))
    finally:
        engine.dispose()
        cleanup = create_engine(value)
        with cleanup.begin() as connection:
            connection.exec_driver_sql('DROP ROLE fixture_migration_admin')
            connection.exec_driver_sql('DROP ROLE mission_control_owner')
        cleanup.dispose()
