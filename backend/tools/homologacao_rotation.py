"""Operações de manutenção restritas ao staging validado pelo orquestrador."""

import json
import time
from concurrent.futures import ThreadPoolExecutor
from http.cookiejar import CookieJar
from urllib.error import HTTPError
from urllib.request import HTTPCookieProcessor, Request
from uuid import uuid4

from psycopg import sql

from app.core.access import hash_password, verifies
from app.schemas.access import Login, PasswordChange


from tools.supabase_staging import ROLE_POLICY, check_inventory, grant_runtime_access


def provision_runtime_successor(db, role, password, marker):
    with db.transaction():
        db.execute("SELECT pg_advisory_xact_lock(880093)")
        row = db.execute("SELECT shobj_description(oid, 'pg_authid') FROM pg_roles WHERE rolname=%s", (role,)).fetchone()
        if row is not None:
            if row != (marker,):
                raise RotationError("A role sucessora existente pertence a outro ensaio.")
            return
        if db.execute(
            "SELECT 1 FROM pg_roles WHERE starts_with(rolname, 'mission_control_runtime_') AND rolcanlogin LIMIT 1"
        ).fetchone() is not None:
            raise RotationError("Já existe sucessora com LOGIN. Reconcilie o checkpoint anterior antes de prosseguir.")
        verifier = db.pgconn.encrypt_password(password.encode(), role.encode(), b"scram-sha-256").decode()
        db.execute(sql.SQL("CREATE ROLE {} " + ROLE_POLICY + " PASSWORD {}").format(
            sql.Identifier(role), sql.Literal(verifier),
        ))
        db.execute(sql.SQL("COMMENT ON ROLE {} IS {}").format(sql.Identifier(role), sql.Literal(marker)))


def grant_runtime_successor(db, role, marker):
    with db.transaction():
        db.execute("SELECT pg_advisory_xact_lock(880093)")
        if db.execute("SELECT shobj_description(oid, 'pg_authid') FROM pg_roles WHERE rolname=%s", (role,)).fetchone() != (marker,):
            raise RotationError("Role sucessora sem vínculo com o checkpoint.")
        check_inventory(db)
        grant_runtime_access(db, role)


class RotationError(Exception):
    pass


def rotate_owner(db, email, current, new):
    credentials = PasswordChange(current_password=current, new_password=new)
    email = Login(email=email, password=new).email
    if email.endswith("@orbita.invalid") or credentials.current_password == credentials.new_password:
        raise RotationError("Informe um OWNER permanente e uma senha nova distinta.")
    with db.transaction():
        row = db.execute(
            """SELECT id, password_hash FROM mission_control.admin_users
               WHERE email = %s AND role = 'OWNER' AND active FOR UPDATE""", (email,),
        ).fetchone()
        if not row:
            raise RotationError("OWNER ativo não encontrado no staging.")
        user_id, stored = row
        if verifies(stored, new):
            # Retoma após uma troca confirmada pelo banco, sem gravar outra senha.
            return str(user_id), email
        if not verifies(stored, current):
            raise RotationError("A senha atual do OWNER não foi confirmada.")
        db.execute(
            """UPDATE mission_control.admin_users
               SET password_hash=%s, password_changed_at=now(), updated_at=now() WHERE id=%s""",
            (hash_password(new), user_id),
        )
        db.execute("DELETE FROM mission_control.admin_sessions WHERE user_id=%s", (user_id,))
        db.execute(
            """INSERT INTO mission_control.admin_audit (id, actor_id, resource_id, action, success)
               VALUES (%s, %s, %s, 'password_changed', true)""", (uuid4(), user_id, user_id),
        )
    return str(user_id), email


def verify_runtime_role(db, original, successor, marker=None):
    row = db.execute(
        """SELECT rolcanlogin AND NOT (rolsuper OR rolcreaterole OR rolcreatedb OR rolreplication OR rolbypassrls)
                  AND NOT EXISTS (SELECT 1 FROM pg_auth_members WHERE member = pg_roles.oid)
           FROM pg_roles WHERE rolname = %s""", (successor,),
    ).fetchone()
    if row != (True,):
        raise RotationError("A role sucessora não tem o perfil runtime esperado.")
    same = db.execute(
        """SELECT has_schema_privilege(%s, 'mission_control', 'USAGE')
                AND NOT has_schema_privilege(%s, 'mission_control', 'CREATE')
                AND NOT EXISTS (
                    SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
                    CROSS JOIN unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) p(priv)
                    WHERE n.nspname='mission_control' AND c.relkind IN ('r','p')
                      AND has_table_privilege(%s,c.oid,p.priv) <> has_table_privilege(%s,c.oid,p.priv))
                AND NOT EXISTS (
                    SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
                    CROSS JOIN unnest(ARRAY['USAGE','SELECT','UPDATE']) p(priv)
                    WHERE n.nspname='mission_control' AND c.relkind='S'
                      AND has_sequence_privilege(%s,c.oid,p.priv) <> has_sequence_privilege(%s,c.oid,p.priv))
                AND (%s::text IS NULL OR EXISTS (
                    SELECT 1 FROM pg_stat_activity WHERE usename=%s AND application_name=%s))""",
        (successor, successor, successor, original, successor, original, marker, successor, marker),
    ).fetchone()
    if same != (True,):
        raise RotationError("Não foi possível provar os privilégios exigidos e, quando solicitado, o marcador da sessão.")


