"""Backup lógico e restauração verificada da V9.8.9 em um destino dedicado."""

import argparse
import hashlib
import json
import os
import re
import sys
from contextlib import contextmanager
from pathlib import Path

import certifi
import psycopg
from psycopg import sql
from sqlalchemy.engine import make_url

REVISION = "0016_public_order_origin"
SUPPORTED_REVISIONS = {"0015_fk_indexes_search_path", REVISION}
TARGET_SCHEMA = "mission_control"
# Ordem das dependências. alembic_version é verificada e mantida pelo Alembic.
TABLES = (
    "admin_users",
    "admin_sessions",
    "admin_audit",
    "admin_login_limits",
    "catalog_categories",
    "catalog_images",
    "catalog_products",
    "catalog_offers",
    "catalog_offer_targets",
    "catalog_menu_releases",
    "admin_orders",
    "admin_order_events",
    "order_review_invitations",
    "order_reviews",
    "establishment_settings",
)


class TransferError(Exception):
    """Falha segura, sem parâmetros de conexão ou dados de registros."""


def table_name(schema, table):
    return sql.Identifier(schema, table)


def connection_options(value):
    try:
        url = make_url(value)
        port = url.port or 5432
    except Exception:
        raise TransferError("Configuração inválida: confira a URL e a codificação dos campos.") from None
    query = dict(url.query)
    if (
        url.drivername not in {"postgresql+psycopg", "postgresql"}
        or not re.fullmatch(r"[a-zA-Z0-9.:-]+", url.host or "")
        or not (url.username and url.database and url.password)
        or not 1 <= port <= 65535
        or set(query) - {"sslmode", "sslrootcert", "connect_timeout", "channel_binding", "gssencmode"}
        or any(not isinstance(option, str) for option in query.values())
    ):
        raise TransferError("Configuração inválida: a URL exige host, banco, usuário, senha e opções permitidas.")
    if any(name.upper().startswith("PG") and value for name, value in os.environ.items()):
        raise TransferError("Configuração herdada: use um terminal sem variáveis PG* do libpq.")
    host = url.host.lower()
    local = host in {"127.0.0.1", "::1", "localhost"}
    tls = query.get("sslmode", "prefer")
    binding = query.get("channel_binding", "prefer")
    timeout = query.get("connect_timeout", os.environ.get("ORB_TRANSFER_CONNECT_TIMEOUT", "15"))
    if tls not in ({"disable", "prefer", "verify-full"} if local else {"verify-full"}):
        raise TransferError("Configuração TLS inválida: use sslmode=verify-full fora do loopback.")
    if binding not in {"prefer", "require"} or query.get("gssencmode", "disable") != "disable":
        raise TransferError("Configuração inválida de channel binding ou GSS.")
    if not re.fullmatch(r"[0-9]{1,2}", timeout) or not 2 <= int(timeout) <= 60:
        raise TransferError("O timeout da transferência deve ficar entre 2 e 60 segundos.")
    identity = f"{'[' + host + ']' if ':' in host else host}:{port}/{url.database}"
    if host.endswith(".pooler.supabase.com"):
        project = url.username.rsplit(".", 1)
        if port != 5432 or len(project) != 2 or not re.fullmatch(r"[a-z]{20}", project[1]):
            raise TransferError("Supavisor exige modo sessão na porta 5432 e usuário com sufixo .<ref>.")
        identity += f"@{project[1]}"
    params = {
        "host": host, "port": port, "dbname": url.database, "user": url.username,
        "password": url.password, "sslmode": tls, "channel_binding": binding,
        "gssencmode": "disable", "connect_timeout": int(timeout),
    }
    if tls == "verify-full":
        params["sslrootcert"] = query.get("sslrootcert") or certifi.where()
    if local:
        params["hostaddr"] = "127.0.0.1" if host == "localhost" else host
    return params, identity


