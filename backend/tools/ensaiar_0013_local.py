"""Backup/restore of staging 0013 to a disposable localhost PostgreSQL 17.

Invoked by ensaiar-0013-local.ps1 after its BitLocker and ACL checks.
No remote schema migration, production access, or remote restore.
"""
from contextlib import contextmanager
from datetime import UTC, datetime
from getpass import GetPassWarning, getpass
import json
import warnings
import os
from pathlib import Path
import re
import secrets
import subprocess
import sys
from urllib.parse import quote
from uuid import uuid4

import psycopg
from psycopg import sql

from tools import transfer_database as transfer

PROJECT = "lebnkrxdcnuxotcpesvk"
POOL = "aws-0-sa-east-1.pooler.supabase.com"
SCHEMA = "mission_control"
BASE = "0013_open_reviews"
FINAL = "0016_employee_invitations"
OWNER = "mission_control_owner"
RUNTIME = "mission_control_runtime_1c21002ca25e"
OLD_RUNTIME = "mission_control_runtime"
READER = "mission_control_backup_reader"
EXPECTED = {OWNER: True, RUNTIME: True, OLD_RUNTIME: False, READER: False}
IMAGE = "postgres:17-alpine"
LIMIT = 350_000_000
BACKEND = Path(__file__).resolve().parents[1]


class Stop(Exception):
    pass


def require(condition, message):
    if not condition:
        raise Stop(message)


def run(args, *, env=None):
    result = subprocess.run(args, cwd=BACKEND, env=env, capture_output=True, text=True)
    require(result.returncode == 0, "Comando local falhou: " + Path(args[0]).name)
    return result.stdout.strip()


def remote_url(role, password, ca):
    return (
        f"postgresql+psycopg://{quote(role + '.' + PROJECT, safe='')}:{quote(password, safe='')}"
        f"@{POOL}:5432/postgres?sslmode=verify-full&sslrootcert={quote(str(ca), safe='')}"
    )


def connect(url):
    params, _ = transfer.connection_options(url)
    return psycopg.connect(**params, autocommit=True)


def role_states(db):
    return dict(db.execute(
        "SELECT rolname, rolcanlogin FROM pg_roles WHERE rolname = ANY(%s)",
        (list(EXPECTED),),
    ).fetchall())


def writer_sessions(db):
    return db.execute(
        "SELECT count(*) FROM pg_stat_activity WHERE usename = ANY(%s)",
        ([OWNER, RUNTIME, OLD_RUNTIME],),
    ).fetchone()[0]


def change_logins(db, changes):
    with db.transaction():
        for role, enabled in changes.items():
            require(role in EXPECTED, "Role não autorizada.")
            db.execute(sql.SQL("ALTER ROLE {} {}").format(
                sql.Identifier(role), sql.SQL("LOGIN" if enabled else "NOLOGIN")
            ))


@contextmanager
def pause_writers(db):
    require(role_states(db) == EXPECTED, "Estado das roles diverge; nenhuma alteração realizada.")
    attempted = False
    try:
        attempted = True
        change_logins(db, {OWNER: False, RUNTIME: False, READER: True})
        require(role_states(db) == {OWNER: False, RUNTIME: False, OLD_RUNTIME: False, READER: True},
                "Não foi possível comprovar o bloqueio.")
        require(writer_sessions(db) == 0, "Há sessões operacionais; encerre-as antes de um novo ensaio.")
        yield
    finally:
        if attempted:
            try:
                change_logins(db, {READER: False, OWNER: True, RUNTIME: True})
                require(role_states(db) == EXPECTED, "Estado final das roles diverge.")
                print("ROLES_RESTAURADAS=SIM", flush=True)
            except Exception:
                raise Stop("RECUPERACAO NECESSARIA: verifique LOGIN de OWNER e runtime sucessora e NOLOGIN da leitora.") from None


def migrate_local(url, revision):
    env = {k: v for k, v in os.environ.items() if not k.startswith(("MISSION_CONTROL_", "ORB_TRANSFER_"))}
    env.update(MISSION_CONTROL_DATABASE_URL=url, MISSION_CONTROL_MIGRATION_DATABASE_URL=url,
               MISSION_CONTROL_DATABASE_SCHEMA=SCHEMA)
    run([sys.executable, "-m", "alembic", "upgrade", revision], env=env)
    if revision == FINAL:
        run([sys.executable, "-m", "alembic", "check"], env=env)


