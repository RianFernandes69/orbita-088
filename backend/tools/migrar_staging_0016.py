"""Reuse a verified local 0013 backup, then upgrade only the pinned staging."""
import json
import os
from pathlib import Path
import sys
from datetime import UTC, datetime

from alembic import command
from alembic.config import Config
import psycopg
from psycopg import sql
from sqlalchemy import create_engine
from sqlalchemy.pool import NullPool

from tools import ensaiar_0013_local as ensayo
from tools import transfer_database as transfer


def approved_manifest(directory):
    report = json.loads((directory / 'resultado.json').read_text(encoding='utf-8'))
    ensayo.require(report.get('revision_backup') == ensayo.BASE and
                    report.get('revision_restore_migrated') == ensayo.FINAL and
                    all(report.get(k) is True for k in ('backup_verified', 'restore_verified',
                        'alembic_check', 'roles_restored')), 'Ensaio aprovado não encontrado.')
    backup = directory / 'backup-0013'
    transfer.REVISION = ensayo.BASE
    transfer.TABLES = tuple(t for t in transfer.TABLES if t != 'admin_employee_invitations')
    transfer.inspect_backup(backup)
    return transfer.manifest_from(backup)


def owner_memberships(db, admin):
    return db.execute(
        "SELECT grantor::regrole::text, admin_option, inherit_option, set_option "
        "FROM pg_auth_members WHERE roleid = %s::regrole AND member = %s::regrole ORDER BY grantor",
        (ensayo.OWNER, admin),
    ).fetchall()


def enter_owner(db, admin):
    # Supabase grants ADMIN and INHERIT but intentionally disables SET.
    # Modify only the existing self-granted SET bit in this uncommitted transaction.
    original = owner_memberships(db, admin)
    if not db.execute("SELECT pg_has_role(%s, %s, 'SET')", (admin, ensayo.OWNER)).fetchone()[0]:
        own = [row for row in original if row[0] == admin]
        ensayo.require(own == [(admin, False, True, False)] and any(row[1] for row in original),
                       'Membership de OWNER não corresponde ao estado esperado.')
        db.execute(sql.SQL('GRANT {} TO {} WITH SET TRUE GRANTED BY {}').format(
            sql.Identifier(ensayo.OWNER), sql.Identifier(admin), sql.Identifier(admin)))
        expected = [(g, a, i, True if g == admin else v) for g, a, i, v in original]
        ensayo.require(owner_memberships(db, admin) == expected, 'Membership temporária divergente.')
        ensayo.require(db.execute("SELECT pg_has_role(%s, %s, 'SET')", (admin, ensayo.OWNER)).fetchone()[0],
                       'SET ROLE temporário não confirmado.')
        changed = True
    else:
        changed = False
    db.execute(sql.SQL('SET LOCAL ROLE {}').format(sql.Identifier(ensayo.OWNER)))
    return original, changed


def leave_owner(db, admin, state):
    original, changed = state
    db.execute('RESET ROLE')
    if changed:
        db.execute(sql.SQL('GRANT {} TO {} WITH SET FALSE GRANTED BY {}').format(
            sql.Identifier(ensayo.OWNER), sql.Identifier(admin), sql.Identifier(admin)))
    ensayo.require(owner_memberships(db, admin) == original, 'Membership original não restaurada.')
    if changed:
        ensayo.require(not db.execute("SELECT pg_has_role(%s, %s, 'SET')", (admin, ensayo.OWNER)).fetchone()[0],
                       'SET ROLE temporário ainda habilitado.')


def upgrade_transaction(connection, manifest):
    db = connection.connection.driver_connection
    ensayo.require(db.execute('SELECT current_user, current_database()').fetchone() == ('postgres', 'postgres'),
                    'Identidade administrativa divergente.')
    db.execute("SET LOCAL lock_timeout = '5s'")
    db.execute("SET LOCAL statement_timeout = '120s'")
    print('ETAPA: conferindo autorização de OWNER na transação.', flush=True)
    membership = enter_owner(db, 'postgres')
    print('ETAPA: comparando backup e banco sob bloqueio.', flush=True)
    db.execute(sql.SQL('SET LOCAL search_path TO {}, pg_temp').format(sql.Identifier(ensayo.SCHEMA)))
    connection.dialect.default_schema_name = ensayo.SCHEMA
    # Lock all restored tables, including migration state, before comparing data.
    names = [transfer.table_name(ensayo.SCHEMA, t) for t in sorted((*transfer.TABLES, 'alembic_version'))]
    db.execute(sql.SQL('LOCK TABLE {} IN ACCESS EXCLUSIVE MODE').format(sql.SQL(', ').join(names)))
    transfer.configure(db)
    transfer.assert_revision(db, ensayo.SCHEMA)
    ensayo.require(transfer.schema_contract(db, ensayo.SCHEMA) == manifest['schema_sha256'],
                    'Estrutura do staging mudou desde o backup.')
    transfer.verify(db, manifest, ensayo.LIMIT)
    print('BACKUP_ATUAL=SIM. Aplicando Alembic na mesma transação.', flush=True)
    config = Config(str(ensayo.BACKEND / 'alembic.ini'))
    config.attributes['connection'] = connection
    command.upgrade(config, ensayo.FINAL)
    table = transfer.table_name(ensayo.SCHEMA, 'admin_employee_invitations')
    # This historical procedure validates 0016 even when the application has newer models.
    db.execute(sql.SQL(
        'SELECT token_digest, email, issuer_id, expires_at, accepted_at, revoked_at FROM {} LIMIT 0'
    ).format(table))
    blocked = sql.SQL(', ').join([sql.SQL('PUBLIC'), *map(sql.Identifier,
        ['anon', 'authenticated', 'service_role', ensayo.OLD_RUNTIME, ensayo.RUNTIME, ensayo.READER])])
    db.execute(sql.SQL('REVOKE ALL ON {} FROM {}').format(table, blocked))
    db.execute(sql.SQL('GRANT SELECT, INSERT, UPDATE ON {} TO {}').format(table, sql.Identifier(ensayo.RUNTIME)))
    db.execute(sql.SQL('GRANT SELECT ON {} TO {}').format(table, sql.Identifier(ensayo.READER)))
    # Preserve private schema boundaries and verify effective privileges, including inherited grants.
    for role, expected in [(ensayo.RUNTIME, {'SELECT', 'INSERT', 'UPDATE'}), (ensayo.READER, {'SELECT'}),
                           (ensayo.OLD_RUNTIME, set()), ('anon', set()), ('authenticated', set()), ('service_role', set())]:
        actual = {p for p in ('SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER')
                  if db.execute('SELECT has_table_privilege(%s,%s,%s)',
                                (role, 'mission_control.admin_employee_invitations', p)).fetchone()[0]}
        ensayo.require(actual == expected, 'Privilégio efetivo divergente na tabela de convites.')
    ensayo.require(db.execute('SELECT version_num FROM mission_control.alembic_version').fetchone() == (ensayo.FINAL,),
                    'Revisão final divergente.')
    ensayo.require(db.execute("SELECT pg_get_userbyid(relowner) FROM pg_class WHERE oid = 'mission_control.admin_employee_invitations'::regclass").fetchone() == (ensayo.OWNER,),
                    'Proprietário da tabela de convites divergente.')
    leave_owner(db, 'postgres', membership)
    print('MEMBERSHIP_RESTAURADA=SIM', flush=True)


