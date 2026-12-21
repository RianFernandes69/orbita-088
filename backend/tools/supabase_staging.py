"""Provisionamento e diagnóstico do banco isolado do Mission Control."""

import argparse
import getpass
import json
import os
import re
from statistics import median
from time import perf_counter
import warnings

from alembic import command
from alembic.config import Config
import certifi
import psycopg
from psycopg import sql
from sqlalchemy.engine import make_url

SCHEMA = "mission_control"
OWNER = "mission_control_owner"
RUNTIME = "mission_control_runtime"
REVISION = "0016_employee_invitations"
EXTERNAL = ("anon", "authenticated", "service_role")
READ = (
    "admin_users", "admin_sessions", "admin_audit", "admin_login_limits", "admin_employee_invitations", "catalog_categories",
    "catalog_products", "catalog_images", "catalog_offers", "catalog_offer_targets",
    "catalog_menu_releases", "admin_orders", "admin_order_events", "order_review_invitations",
    "order_reviews", "establishment_settings",
)
GRANTS = {
    "SELECT": READ,
    "INSERT": tuple(table for table in READ if table != "establishment_settings"),
    "UPDATE": (
        "admin_users", "admin_login_limits", "admin_employee_invitations", "catalog_categories", "catalog_products", "catalog_offers",
        "catalog_menu_releases", "admin_orders", "order_review_invitations", "order_reviews",
        "establishment_settings",
    ),
    "DELETE": (
        "admin_sessions", "admin_login_limits", "catalog_images", "catalog_offer_targets",
        "order_review_invitations",
    ),
}
SEQUENCE = "admin_orders_number_seq"
SEQUENCES = (SEQUENCE, "establishment_settings_id_seq")
ROLE_POLICY = "LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS"
TABLE_PRIVILEGES = ("SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE", "REFERENCES", "TRIGGER")


class StageError(Exception):
    pass


def hidden(prompt):
    with warnings.catch_warnings():
        warnings.simplefilter("error", getpass.GetPassWarning)
        return getpass.getpass(prompt)


def checked_url(raw, project, role):
    url = make_url(raw)
    query = dict(url.query)
    if (
        url.drivername != "postgresql+psycopg"
        or not url.password
        or not set(query) <= {"sslmode", "sslrootcert"}
        or any(not isinstance(value, str) for value in query.values())
    ):
        raise StageError("URL inválida ou contém opções fora da lista permitida.")
    if project == "local":
        if url.host != "127.0.0.1" or not re.fullmatch(r"orbita_staging_\w+", url.database or ""):
            raise StageError("O ensaio local exige loopback e banco orbita_staging_*.")
        expected = role
    else:
        if not re.fullmatch(r"[a-z]{20}", project):
            raise StageError("Informe a referência do projeto de homologação, com 20 letras.")
        if url.host == f"db.{project}.supabase.co":
            expected = role
        elif re.fullmatch(r"aws-[0-9]+-sa-east-1\.pooler\.supabase\.com", url.host or ""):
            expected = f"{role}.{project}"
        else:
            raise StageError("O host precisa pertencer ao projeto ou ao pooler de São Paulo.")
        if url.port != 5432 or url.database != "postgres" or query.get("sslmode") != "verify-full":
            raise StageError("Use postgres, porta 5432 e TLS verify-full.")
        query["sslrootcert"] = query.get("sslrootcert") or certifi.where()
        query["gssencmode"] = "disable"
    if url.username != expected:
        raise StageError("A role na URL não corresponde à etapa e ao destino.")
    return dict(
        host=url.host, port=url.port or 5432, dbname=url.database, user=url.username,
        password=url.password, connect_timeout=5, **query
    )


def open_connection(params, role):
    connection = psycopg.connect(**params, autocommit=True)
    try:
        if params.get("sslmode") == "verify-full" and not connection.pgconn.ssl_in_use:
            raise StageError("A conexão do cliente não negociou TLS.")
        if connection.execute("SELECT current_user, current_database()").fetchone() != (role, params["dbname"]):
            raise StageError("A sessão retornou uma identidade ou banco diferente do esperado.")
        connection.execute("SET statement_timeout = '10s'")
        connection.execute("SET lock_timeout = '3s'")
        return connection
    except BaseException:
        connection.close()
        raise


