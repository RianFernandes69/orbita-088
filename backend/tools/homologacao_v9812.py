"""Orquestra a homologação protegida sem alterar o artefato aprovado."""

import argparse
import base64
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import time
import zipfile
from contextlib import ExitStack, contextmanager
from urllib.error import HTTPError
from urllib.parse import parse_qs, urlencode, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener
from types import SimpleNamespace
from uuid import UUID, uuid4

import psycopg
from sqlalchemy.engine import URL, make_url
from sqlalchemy.exc import ArgumentError

from tools.homologacao_qa_accounts import QAAccounts, QAAccountError
from tools.homologacao_rotation import (
    RotationError, drain_pooler_residuals, grant_runtime_successor, probe_inactive_login, prove_runtime_login,
    provision_runtime_successor,
    retire_runtime, rotate_database_owner, rotate_owner, verify_owner_preview, verify_runtime_preview, verify_runtime_role,
)
from tools.supabase_staging import OWNER, RUNTIME, StageError, checked_url, hidden as terminal_secret, open_connection

ROOT = Path(__file__).resolve().parents[2]
BRANCH = "feature/mission-control-v9.8.9-homologacao"
RC = "b3229e293d77187c309153bebb19ef8259b28b77"
STAGING = "lebnkrxdcnuxotcpesvk"
POOL = "aws-0-sa-east-1.pooler.supabase.com"
REPO = "rianfernandes69/orbita-088"
POWERSHELL_STDIO = sys.argv[1:] == ["--powershell-stdio"]


class Blocked(Exception):
    """Mensagem estática adequada ao relatório."""


def prompt(text, *, secret=False):
    if POWERSHELL_STDIO:
        print("ORB_INPUT " + json.dumps({"text": text.strip(), "secret": secret}), flush=True)
        line = sys.stdin.readline()
        check(bool(line), "Entrada interrompida antes da resposta do PowerShell.")
        value = json.loads(line)
        if value is None and not secret:
            return ""
        check(isinstance(value, str), "Resposta inválida ao prompt.")
        return value
    if secret:
        check(os.name != "nt", "Use o wrapper PowerShell para entrada protegida no Windows.")
        return terminal_secret(text)
    return input(text)


def hidden(text):
    return prompt(text, secret=True)


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def check(condition, message):
    if not condition:
        raise Blocked(message)


def origin(value):
    check(re.fullmatch(r"https://[a-z0-9-]+\.vercel\.app/?", value), "Use uma origem vercel.app exata.")
    return value.rstrip("/")


def invoke(args, *, cwd=None, env=None, data=None, timeout=35):
    return subprocess.run(
        args, cwd=ROOT if cwd is None else cwd, env=env, input=data, capture_output=True,
        encoding="utf-8", errors="replace", timeout=timeout, check=False,
    )


def git(*args, cwd=None):
    operations = {"branch", "status", "merge-base", "rev-parse", "ls-tree", "archive"}
    op = args[0] if args[0] in operations else "operação"
    if args[:2] in (("worktree", "add"), ("worktree", "remove")):
        op = " ".join(args[:2])
    options = ["-c", "core.longpaths=true"]
    if op in ("worktree add", "archive"):
        options.extend(["-c", "core.autocrlf=false"])
    try:
        result = invoke(["git", *options, *args],
                        cwd=cwd, env={**os.environ, "LC_ALL": "C", "GIT_TERMINAL_PROMPT": "0"}, timeout=180)
    except subprocess.TimeoutExpired:
        raise Blocked(f"git {op}: tempo esgotado.") from None
    except OSError as error:
        raise Blocked(f"git {op}: erro local {error.errno}. Confira Git e permissões.") from None
    if result.returncode:
        causes = {
            "espaço insuficiente": "no space|disk full|not enough space",
            "caminho longo": "too long|filename longer",
            "permissão ou bloqueio": "denied|cannot lock|unable to lock|in use|ownership|unable to unlink|failed to delete",
            "diretório residual": "already exists|already registered|not empty",
            "objeto indisponível": "bad object|invalid reference|not a valid",
        }
        reason = next((key for key, pattern in causes.items() if re.search(pattern, result.stderr, re.I)),
                      "confira repositório e revisão")
        raise Blocked(f"git {op} (código {result.returncode}): {reason}.")
    return result.stdout.strip()


def verify_package(folder, files):
    actual = set()
    for path in folder.rglob("*"):
        name = path.relative_to(folder).as_posix()
        check(not path.is_symlink(), "Link inesperado no pacote.")
        if path.is_dir():
            continue
        if name == ".git" and folder.name == "wt":
            continue
        check(name in files, "Arquivo inesperado no pacote.")
        data = path.read_bytes()
        digest = hashlib.sha1(b"blob %d\0" % len(data) + data, usedforsecurity=False)
        check(digest.hexdigest() == files[name], f"Conteúdo divergente da RC: {name} (esperado {files[name]}, obtido {digest.hexdigest()}).")
        actual.add(name)
    check(actual == files.keys(), "Pacote incompleto.")


@contextmanager
def prepare(journal):
    files = {}
    size = 0
    for row in git("ls-tree", "-rlz", RC).rstrip("\0").split("\0"):
        info, name = row.split("\t", 1)
        mode, kind, oid, length = info.split()
        check(mode == "100644" and kind == "blob", "Tipo de arquivo inesperado na RC.")
        files[name] = oid
        size += int(length)
    for base in dict.fromkeys((Path(tempfile.gettempdir()), journal.path)):
        try:
            check(shutil.disk_usage(base).free >= size * 3 + 32 * 1024**2, "Espaço insuficiente para a RC.")
            root = Path(tempfile.mkdtemp(prefix="o8-", dir=base))
            if os.name == "nt" and len(str(root)) + max(map(len, files)) > 249:
                root.rmdir()
                raise Blocked("Defina TEMP em um caminho curto e gravável.")
            break
        except (OSError, Blocked) as error:
            if base == journal.path:
                if isinstance(error, Blocked):
                    raise
                raise Blocked(f"Pasta temporária indisponível (erro {error.errno}).") from None
    wt = root / "wt"
    added = False
    try:
        folder = root / "rc"
        if os.name != "nt":
            try:
                git("worktree", "add", "--detach", str(wt), RC)
                added = True
                check(git("rev-parse", "HEAD", cwd=wt) == RC, "Checkout divergente.")
                verify_package(wt, files)
                folder = wt
            except (Blocked, OSError) as error:
                reason = str(error) if isinstance(error, Blocked) else f"Erro local {error.errno}"
                print(reason + " Usando pacote isolado.")
                journal.state.setdefault("diagnosticos", []).append(reason)
                journal.save()
        if folder != wt:
            archive = root / "rc.zip"
            git("archive", "--format=zip", "--output", str(archive), RC)
            with zipfile.ZipFile(archive) as bundle:
                check(bundle.comment == RC.encode(), "Arquivo de outra revisão.")
                bundle.extractall(folder)
            verify_package(folder, files)
        for file in ("vercel.json", "backend/vercel.json"):
            data = json.loads((folder / file).read_text(encoding="utf-8"))
            check(data["git"]["deploymentEnabled"][BRANCH] is False, "Bloqueio Git ausente no artefato.")
            if file.startswith("backend/"):
                check(data.get("regions") == ["gru1"], "Região da função não aprovada.")
        journal.files = files
        yield folder
    finally:
        if added:
            try:
                git("worktree", "remove", "--force", str(wt))
            except Blocked as error:
                print(str(error))
        if not wt.exists():
            shutil.rmtree(root, ignore_errors=True)