def run(directory, ca):
    ensayo.require(os.name == 'nt' and sys.stdin.isatty(), 'Execute pelo wrapper Windows.')
    ensayo.require(not any(k.upper().startswith('PG') or k.startswith(('ORB_TRANSFER_', 'MISSION_CONTROL_'))
                           for k in os.environ), 'Use terminal sem variáveis herdadas.')
    manifest = approved_manifest(directory)
    password = ensayo.secret_prompt('Senha do banco staging (role postgres; entrada oculta): ')
    ensayo.require(bool(password), 'Senha não informada.')
    url = ensayo.remote_url('postgres', password, ca)
    with ensayo.connect(url) as admin:
        ensayo.require(admin.pgconn.ssl_in_use and admin.execute('SELECT current_user, current_database()').fetchone() == ('postgres', 'postgres'), 'Identidade/TLS divergente.')
        ensayo.require(admin.execute('SELECT version_num FROM mission_control.alembic_version').fetchone() == (ensayo.BASE,), 'Staging não está em 0013.')
        ensayo.require(ensayo.role_states(admin) == ensayo.EXPECTED and ensayo.writer_sessions(admin) == 0,
                        'Roles ou sessões divergentes.')
        original_memberships = owner_memberships(admin, 'postgres')
        original_set = admin.execute("SELECT pg_has_role('postgres', %s, 'SET')", (ensayo.OWNER,)).fetchone()[0]
        print('Confirme que processos administrativos externos continuam suspensos e staging não atende clientes reais.')
        ensayo.require(input('Digite MIGRAR STAGING para autorizar: ').strip() == 'MIGRAR STAGING', 'Cancelado.')
        with ensayo.pause_writers(admin, enable_reader=False):
            engine = create_engine(url, poolclass=NullPool, hide_parameters=True,
                                   connect_args={'connect_timeout': 15, 'gssencmode': 'disable', 'prepare_threshold': None})
            try:
                with engine.begin() as connection:
                    ensayo.require(connection.connection.driver_connection.pgconn.ssl_in_use, 'TLS não negociado.')
                    upgrade_transaction(connection, manifest)
                    ensayo.require(ensayo.writer_sessions(admin) == 0, 'Sessões operacionais reapareceram.')
            finally:
                engine.dispose()
        ensayo.require(admin.execute('SELECT version_num FROM mission_control.alembic_version').fetchone() == (ensayo.FINAL,), 'Revisão final não confirmada.')
        ensayo.require(owner_memberships(admin, 'postgres') == original_memberships and
                       admin.execute("SELECT pg_has_role('postgres', %s, 'SET')", (ensayo.OWNER,)).fetchone()[0] == original_set,
                       'Membership pós-transação divergente.')
        print('MEMBERSHIP_POS_COMMIT=OK', flush=True)
    with (directory / 'migracao-0016.json').open('x', encoding='utf-8') as stream:
        json.dump({'revision': ensayo.FINAL, 'backup_atual': True, 'roles_restored': True,
                   'utc': datetime.now(UTC).isoformat()}, stream)
    print('STAGING_0016=APROVADO. Produção intacta.', flush=True)


if __name__ == '__main__':
    try:
        ensayo.require(len(sys.argv) == 3, 'Use o wrapper PowerShell.')
        run(Path(sys.argv[1]), Path(sys.argv[2]))
    except (ensayo.Stop, transfer.TransferError) as exc:
        print('Migração interrompida: ' + str(exc), file=sys.stderr)
        sys.exit(1)
    except psycopg.Error as exc:
        print('Migração interrompida: ' + str(transfer.database_error(exc)), file=sys.stderr)
        sys.exit(1)
    except (Exception, SystemExit) as exc:
        print('Migração interrompida: ' + type(exc).__name__ + '. Confira revisão e roles antes de repetir.', file=sys.stderr)
        sys.exit(1)