def roles(db):
    found = {}
    for name in (OWNER, RUNTIME):
        row = db.execute(
            """SELECT rolcanlogin, rolsuper, rolcreatedb, rolcreaterole, rolreplication, rolbypassrls
            FROM pg_roles WHERE rolname = %s""", (name,),
        ).fetchone()
        if row and row != (True, False, False, False, False, False):
            raise StageError("Uma role da aplicação já existe com atributos diferentes dos permitidos.")
        found[name] = row is not None
    return found


def provision(db):
    with db.transaction():
        db.execute("SELECT pg_advisory_xact_lock(988, 2)")
        existing = roles(db)
        for role, exists in existing.items():
            if exists:
                continue
            password = hidden(f"Nova senha de {role}: ")
            if len(password) < 24 or password != hidden("Repita a senha: "):
                raise StageError("Use senha exclusiva de pelo menos 24 caracteres e confirme-a.")
            verifier = db.pgconn.encrypt_password(password.encode(), role.encode(), b"scram-sha-256")
            db.execute(
                sql.SQL("CREATE ROLE {} " + ROLE_POLICY + " PASSWORD {}").format(
                    sql.Identifier(role), sql.Literal(verifier.decode())
                )
            )
        namespace_owner = db.execute(
            "SELECT pg_get_userbyid(nspowner) FROM pg_namespace WHERE nspname = %s", (SCHEMA,),
        ).fetchone()
        if namespace_owner is None:
            can_set = db.execute("SELECT pg_has_role(current_user, %s, 'SET')", (OWNER,)).fetchone()[0]
            admin = sql.Identifier("postgres")
            owner = sql.Identifier(OWNER)
            if not can_set:
                db.execute(sql.SQL("GRANT {} TO {} WITH SET TRUE").format(owner, admin))
            db.execute(sql.SQL("CREATE SCHEMA {} AUTHORIZATION {}").format(sql.Identifier(SCHEMA), owner))
            if not can_set:
                db.execute(sql.SQL("REVOKE SET OPTION FOR {} FROM {}").format(owner, admin))
        elif namespace_owner != (OWNER,):
            raise StageError("O schema já existe com outro proprietário.")
        database = db.execute("SELECT current_database()").fetchone()[0]
        for role in (OWNER, RUNTIME):
            if not db.execute(
                "SELECT has_database_privilege(%s, current_database(), 'CONNECT')", (role,)
            ).fetchone()[0]:
                db.execute(sql.SQL("GRANT CONNECT ON DATABASE {} TO {}").format(
                    sql.Identifier(database), sql.Identifier(role),
                ))
        check_roles(db)


def check_roles(db):
    if not all(roles(db).values()):
        raise StageError("Roles da aplicação ausentes.")
    memberships = db.execute(
        """SELECT 1 FROM pg_auth_members m JOIN pg_roles r ON r.oid = m.member
        WHERE r.rolname IN (%s, %s)""", (OWNER, RUNTIME),
    ).fetchone()
    if memberships:
        raise StageError("Owner e runtime não devem pertencer a outras roles.")


def principals(db):
    external = [
        role for role in EXTERNAL
        if db.execute("SELECT 1 FROM pg_roles WHERE rolname = %s", (role,)).fetchone()
    ]
    return external, sql.SQL(", ").join([sql.SQL("PUBLIC"), *map(sql.Identifier, (*external, RUNTIME))])


def qualified(name):
    return sql.Identifier(SCHEMA, name)


def check_inventory(db):
    rows = db.execute(
        """SELECT c.relname, c.relkind, pg_get_userbyid(c.relowner)
        FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = %s AND c.relkind NOT IN ('i', 'I')""", (SCHEMA,),
    ).fetchall()
    expected = {(table, "r", OWNER) for table in (*READ, "alembic_version")} | {(name, "S", OWNER) for name in SEQUENCES}
    if set(rows) != expected:
        raise StageError("O inventário ou a propriedade dos objetos diverge do baseline 0012.")
    if db.execute(sql.SQL("SELECT version_num FROM {}").format(qualified("alembic_version"))).fetchall() != [(REVISION,)]:
        raise StageError("A revisão do banco difere de 0016_employee_invitations.")
    if db.execute(
        "SELECT 1 FROM pg_publication WHERE puballtables UNION ALL "
        "SELECT 1 FROM pg_publication_tables WHERE schemaname = %s", (SCHEMA,),
    ).fetchone():
        raise StageError("O schema está ou pode ser exposto por publicação lógica.")
    if db.execute(
        """SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = %s AND (p.prosecdef OR pg_get_userbyid(p.proowner) <> %s)""", (SCHEMA, OWNER),
    ).fetchone():
        raise StageError("Encontrada função com proprietário inesperado ou SECURITY DEFINER.")