def prove_runtime_login(db, lock_db, accounts, successor, probe):
    """Correlate one Preview request with its PostgreSQL backend via a private QA row."""
    with ThreadPoolExecutor(max_workers=1) as executor:
        with lock_db.transaction():
            account = accounts.existing("OWNER")
            if not account or account[4] is not False:
                raise RotationError("A conta QA já aposentada precisa estar inativa para a prova de conexão.")
            locker = lock_db.execute("SELECT pg_backend_pid()").fetchone()[0]
            request = executor.submit(probe, account[1])
            deadline = time.monotonic() + 5
            matched = False
            while not request.done() and time.monotonic() < deadline:
                db.execute("SELECT pg_stat_clear_snapshot()")
                matched = db.execute(
                    """SELECT EXISTS (
                           SELECT 1 FROM pg_stat_activity a
                           WHERE a.usename = %s AND a.datname = current_database()
                             AND a.backend_type = 'client backend' AND a.wait_event_type = 'Lock'
                             AND %s = ANY(pg_blocking_pids(a.pid))
                       )""", (successor, locker),
                ).fetchone() == (True,)
                if matched:
                    break
                time.sleep(0.15)
        request.result(timeout=15)
        if not matched:
            raise RotationError("O login de prova não foi observado aguardando a linha QA na role sucessora.")


def probe_inactive_login(opener, url, alias, bypass, email):
    request = Request(url + "/api/v1/auth/login", headers={
        "x-vercel-protection-bypass": bypass, "Accept": "application/json",
        "Origin": alias, "X-Mission-Control": "1", "Content-Type": "application/json",
    }, data=json.dumps({"email": email, "password": uuid4().hex}).encode())
    try:
        with opener.open(request, timeout=12):
            raise RotationError("A aplicação deveria recusar o login da conta QA inativa.")
    except HTTPError as error:
        with error:
            if error.code == 401 and error.headers.get_content_type() == "application/json":
                try:
                    body = json.loads(error.read(8192))
                except ValueError:
                    body = {}
                if (isinstance(body, dict) and body.get("code") == "http_401"
                        and isinstance(body.get("request_id"), str)
                        and body["request_id"] == error.headers.get("X-Request-ID")):
                    return
        raise RotationError(f"Login de prova retornou HTTP {error.code} sem a recusa esperada da aplicação.") from None


POOLER_RESIDUAL = """datname = current_database() AND backend_type = 'client backend'
    AND application_name = 'Supavisor' AND state = 'idle' AND xact_start IS NULL"""


def role_sessions(db, role):
    db.execute("SELECT pg_stat_clear_snapshot()")
    return db.execute(
        f"""SELECT pid, backend_start, state_change, ({POOLER_RESIDUAL}) IS TRUE
            FROM pg_stat_activity WHERE usename = %s ORDER BY pid""", (role,),
    ).fetchall()


def wait_for_no_sessions(db, role, *, timeout=10, interval=0.5):
    deadline = time.monotonic() + timeout
    quiet = False
    while True:
        sessions = role_sessions(db, role)
        if any(not eligible for _, _, _, eligible in sessions):
            raise RotationError("Há sessão ativa, em transação ou fora do Supavisor. A alteração continua bloqueada.")
        if not sessions and quiet:
            return
        quiet = not sessions
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            raise RotationError("O pooler não estabilizou no prazo. Pause os consumidores e retome para conferir as sessões.")
        time.sleep(min(interval, remaining))