@contextmanager
def local_database(directory):
    # Only an already installed local image, not a paid service or a remote Docker context.
    endpoint = run(["docker", "context", "inspect", "--format", "{{.Endpoints.docker.Host}}"])
    require(endpoint.lower().startswith("npipe:////./pipe/docker"), "Docker não está no contexto local Windows.")
    run(["docker", "image", "inspect", IMAGE])
    name = "orbita-088-restore-" + uuid4().hex[:12]
    password = secrets.token_urlsafe(48)
    envfile = directory / "container.env"
    started = False
    try:
        with envfile.open("x", encoding="ascii") as out:
            out.write("POSTGRES_USER=orbita_restore\nPOSTGRES_DB=postgres\nPOSTGRES_PASSWORD=" + password + "\n")
        run(["docker", "run", "--pull", "never", "--rm", "-d", "--name", name,
             "--label", "orbita-purpose=restore-0013", "--env-file", str(envfile),
             "--publish", "127.0.0.1::5432", "--tmpfs", "/var/lib/postgresql/data:rw,size=512m", IMAGE])
        started = True
        envfile.unlink()
        port_info = run(["docker", "port", name, "5432/tcp"])
        match = re.fullmatch(r"127\.0\.0\.1:(\d+)", port_info)
        require(match is not None, "Porta do destino não está limitada ao loopback.")
        port = int(match.group(1))
        url = f"postgresql+psycopg://orbita_restore:{password}@127.0.0.1:{port}/postgres?sslmode=disable"
        import time
        for _ in range(45):
            try:
                with connect(url) as db:
                    require(db.execute("SHOW server_version_num").fetchone()[0].startswith("17"), "PostgreSQL local precisa ser 17.")
                    db.execute(sql.SQL("CREATE SCHEMA {}").format(sql.Identifier(SCHEMA)))
                break
            except psycopg.OperationalError:
                time.sleep(1)
        else:
            raise Stop("PostgreSQL descartável não ficou disponível.")
        migrate_local(url, BASE)
        yield url, f"127.0.0.1:{port}/postgres"
    finally:
        envfile.unlink(missing_ok=True)
        if started:
            run(["docker", "rm", "-f", name])


VAULT_TARGET = "Órbita 088 / STAGING / PostgreSQL / mission_control_backup_reader / senha atual"


def secret_prompt(label):
    with warnings.catch_warnings():
        warnings.simplefilter("error", GetPassWarning)
        return getpass(label)


def vault_reader(new_password=None):
    """Read/write only the dedicated generic credential for this staging role."""
    import ctypes as c
    from ctypes import wintypes as w

    class Credential(c.Structure):
        _fields_ = [("Flags", w.DWORD), ("Type", w.DWORD), ("TargetName", w.LPWSTR),
                    ("Comment", w.LPWSTR), ("LastWritten", w.FILETIME),
                    ("CredentialBlobSize", w.DWORD), ("CredentialBlob", c.POINTER(c.c_ubyte)),
                    ("Persist", w.DWORD), ("AttributeCount", w.DWORD), ("Attributes", c.c_void_p),
                    ("TargetAlias", w.LPWSTR), ("UserName", w.LPWSTR)]

    api = c.WinDLL("Advapi32", use_last_error=True)
    api.CredReadW.argtypes = [w.LPCWSTR, w.DWORD, w.DWORD, c.POINTER(c.POINTER(Credential))]
    api.CredReadW.restype = w.BOOL
    api.CredWriteW.argtypes = [c.POINTER(Credential), w.DWORD]
    api.CredWriteW.restype = w.BOOL
    api.CredFree.argtypes = [c.c_void_p]
    api.CredFree.restype = None

    def read():
        pointer = c.POINTER(Credential)()
        if not api.CredReadW(VAULT_TARGET, 1, 0, c.byref(pointer)):
            if c.get_last_error() == 1168:
                return None
            raise Stop("Não foi possível consultar a entrada específica do cofre.")
        try:
            record = pointer.contents
            require(record.UserName == READER, "Usuário da entrada do cofre não corresponde à leitora.")
            return c.string_at(record.CredentialBlob, record.CredentialBlobSize).decode("utf-16-le")
        finally:
            api.CredFree(pointer)

    existing = read()
    if new_password is None:
        return existing
    require(existing is None, "Entrada já existente; não será sobrescrita.")
    blob = new_password.encode("utf-16-le")
    buffer = (c.c_ubyte * len(blob)).from_buffer_copy(blob)
    entry = Credential()
    entry.Type = 1
    entry.TargetName = VAULT_TARGET
    entry.UserName = READER
    entry.Comment = "Órbita 088 staging backup reader"
    entry.Persist = 2
    entry.CredentialBlobSize = len(blob)
    entry.CredentialBlob = c.cast(buffer, c.POINTER(c.c_ubyte))
    require(api.CredWriteW(c.byref(entry), 0), "Falha ao gravar a entrada no cofre Windows.")
    require(secrets.compare_digest(read() or "", new_password), "Falha na confirmação da credencial no cofre.")


def read_reader_password():
    value = vault_reader()
    if value:
        print("Entrada específica da leitora encontrada no cofre.", flush=True)
        return value, False
    value = secret_prompt("Senha atual da leitora (entrada oculta; Enter se indisponível): ")
    if value:
        return value, False
    require(input("Para gerar senha aleatória somente da leitora e guardá-la no cofre, digite REDEFINIR LEITORA: ").strip()
            == "REDEFINIR LEITORA", "Credencial não informada; nenhuma role alterada.")
    return secrets.token_urlsafe(48), True