def grant_runtime_access(db, role):
    namespace = sql.Identifier(SCHEMA)
    runtime = sql.Identifier(role)
    db.execute(sql.SQL("GRANT USAGE ON SCHEMA {} TO {}").format(namespace, runtime))
    for privilege, tables in GRANTS.items():
        db.execute(sql.SQL(f"GRANT {privilege} ON {{}} TO {{}}").format(
            sql.SQL(", ").join(map(qualified, tables)), runtime
        ))
    db.execute(sql.SQL("GRANT USAGE ON SEQUENCE {} TO {}").format(qualified(SEQUENCE), runtime))

def grants(db):
    with db.transaction():
        db.execute("SELECT pg_advisory_xact_lock(988, 2)")
        check_roles(db)
        check_inventory(db)
        namespace = sql.Identifier(SCHEMA)
        _, blocked = principals(db)
        db.execute(sql.SQL("REVOKE ALL ON SCHEMA {} FROM {}").format(namespace, blocked))
        db.execute(sql.SQL("ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM {}").format(blocked))
        for kind in ("TABLES", "SEQUENCES", "FUNCTIONS"):
            db.execute(sql.SQL(f"REVOKE ALL ON ALL {kind} IN SCHEMA {{}} FROM {{}}").format(namespace, blocked))
            db.execute(sql.SQL(
                f"ALTER DEFAULT PRIVILEGES IN SCHEMA {{}} REVOKE ALL ON {kind} FROM {{}}"
            ).format(namespace, blocked))
        grant_runtime_access(db, RUNTIME)
        verify(db)


def verify(db):
    check_roles(db)
    check_inventory(db)
    namespace = db.execute(
        "SELECT pg_get_userbyid(nspowner) FROM pg_namespace WHERE nspname = %s", (SCHEMA,),
    ).fetchone()
    if namespace != (OWNER,):
        raise StageError("Proprietário do schema inválido.")
    external, _ = principals(db)
    if db.execute(
        """SELECT 1 FROM pg_namespace
        WHERE nspname = 'public' AND has_schema_privilege(%s, oid, 'CREATE')""", (RUNTIME,),
    ).fetchone():
        raise StageError("A role runtime pode criar objetos no schema public.")
    privileges = list(TABLE_PRIVILEGES)
    if db.info.server_version >= 170000:
        privileges.append("MAINTAIN")
    for role in (*external, RUNTIME):
        flags = db.execute(
            "SELECT has_schema_privilege(%s, %s, 'USAGE'), has_schema_privilege(%s, %s, 'CREATE')",
            (role, SCHEMA, role, SCHEMA),
        ).fetchone()
        if flags != (role == RUNTIME, False):
            raise StageError("Privilégios efetivos do schema divergentes.")
        records = db.execute(
            """SELECT c.relname, requested, has_table_privilege(%s, c.oid, requested)
            FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
            CROSS JOIN unnest(%s::text[]) AS requested
            WHERE n.nspname = %s AND c.relkind = 'r'""", (role, privileges, SCHEMA),
        )
        if any(actual != (role == RUNTIME and table in GRANTS.get(privilege, ()))
               for table, privilege, actual in records):
            raise StageError("Grants efetivos em tabelas divergentes.")
        extra = db.execute(
            """SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
                WHERE n.nspname = %s AND has_function_privilege(%s, p.oid, 'EXECUTE')
            UNION ALL SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
            JOIN pg_attribute a ON a.attrelid = c.oid
            CROSS JOIN LATERAL aclexplode(a.attacl) acl
            WHERE n.nspname = %s AND acl.grantee IN (0, (SELECT oid FROM pg_roles WHERE rolname = %s))""",
            (SCHEMA, role, SCHEMA, role),
        ).fetchone()
        if extra:
            raise StageError("Encontrado grant de função ou de coluna fora da política.")
        for name in SEQUENCES:
            for privilege in ("USAGE", "SELECT", "UPDATE"):
                actual = db.execute(
                    "SELECT has_sequence_privilege(%s, %s, %s)", (role, f"{SCHEMA}.{name}", privilege),
                ).fetchone()[0]
                if actual != (role == RUNTIME and name == SEQUENCE and privilege == "USAGE"):
                    raise StageError("Grants efetivos em sequência divergentes.")
    acl = db.execute(
        """SELECT 1 FROM (
            SELECT n.nspacl acl FROM pg_namespace n WHERE n.nspname = %(schema)s
            UNION ALL SELECT c.relacl FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
                WHERE n.nspname = %(schema)s
            UNION ALL SELECT COALESCE(p.proacl, acldefault('f', p.proowner))
                FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = %(schema)s
            UNION ALL SELECT a.attacl FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid
                JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = %(schema)s
        ) a CROSS JOIN LATERAL aclexplode(a.acl) x
        WHERE x.grantee NOT IN (SELECT oid FROM pg_roles WHERE rolname IN (%(owner)s, %(runtime)s))
           OR (x.is_grantable AND x.grantee = (SELECT oid FROM pg_roles WHERE rolname = %(runtime)s))
        LIMIT 1""",
        {"schema": SCHEMA, "owner": OWNER, "runtime": RUNTIME},
    ).fetchone()
    if acl:
        raise StageError("ACL encontrada fora da política de owner e runtime, incluindo PUBLIC.")