def database_error(exc):
    state = exc.sqlstate
    detail = str(exc).lower()
    if (state and state.startswith("28")) or any(
        term in detail for term in ("password authentication failed", "no password supplied", "tenant or user not found")
    ):
        category = "autenticação"
    elif isinstance(exc, psycopg.errors.ConnectionTimeout) or "timeout expired" in detail or "timed out" in detail:
        category = "timeout"
    elif any(term in detail for term in ("could not translate host", "name or service not known", "no such host is known", "getaddrinfo")):
        category = "DNS"
    elif any(term in detail for term in ("certificate", "ssl", "tls", "channel binding")):
        category = "TLS ou channel binding"
    elif state:
        category = "SQL"
    else:
        category = "conectividade"
    suffix = f" (SQLSTATE {state})" if state and re.fullmatch(r"[0-9A-Z]{5}", state) else ""
    return TransferError(f"Transferência interrompida: {category}{suffix}.")


@contextmanager
def connection(variable, schema, *, target_id=None, read_only=False):
    value = os.environ.get(variable)
    if not value:
        raise TransferError(f"Defina {variable}.")
    params, identity = connection_options(value)
    if target_id is not None and identity != target_id:
        raise TransferError("A identidade confirmada do destino não corresponde à URL.")
    try:
        with psycopg.connect(**params, autocommit=True) as db:
            if params["sslmode"] == "verify-full" and not db.pgconn.ssl_in_use:
                raise TransferError("A conexão não negociou TLS.")
            with db.transaction():
                if read_only:
                    db.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY")
                db.execute(sql.SQL("SET LOCAL search_path TO {}, pg_temp").format(sql.Identifier(schema)))
                if target_id is not None and db.execute("SELECT current_database()").fetchone() != (params["dbname"],):
                    raise TransferError("O servidor retornou banco diferente do destino confirmado.")
                yield db
    except psycopg.Error as exc:
        raise database_error(exc) from None


def configure(db):
    db.execute("SET LOCAL TimeZone = 'UTC'")
    db.execute("SET LOCAL DateStyle = 'ISO, YMD'")
    db.execute("SET LOCAL bytea_output = 'hex'")
    db.execute("SET LOCAL client_encoding = 'UTF8'")


def table_columns(db, schema, table):
    rows = db.execute(
        """
        SELECT a.attname, pg_catalog.format_type(a.atttypid, a.atttypmod), a.attnotnull, a.attidentity
        FROM pg_catalog.pg_attribute a
        JOIN pg_catalog.pg_class c ON c.oid = a.attrelid
        JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = %s AND c.relname = %s AND c.relkind = 'r'
          AND a.attnum > 0 AND NOT a.attisdropped
        ORDER BY a.attnum
    """,
        (schema, table),
    ).fetchall()
    keys = db.execute(
        """
        SELECT a.attname
        FROM pg_catalog.pg_index i
        JOIN pg_catalog.pg_class c ON c.oid = i.indrelid
        JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
        CROSS JOIN LATERAL unnest(i.indkey) WITH ORDINALITY AS k(attnum, position)
        JOIN pg_catalog.pg_attribute a ON a.attrelid = c.oid AND a.attnum = k.attnum
        WHERE n.nspname = %s AND c.relname = %s AND i.indisprimary
        ORDER BY k.position
    """,
        (schema, table),
    ).fetchall()
    if not rows or not keys:
        raise TransferError(f"Tabela ou chave primária ausente: {table}.")
    return [list(row) for row in rows], [row[0] for row in keys]


def assert_revision(db, schema, expected=None):
    rows = db.execute(
        sql.SQL("SELECT version_num FROM {}").format(
            table_name(schema, "alembic_version")
        )
    ).fetchall()
    supported = SUPPORTED_REVISIONS if expected is None else {expected}
    if len(rows) != 1 or rows[0][0] not in supported:
        raise TransferError("A revisão do banco não corresponde às revisões aceitas para a operação.")
    return rows[0][0]