def reset_reader_password(admin, password):
    # libpq produces a SCRAM verifier locally; never print either value.
    require(role_states(admin) == EXPECTED, "Estado das roles mudou antes da redefinição.")
    require(vault_reader() is None, "Entrada da leitora apareceu; não será sobrescrita.")
    verifier = admin.pgconn.encrypt_password(password.encode("ascii"), READER.encode("ascii"),
                                             b"scram-sha-256").decode("ascii")
    with admin.transaction():
        admin.execute(sql.SQL("ALTER ROLE {} PASSWORD {}").format(
            sql.Identifier(READER), sql.Literal(verifier)
        ))
    require(role_states(admin) == EXPECTED, "Estado das roles mudou na redefinição.")
    vault_reader(password)
    print("Credencial da leitora redefinida e confirmada no cofre; NOLOGIN preservado.", flush=True)


def run_ensayo(directory, ca):
    require(os.name == "nt" and sys.stdin.isatty(), "Execute pelo wrapper no Windows local.")
    require(directory.is_dir() and ca.is_file(), "Diretório privado ou certificado ausente.")
    require(not any(k.upper().startswith("PG") or k.startswith("ORB_TRANSFER_") for k in os.environ),
            "Abra um terminal sem variáveis herdadas de PostgreSQL/transferência.")
    # The 0013 implementation from c2ba459 differs from current transfer only
    # in this revision and the extra 0016 table. Do not alter the default utility.
    transfer.REVISION = BASE
    transfer.TABLES = tuple(t for t in transfer.TABLES if t != "admin_employee_invitations")
    with local_database(directory) as (target, target_id):
        print("Destino PostgreSQL 17 vazio em loopback; revisão 0013 preparada.", flush=True)
        admin_password = secret_prompt("Senha do banco staging (role postgres; entrada oculta): ")
        require(bool(admin_password), "Credencial administrativa não informada.")
        reader_password, reset_reader = read_reader_password()
        admin_url = remote_url("postgres", admin_password, ca)
        source_url = remote_url(READER, reader_password, ca)
        with connect(admin_url) as admin:
            require(admin.pgconn.ssl_in_use, "TLS não negociado.")
            require(admin.execute("SELECT current_user, current_database()").fetchone() == ("postgres", "postgres"),
                    "Identidade administrativa inesperada.")
            require(admin.execute("SELECT version_num FROM mission_control.alembic_version").fetchone() == (BASE,),
                    "Revisão do staging diferente de 0013.")
            require(role_states(admin) == EXPECTED, "Estado das roles diverge.")
            require(writer_sessions(admin) == 0, "Sessões operacionais presentes.")
            print("Confirme que todos os dados são de teste, que os processos administrativos externos estão suspensos")
            print("e autorize a pausa temporária das duas roles somente no staging.")
            require(input("Digite PAUSAR E EXPORTAR para iniciar: ").strip() == "PAUSAR E EXPORTAR",
                    "Operação cancelada; nenhuma role alterada.")
            if reset_reader:
                reset_reader_password(admin, reader_password)
            with pause_writers(admin):
                backup = directory / "backup-0013"
                os.environ.update(ORB_TRANSFER_SOURCE_URL=source_url, ORB_TRANSFER_TARGET_URL=target,
                                  ORB_TRANSFER_TARGET_MARKER=uuid4().hex)
                try:
                    transfer.backup(backup, SCHEMA)
                    transfer.inspect_backup(backup)
                    transfer.prepare_target(target_id)
                    transfer.transfer(backup, target_id, LIMIT, restore=True)
                    transfer.transfer(backup, target_id, LIMIT, restore=False)
                    migrate_local(target, FINAL)
                    require(writer_sessions(admin) == 0, "Novas sessões de escrita foram observadas.")
                    report = {"revision_backup": BASE, "revision_restore_migrated": FINAL,
                              "backup_verified": True, "restore_verified": True,
                              "alembic_check": True, "utc": datetime.now(UTC).isoformat()}
                finally:
                    for key in ("ORB_TRANSFER_SOURCE_URL", "ORB_TRANSFER_TARGET_URL", "ORB_TRANSFER_TARGET_MARKER"):
                        os.environ.pop(key, None)
            report["roles_restored"] = True
            with (directory / "resultado.json").open("x", encoding="utf-8") as out:
                json.dump(report, out, indent=2)
    print("BACKUP_RESTORE_0016=APROVADO. Staging não migrado.", flush=True)


def main():
    try:
        require(len(sys.argv) == 3, "Use o wrapper PowerShell.")
        run_ensayo(Path(sys.argv[1]), Path(sys.argv[2]))
    except Stop as exc:
        print(str(exc), file=sys.stderr)
        return 1
    except (Exception, KeyboardInterrupt):
        # Do not print URLs, SQL parameters, raw logs, or record content.
        print("Ensaio interrompido. Confira o estado das roles no staging e não migre.", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