def diagnose(owner, runtime):
    with owner.transaction():
        owner.execute("SET TRANSACTION READ ONLY")
        verify(owner)
    with runtime.transaction():
        runtime.execute("SET TRANSACTION READ ONLY")
        runtime.execute(sql.SQL("SET LOCAL search_path TO {}, pg_temp").format(sql.Identifier(SCHEMA)))
        if runtime.execute("SELECT current_schema()").fetchone() != (SCHEMA,):
            raise StageError("O schema do runtime não está acessível.")
        runtime.execute("SELECT 1 FROM establishment_settings LIMIT 1")
        samples = []
        for _ in range(20):
            start = perf_counter()
            runtime.execute("SELECT 1").fetchone()
            samples.append((perf_counter() - start) * 1000)
        return {"revision": REVISION, "samples": len(samples), "p50_ms": round(median(samples), 2),
                "p95_ms": round(sorted(samples)[18], 2)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("provision", "migrate", "grants", "diagnose"))
    parser.add_argument("--project-ref", required=True, help="Ref conferida no painel ou local para ensaio.")
    args = parser.parse_args()
    if args.action != "diagnose" and input("Digite a referência novamente para autorizar a escrita: ").strip() != args.project_ref:
        raise StageError("Confirmação do destino não confere.")
    if args.action == "provision":
        variable, role = "ORB_STAGING_ADMIN_URL", "postgres"
    else:
        variable, role = "MISSION_CONTROL_MIGRATION_DATABASE_URL", OWNER
    raw = os.environ.get(variable) or hidden("URL SQLAlchemy: ")
    params = checked_url(raw, args.project_ref, role)
    with open_connection(params, role) as connection:
        if args.action == "provision":
            provision(connection)
        elif args.action == "migrate":
            os.environ["MISSION_CONTROL_MIGRATION_DATABASE_URL"] = raw
            os.environ["MISSION_CONTROL_DATABASE_SCHEMA"] = SCHEMA
            try:
                command.upgrade(Config("alembic.ini"), REVISION)
                command.check(Config("alembic.ini"))
            except (SystemExit, Exception):
                raise StageError("Alembic falhou. Confira a revisão e as permissões do owner.") from None
        elif args.action == "grants":
            grants(connection)
        else:
            runtime = checked_url(
                os.environ.get("MISSION_CONTROL_DATABASE_URL") or hidden("URL runtime: "),
                args.project_ref, RUNTIME,
            )
            started = perf_counter()
            with open_connection(runtime, RUNTIME) as app_connection:
                connection_ms = round((perf_counter() - started) * 1000, 2)
                result = diagnose(connection, app_connection)
            result["tls"] = "verify-full" if args.project_ref != "local" else runtime.get("sslmode", "local")
            result["ca"] = ("certifi" if runtime["sslrootcert"] == certifi.where() else "PEM informado") if args.project_ref != "local" else None
            result["runtime_connection_ms"] = connection_ms
            print(json.dumps(result))
            return
    print("Etapa concluída.")


if __name__ == "__main__":
    try:
        main()
    except StageError as error:
        raise SystemExit(str(error)) from None
    except (Exception, KeyboardInterrupt) as error:
        # Erros do driver podem conter DSNs ou SQL. Reporte só a classe e o SQLSTATE.
        state = getattr(error, "sqlstate", None)
        raise SystemExit(f"Etapa interrompida ({type(error).__name__}, SQLSTATE {state or 'indisponível'}).") from None