def snapshot_table(db, schema, table, stream=None):
    columns, keys = table_columns(db, schema, table)
    relation = table_name(schema, table)
    count = db.execute(sql.SQL("SELECT count(*) FROM {}").format(relation)).fetchone()[
        0
    ]
    order = sql.SQL(", ").join(
        sql.SQL('{}::text COLLATE "C"').format(sql.Identifier(key)) for key in keys
    )
    fields = sql.SQL(", ").join(sql.Identifier(name) for name, *_ in columns)
    statement = sql.SQL(
        "COPY (SELECT {} FROM {} ORDER BY {}) TO STDOUT WITH (FORMAT CSV)"
    ).format(fields, relation, order)
    digest = hashlib.sha256()
    size = 0
    with db.cursor() as cursor, cursor.copy(statement) as exported:
        for block in exported:
            digest.update(block)
            size += len(block)
            if stream is not None:
                stream.write(block)
    return {
        "columns": columns,
        "keys": keys,
        "count": count,
        "bytes": size,
        "sha256": digest.hexdigest(),
    }


def order_sequence(db, schema):
    row = db.execute(
        """
        SELECT n.nspname, c.relname, s.seqincrement, s.seqcache, s.seqcycle,
               s.seqmin, s.seqmax
        FROM pg_catalog.pg_class c
        JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
        JOIN pg_catalog.pg_sequence s ON s.seqrelid = c.oid
        WHERE c.oid = pg_get_serial_sequence(format('%%I.admin_orders', %s::text), 'number')::regclass
    """,
        (schema,),
    ).fetchone()
    if not row or row[0] != schema or row[2:5] != (1, 1, False):
        raise TransferError("A sequência ORB diverge do incremento e cache esperados.")
    relation = table_name(*row[:2])
    last, used = db.execute(
        sql.SQL("SELECT last_value, is_called FROM {}").format(relation)
    ).fetchone()
    return relation, last + int(used), (row[5], row[6])


def order_invariants(db, schema):
    table = table_name(schema, "admin_orders")
    invalid, high = db.execute(
        sql.SQL("""
        SELECT count(*) - count(DISTINCT number) + count(*) FILTER (WHERE number <= 0),
               coalesce(max(number), 0)
        FROM {}
    """).format(table)
    ).fetchone()
    if invalid:
        raise TransferError("Códigos ORB inválidos ou duplicados.")
    totals = db.execute(
        sql.SQL("""
        SELECT status, is_test, count(*),
               sum(subtotal_cents), sum(delivery_cents), sum(discount_cents), sum(total_cents)
        FROM {} GROUP BY status, is_test ORDER BY status COLLATE "C", is_test
    """).format(table)
    ).fetchall()
    return high, [
        [status, test, count, *(int(value) for value in amounts)]
        for status, test, count, *amounts in totals
    ]


def schema_contract(db, schema):
    tables = [*TABLES, "alembic_version"]
    constraints = db.execute(
        """
        SELECT c.relname, k.conname, k.contype, pg_get_constraintdef(k.oid, true), k.convalidated
        FROM pg_constraint k JOIN pg_class c ON c.oid = k.conrelid
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = %s AND c.relname = ANY(%s) AND k.contype <> 'n'
        ORDER BY c.relname COLLATE "C", k.conname COLLATE "C"
    """,
        (schema, tables),
    ).fetchall()
    indexes = db.execute(
        """
        SELECT c.relname, i.relname, k.indisunique, k.indisvalid, a.amname,
               ARRAY(SELECT pg_get_indexdef(i.oid, pos, true)
                     FROM generate_series(1, k.indnatts) pos),
               pg_get_expr(k.indpred, c.oid)
        FROM pg_index k JOIN pg_class c ON c.oid = k.indrelid
        JOIN pg_class i ON i.oid = k.indexrelid JOIN pg_am a ON a.oid = i.relam
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = %s AND c.relname = ANY(%s)
        ORDER BY c.relname COLLATE "C", i.relname COLLATE "C"
    """,
        (schema, tables),
    ).fetchall()
    triggers = db.execute(
        """
        SELECT c.relname, t.tgname, t.tgenabled, t.tgtype, p.proname, p.prosrc,
               pg_get_triggerdef(t.oid, true)
        FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
        JOIN pg_namespace n ON n.oid = c.relnamespace JOIN pg_proc p ON p.oid = t.tgfoid
        WHERE n.nspname = %s AND c.relname = ANY(%s) AND NOT t.tgisinternal
        ORDER BY c.relname COLLATE "C", t.tgname COLLATE "C"
    """,
        (schema, tables),
    ).fetchall()
    if not any(row[1:3] == ("admin_order_number_immutable", "O") for row in triggers):
        raise TransferError("A proteção do código ORB não está ativa.")
    normalized = [
        [
            *row[:-1],
            row[-1]
            .replace(f" ON {schema}.", " ON ")
            .replace(f" EXECUTE FUNCTION {schema}.", " EXECUTE FUNCTION "),
        ]
        for row in triggers
    ]
    if not all(row[-1] for row in constraints) or not all(row[3] for row in indexes):
        raise TransferError("Há constraints sem validação ou índices inválidos.")
    structure = json.dumps([constraints, indexes, normalized], ensure_ascii=False)
    return hashlib.sha256(structure.encode("utf-8")).hexdigest()