def drain_pooler_residuals(db, role, authorize):
    """Terminate only the exact idle sessions shown and approved for this rotation."""
    if role not in {"mission_control_owner", "mission_control_runtime"}:
        raise RotationError("Role fora do escopo de drenagem do staging.")
    sessions = role_sessions(db, role)
    if not sessions:
        wait_for_no_sessions(db, role)
        return 0
    if any(not eligible or started is None or changed is None for _, started, changed, eligible in sessions):
        raise RotationError("Há sessões ativas, em transação ou fora do Supavisor. Nenhuma sessão foi encerrada.")
    pids = tuple(pid for pid, *_ in sessions)
    if not authorize(role, pids):
        raise RotationError("Drenagem das sessões residuais aguarda autorização explícita.")
    if role_sessions(db, role) != sessions:
        raise RotationError("As sessões mudaram após a autorização. Rode novamente para conferir o novo inventário.")
    drained = 0
    for pid, started, changed, _ in sessions:
        db.execute("SELECT pg_stat_clear_snapshot()")
        result = db.execute(
            f"""SELECT pg_terminate_backend(pid, 2000) FROM pg_stat_activity
                WHERE usename = %s AND pid = %s AND backend_start = %s AND state_change = %s
                  AND ({POOLER_RESIDUAL})""", (role, pid, started, changed),
        ).fetchone()
        if result == (True,):
            drained += 1
    wait_for_no_sessions(db, role)
    return drained


def rotate_database_owner(db, role, new):
    if len(new) < 24:
        raise RotationError("Use uma senha exclusiva de pelo menos 24 caracteres.")
    with db.transaction():
        db.execute("SELECT pg_advisory_xact_lock(880094)")
        if db.execute("SELECT rolcanlogin FROM pg_roles WHERE rolname=%s", (role,)).fetchone() != (True,):
            raise RotationError("Role owner de migração não está apta para rotação.")
        if role_sessions(db, role):
            raise RotationError("A role owner ainda tem sessões. Encerre os consumidores antes da troca.")
        verifier = db.pgconn.encrypt_password(new.encode(), role.encode(), b"scram-sha-256").decode()
        db.execute(sql.SQL("ALTER ROLE {} PASSWORD {}").format(sql.Identifier(role), sql.Literal(verifier)))


def retire_runtime(db, original):
    with db.transaction():
        db.execute("SELECT pg_advisory_xact_lock(880093)")
        state = db.execute("SELECT rolcanlogin FROM pg_roles WHERE rolname=%s", (original,)).fetchone()
        if state is None:
            raise RotationError("Role runtime antiga não encontrada.")
        if role_sessions(db, original):
            raise RotationError("A role antiga tem sessões abertas. Drene os consumidores antes de retomar.")
        if state[0]:
            db.execute(sql.SQL("ALTER ROLE {} NOLOGIN").format(sql.Identifier(original)))
        if db.execute("SELECT rolcanlogin FROM pg_roles WHERE rolname=%s", (original,)).fetchone() != (False,):
            raise RotationError("O bloqueio do login antigo não foi confirmado.")
    wait_for_no_sessions(db, original)


def verify_runtime_preview(opener_factory, unique, alias, bypass):
    opener = opener_factory()
    for base in {unique, alias}:
        req = Request(base + "/api/v1/health/ready", headers={
            "x-vercel-protection-bypass": bypass, "Accept": "application/json",
        })
        try:
            with opener.open(req, timeout=15) as response:
                if response.status != 200 or json.load(response).get("status") != "ok":
                    raise RotationError("Readiness autenticado do Preview sucessor não confirmado.")
        except HTTPError as error:
            error.close()
            raise RotationError(f"Readiness do Preview sucessor retornou HTTP {error.code}.") from None


def verify_owner_preview(opener_factory, unique, alias, bypass, user_id, email, password, *, role="OWNER", smoke=False):
    jar = CookieJar()
    opener = opener_factory(HTTPCookieProcessor(jar))

    def request(base, path, expected, data=None):
        req = Request(base + "/api/v1" + path, headers={
            "x-vercel-protection-bypass": bypass, "Accept": "application/json",
            "Origin": alias, "X-Mission-Control": "1", "Content-Type": "application/json",
        }, data=json.dumps(data).encode() if data is not None else None)
        try:
            with opener.open(req, timeout=15) as response:
                if response.status != expected:
                    raise RotationError(f"Preview retornou HTTP {response.status} durante a verificação.")
                return json.load(response) if expected == 200 else None
        except HTTPError as error:
            error.close()
            if error.code == expected:
                return None
            raise RotationError(f"Preview retornou HTTP {error.code} durante a verificação.") from None

    try:
        for base in {unique, alias}:
            if request(base, "/health/ready", 200).get("status") != "ok":
                raise RotationError("Readiness protegido não confirmado após a troca.")
        if smoke:
            catalog = request(unique, "/catalog", 200)
            if not isinstance(catalog, dict) or not catalog.get("release_id"):
                raise RotationError("Catálogo publicado não confirmado no sucessor.")
        profile = request(unique, "/auth/login", 200, {"email": email, "password": password})
        try:
            if profile.get("id") != user_id or profile.get("role") != role:
                raise RotationError("O Preview não confirmou a conta exata do staging.")
            if smoke:
                request(unique, "/admin/users", 200 if role == "OWNER" else 403)
        finally:
            request(unique, "/auth/logout", 204, {})
    finally:
        jar.clear()