class Journal:
    def __init__(self, path):
        self.path = path
        self.phase = "preflight"
        self.lock = (path / "orquestrador.lock").open("a+b")
        try:
            if os.name == "nt":
                import msvcrt
                self.lock.seek(0)
                msvcrt.locking(self.lock.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl
                fcntl.flock(self.lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            self.lock.close()
            raise Blocked("Já existe uma execução usando este diretório.") from None
        file = path / "estado.json"
        try:
            check(file.exists() or not any(path.glob("estado.json*.tmp")) and not (path / "relatorio.md").exists(),
                  "Checkpoint ausente com evidências anteriores. Recupere estado.json antes de publicar.")
            self.state = json.loads(file.read_text(encoding="utf-8")) if file.exists() else {
                "rc": RC, "run": str(uuid4()), "steps": {}, "started": datetime.now(timezone.utc).isoformat(),
            }
            check(self.state["rc"] == RC, "Checkpoint de outro artefato.")
            if file.exists():
                snapshot = path / ("anterior-" + uuid4().hex)
                snapshot.mkdir()
                shutil.copyfile(file, snapshot / file.name)
                if (path / "relatorio.md").is_file():
                    shutil.copyfile(path / "relatorio.md", snapshot / "relatorio.md")
        except BaseException:
            self.lock.close()
            raise

    def write(self, filename, value):
        temporary = self.path / (filename + "." + uuid4().hex + ".tmp")
        with temporary.open("w", encoding="utf-8") as stream:
            stream.write(value)
            stream.flush()
            os.fsync(stream.fileno())
        for attempt in range(5):
            try:
                temporary.replace(self.path / filename)
                return
            except PermissionError:
                if attempt == 4:
                    raise Blocked("Checkpoint bloqueado. Feche arquivos abertos e retome.") from None
                time.sleep(0.1 * (attempt + 1))

    def save(self):
        self.state["revisao_checkpoint"] = self.state.get("revisao_checkpoint", 0) + 1
        self.write("estado.json", json.dumps(self.state, ensure_ascii=False, indent=2))
        try:
            self.report()
        except (OSError, Blocked):
            print("Checkpoint gravado; relatório ocupado. Será regenerado na próxima gravação.", file=sys.stderr)

    def step(self, name, status, **evidence):
        self.state["steps"][name] = {"status": status, **evidence}
        self.save()

    def report(self):
        steps = self.state["steps"].copy()
        if steps.get("whatsapp_real", {}).get("rc") != RC:
            steps.pop("whatsapp_real", None)
        required = ("inventario", "rotacao", "vercel", "preview", "suite", "limpeza", "rotacao_owner", "rotacao_runtime", "neon", "lgpd", "whatsapp_real")
        verdict = "GO" if all(steps.get(name, {}).get("status") == "aprovado" for name in required) else "NO-GO"
        if self.state.get("rollback_url") or self.state.get("interrupcao"):
            verdict = "NO-GO"
        lines = ["# Homologação Órbita 088", "", f"**{verdict}** · RC `{RC}`",
                 f"Revisão do checkpoint: {self.state.get('revisao_checkpoint', 0)}", ""]
        lines.extend(f"- **{name}** — {steps.get(name, {}).get('status', 'bloqueado')}" for name in required)
        if self.state.get("preview_url"):
            lines.extend(["", f"Preview candidato: {self.state['preview_url']}"])
        if self.state.get("rollback_url"):
            lines.extend(["", f"Preview de contingência (URL única): {self.state['rollback_url']}"])
        if self.state.get("interrupcao"):
            lines.extend(["", "Interrupção: " + self.state["interrupcao"]])
        lines.extend(["", "Consulte estado.json e suite.json para as evidências sanitizadas.", ""])
        self.write("relatorio.md", "\n".join(lines))
        return verdict


READINESS = "/api/v1/health/ready"


def vercel_auth_callback(location, requested):
    if not isinstance(location, str):
        return False
    try:
        target = urlsplit(location)
        params = parse_qs(target.query)
        return (
            target.scheme == "https" and target.netloc == "vercel.com"
            and target.path == "/sso-api" and not target.fragment
            and params.get("url") == [requested]
            and len(params.get("nonce", [])) == 1
        )
    except (TypeError, ValueError):
        return False


def get_status(url):
    request = Request(url, headers={"Accept": "application/json", "Cache-Control": "no-cache"})
    try:
        response = build_opener(NoRedirect()).open(request, timeout=15)
    except HTTPError as error:
        response = error
    with response:
        status = response.code
        edge = bool(response.headers.get("x-vercel-id"))
        location = response.headers.get("Location", "")
        media = response.headers.get_content_type()
        authenticated = False
        if edge and status in (302, 303, 307, 308):
            authenticated = vercel_auth_callback(location, url)
        elif edge and status == 401 and media == "application/json":
            try:
                payload = json.loads(response.read(65536))
                protection = payload["protection"]
                authenticated = (
                    payload["error"]["code"] == "401"
                    and protection["vercel_auth_enabled"] is True
                    and vercel_auth_callback(protection["vercel_auth_callback"], url)
                )
            except (KeyError, TypeError, ValueError):
                pass
        return {
            "status": status,
            "origem": "vercel_authentication" if authenticated else "via_edge_vercel" if edge else "não identificada",
            "redirecionamento": bool(location),
        }


def require_protection(base, label, journal=None):
    evidence = get_status(base + READINESS)
    summary = (f"{label} readiness: HTTP {evidence['status']}, origem {evidence['origem']}, "
               f"redirecionamento {'sim' if evidence['redirecionamento'] else 'não'}.")
    print(summary)
    if journal:
        journal.state.setdefault("protecao_preview", {})[label] = evidence
        journal.save()
    check(evidence["origem"] == "vercel_authentication",
          summary + " Proteção efetiva não comprovada.")


class VercelHTTPError(Blocked):
    def __init__(self, status):
        self.status = status
        super().__init__(f"API Vercel retornou HTTP {status}. Confira a equipe e as permissões do token.")


class Vercel:
    def __init__(self, token, team):
        self.token = token
        self.team = team

    def api(self, path, *, data=None, **params):
        query = urlencode({"teamId": self.team, **params})
        request = Request(
            f"https://api.vercel.com{path}?{query}",
            headers={"Authorization": "Bearer " + self.token, "Content-Type": "application/json"},
            data=None if data is None else json.dumps(data).encode(),
        )
        try:
            with build_opener(NoRedirect()).open(request, timeout=25) as response:
                return json.load(response)
        except HTTPError as error:
            raise VercelHTTPError(error.code) from None


def diagnosed_connection(params, role):
    try:
        return open_connection(params, role)
    except psycopg.OperationalError as error:
        # A mensagem do libpq/Supavisor fica em memória. Somente rótulos fixos saem.
        detail = str(error).casefold()
        code = error.sqlstate or ""
        if code.startswith("28") or any(marker in detail for marker in (
            "authentication failed", "password authentication", "invalid password",
            "tenant or user not found", "no password supplied", "invalid credentials",
            "wrong password", "invalid scram", "sasl authentication",
        )):
            message = "Autenticação PostgreSQL recusada. Confira a senha atual e a identidade no Session Pooler."
        elif any(marker in detail for marker in (
            "could not translate host", "could not resolve", "name or service not known",
            "getaddrinfo", "no such host", "temporary failure in name resolution",
        )):
            message = "Falha de DNS ao resolver o Session Pooler."
        elif any(marker in detail for marker in ("timeout", "timed out", "time out")):
            message = "Timeout ao conectar ou autenticar no Session Pooler."
        elif any(marker in detail for marker in ("certificate", "ssl", "tls")):
            message = "Falha de TLS verify-full. Confira a CA oficial e o hostname do Session Pooler."
        else:
            message = "Falha de conexão PostgreSQL sem diagnóstico conclusivo. Confira a conectividade e os logs sanitizados."
        raise Blocked(message) from None
    finally:
        params.pop("password", None)


def connection(password, certificate, role):
    return diagnosed_connection({
        "host": POOL, "port": 5432, "dbname": "postgres", "user": f"{role}.{STAGING}",
        "password": password, "sslmode": "verify-full", "sslrootcert": str(certificate),
        "gssencmode": "disable", "connect_timeout": 5,
    }, role)


def inventory(password, certificate):
    with connection(password, certificate, "postgres") as db:
        # Somente contadores. application_name, SQL, IP e usuários não saem do banco.
        active, idle, pool = db.execute("""
            SELECT count(*) FILTER (WHERE state IS DISTINCT FROM 'idle'),
                   count(*) FILTER (WHERE state = 'idle'),
                   count(*) FILTER (WHERE lower(application_name) LIKE '%%supavisor%%')
            FROM pg_stat_activity
            WHERE usename = 'postgres' AND pid <> pg_backend_pid()
        """).fetchone()
    paths = invoke([
        "git", "grep", "-IlE", "ORB_STAGING_ADMIN_URL|MISSION_CONTROL_MIGRATION_DATABASE_URL|PGUSER",
        RC, "--", ".github", "backend/tools", "tools",
    ])
    check(paths.returncode in (0, 1), "Falha no inventário de referências versionadas.")
    return {"ativas": active, "ociosas": idle, "pooler_rotulado": pool, "arquivos": paths.stdout.splitlines()}


def verify_rotation(journal, certificate, *, already_done=False):
    rotation = journal.state["steps"].get("rotacao", {})
    if rotation.get("status") == "aprovado":
        return
    completed = rotation.get("autorizacao_registrada", False)
    check(not already_done or completed, "A retomada exige o checkpoint da autorização da rotação.")
    if not completed:
        evidence = inventory(hidden("Senha administrativa atual do staging (entrada oculta): "), certificate)
        journal.step("inventario", "bloqueado", **evidence)
        print(f"Conexões postgres adicionais: {evidence['ativas']} ativas, {evidence['ociosas']} ociosas.")
        print("Concilie os consumidores no cofre, estações, tarefas e integrações; veja estado.json.")
        if prompt("Com inventário reconciliado e janela autorizada, digite AUTORIZAR ROTACAO: ") != "AUTORIZAR ROTACAO":
            raise Blocked("Rotação aguarda o responsável pelo staging.")
        journal.step("inventario", "aprovado", **evidence, conciliacao_operador=True)
        journal.step("rotacao", "bloqueado", autorizacao_registrada=True)
    if not rotation.get("troca_atestada"):
        if not already_done:
            print(f"Se a troca ainda estiver pendente, use Database Settings do projeto {STAGING}.")
            check(prompt("Para confirmar a troca já feita no painel, digite ROTACAO CONCLUIDA: ") == "ROTACAO CONCLUIDA",
                  "Rotação não atestada.")
        journal.step("rotacao", "bloqueado", autorizacao_registrada=True, troca_atestada=True)
    with connection(hidden("Nova senha administrativa (entrada oculta): "), certificate, "postgres") as db:
        revision = db.execute("SELECT version_num FROM mission_control.alembic_version").fetchone()
        check(revision in {("0012_test_orders",), ("0013_open_reviews",), ("0014_review_status_changed",), ("0015_fk_indexes_search_path",), ("0016_employee_invitations",)}, "Revisão inesperada após a conexão nova.")
    journal.step("rotacao", "aprovado", tls_verify_full=True, atestacao_operador=True, troca_atestada=True)


def project_config(api, project):
    project_data = api.api(f"/v9/projects/{project}")
    link = project_data.get("link") or {}
    check(f"{link.get('org')}/{link.get('repo')}".lower() == REPO, "Projeto Vercel pertence a outro repositório.")
    check(project_data.get("accountId") == api.team and project_data.get("id") == project
          and project_data.get("rootDirectory") == "backend",
          "O projeto informado não é o projeto administrativo esperado.")
    check(project_data.get("sourceFilesOutsideRootDirectory") is True, "Habilite arquivos fora do Root Directory no projeto autorizado.")
    check((project_data.get("ssoProtection") or {}).get("deploymentType") in {"preview", "all", "prod_deployment_urls_and_all_previews"},
          "Proteção Vercel Authentication do Preview não comprovada pela API.")
    check(link.get("productionBranch") != BRANCH, "A branch apontada é produção.")
    return project_data


def env_targets(item):
    value = item.get("target")
    return [value] if isinstance(value, str) else value or []


def preview_env(api, project):
    data = api.api(f"/v10/projects/{project}/env", decrypt="false")
    check(not (data.get("pagination") or {}).get("next"), "Inventário de variáveis incompleto. Revise no painel.")
    entries = data.get("envs")
    check(isinstance(entries, list), "A API não confirmou o inventário de variáveis do projeto.")
    return {name: [entry for entry in entries if entry.get("key") == name and "preview" in env_targets(entry)]
            for name in {entry.get("key") for entry in entries}}


def read_preview_value(api, project, key, item):
    if item.get("type") == "sensitive" or item.get("visibility") == "secret":
        return None, "valor protegido pela Vercel"
    env_id = item.get("id")
    check(isinstance(env_id, str) and re.fullmatch(r"[A-Za-z0-9_]+", env_id),
          f"{key}: identificador inválido.")
    try:
        result = api.api(f"/v1/projects/{project}/env/{env_id}")
    except VercelHTTPError as error:
        if error.status == 403:
            return None, "HTTP 403 na leitura do valor; confira a permissão do token"
        raise Blocked(f"{key}: {error}") from None
    check(result.get("key") == key and result.get("id", env_id) == env_id
          and result.get("gitBranch", BRANCH) == BRANCH
          and ("target" not in result or env_targets(result) == ["preview"])
          and not result.get("customEnvironmentIds"), f"{key}: identidade ou escopo divergente na API.")
    value = result.get("value")
    if not isinstance(value, str) or (result.get("decrypted") is False and result.get("type", item.get("type")) != "plain"):
        return None, "a API não retornou um valor legível"
    return value, None


def runtime_connection(raw, certificate):
    try:
        params = checked_url(raw, STAGING, RUNTIME)
        check(params["host"] == POOL and dict(make_url(raw).query) == {"sslmode": "verify-full"},
              "A URL precisa usar o Session Pooler do staging e TLS verify-full.")
    except (StageError, ArgumentError):
        raise Blocked("MISSION_CONTROL_DATABASE_URL: URL inválida para a role runtime do staging.") from None
    params["sslrootcert"] = str(certificate)
    return diagnosed_connection(params, RUNTIME)


def verify_preview_env_scope(entries, branch):
    forbidden = ("MISSION_CONTROL_MIGRATION_DATABASE_URL", "ORB_STAGING_ADMIN_URL", "MISSION_CONTROL_DATABASE_CA_PEM")
    for key in forbidden:
        check(not any(item.get("gitBranch") in (None, "", branch) for item in entries.get(key, [])),
              f"{key}: acesso administrativo ou CA alternativa no Preview.")


def verify_env(api, project, certificate, allow_configure, *, previously_pinned=False):
    entries = preview_env(api, project)
    prefix = "MISSION_CONTROL_"
    expected = {prefix + suffix: value for suffix, value in {
        "DATABASE_SCHEMA": "mission_control", "DATABASE_POOL_SIZE": "1",
        "DATABASE_MAX_OVERFLOW": "1", "AUTH_SECURE_COOKIE": "true", "CORS_ORIGINS": "[]",
        "PUBLIC_CATALOG_ENABLED": "true",
        "DATABASE_CA_PEM_BASE64": base64.b64encode(certificate.read_bytes()).decode("ascii"),
    }.items()}
    origin_key, url_key = prefix + "AUTH_ORIGIN", prefix + "DATABASE_URL"
    verify_preview_env_scope(entries, BRANCH)
    values, unreadable, absent = {}, {}, []
    for key in (*expected, origin_key, url_key):
        choices = entries.get(key, [])
        scoped = [item for item in choices if item.get("gitBranch") == BRANCH]
        check(len(scoped) < 2, f"{key}: mais de uma definição na branch.")
        if not scoped:
            check(not any(not item.get("gitBranch") for item in choices),
                  f"{key}: configuração herdada; é necessária uma variável exclusiva da branch.")
            absent.append(key)
            continue
        check(env_targets(scoped[0]) == ["preview"] and not scoped[0].get("customEnvironmentIds"),
              f"{key}: variável compartilhada com outro ambiente.")
        value, reason = read_preview_value(api, project, key, scoped[0])
        if reason:
            unreadable[key] = reason
            print(f"{key}: {reason}.")
        else:
            values[key] = value
    for key, value in expected.items():
        check(key not in values or values[key] == value, f"{key}: valor de Preview divergente.")
    pin = bool(unreadable) or url_key in absent or previously_pinned
    check(allow_configure or not pin, "Rollback exige prova independente da configuração do Preview anterior.")
    check(allow_configure or not absent, "Faltam variáveis no Preview: " + ", ".join(absent))
    if origin_key not in values:
        expected[origin_key] = origin(prompt(f"{origin_key}: origem HTTPS protegida da branch: "))
    auth_origin = origin(values.get(origin_key, expected.get(origin_key, "")))
    assignment = api.api(f"/v9/projects/{project}/domains/{urlsplit(auth_origin).hostname}")
    check(assignment.get("gitBranch") == BRANCH and assignment.get("verified") is True,
          "O domínio precisa estar verificado e associado à branch de homologação.")
    if url_key not in values:
        expected[url_key] = URL.create(
            "postgresql+psycopg", username=f"{RUNTIME}.{STAGING}",
            password=hidden("Senha runtime do staging (entrada oculta): "),
            host=POOL, port=5432, database="postgres", query={"sslmode": "verify-full"},
        ).render_as_string(hide_password=False)
    raw = values.get(url_key, expected.get(url_key))
    with runtime_connection(raw, certificate):
        pass
    if pin:
        # Configuração do deployment específico; nenhum registro do projeto é alterado.
        overrides = {key: expected[key] for key in (*unreadable, *absent)}
        overrides.update({url_key: raw, prefix + "DATABASE_CA_PEM_BASE64": expected[prefix + "DATABASE_CA_PEM_BASE64"]})
        return auth_origin, overrides, raw
    if absent:
        check(prompt("Para criar somente variáveis ausentes nesta branch, digite CONFIGURAR PREVIEW: ") == "CONFIGURAR PREVIEW",
              "Variáveis de Preview pendentes.")
        for key in absent:
            api.api(f"/v10/projects/{project}/env", data={
                "key": key, "value": expected[key], "target": ["preview"], "type": "encrypted", "gitBranch": BRANCH,
            })
        return verify_env(api, project, certificate, True)
    return auth_origin, {}, raw


def verify_deployment(api, url, project, *, sha=RC, pinned_run=None, branch=BRANCH):
    url = origin(url)
    data = api.api(f"/v13/deployments/{urlsplit(url).hostname}")
    meta = data.get("meta") or {}
    check(data.get("projectId") == project and data.get("target") in (None, "preview"),
          "Deployment fora do projeto Preview autorizado.")
    check(data.get("url") == urlsplit(url).hostname and data.get("readyState") == "READY",
          "Use a URL única de um deployment READY.")
    check((meta.get("githubCommitRef") or meta.get("gitCommitRef")) == branch,
          "Branch do deployment não comprovada.")
    if pinned_run:
        check(meta.get("orbitaRun") == pinned_run and meta.get("orbitaEnv") == "pinned-preview-v1",
              "Este Preview não foi publicado com a configuração verificada deste checkpoint.")
    deployed_sha = meta.get("githubCommitSha") or meta.get("gitCommitSha")
    check(deployed_sha == sha, "SHA do deployment não aprovado.")
    check(set(data.get("regions") or []) == {"gru1"}, "Região exclusiva gru1 não comprovada.")
    return url, data.get("id")


def deployment_alias(api, url):
    data = api.api(f"/v4/aliases/{urlsplit(url).hostname}")
    return data.get("deploymentId") or (data.get("deployment") or {}).get("id")


def recover_deployment(api, project, run_id, *, allow_empty=False, polls=0, on_identified=None):
    payload = api.api("/v7/deployments", projectId=project, limit=10, **{"meta-orbitaRun": run_id})
    items = payload.get("deployments")
    check(isinstance(items, list), "Listagem de deployments incompleta.")
    if not items and not (payload.get("pagination") or {}).get("next"):
        if allow_empty:
            return None
        raise Blocked("Nenhum deployment encontrado para o identificador do ensaio. Confira deploy_cli no checkpoint.")
    matches = [
        item for item in items
        if (item.get("meta") or {}).get("orbitaRun") == run_id
    ]
    check(len(matches) == len(items) == 1 and not (payload.get("pagination") or {}).get("next"),
          "Publicação sem candidato único. Confira o painel antes de retomar.")
    match = matches[0]
    status = match.get("readyState") or match.get("state")
    if on_identified:
        on_identified(match)
    if polls and status in ("BUILDING", "QUEUED", "INITIALIZING", "ANALYZING", "DEPLOYING"):
        time.sleep(5)
        return recover_deployment(api, project, run_id, polls=polls - 1, on_identified=on_identified)
    status_label = status if status in {"READY", "BUILDING", "QUEUED", "INITIALIZING", "ANALYZING", "DEPLOYING", "ERROR", "CANCELED", "BLOCKED"} else "desconhecido"
    check(status == "READY" and match.get("url"),
          f"Deployment do ensaio em estado {status_label}. Consulte os logs antes de retomar.")
    return origin("https://" + match["url"])


def reconcile(api, project, state, explicit, *, save=None):
    recorded = state["steps"].get("preview", {}).get("url")
    candidates = {origin(url) for url in (explicit, recorded, state.get("candidate_url"), state.get("preview_url")) if url}
    check(len(candidates) <= 1, "URLs divergentes no checkpoint.")
    def record(match):
        deployment_id = match.get("uid") or match.get("id")
        if not isinstance(deployment_id, str) or not re.fullmatch(r"dpl_[A-Za-z0-9]+", deployment_id):
            return
        meta = match.get("meta") or {}
        check((meta.get("githubCommitSha") or meta.get("gitCommitSha")) == RC
              and (meta.get("githubCommitRef") or meta.get("gitCommitRef")) == state.get("branch", BRANCH)
              and match.get("target") in (None, "preview")
              and (not state.get("pinned_env") or meta.get("orbitaEnv") == "pinned-preview-v1"),
              "Deployment recuperado diverge da identidade aprovada do ensaio.")
        check(state.get("deployment_id", deployment_id) == deployment_id, "ID de deployment divergente.")
        if save and state.get("deployment_id") != deployment_id:
            state["deployment_id"] = deployment_id
            save()

    remote = recover_deployment(api, project, state["run"], polls=60, on_identified=record if save else None,
                                allow_empty=bool(candidates) or not state.get("deploy_started"))
    check(not remote or not candidates or remote in candidates, "Deployment remoto divergente.")
    candidate = remote or next(iter(candidates), None)
    check(candidate or not (state.get("deployment_id") or state.get("pinned_env") or state.get("suite_started") or
                            any(k in state["steps"] for k in ("preview", "suite", "limpeza"))),
          "Checkpoint de publicação incompleto. Confira a Vercel.")
    return candidate


def deploy_output(value):
    """Extrai apenas campos públicos conhecidos, sem persistir texto arbitrário da CLI."""
    if isinstance(value, bytes):
        value = value.decode("utf-8", errors="replace")
    clean = re.sub(r"\x1b\[[0-?]*[ -/]*[@-~]", "", value or "")
    try:
        payload = json.loads(clean)
    except ValueError:
        payload = {}
    payload = payload if isinstance(payload, dict) else {}
    deployment = payload.get("deployment")
    deployment = deployment if isinstance(deployment, dict) else payload
    urls = set(re.findall(r"(?m)^\s*(https://[a-z0-9-]+\.vercel\.app)/?\s*$", clean))
    url = deployment.get("url")
    if isinstance(url, str):
        url = url if url.startswith("https://") else "https://" + url
        if re.fullmatch(r"https://[a-z0-9-]+\.vercel\.app/?", url):
            urls.add(url.rstrip("/"))
    result = {"bytes_reportados": len(clean.encode("utf-8")), "urls": sorted(urls)}
    deployment_id = deployment.get("id")
    if isinstance(deployment_id, str) and re.fullmatch(r"dpl_[A-Za-z0-9]+", deployment_id):
        result["deployment_id"] = deployment_id
    for label, pattern in {
        "dns": r"hostname could not be resolved|ENOTFOUND|getaddrinfo",
        "autenticacao": r"unauthorized|not logged in|invalid token",
        "confirmacao": r"confirmation required|non.interactive|confirm.*deploy",
        "build_ignorado": r"ignore(d)? build step|build was (ignored|skipped)",
        "timeout": r"timed? out|ETIMEDOUT",
        "skip_domain_em_preview": r"--skip-domain.+only be used with production",
        "argumento": r"unknown option|invalid argument|invalid environment",
        "build_falhou": r"build failed|exited with code",
    }.items():
        if re.search(pattern, clean, re.I):
            result.setdefault("diagnosticos", []).append(label)
    return result


def publish(journal, project_data, scope, cli, overrides=None, *, attempt=None):
    state = journal.state if attempt is None else attempt
    check(not state.get("deploy_started"), "Deploy já iniciado. Retome com -PreviewUrl após conferir a Vercel.")
    checkout = journal.checkout
    verify_package(checkout, journal.files)
    linked = checkout / ".vercel"
    linked.mkdir()
    (linked / "project.json").write_text(json.dumps({
        "orgId": project_data["accountId"], "projectId": project_data["id"],
        "projectName": project_data["name"],
    }), encoding="utf-8")
    env = None
    flags = []
    if overrides:
        env = {**os.environ, **overrides}
        flags = ["--meta", "orbitaEnv=pinned-preview-v1"]
        for key in sorted(overrides):
            flags.extend(("--env", key))
        state["pinned_env"] = True
    command = [
        *cli, "deploy", "--environment=preview", "--scope", scope,
        "--non-interactive", "--no-wait", "--json",
        "--meta", "githubDeployment=1",
        "--meta", f"githubCommitRef={state.get('branch', BRANCH)}",
        "--meta", f"githubCommitSha={RC}",
        "--meta", f"orbitaRun={state['run']}",
        *flags,
    ]
    state["deploy_started"] = True
    diagnostic = state["deploy_cli"] = {"comando": command, "timeout_segundos": 600}
    journal.save()
    try:
        deploy = invoke(command, cwd=checkout, env=env, data="", timeout=600)
    except subprocess.TimeoutExpired as error:
        diagnostic.update(resultado="timeout", stdout=deploy_output(error.stdout), stderr=deploy_output(error.stderr))
        journal.save()
        raise Blocked("A CLI excedeu 600 segundos. Confira deploy_cli no checkpoint e reconcilie pela API.") from None
    except OSError as error:
        diagnostic.update(resultado="falha_local", errno=error.errno, winerror=getattr(error, "winerror", None))
        journal.save()
        raise Blocked("Falha ao iniciar a CLI. Confira deploy_cli no checkpoint.") from None
    finally:
        if env is not None:
            env.clear()
    stdout, stderr = deploy_output(deploy.stdout), deploy_output(deploy.stderr)
    diagnostic.update(codigo=deploy.returncode, stdout=stdout, stderr=stderr)
    urls = stdout["urls"]
    journal.save()
    check("skip_domain_em_preview" not in stderr.get("diagnosticos", []),
          "A CLI rejeitou --skip-domain em Preview. A opção é exclusiva de produção.")
    check(deploy.returncode == 0 and len(urls) == 1,
          f"Vercel CLI terminou com código {deploy.returncode} e {len(urls)} URL(s) no stdout. "
          "Confira deploy_cli no checkpoint e reconcilie pela API.")
    state["candidate_url"] = urls[0]
    journal.save()
    return urls[0]


SUITE_GROUPS = {
    "readiness_catalogo_latencia", "autenticacao", "equipe_configuracoes_relatorios_avaliacoes",
    "permissoes", "pedidos_adicionais_concorrencia_idempotencia",
    "desktop_mobile_temas_acessibilidade_whatsapp_simulado",
}


def reconcile_evidence(journal):
    state = journal.state
    steps = state["steps"]
    approved = all(steps.get(key, {}).get("status") == "aprovado" for key in ("suite", "limpeza"))
    path = journal.path / "suite.json"
    if not approved and (not path.is_file() or steps.get("limpeza", {}).get("contas_inativas") != 2
                         or state.get("qa_accounts_pending") or steps.get("suite", {}).get("status") == "reprovado"):
        return False
    check(path.is_file(), "suite.json ausente para a suíte aprovada. Recupere a evidência original.")
    raw = path.read_bytes()
    evidence = json.loads(raw)
    proof = {
        "run": state["run"], "unique": state.get("preview_url"), "origin": state.get("alias"),
    }
    valid = (
        (evidence.get("contexto") == proof or
         ("contexto" not in evidence and approved and
          all(steps[k].get("arquivo") == "suite.json" for k in ("suite", "limpeza"))))
        and steps.get("preview", {}).get("status") == "aprovado"
        and bool(proof["unique"] and proof["origin"] and state.get("deployment_id"))
        and steps.get("limpeza", {}).get("contas_inativas") == 2
        and not state.get("qa_accounts_pending")
        and evidence.get("cleanup") is True
        and evidence.get("results") == dict.fromkeys(SUITE_GROUPS, "aprovado")
        and all(evidence.get("protecao_" + k, {}).get("comprovada") is True
                and evidence.get("readiness_" + k, {}).get("status") == 200 for k in ("deployment", "alias"))
        and all(evidence.get("viewport_" + k) == {"violations": 0, "page_errors": 0} for k in ("390", "1366"))
    )
    digest = hashlib.sha256(raw).hexdigest()
    previous = steps.get("suite", {}).get("evidencia_sha256")
    if not valid or previous and digest != previous:
        check(not approved, "suite.json diverge do checkpoint aprovado. Recupere a evidência original.")
        return False
    steps.setdefault("suite", {}).update(status="aprovado", arquivo="suite.json", evidencia_sha256=digest)
    steps["limpeza"].update(status="aprovado", arquivo="suite.json")
    state.pop("suite_started", None)
    if state.get("interrupcao") in ("Use contas distintas", "Use contas distintas.") or state.get("fase_interrupcao") == "suite":
        state.pop("interrupcao", None)
        state.pop("fase_interrupcao", None)
    journal.save()
    return True


ACCEPTANCE_ITEMS = {
    "lgpd": {"finalidade_base_legal", "retencao_descarte", "acesso_titulares", "acessos_temporarios_encerrados"},
    "whatsapp_real": {"android", "ios", "desktop", "web", "copia_sem_envio"},
}


def finish_acceptances(journal):
    verified = []
    for name in ("neon", "lgpd", "whatsapp_real"):
        journal.phase = name
        try:
            if name == "neon":
                attest_neon(journal)
            else:
                attest(journal, name)
        except (Blocked, OSError, ValueError):
            print(f"{name}: evidência ou confirmação pendente.")
            journal.step(name, "bloqueado")
        else:
            if journal.state["steps"].get(name, {}).get("status") == "aprovado":
                verified.append(name)
        if journal.state.get("fase_interrupcao") in verified:
            journal.state.pop("interrupcao", None)
            journal.state.pop("fase_interrupcao", None)
            journal.save()


def attest(journal, name):
    previous = journal.state["steps"].get(name, {})
    if previous.get("status") == "aprovado" and (name != "whatsapp_real" or previous.get("rc") == RC):
        return
    path = prompt(f"Caminho do JSON sanitizado de {name} (Enter para manter bloqueado): ").strip().strip('"')
    if not path:
        journal.step(name, "bloqueado")
        return
    path = Path(path).expanduser()
    check(path.is_file() and path.stat().st_size <= 4096, f"Evidência {name} inválida.")
    raw = path.read_bytes()
    record = json.loads(raw)
    fields = {"referencia", "verificacoes"}
    if name == "whatsapp_real":
        fields.add("rc")
        check(isinstance(record, dict) and record.get("rc") == RC,
              "Aceite WhatsApp ausente ou de outra RC.")
    check(isinstance(record, dict) and set(record) == fields
          and isinstance(record["referencia"], str) and re.fullmatch(r"[A-Za-z0-9_-]{3,64}", record["referencia"])
          and isinstance(record["verificacoes"], dict)
          and set(record["verificacoes"]) == ACCEPTANCE_ITEMS[name]
          and all(value is True for value in record["verificacoes"].values()),
          f"Checklist {name} incompleto.")
    check(prompt(f"Após verificar os registros de {name}, digite ACEITE CONFERIDO: ") == "ACEITE CONFERIDO",
          f"Conferência humana de {name} pendente.")
    journal.step(name, "aprovado", evidencia_sha256=hashlib.sha256(raw).hexdigest(), atestacao_operador=True, rc=RC)


def attest_neon(journal):
    if journal.state["steps"].get("neon", {}).get("status") == "aprovado":
        return
    evidence_path = prompt("Caminho do JSON sanitizado da revogação Neon (Enter para manter bloqueado): ").strip().strip('"')
    if not evidence_path:
        journal.step("neon", "bloqueado")
        return
    path = Path(evidence_path).expanduser()
    check(path.is_file() and path.stat().st_size <= 4096, "Evidência Neon inválida.")
    raw = path.read_bytes()
    record = json.loads(raw)
    check(isinstance(record, dict) and set(record) == {"operation_id", "revoked_at", "consumers_migrated"}
          and record["consumers_migrated"] is True
          and isinstance(record["operation_id"], str)
          and re.fullmatch(r"[A-Za-z0-9_-]{3,64}", record["operation_id"])
          and isinstance(record["revoked_at"], str)
          and re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z", record["revoked_at"]),
          "Formato da evidência Neon inválido.")
    revoked_at = datetime.fromisoformat(record["revoked_at"].replace("Z", "+00:00"))
    check(revoked_at <= datetime.now(timezone.utc), "Data da revogação Neon ainda não ocorreu.")
    check(prompt("Se conferiu o registro na fonte autorizada, digite NEON CONFERIDO: ") == "NEON CONFERIDO",
          "Evidência Neon aguarda conferência na fonte.")
    journal.step("neon", "aprovado", evidencia_sha256=hashlib.sha256(raw).hexdigest(), atestacao_operador=True)


def record_qa_retirement(journal, accounts):
    retired = accounts.retire()
    journal.state.pop("qa_accounts_pending", None)
    journal.step("limpeza", "bloqueado", **retired)
    return retired


def recover_qa_accounts(journal, connect):
    if journal.state.get("qa_accounts_pending"):
        with connect() as db:
            accounts = QAAccounts(db, journal.state["run"])
            with accounts.exclusive():
                record_qa_retirement(journal, accounts)


def suite(journal, url, project_origin, connect, *, isolated_bypass=None, alias_bypass=None):
    isolated = isolated_bypass is not None
    approved_bypass = isolated_bypass if isolated else alias_bypass
    result_path = journal.path / ("suite-isolada.json" if isolated else "suite.json")
    if journal.state.get("suite_started") and not journal.state.get("qa_accounts_managed"):
        check(prompt("Revogue as sessões das contas QA da tentativa anterior e digite SESSOES REVOGADAS: ") == "SESSOES REVOGADAS",
              "Sessões legadas pendentes.")
    for previous in (result_path, *journal.path.glob("cardapio-*.png")):
        if previous.is_file():
            previous.rename(previous.with_name(uuid4().hex + "-" + previous.name))
    check(approved_bypass is not None or prompt("Confirme o provisionamento das contas QA no staging e o uso de dados fictícios digitando QA FICTICIO: ") == "QA FICTICIO",
          "Testes remotos exigem contas e dados fictícios autorizados.")
    payload = {
        "unique": url, "origin": project_origin, "run": journal.state["run"],
        "directory": str(journal.path),
    }
    try:
        payload["isolated"] = isolated
        payload["verifyCheckout"] = approved_bypass is not None
        payload["bypass"] = approved_bypass if approved_bypass is not None else hidden("Token de automação do Preview (entrada oculta): ")
        check(payload["bypass"], "Token de automação do Preview ausente.")
        with connect() as db:
            accounts = QAAccounts(db, journal.state["run"])
            with accounts.exclusive():
                journal.state["qa_accounts_pending"] = True
                journal.state["qa_accounts_managed"] = True
                journal.state["suite_started"] = True
                journal.step("limpeza", "bloqueado", contas_qa="pendentes")
                try:
                    accounts.provision(payload)
                    browser = invoke(["node", "tools/homologacao-v9812.mjs"], data=json.dumps(payload), timeout=300)
                finally:
                    payload.clear()
                    retired = record_qa_retirement(journal, accounts)
    finally:
        payload.clear()
    check(result_path.exists(), "Suíte sem relatório. Confira Node, npm ci, Chromium e sessões temporárias.")
    evidence = json.loads(result_path.read_text(encoding="utf-8"))
    if isolated:
        journal.state["suite_isolada"] = {
            "url": url, "status": "aprovado" if browser.returncode == 0 else "reprovado",
            "limpeza": evidence.get("cleanup") is True, "arquivo": result_path.name,
            "sha256": hashlib.sha256(result_path.read_bytes()).hexdigest(),
        }
        if evidence.get("cleanup") is True:
            journal.state.pop("suite_started", None)
        journal.save()
        check(browser.returncode == 0, "Suíte isolada reprovada. Confira suite-isolada.json.")
        return
    journal.step("suite", "aprovado" if browser.returncode == 0 else "reprovado", arquivo="suite.json")
    if evidence.get("cleanup") is True:
        journal.state.pop("suite_started", None)
    journal.step("limpeza", "aprovado" if evidence.get("cleanup") is True else "bloqueado",
                 arquivo="suite.json", **retired)


def rollback(api, journal, project, alias, approved):
    candidate = journal.state.get("preview_url")
    check(candidate, "O checkpoint não contém candidato previamente verificado.")
    previous, previous_id = verify_deployment(api, approved, project)
    _, candidate_id = verify_deployment(api, candidate, project)
    check(previous_id and candidate_id and previous_id != candidate_id, "Destino de rollback inválido.")
    current = deployment_alias(api, alias)
    require_protection(previous, "deployment_rollback", journal)
    if current != previous_id:
        check(current == candidate_id, "O alias não aponta para o candidato deste ensaio.")
        check(prompt("Para reassociar somente o alias protegido da homologação, digite REVERTER PREVIEW: ") == "REVERTER PREVIEW",
              "Rollback não autorizado.")
        api.api(f"/v2/deployments/{previous_id}/aliases", data={"alias": urlsplit(alias).hostname})
    check(deployment_alias(api, alias) == previous_id, "Rollback sem confirmação do destino.")
    require_protection(alias, "alias_rollback", journal)
    journal.state["rollback_url"] = previous
    journal.save()


def cli_for_vercel():
    # No Windows, execute o entrypoint JavaScript do shim npm sem shell nem interpolação.
    entry = shutil.which("vercel")
    check(entry, "Instale a CLI oficial Vercel e autentique-a antes de publicar.")
    if os.name == "nt":
        package = Path(entry).parent / "node_modules/vercel/package.json"
        check(package.is_file(), "Use a instalação global npm da CLI oficial da Vercel.")
        binary = json.loads(package.read_text(encoding="utf-8"))["bin"]
        binary = binary["vercel"] if isinstance(binary, dict) else binary
        node = shutil.which("node")
        check(node and (package.parent / binary).is_file(), "Confira Node e instalação da CLI Vercel.")
        return [node, str(package.parent / binary)]
    return [entry]


def resume_deploy(journal):
    """Reconcilia um upload anterior pela sessão autenticada da CLI."""
    state = journal.state
    check(state.get("deploy_started"), "O checkpoint ainda não registrou uma tentativa de deploy.")
    scope = state.get("scope", "")
    check(re.fullmatch(r"[A-Za-z0-9_-]+", scope), "Slug Vercel ausente no checkpoint.")
    project = state.get("vercel_project", "")
    check(re.fullmatch(r"prj_[A-Za-z0-9]+", project), "Projeto Vercel ausente no checkpoint.")
    cli = cli_for_vercel()

    class ReadOnlyVercel:
        team = state.get("vercel_team")

        def api(self, path, **params):
            command = [*cli, "api", path, "--scope", scope, "--method", "GET", "--raw"]
            for key, value in params.items():
                command.extend(("--query", f"{key}={value}"))
            result = invoke(command, data="")
            check(result.returncode == 0, f"Falha na consulta Vercel. Código da CLI {result.returncode}.")
            try:
                payload = json.loads(result.stdout)
            except ValueError:
                raise Blocked("Resposta da consulta Vercel inválida.") from None
            check(isinstance(payload, dict), "Resposta da consulta Vercel inválida.")
            return payload

    api = ReadOnlyVercel()
    project_config(api, project)
    url = reconcile(api, project, state, None, save=journal.save)
    check(url, "Nenhuma URL de Preview reconciliada.")
    url, deployment_id = verify_deployment(api, url, project, pinned_run=state["run"] if state.get("pinned_env") else None,
                                           branch=state.get("branch", BRANCH))
    check(deployment_id and state.get("deployment_id", deployment_id) == deployment_id, "ID de deployment divergente.")
    state.update(candidate_url=url, deployment_id=deployment_id)
    journal.save()
    print(f"Preview READY reconciliado. {deployment_id} {url}")


def run(journal, args):
    check(git("branch", "--show-current") == BRANCH and not git("status", "--porcelain"),
          "Use a branch homologação atualizada e limpa.")
    git("merge-base", "--is-ancestor", RC, "HEAD")
    state = journal.state
    closing_only = not (args.rollback or args.preview or args.rotate_owner or args.retire_runtime or getattr(args, "rotate_runtime", False))
    owner_done = state["steps"].get("rotacao_owner", {}).get("status") == "aprovado"
    if closing_only and (not args.rotate_database_owner or owner_done) and reconcile_evidence(journal):
        finish_acceptances(journal)
        return
    with ExitStack() as stack:
        if not (args.rollback or args.retire_runtime or args.rotate_database_owner or getattr(args, "rotate_runtime", False)):
            if not all(state["steps"].get(k, {}).get("status") == "aprovado" for k in ("suite", "limpeza")):
                probe = ("require('axe-core');require('@playwright/test').chromium.launch()"
                         ".then(b=>b.close()).catch(()=>process.exit(1))")
                check(shutil.which("node") and invoke(["node", "-e", probe]).returncode == 0,
                      "Confira Node, npm ci e Chromium do Playwright.")
            if not (args.preview or state.get("candidate_url") or state.get("preview_url") or state.get("deploy_started")):
                journal.cli = cli_for_vercel()
                check(invoke([*journal.cli, "whoami"], data="").returncode == 0, "Confira a sessão da CLI Vercel.")
                journal.checkout = stack.enter_context(prepare(journal))
        authenticated_run(journal, args)


def authenticated_run(journal, args):
    state = journal.state
    path = Path(prompt("Caminho da CA oficial do pooler staging: ").strip().strip('"')).expanduser().resolve()
    check(path.is_file() and path.stat().st_size <= 100_000 and b"-----BEGIN CERTIFICATE-----" in path.read_bytes(),
          "CA PEM oficial inválida.")
    if not args.rollback:
        verify_rotation(journal, path, already_done=args.rotation_already_done)

    if not state.get("vercel_team"):
        team = prompt("ID da equipe Vercel (team_…): ").strip()
        project = prompt("ID do projeto administrativo Vercel (prj_…): ").strip()
        check(re.fullmatch(r"team_[A-Za-z0-9]+", team) and re.fullmatch(r"prj_[A-Za-z0-9]+", project),
              "IDs Vercel inválidos.")
        state.update(vercel_team=team, vercel_project=project)
        journal.save()
    token_prompt = "Cofre Órbita 088 / STAGING / Vercel / token de API da equipe: "
    api = Vercel(hidden(token_prompt), state["vercel_team"])
    try:
        run_preview(journal, args, path, api)
    finally:
        api.token = None


def run_preview(journal, args, path, api):
    state = journal.state
    project = state["vercel_project"]
    config = project_config(api, project)
    if getattr(args, "rotate_runtime", False):
        rotate_runtime(journal, path, api, project, config)
        finish_acceptances(journal)
        return
    if args.retire_runtime:
        cutover_runtime(journal, args.retire_runtime, path, api, project)
        finish_acceptances(journal)
        return
    if args.rotate_database_owner:
        check(reconcile_evidence(journal) and not state.get("rollback_url"),
              "Recupere o checkpoint aprovado antes da rotação OWNER.")
        alias = origin(state["alias"])
        url, deployment_id = verify_deployment(
            api, state["preview_url"], project, pinned_run=state["run"] if state.get("pinned_env") else None,
        )
        check(deployment_id == state["deployment_id"] and deployment_alias(api, alias) == deployment_id,
              "O alias não aponta para o Preview aprovado.")
        require_protection(url, "owner_deployment", journal)
        require_protection(alias, "owner_alias", journal)
        rotate_verified_database_owner(journal, url, alias, path)
        finish_acceptances(journal)
        return
    candidate = None
    if not args.rollback:
        check(not state.get("rollback_url"), "Ensaio revertido. Use outro diretório para novo aceite.")
        candidate = reconcile(api, project, state, args.preview, save=journal.save)
    alias, overrides, runtime_url = verify_env(api, project, path, not args.rollback, previously_pinned=bool(state.get("pinned_env")))

    def connect():
        return runtime_connection(runtime_url, path)

    try:
        recover_qa_accounts(journal, connect)
        run_validated_preview(journal, args, api, project, config, alias, overrides, candidate, connect)
    except QAAccountError as error:
        raise Blocked(str(error)) from None
    finally:
        overrides.clear()


def database_secret(role, status):
    return hidden(f"Cofre Órbita 088 / STAGING / PostgreSQL / {role} / senha {status}: ")


def authorize_pooler_drain(role, pids):
    listed = ", ".join(map(str, pids))
    return prompt(
        f"{role}: sessões ociosas do Supavisor sem transação, PID(s) {listed}. "
        "Com os consumidores pausados, digite DRENAR SUPAVISOR para encerrar somente essas sessões: "
    ) == "DRENAR SUPAVISOR"


def runtime_preview_values(alias, certificate, role, password, marker):
    dsn = URL.create(
        "postgresql+psycopg", username=f"{role}.{STAGING}", password=password,
        host=POOL, port=5432, database="postgres",
        query={"sslmode": "verify-full", "application_name": marker},
    ).render_as_string(hide_password=False)
    return {"MISSION_CONTROL_" + key: value for key, value in {
        "DATABASE_URL": dsn,
        "DATABASE_CA_PEM_BASE64": base64.b64encode(certificate.read_bytes()).decode("ascii"),
        "DATABASE_SCHEMA": "mission_control", "DATABASE_POOL_SIZE": "1", "DATABASE_MAX_OVERFLOW": "1",
        "AUTH_SECURE_COOKIE": "true", "CORS_ORIGINS": "[]", "PUBLIC_CATALOG_ENABLED": "true",
        "AUTH_ORIGIN": alias,
    }.items()}


def prepare_runtime_successor(journal, attempt, db, certificate, config, alias):
    if attempt.get("deploy_started"):
        return
    role, marker = attempt["role"], attempt["marker"]
    password = database_secret(role, "nova")
    check(len(password) >= 24, "Guarde no cofre a senha exclusiva da sucessora com pelo menos 24 caracteres.")
    try:
        if not attempt.get("grants"):
            provision_runtime_successor(db, role, password, marker)
            with connection(database_secret(OWNER, "nova"), certificate, OWNER) as owner:
                grant_runtime_successor(owner, role, marker)
            attempt["grants"] = True
            journal.save()
        with connection(password, certificate, role):
            pass
        attempt["tls"] = True
        cli = cli_for_vercel()
        check(invoke([*cli, "whoami"], data="").returncode == 0, "Confira a sessão da CLI Vercel.")
        scope = journal.state.get("scope") or prompt("Slug da equipe Vercel autorizada: ").strip()
        check(re.fullmatch(r"[a-zA-Z0-9_-]+", scope), "Slug da equipe Vercel inválido.")
        journal.state["scope"] = scope
        values = runtime_preview_values(alias, certificate, role, password, marker)
        try:
            with prepare(journal) as checkout:
                journal.checkout = checkout
                publish(journal, config, scope, cli, values, attempt=attempt)
        finally:
            values.clear()
    finally:
        del password


def prove_successor(journal, attempt, db, certificate, url, alias, bypass, successor_id):
    proof = {"deployment_id": successor_id, "role": attempt["role"], "metodo": "bloqueio_linha_qa"}
    if attempt.get("prova_conexao") == proof and not attempt.get("qa_pending"):
        return
    can_lock = db.execute(
        "SELECT has_schema_privilege(current_user, 'mission_control', 'USAGE') "
        "AND has_table_privilege(current_user, 'mission_control.admin_users', 'SELECT') "
        "AND has_table_privilege(current_user, 'mission_control.admin_users', 'UPDATE') "
        "AND has_table_privilege(current_user, 'mission_control.admin_audit', 'SELECT')"
    ).fetchone() == (True,)
    with ExitStack() as stack:
        lock_db = db
        if not can_lock or attempt.get("qa_pending"):
            lock_db = stack.enter_context(connection(database_secret(attempt["role"], "nova"), certificate, attempt["role"]))
        if attempt.get("qa_pending"):
            predecessor = QAAccounts(lock_db, attempt["run"])
            with predecessor.exclusive():
                attempt.update(predecessor.retire())
                attempt.pop("qa_pending", None)
                journal.save()
        opener = build_opener(NoRedirect())
        request = Request(url + "/api/v1/catalog", headers={
            "x-vercel-protection-bypass": bypass, "Accept": "application/json",
        })
        try:
            with opener.open(request, timeout=12) as response:
                check(response.status == 200 and bool(json.load(response).get("release_id")),
                      "Catálogo publicado não confirmado no sucessor.")
        except HTTPError as error:
            error.close()
            raise Blocked(f"Catálogo autenticado do sucessor retornou HTTP {error.code}.") from None
        accounts = QAAccounts(lock_db, journal.state["run"])
        with accounts.exclusive():
            prove_runtime_login(
                db, lock_db, accounts, attempt["role"],
                lambda email: probe_inactive_login(build_opener(NoRedirect()), url, alias, bypass, email),
            )
    attempt["prova_conexao"] = proof
    attempt["smoke"] = True
    journal.save()


def set_preview_alias(api, alias, deployment_id):
    api.api(f"/v2/deployments/{deployment_id}/aliases", data={"alias": urlsplit(alias).hostname})
    for _ in range(10):
        if deployment_alias(api, alias) == deployment_id:
            return
        time.sleep(1)
    raise Blocked("A Vercel ainda não confirmou a transferência do alias.")


def finish_runtime_cutover(journal, attempt, db, api, url, alias, bypass, successor_id):
    state = journal.state
    original_id = state["deployment_id"]
    current = deployment_alias(api, alias)
    check(current in (original_id, successor_id), "Outro deployment assumiu o alias durante o ensaio.")
    if current == successor_id and not attempt.get("cutover_started"):
        set_preview_alias(api, alias, original_id)
        raise Blocked("A Vercel moveu o alias antes da aprovação. O vínculo anterior foi restabelecido.")
    check(attempt.get("smoke") is True and not attempt.get("qa_pending")
          and attempt.get("prova_conexao") == {
              "deployment_id": successor_id, "role": attempt["role"], "metodo": "bloqueio_linha_qa",
          },
          "Testes e limpeza da sucessora devem estar aprovados antes da transferência.")
    if current == original_id:
        check(not attempt.get("revocation_started"), "Preview anterior requer conferência após a tentativa de revogação.")
        check(prompt("Preview sucessor testado. Para mover o alias de homologação, digite TRANSFERIR ALIAS: ")
              == "TRANSFERIR ALIAS", "Transferência aguarda autorização.")
    try:
        if current == original_id:
            check(deployment_alias(api, alias) == original_id, "O alias mudou durante a autorização.")
            attempt["cutover_started"] = True
            journal.save()
            set_preview_alias(api, alias, successor_id)
        require_protection(alias, "runtime_alias", journal)
        verify_runtime_preview(lambda: build_opener(NoRedirect()), url, alias, bypass)
        verify_runtime_role(db, RUNTIME, attempt["role"])
        check(prompt("Após migrar e pausar todos os consumidores antigos, digite REVOGAR RUNTIME: ")
              == "REVOGAR RUNTIME", "Revogação aguarda autorização.")
        drained = drain_pooler_residuals(db, RUNTIME, authorize_pooler_drain)
        check(deployment_alias(api, alias) == successor_id, "O alias mudou antes da revogação.")
        attempt["revocation_started"] = True
        attempt["sessoes_pooler_drenadas"] = attempt.get("sessoes_pooler_drenadas", 0) + drained
        journal.save()
        retire_runtime(db, RUNTIME)
        verify_runtime_preview(lambda: build_opener(NoRedirect()), url, alias, bypass)
        check(deployment_alias(api, alias) == successor_id, "O alias mudou após a revogação.")
    except (Exception, KeyboardInterrupt):
        # The original can still serve the alias before the revocation boundary.
        if not attempt.get("revocation_started") and deployment_alias(api, alias) == successor_id:
            set_preview_alias(api, alias, original_id)
        raise
    if state.get("fase_interrupcao") == "rotacao_runtime":
        state.pop("interrupcao", None)
        state.pop("fase_interrupcao", None)
    journal.step("rotacao_runtime", "aprovado", sucessor=url, tls_verify_full=True, login_antigo=False,
                 sessoes_pooler_drenadas=attempt["sessoes_pooler_drenadas"])


def rotate_runtime(journal, certificate, api, project, config):
    journal.phase = "rotacao_runtime"
    state = journal.state
    check(reconcile_evidence(journal) and not state.get("rollback_url"),
          "Recupere as evidências do Preview aprovado antes da troca.")
    check(state["steps"].get("rotacao_owner", {}).get("status") == "aprovado",
          "A rotação do OWNER do staging precisa estar aprovada.")
    if state["steps"].get("rotacao_runtime", {}).get("status") == "aprovado":
        return
    alias = origin(state["alias"])
    assignment = api.api(f"/v9/projects/{project}/domains/{urlsplit(alias).hostname}")
    check(assignment.get("gitBranch") == BRANCH and assignment.get("verified") is True,
          "O alias autorizado precisa pertencer à branch de homologação.")
    _, original_id = verify_deployment(api, state["preview_url"], project)
    check(original_id == state["deployment_id"], "O deployment aprovado diverge do checkpoint.")
    attempt = state.get("runtime_preparacao")
    if not attempt:
        check(deployment_alias(api, alias) == original_id, "O alias diverge do deployment aprovado.")
        check(prompt("Para preparar uma sucessora isolada no staging, digite PREPARAR RUNTIME: ") == "PREPARAR RUNTIME",
              "Preparação da sucessora aguarda autorização.")
        identifier = uuid4()
        attempt = {
            "run": str(identifier), "role": "mission_control_runtime_" + identifier.hex[:12],
            "branch": "qa/runtime-" + identifier.hex, "marker": "orbita-qa-" + identifier.hex,
        }
        state["runtime_preparacao"] = attempt
        journal.save()
    check(re.fullmatch(r"qa/runtime-[0-9a-f]{32}", attempt.get("branch", "")),
          "A sucessora precisa de metadata de branch isolada.")
    verify_preview_env_scope(preview_env(api, project), attempt["branch"])
    bypass = hidden("Cofre Órbita 088 / STAGING / Vercel / token de automação do Preview: ")
    check(bool(bypass), "Token de automação ausente.")
    try:
        require_protection(alias, "runtime_alias", journal)
        with connection(database_secret("postgres", "atual"), certificate, "postgres") as db:
            if not attempt.get("deploy_started"):
                check(deployment_alias(api, alias) == original_id, "O alias mudou antes de preparar o sucessor.")
                require_protection(state["preview_url"], "runtime_rollback", journal)
                verify_runtime_preview(lambda: build_opener(NoRedirect()), state["preview_url"], alias, bypass)
                prepare_runtime_successor(journal, attempt, db, certificate, config, alias)
            candidate = recover_deployment(api, project, attempt["run"], polls=60)
            check(not attempt.get("candidate_url") or candidate == attempt["candidate_url"],
                  "A resposta da CLI e o deployment encontrado divergem.")
            url, successor_id = verify_deployment(api, candidate, project, pinned_run=attempt["run"], branch=attempt["branch"])
            check(attempt.get("tls") and original_id != successor_id, "Preview sucessor ou TLS sem comprovação.")
            current = deployment_alias(api, alias)
            check(current in (original_id, successor_id), "A vinculação do alias mudou.")
            if current == successor_id and not attempt.get("cutover_started"):
                set_preview_alias(api, alias, original_id)
                raise Blocked("A Vercel moveu o alias antes da aprovação. O vínculo anterior foi restabelecido.")
            require_protection(url, "runtime_sucessor", journal)
            verify_runtime_preview(lambda: build_opener(NoRedirect()), url, alias, bypass)
            verify_runtime_role(db, RUNTIME, attempt["role"])
            prove_successor(journal, attempt, db, certificate, url, alias, bypass, successor_id)
            finish_runtime_cutover(journal, attempt, db, api, url, alias, bypass, successor_id)
    except (RotationError, StageError, QAAccountError) as error:
        raise Blocked(str(error)) from None
    finally:
        del bypass


def cutover_runtime(journal, candidate, certificate, api, project):
    journal.phase = "rotacao_runtime"
    check(reconcile_evidence(journal), "Recupere a aprovação do Preview anterior antes da troca.")
    state = journal.state
    alias = origin(state["alias"])
    assignment = api.api(f"/v9/projects/{project}/domains/{urlsplit(alias).hostname}")
    check(assignment.get("gitBranch") == BRANCH and assignment.get("verified") is True,
          "O alias sucessor não pertence à branch de homologação.")
    url, deployment_id = verify_deployment(api, candidate, project)
    check(deployment_id != state.get("deployment_id") and deployment_alias(api, alias) == deployment_id,
          "O alias precisa apontar para outro Preview protegido da mesma RC.")
    require_protection(url, "runtime_sucessor", journal)
    require_protection(alias, "runtime_alias", journal)
    previous = state["steps"].get("rotacao_runtime", {})
    if previous.get("status") == "aprovado" and previous.get("sucessor") == url:
        return
    verified = previous.get("runtime_sucessora_verificada", {})
    same_target = verified.get("deployment_id") == deployment_id
    successor = verified["role"] if same_target else prompt("Role runtime sucessora do staging: ").strip()
    marker = verified["application_name"] if same_target else prompt("application_name configurado no deployment sucessor: ").strip()
    check(re.fullmatch(r"mission_control_runtime_[a-z0-9_]{1,30}", successor)
          and re.fullmatch(r"orbita-qa-[0-9a-f]{32}", marker), "Role ou marcador de runtime inválidos.")
    bypass = hidden("Token de automação do Preview sucessor: ")
    check(bool(bypass), "Token de automação ausente.")

    def opener():
        return build_opener(NoRedirect())

    try:
        if not same_target:
            with connection(database_secret(successor, "nova"), certificate, successor):
                pass
        verify_runtime_preview(opener, url, alias, bypass)
        with connection(database_secret("postgres", "atual"), certificate, "postgres") as db:
            verify_runtime_role(db, RUNTIME, successor, marker)
            verified = {"deployment_id": deployment_id, "role": successor, "application_name": marker}
            drained = previous.get("sessoes_pooler_drenadas", 0) if same_target else 0
            journal.step("rotacao_runtime", "bloqueado", sucessor=url, sessoes_pooler_drenadas=drained,
                         runtime_sucessora_verificada=verified)
            check(prompt("Confirme que todos os consumidores migraram. Para bloquear a role antiga, digite REVOGAR RUNTIME: ") == "REVOGAR RUNTIME",
                  "Revogação runtime aguarda autorização.")
            check(deployment_alias(api, alias) == deployment_id, "O alias mudou durante a verificação.")
            drained += drain_pooler_residuals(db, RUNTIME, authorize_pooler_drain)
            journal.step("rotacao_runtime", "bloqueado", sucessor=url, sessoes_pooler_drenadas=drained,
                         runtime_sucessora_verificada=verified)
            retire_runtime(db, RUNTIME)
        verify_runtime_preview(opener, url, alias, bypass)
        check(deployment_alias(api, alias) == deployment_id, "O alias mudou após a revogação.")
        if state.get("fase_interrupcao") == "rotacao_runtime":
            state.pop("interrupcao", None)
            state.pop("fase_interrupcao", None)
        journal.step("rotacao_runtime", "aprovado", sucessor=url, tls_verify_full=True, login_antigo=False,
                     sessoes_pooler_drenadas=drained, runtime_sucessora_verificada=verified)
    except RotationError as error:
        raise Blocked(str(error)) from None
    finally:
        del bypass


def rotate_verified_database_owner(journal, url, alias, certificate):
    journal.phase = "rotacao_owner"
    previous = journal.state["steps"].get("rotacao_owner", {})
    if previous.get("status") == "aprovado":
        return
    resuming = previous.get("troca_iniciada")
    if not resuming:
        check(prompt("Com os consumidores de migração pausados, digite ROTACIONAR OWNER DB: ")
              == "ROTACIONAR OWNER DB", "Rotação do owner de banco aguarda autorização.")
    new = database_secret(OWNER, "nova")
    check(len(new) >= 24 and (resuming or new == database_secret(OWNER, "nova (confirmação)")),
          "A confirmação da senha do owner de banco diverge ou é curta.")
    bypass = hidden("Token de automação do Preview: ")
    check(bool(bypass), "Token de automação ausente.")

    def opener():
        return build_opener(NoRedirect())

    drained = previous.get("sessoes_pooler_drenadas", 0)
    try:
        verify_runtime_preview(opener, url, alias, bypass)
        if resuming:
            # Após resposta incerta, aceite somente prova da senha nova. Uma
            # falha demanda conferência humana, sem segunda troca às cegas.
            with connection(new, certificate, OWNER):
                pass
        else:
            # A autorização e a credencial de postgres bastam para ALTER ROLE.
            # Abrir a sessão com a senha antiga deixaria outro backend no pool.
            with connection(database_secret("postgres", "atual"), certificate, "postgres") as db:
                drained += drain_pooler_residuals(db, OWNER, authorize_pooler_drain)
                journal.step("rotacao_owner", "bloqueado", troca_iniciada=True, sessoes_pooler_drenadas=drained)
                try:
                    rotate_database_owner(db, OWNER, new)
                except RotationError:
                    journal.step("rotacao_owner", "bloqueado", sessoes_pooler_drenadas=drained)
                    raise
            with connection(new, certificate, OWNER):
                pass
        verify_runtime_preview(opener, url, alias, bypass)
        if journal.state.get("fase_interrupcao") == "rotacao_owner":
            journal.state.pop("interrupcao", None)
            journal.state.pop("fase_interrupcao", None)
        journal.step("rotacao_owner", "aprovado", tls_verify_full=True, readiness=True, sessoes_pooler_drenadas=drained)
    except RotationError as error:
        raise Blocked(str(error)) from None
    finally:
        del new, bypass


def rotate_verified_owner(journal, url, alias, connect):
    journal.phase = "rotacao_owner_app"
    check(journal.state["steps"].get("suite", {}).get("status") == "aprovado",
          "Conclua a suíte do Preview antes de rotacionar o OWNER.")
    check(prompt("Autorize a troca somente do OWNER permanente no staging: digite ROTACIONAR OWNER: ") == "ROTACIONAR OWNER",
          "Rotação do OWNER aguarda autorização.")
    email = hidden("E-mail do OWNER staging: ")
    current = hidden("Senha atual ou anterior do OWNER: ")
    new = hidden("Nova senha já guardada no cofre local: ")
    check(new == hidden("Repita a nova senha: "), "A confirmação da senha do OWNER diverge.")
    bypass = hidden("Token de automação do Preview: ")
    check(bool(bypass), "Token de automação ausente.")
    journal.step("rotacao_owner_app", "bloqueado")
    try:
        with connect() as db:
            user_id, email = rotate_owner(db, email, current, new)
        verify_owner_preview(lambda handler: build_opener(NoRedirect(), handler), url, alias,
                             bypass, user_id, email, new)
        if journal.state.get("fase_interrupcao") == "rotacao_owner_app":
            journal.state.pop("interrupcao", None)
            journal.state.pop("fase_interrupcao", None)
        journal.step("rotacao_owner_app", "aprovado", staging=True, readiness=True, login=True)
    except RotationError as error:
        raise Blocked(str(error)) from None
    finally:
        del email, current, new, bypass


def validate_candidate(journal, api, project, candidate, *, pinned):
    state = journal.state
    url, deployment_id = verify_deployment(api, candidate, project, pinned_run=state["run"] if pinned else None,
                                           branch=state.get("branch", BRANCH))
    check(deployment_id and state.get("deployment_id", deployment_id) == deployment_id, "ID de deployment divergente.")
    check(not state.get("preview_url") or state["preview_url"] == url, "O checkpoint já está vinculado a outro deployment.")
    state.update(candidate_url=url, deployment_id=deployment_id)
    journal.step("preview", "bloqueado", url=url, sha=RC, regioes=["gru1"])
    require_protection(url, "deployment", journal)
    return url, deployment_id


def run_validated_preview(journal, args, api, project, config, alias, overrides, candidate, connect=None):
    state = journal.state
    check(not state.get("alias") or state["alias"] == alias, "Origem mudou desde o início do ensaio.")
    state["alias"] = alias
    if overrides:
        check(not state.get("deploy_started") or state.get("pinned_env"),
              "O Preview anterior não comprova a configuração protegida. Use um novo diretório de ensaio.")
        check(not args.preview or state.get("pinned_env"), "Use o deploy deste orquestrador para validar variáveis protegidas.")
    journal.step("vercel", "aprovado", origem=alias, tls_runtime=True, escopo="preview",
                 variaveis_do_deployment=sorted(overrides))
    if args.rollback:
        rollback(api, journal, project, alias, args.rollback)
        return
    if not candidate:
        scope = state.get("scope") or prompt("Slug da mesma equipe Vercel para a CLI: ").strip()
        check(re.fullmatch(r"[a-zA-Z0-9_-]+", scope) and config["accountId"] == state["vercel_team"],
              "Equipe de publicação divergente.")
        state["scope"] = scope
        if overrides and state.get("publish_authorized") != sorted(overrides):
            check(prompt("Para aplicar valores verificados somente ao novo deployment Preview, digite PUBLICAR PREVIEW: ") == "PUBLICAR PREVIEW",
                  "Configuração exclusiva do deployment aguarda confirmação.")
            state["publish_authorized"] = sorted(overrides)
        journal.save()
        candidate = reconcile(api, project, state, None, save=journal.save)
        if not candidate:
            candidate = publish(journal, config, scope, journal.cli, overrides)
            candidate = reconcile(api, project, state, candidate, save=journal.save)
    url, deployment_id = validate_candidate(journal, api, project, candidate, pinned=bool(overrides) or state.get("pinned_env"))
    check(deployment_id and deployment_alias(api, alias) == deployment_id,
          "O alias da branch não aponta para este deployment.")
    require_protection(alias, "alias", journal)
    check(deployment_alias(api, alias) == deployment_id, "O alias mudou durante a verificação de proteção.")
    state["preview_url"] = url
    if state.get("fase_interrupcao") == "preflight":
        state.pop("interrupcao", None)
        state.pop("fase_interrupcao", None)
    journal.step("preview", "aprovado", url=url, sha=RC, regioes=["gru1"],
                 protecao=state["protecao_preview"])
    if not all(state["steps"].get(name, {}).get("status") == "aprovado" for name in ("suite", "limpeza")):
        journal.phase = "suite"
        suite(journal, url, alias, connect)
        if deployment_alias(api, alias) != deployment_id:
            journal.step("suite", "reprovado", motivo="Alias mudou durante a execução.")
    reconcile_evidence(journal)
    if getattr(args, "rotate_owner", False):
        rotate_verified_owner(journal, url, alias, connect)
    finish_acceptances(journal)


def inspect_previous(path):
    """Somente leitura. Não abre Journal, não cria snapshots nem importa aceites."""
    file = path / "estado.json"
    raw = file.read_bytes()
    state = json.loads(raw)
    check(state["rc"] == "4ac4b40cb8bbeb392845cb4a9a91bc7a5b1ea9bc", "RC anterior inesperada.")
    attempt = state.get("runtime_preparacao") or {}
    identifier = UUID(attempt["run"]).hex
    check(attempt.get("role") == "mission_control_runtime_" + identifier[:12]
          and attempt.get("branch") == "qa/runtime-" + identifier
          and attempt.get("marker") == "orbita-qa-" + identifier,
          "Identidade da sucessora inconsistente.")
    check(not state.get("rollback_url") and not attempt.get("qa_pending"),
          "Reconcilie rollback ou conta de prova pendente.")
    check(reconcile_evidence(SimpleNamespace(path=path, state=state, save=lambda: None)),
          "Suíte anterior não reconciliada.")
    check(file.read_bytes() == raw, "Checkpoint alterado durante a leitura.")
    print("Conferência offline da RC anterior. Nenhum aceite transferido.")
    print("Sufixo da sucessora:", identifier[:12])
    for key in ("inventario", "rotacao", "rotacao_owner", "rotacao_runtime"):
        print(key, "registrado" if state["steps"].get(key, {}).get("status") == "aprovado" else "pendente")
    for key in ("deploy_started", "smoke", "cutover_started"):
        print(key, bool(attempt.get(key)))
    print("Confronte o alias e o deployment no painel antes de qualquer operação.")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--evidence", required=True, type=Path)
    action = parser.add_mutually_exclusive_group()
    action.add_argument("--inspect-previous", action="store_true")
    action.add_argument("--resume-deploy", action="store_true")
    action.add_argument("--preview")
    action.add_argument("--rollback")
    parser.add_argument("--rotation-already-done", action="store_true")
    action.add_argument("--rotate-owner", action="store_true")
    action.add_argument("--rotate-database-owner", action="store_true")
    action.add_argument("--retire-runtime")
    action.add_argument("--rotate-runtime", action="store_true")
    args = parser.parse_args(json.loads(sys.stdin.readline().lstrip("\ufeff")) if POWERSHELL_STDIO else None)
    journal = None
    failed = False
    verdict = "NO-GO"
    try:
        path = args.evidence.expanduser().resolve()
        check(path != ROOT and ROOT not in path.parents, "Use diretório privado fora do checkout.")
        if args.inspect_previous:
            inspect_previous(path)
            return 0
        path.mkdir(mode=0o700, parents=True, exist_ok=True)
        journal = Journal(path)
        journal.save()
        if args.resume_deploy:
            journal.phase = "deploy"
            resume_deploy(journal)
            return 0
        run(journal, args)
        journal.save()
    except (Exception, KeyboardInterrupt) as error:
        # Mensagens de libs, traces, dados do terminal e respostas dos provedores nunca saem.
        failed = True
        message = str(error) if isinstance(error, Blocked) else f"Interrompido ({type(error).__name__})."
        if isinstance(error, OSError):
            message = f"Erro local {error.errno}. Confira espaço, caminho e permissões."
        print(message, file=sys.stderr)
        if journal:
            journal.state["interrupcao"] = message
            journal.state["fase_interrupcao"] = journal.phase
            try:
                journal.save()
            except (OSError, Blocked):
                print("Falha ao gravar checkpoint.", file=sys.stderr)
    finally:
        if journal:
            try:
                if not args.resume_deploy or failed:
                    verdict = journal.report()
                    print(f"{verdict}. Consulte relatorio.md no diretório de evidências.")
            except (OSError, Blocked):
                failed = True
                print("Relatório indisponível. Confira espaço e permissões.", file=sys.stderr)
            finally:
                journal.lock.close()
    return 2 if failed or verdict != "GO" else 0


if __name__ == "__main__":
    sys.exit(main())