def storage_size(db, schema):
    size = db.execute(
        """
        SELECT coalesce(sum(pg_total_relation_size(c.oid)), 0)
        FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = %s AND c.relname = ANY(%s) AND c.relkind = 'r'
    """,
        (schema, [*TABLES, "alembic_version"]),
    ).fetchone()[0]
    return int(size)


def backup(directory, schema):
    if directory.resolve().is_relative_to(Path(__file__).resolve().parents[2]):
        raise TransferError("Guarde o backup fora do checkout.")
    if directory.exists() or directory.is_symlink():
        raise TransferError("Use um novo caminho. O destino do backup já existe.")
    with connection("ORB_TRANSFER_SOURCE_URL", schema, read_only=True) as db:
        configure(db)
        revision = assert_revision(db, schema)
        _, next_orb, bounds = order_sequence(db, schema)
        maximum, totals = order_invariants(db, schema)
        if not maximum < next_orb <= bounds[1]:
            raise TransferError("O próximo número ORB não pode ser reutilizado.")
        structure = schema_contract(db, schema)
        size = storage_size(db, schema)
        for table in TABLES:
            table_columns(db, schema, table)
        # Só abra arquivos depois de validar conexão, revisão e inventário.
        directory.mkdir(mode=0o700)
        data = {}
        for table in TABLES:
            with (directory / f"{table}.csv").open("xb") as stream:
                data[table] = snapshot_table(db, schema, table, stream)
        manifest = {
            "format": 1,
            "revision": revision,
            "tables": data,
            "next_orb": next_orb,
            "finance": totals,
            "schema_sha256": structure,
            "source_relation_bytes": size,
        }
    pending = directory / "manifest.tmp"
    with pending.open("x", encoding="utf-8") as stream:
        json.dump(manifest, stream, indent=2)
    pending.rename(directory / "manifest.json")
    print(f"Backup concluído: {len(TABLES)} tabelas de dados e revisão {revision}.")


def manifest_from(directory):
    manifest = json.loads((directory / "manifest.json").read_text(encoding="utf-8"))
    if (
        manifest["format"] != 1
        or manifest["revision"] not in SUPPORTED_REVISIONS
        or set(manifest["tables"]) != set(TABLES)
    ):
        raise TransferError("Formato ou revisão do backup incompatível.")
    return manifest


def required_marker():
    marker = os.environ.get("ORB_TRANSFER_TARGET_MARKER", "")
    if not re.fullmatch(r"[0-9a-f]{32,64}", marker):
        raise TransferError("Defina um marcador aleatório para o esquema descartável.")
    return f"orbita-transfer:{marker}"


def target_comment(db):
    row = db.execute(
        """
        SELECT obj_description(oid, 'pg_namespace') FROM pg_namespace WHERE nspname = %s
    """,
        (TARGET_SCHEMA,),
    ).fetchone()
    return row[0] if row else None


def confirm_target(db):
    if target_comment(db) != required_marker():
        raise TransferError(
            "O esquema de destino não tem o marcador de autorização esperado."
        )


def assert_empty(db):
    relations = db.execute(
        """
        SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = %s AND c.relkind IN ('r', 'p')
    """,
        (TARGET_SCHEMA,),
    ).fetchall()
    if {row[0] for row in relations} != {*TABLES, "alembic_version"}:
        raise TransferError("O inventário do esquema de destino diverge da aplicação.")
    for table in TABLES:
        relation = table_name(TARGET_SCHEMA, table)
        if table == "establishment_settings":
            rows = db.execute(
                sql.SQL("SELECT id, revision FROM {}").format(relation)
            ).fetchall()
            if rows != [(1, 1)]:
                raise TransferError("O cadastro inicial do destino já foi modificado.")
        elif db.execute(
            sql.SQL("SELECT EXISTS (SELECT 1 FROM {})").format(relation)
        ).fetchone()[0]:
            raise TransferError(f"O destino possui registros em {table}.")


def restore_table(db, directory, table, expected):
    columns, _ = table_columns(db, TARGET_SCHEMA, table)
    if columns != expected["columns"]:
        raise TransferError(f"Colunas incompatíveis: {table}.")
    fields = sql.SQL(", ").join(sql.Identifier(name) for name, *_ in columns)
    statement = sql.SQL("COPY {} ({}) FROM STDIN WITH (FORMAT CSV)").format(
        table_name(TARGET_SCHEMA, table), fields
    )
    digest = hashlib.sha256()
    with (
        (directory / f"{table}.csv").open("rb") as stream,
        db.cursor() as cursor,
        cursor.copy(statement) as imported,
    ):
        while block := stream.read(1024 * 1024):
            digest.update(block)
            imported.write(block)
        if digest.hexdigest() != expected["sha256"]:
            raise TransferError(f"Arquivo corrompido ou modificado: {table}.")


def verify(db, manifest, max_bytes):
    for table, expected in manifest["tables"].items():
        if snapshot_table(db, TARGET_SCHEMA, table) != expected:
            raise TransferError(f"Contagem, estrutura ou hash divergente: {table}.")
    _, next_orb, bounds = order_sequence(db, TARGET_SCHEMA)
    maximum, totals = order_invariants(db, TARGET_SCHEMA)
    if (
        next_orb != manifest["next_orb"]
        or not maximum < next_orb <= bounds[1]
        or totals != manifest["finance"]
    ):
        raise TransferError("Divergência financeira ou de numeração ORB.")
    size = storage_size(db, TARGET_SCHEMA)
    database_size = db.execute(
        "SELECT pg_database_size(current_database())"
    ).fetchone()[0]
    if database_size > max_bytes:
        raise TransferError("O tamanho do banco supera o limite informado.")
    return size, database_size


def lock_target(db):
    locked = sql.SQL(", ").join(
        table_name(TARGET_SCHEMA, table) for table in (*TABLES, "alembic_version")
    )
    db.execute(sql.SQL("LOCK TABLE {} IN ACCESS EXCLUSIVE MODE NOWAIT").format(locked))


def prepare_target(target_id):
    marker = required_marker()
    with connection("ORB_TRANSFER_TARGET_URL", TARGET_SCHEMA, target_id=target_id) as db:
        lock_target(db)
        assert_revision(db, TARGET_SCHEMA)
        assert_empty(db)
        comment = target_comment(db)
        if comment not in (None, marker):
            raise TransferError("O esquema já contém outro comentário ou marcador.")
        db.execute(sql.SQL("COMMENT ON SCHEMA {} IS {}").format(
            sql.Identifier(TARGET_SCHEMA), sql.Literal(marker)
        ))
    print("Marcador aplicado no destino conferido.")


def inspect_backup(directory):
    manifest = manifest_from(directory)
    for table in TABLES:
        meta = manifest["tables"][table]
        with (directory / f"{table}.csv").open("rb") as stream:
            digest = hashlib.file_digest(stream, "sha256").hexdigest()
            size = stream.tell()
        if digest != meta["sha256"] or size != meta["bytes"]:
            raise TransferError(f"Arquivo corrompido ou modificado: {table}.")


def transfer(directory, target_id, max_bytes, *, restore):
    manifest = manifest_from(directory)
    with connection(
        "ORB_TRANSFER_TARGET_URL", TARGET_SCHEMA, target_id=target_id, read_only=not restore
    ) as db:
        if restore:
            lock_target(db)
            confirm_target(db)
        configure(db)
        assert_revision(db, TARGET_SCHEMA, manifest["revision"])
        if schema_contract(db, TARGET_SCHEMA) != manifest["schema_sha256"]:
            raise TransferError("Constraints, índices ou triggers divergem do backup.")
        if restore:
            assert_empty(db)
            initial_size = db.execute(
                "SELECT pg_database_size(current_database())"
            ).fetchone()[0]
            if initial_size + manifest["source_relation_bytes"] > max_bytes:
                raise TransferError(
                    "A estimativa conservadora do banco supera o limite informado."
                )
            # 0010 insere uma linha padrão. Substituí-la é parte da mesma transação.
            db.execute(
                sql.SQL("DELETE FROM {}").format(
                    table_name(TARGET_SCHEMA, "establishment_settings")
                )
            )
            for table in TABLES:
                restore_table(db, directory, table, manifest["tables"][table])
            relation, _, bounds = order_sequence(db, TARGET_SCHEMA)
            next_orb = manifest["next_orb"]
            if type(next_orb) is not int or not bounds[0] <= next_orb <= bounds[1]:
                raise TransferError("Próximo ORB inválido no manifesto.")
            # RESTART é transacional e conserva o próximo valor sem usar setval.
            db.execute(
                sql.SQL("ALTER SEQUENCE {} RESTART WITH {}").format(
                    relation, sql.Literal(next_orb)
                )
            )
        size, database_size = verify(db, manifest, max_bytes)
        if restore:
            # A autorização vale para uma única restauração bem-sucedida.
            db.execute(
                sql.SQL("COMMENT ON SCHEMA {} IS NULL").format(
                    sql.Identifier(TARGET_SCHEMA)
                )
            )
    print(
        f"{len(TABLES)} tabelas, totais financeiros e próximo ORB conferidos. Relações: {size} bytes. Banco: {database_size} bytes."
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    export = commands.add_parser("backup")
    export.add_argument("directory", type=Path)
    export.add_argument("--schema", choices=("public", TARGET_SCHEMA), default="public")
    inspect = commands.add_parser("inspect")
    inspect.add_argument("directory", type=Path)
    prepare = commands.add_parser("prepare-target")
    prepare.add_argument("--target-id", required=True)
    prepare.add_argument("--apply", action="store_true", required=True)
    for name in ("restore", "verify"):
        command = commands.add_parser(name)
        command.add_argument("directory", type=Path)
        command.add_argument(
            "--target-id", required=True, help="host:porta/banco; acrescente @ref para Supavisor"
        )
        command.add_argument("--max-bytes", type=int, required=True)
        if name == "restore":
            command.add_argument("--apply", action="store_true", required=True)
    args = parser.parse_args()
    os.umask(0o077)
    try:
        if args.command == "backup":
            backup(args.directory, args.schema)
        elif args.command == "inspect":
            inspect_backup(args.directory)
            revision = manifest_from(args.directory)["revision"]
            print(f"Backup validado offline: {len(TABLES)} arquivos e revisão {revision}.")
        elif args.command == "prepare-target":
            prepare_target(args.target_id)
        else:
            if args.max_bytes <= 0:
                raise TransferError("O limite em bytes precisa ser positivo.")
            transfer(
                args.directory,
                args.target_id,
                args.max_bytes,
                restore=args.command == "restore",
            )
    except TransferError as exc:
        print(str(exc), file=sys.stderr)
        return 1
    except Exception as exc:
        sqlstate = getattr(getattr(exc, "orig", exc), "sqlstate", None) or "—"
        print(
            f"Transferência interrompida: {type(exc).__name__}, SQLSTATE {sqlstate}.",
            file=sys.stderr,
        )
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
