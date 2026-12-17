import subprocess
from pathlib import Path
from unittest.mock import MagicMock, Mock

import pytest

from tools import homologacao_v9812 as qa


def test_deploy_json_with_id_and_sanitized_diagnostics():
    stdout = qa.deploy_output(
        '{"deployment":{"id":"dpl_abc123","url":"unique-preview.vercel.app"},'
        '"private":"never-logged"}'
    )
    assert stdout["urls"] == ["https://unique-preview.vercel.app"]
    assert stdout["deployment_id"] == "dpl_abc123"
    assert "never-logged" not in repr(stdout)
    stderr = qa.deploy_output("getaddrinfo ENOTFOUND api.vercel.com\nprivate=never-logged")
    assert stderr["diagnosticos"] == ["dns"]
    assert "never-logged" not in repr(stderr)


def test_reconcile_records_id_before_build_finishes(monkeypatch):
    run = "test-run"
    item = {
        "uid": "dpl_example", "url": "preview.vercel.app", "state": "BUILDING",
        "meta": {"orbitaRun": run, "orbitaEnv": "pinned-preview-v1",
                 "githubCommitSha": qa.RC, "githubCommitRef": qa.BRANCH},
    }
    api = Mock()
    api.api.side_effect = [{"deployments": [item]}, {"deployments": [dict(item, state="READY")]}]
    state = {"run": run, "steps": {}, "deploy_started": True, "pinned_env": True}
    save = Mock()

    def before_poll(_):
        assert state["deployment_id"] == "dpl_example"
        save.assert_called_once()

    monkeypatch.setattr(qa.time, "sleep", before_poll)
    assert qa.reconcile(api, "prj_example", state, None, save=save) == "https://preview.vercel.app"


def test_nonzero_deploy_records_error_before_blocking(tmp_path, monkeypatch):
    journal = qa.Journal(tmp_path)
    journal.checkout = tmp_path / "checkout"
    journal.checkout.mkdir()
    journal.files = {}
    monkeypatch.setattr(qa, "invoke", Mock(return_value=subprocess.CompletedProcess(
        [], 1, stdout='{"reason":"network_error"}', stderr="getaddrinfo ENOTFOUND api.vercel.com\nsecret",
    )))
    config = {"accountId": "team_x", "id": "prj_x", "name": "stage"}
    try:
        with pytest.raises(qa.Blocked, match="código 1"):
            qa.publish(journal, config, "team", ["vercel"])
        record = journal.state["deploy_cli"]
        assert record["codigo"] == 1
        assert record["stderr"]["diagnosticos"] == ["dns"]
        assert {"--no-wait", "--json", "--non-interactive"} <= set(record["comando"])
        assert "secret" not in (tmp_path / "estado.json").read_text()
    finally:
        journal.lock.close()


def test_preview_skip_domain_rejection_is_actionable(tmp_path, monkeypatch):
    journal = qa.Journal(tmp_path)
    journal.checkout = tmp_path / "checkout"
    journal.checkout.mkdir()
    journal.files = {}

    def cli(args, **_):
        assert "--environment=preview" in args
        assert "--skip-domain" not in args
        return subprocess.CompletedProcess(args, 1, "", (
            "Error: The `--skip-domain` option can only be used with production deployments."
        ))

    monkeypatch.setattr(qa, "invoke", cli)
    try:
        with pytest.raises(qa.Blocked, match="rejeitou --skip-domain em Preview"):
            qa.publish(journal, {"accountId": "team_x", "id": "prj_x", "name": "stage"}, "team", ["vercel"])
        assert journal.state["deploy_cli"]["stderr"]["diagnosticos"] == ["skip_domain_em_preview"]
    finally:
        journal.lock.close()


@pytest.mark.parametrize("value", [
    "http://orbita.vercel.app", "https://orbita.vercel.app.evil.test",
    "https://orbita.vercel.app/api", "https://user@orbita.vercel.app",
    "https://orbita.vercel.app/?token=example",
])
def test_rejects_unsafe_origins(value):
    with pytest.raises(qa.Blocked):
        qa.origin(value)


def test_checkpoint_survives_failure_and_blocks_concurrent_runs(tmp_path):
    running = qa.Journal(tmp_path)
    try:
        running.step("rotacao", "bloqueado", autorizacao_registrada=True)
        with pytest.raises(qa.Blocked):
            qa.Journal(tmp_path)
    finally:
        running.lock.close()
    resumed = qa.Journal(tmp_path)
    try:
        assert resumed.state["steps"]["rotacao"]["autorizacao_registrada"]
        assert resumed.report() == "NO-GO"
    finally:
        resumed.lock.close()


@pytest.mark.parametrize("pinned", [False, True])
def test_failed_deploy_is_not_sent_twice(tmp_path, monkeypatch, pinned):
    journal = qa.Journal(tmp_path)
    journal.checkout = tmp_path / "wt"
    journal.checkout.mkdir()
    journal.files = {}
    key = "MISSION_CONTROL_DATABASE_URL"
    overrides = {key: "fixture-omitida"} if pinned else {}
    def fail(args, **kwargs):
        if pinned:
            assert kwargs["env"][key] == "fixture-omitida"
            assert args[args.index("--env") + 1] == key
        assert "fixture-omitida" not in " ".join(args)
        raise subprocess.TimeoutExpired(args, 600, output=b"https://pending.vercel.app\n", stderr=b"private-value")
    runner = Mock(side_effect=fail)
    monkeypatch.setattr(qa, "invoke", runner)
    project = {"accountId": "team_x", "id": "prj_x", "name": "adm"}
    try:
        with pytest.raises(qa.Blocked, match="excedeu 600 segundos"):
            qa.publish(journal, project, "team", ["vercel"], overrides)
    finally:
        journal.lock.close()
    resumed = qa.Journal(tmp_path)
    try:
        with pytest.raises(qa.Blocked, match="já iniciado"):
            qa.publish(resumed, project, "team", ["vercel"])
        runner.assert_called_once()
        assert resumed.state["deploy_cli"]["stdout"]["urls"] == ["https://pending.vercel.app"]
        assert "private-value" not in (tmp_path / "estado.json").read_text()
        if pinned:
            assert resumed.state["pinned_env"] is True
            assert runner.call_args.kwargs["env"] == {}
            assert "fixture-omitida" not in (tmp_path / "estado.json").read_text()
        assert "--environment=preview" in runner.call_args.args[0]
        assert "--prod" not in runner.call_args.args[0]
    finally:
        resumed.lock.close()


@pytest.mark.parametrize("field, value", [
    ("target", "production"), ("projectId", "prj_other"),
    ("regions", ["iad1"]), ("url", "alias.vercel.app"),
    ("readyState", "ERROR"), ("meta", {"githubCommitRef": qa.BRANCH, "githubCommitSha": "outro"}),
])
def test_verifies_project_region_sha_and_target_before_request(monkeypatch, field, value):
    status = Mock(return_value=401)
    monkeypatch.setattr(qa, "get_status", status)
    data = dict(projectId="prj_x", target=None, url="unique.vercel.app", regions=["gru1"],
                readyState="READY", meta={"githubCommitRef": qa.BRANCH, "githubCommitSha": qa.RC})
    data[field] = value
    with pytest.raises(qa.Blocked):
        qa.verify_deployment(Mock(api=Mock(return_value=data)), "https://unique.vercel.app", "prj_x")
    status.assert_not_called()


def test_refuses_rollback_when_alias_changed(tmp_path, monkeypatch):
    journal = qa.Journal(tmp_path)
    journal.state["preview_url"] = "https://current.vercel.app"
    monkeypatch.setattr(qa, "verify_deployment", lambda api, url, project: (url, urlsplit_for_test(url)))
    monkeypatch.setattr(qa, "deployment_alias", lambda api, url: "unrelated")
    api = Mock()
    monkeypatch.setattr(qa, "require_protection", Mock())
    try:
        with pytest.raises(qa.Blocked, match="não aponta"):
            qa.rollback(api, journal, "prj_x", "https://alias.vercel.app", "https://previous.vercel.app")
        api.api.assert_not_called()
    finally:
        journal.lock.close()


def urlsplit_for_test(url):
    return url.split("//")[1]


def test_api_never_decrypts_inherited_preview_value(monkeypatch, tmp_path):
    api = Mock()
    api.api.return_value = {"envs": [{
        "id": "env_secret", "key": "MISSION_CONTROL_DATABASE_URL", "target": ["preview"],
    }]}
    certificate = tmp_path / "ca.pem"
    certificate.write_text("test fixture", encoding="utf-8")
    with pytest.raises(qa.Blocked, match="herdada"):
        qa.verify_env(api, "prj_x", certificate, True)
    api.api.assert_called_once_with("/v10/projects/prj_x/env", decrypt="false")


def test_readiness_open_to_anonymous_fails(monkeypatch):
    monkeypatch.setattr(qa, "get_status", lambda url: {
        "status": 200, "origem": "via_edge_vercel", "redirecionamento": False,
    })
    with pytest.raises(qa.Blocked, match="HTTP 200.*Proteção efetiva"):
        qa.require_protection("https://unique.vercel.app", "deployment")


def test_recovers_only_unique_ready_deployment():
    run = "qa-checkpoint"
    item = {"url": "candidate.vercel.app", "readyState": "READY", "meta": {"orbitaRun": run}}
    api = Mock(api=Mock(return_value={"deployments": [item]}))
    assert qa.recover_deployment(api, "prj_x", run) == "https://candidate.vercel.app"
    api.api.assert_called_once_with("/v7/deployments", projectId="prj_x", limit=10, **{"meta-orbitaRun": run})
    api.api.return_value = {"deployments": [item, item]}
    with pytest.raises(qa.Blocked, match="candidato único"):
        qa.recover_deployment(api, "prj_x", run)


def test_recovery_refuses_incomplete_upload():
    api = Mock(api=Mock(return_value={"deployments": [
        {"url": None, "readyState": "BUILDING", "meta": {"orbitaRun": "qa-checkpoint"}}
    ]}))
    with pytest.raises(qa.Blocked, match="BUILDING"):
        qa.recover_deployment(api, "prj_x", "qa-checkpoint")


@pytest.mark.parametrize(("message", "category"), [
    ("password authentication failed", "Autenticação"),
    ("Tenant or user not found", "Autenticação"),
    ("certificate verify failed", "TLS verify-full"),
    ("could not translate host name", "DNS"),
    ("connection timed out", "Timeout"),
    ("connection reset by peer", "sem diagnóstico conclusivo"),
])
def test_sanitizes_libpq_errors_and_releases_password(monkeypatch, message, category):
    import psycopg

    params = {"password": "fixture-omitida"}
    monkeypatch.setattr(qa, "open_connection", Mock(side_effect=psycopg.OperationalError(message + " fixture-omitida")))
    with pytest.raises(qa.Blocked, match=category) as result:
        qa.diagnosed_connection(params, "postgres")
    assert "fixture-omitida" not in str(result.value)
    assert "password" not in params


def test_direct_session_pooler_parameters_preserve_password(monkeypatch, tmp_path):
    password = "  ç+%#'\\@  "
    captured = {}

    def connect(params, role):
        captured.update(params)
        assert role == "postgres"
        return Mock()

    monkeypatch.setattr(qa, "open_connection", connect)
    certificate = tmp_path / "ca com espaços.pem"
    qa.connection(password, certificate, "postgres")
    assert captured == {
        "host": qa.POOL, "port": 5432, "dbname": "postgres", "user": f"postgres.{qa.STAGING}",
        "password": password, "sslmode": "verify-full", "sslrootcert": str(certificate),
        "gssencmode": "disable", "connect_timeout": 5,
    }


def test_legacy_rotation_checkpoint_resumes_without_repeating_rotation(monkeypatch, tmp_path):
    journal = qa.Journal(tmp_path)
    try:
        journal.step("inventario", "aprovado", ativas=0, ociosas=1)
        journal.step("rotacao", "bloqueado", autorizacao_registrada=True)
        no_prompt = Mock(side_effect=AssertionError("A confirmação não deve ser repetida"))
        monkeypatch.setattr(qa, "prompt", no_prompt)
        monkeypatch.setattr(qa, "hidden", Mock(return_value="fixture"))
        monkeypatch.setattr(qa, "connection", Mock(side_effect=qa.Blocked("Timeout")))
        with pytest.raises(qa.Blocked, match="Timeout"):
            qa.verify_rotation(journal, tmp_path / "ca.pem", already_done=True)
        assert journal.state["steps"]["rotacao"]["troca_atestada"] is True
        session = MagicMock()
        session.__enter__.return_value.execute.return_value.fetchone.return_value = ("0012_test_orders",)
        monkeypatch.setattr(qa, "connection", Mock(return_value=session))
        qa.verify_rotation(journal, tmp_path / "ca.pem")
        assert journal.state["steps"]["rotacao"]["tls_verify_full"] is True
        assert journal.state["steps"]["inventario"]["ociosas"] == 1
        no_prompt.assert_not_called()
    finally:
        journal.lock.close()


@pytest.mark.parametrize(("kind", "response", "expected"), [
    ("sensitive", None, None),
    ("encrypted", {"decrypted": True, "value": "fixture"}, "fixture"),
    ("encrypted", {"decrypted": False, "value": "ciphertext"}, None),
    ("encrypted", {"decrypted": False}, None),
    ("encrypted", qa.VercelHTTPError(403), None),
    ("plain", {"decrypted": False, "value": "fixture"}, "fixture"),
])
def test_official_environment_response_shapes(kind, response, expected):
    key = "MISSION_CONTROL_DATABASE_URL"
    api = Mock()
    if isinstance(response, Exception):
        api.api.side_effect = response
    elif response is not None:
        api.api.return_value = {"key": key, "type": kind, "target": "preview", **response}
    value, reason = qa.read_preview_value(api, "prj_x", key, {"type": kind, "id": "env_x"})
    assert value == expected
    assert bool(reason) == (expected is None)
    if kind == "sensitive":
        api.api.assert_not_called()
    else:
        api.api.assert_called_once_with("/v1/projects/prj_x/env/env_x")


@pytest.mark.parametrize("existing", [True, False])
def test_protected_url_uses_staging_runtime_deployment_only(tmp_path, monkeypatch, existing):
    key = "MISSION_CONTROL_DATABASE_URL"
    branch_env = [{"key": key, "type": "sensitive", "id": "env_x", "gitBranch": qa.BRANCH, "target": ["preview"]}]
    api = Mock()
    api.api.side_effect = [
        {"envs": branch_env if existing else []},
        {"gitBranch": qa.BRANCH, "verified": True},
    ]
    certificate = tmp_path / "ca.pem"
    certificate.write_bytes(b"fixture")
    monkeypatch.setattr(qa, "hidden", Mock(return_value="fixture-+=pass"))
    monkeypatch.setattr(qa, "prompt", Mock(return_value="https://alias.vercel.app"))
    connect = MagicMock()
    monkeypatch.setattr(qa, "diagnosed_connection", connect)
    alias, overrides, runtime_url = qa.verify_env(api, "prj_x", certificate, True)
    assert alias == "https://alias.vercel.app"
    assert runtime_url == overrides[key]
    assert qa.make_url(overrides[key]).username == f"{qa.RUNTIME}.{qa.STAGING}"
    assert qa.make_url(overrides[key]).password == "fixture-+=pass"
    assert overrides["MISSION_CONTROL_DATABASE_CA_PEM_BASE64"] == "Zml4dHVyZQ=="
    params, role = connect.call_args.args
    assert role == qa.RUNTIME and params["sslmode"] == "verify-full" and params["sslrootcert"] == str(certificate)
    assert all("data" not in call.kwargs for call in api.api.call_args_list)


def test_pinned_preview_cannot_be_adopted_without_checkpoint_marker(monkeypatch):
    data = dict(projectId="prj_x", target=None, url="unique.vercel.app", regions=["gru1"],
                readyState="READY", meta={"githubCommitRef": qa.BRANCH, "githubCommitSha": qa.RC})
    status = Mock(return_value=401)
    monkeypatch.setattr(qa, "get_status", status)
    with pytest.raises(qa.Blocked, match="checkpoint"):
        qa.verify_deployment(Mock(api=Mock(return_value=data)), "https://unique.vercel.app", "prj_x", pinned_run="qa")
    status.assert_not_called()


def test_env_http_error_names_variable_without_value():
    key = "MISSION_CONTROL_DATABASE_URL"
    api = Mock(api=Mock(side_effect=qa.VercelHTTPError(404)))
    with pytest.raises(qa.Blocked, match=key + ".*404"):
        qa.read_preview_value(api, "prj_x", key, {"id": "env_x", "type": "encrypted"})


@pytest.mark.parametrize("reason", ["Permission denied", "Filename too long", "No space left on device"])
def test_git_redacts_arguments_and_output(monkeypatch, reason):
    monkeypatch.setattr(qa, "invoke", Mock(return_value=Mock(returncode=128, stderr=reason + " private")))
    with pytest.raises(qa.Blocked, match=r"git worktree add .*128") as caught:
        qa.git("worktree", "add", "private")
    assert "private" not in str(caught.value)


@pytest.mark.parametrize("interrupted", [False, True])
def test_isolated_package(tmp_path, monkeypatch, interrupted):
    repo = tmp_path / "repo with spaces"
    (repo / "backend").mkdir(parents=True)
    git = qa.git

    def local(*args, **kwargs):
        if interrupted and args[:2] == ("worktree", "add"):
            Path(args[3]).mkdir()
            raise qa.Blocked("git worktree add: interrupção")
        kwargs.setdefault("cwd", repo)
        return git(*args, **kwargs)

    local("init")
    local("config", "core.autocrlf", "true")
    config = {"git": {"deploymentEnabled": {qa.BRANCH: False}}, "regions": ["gru1"]}
    for file in ("vercel.json", "backend/vercel.json"):
        (repo / file).write_text(qa.json.dumps(config))
    (repo / "lf.txt").write_bytes(b"first\nsecond\n")
    local("add", ".")
    local("-c", "user.name=QA", "-c", "user.email=qa@example.invalid", "commit", "-m", "rc")
    monkeypatch.setattr(qa, "RC", local("rev-parse", "HEAD"))
    monkeypatch.setattr(qa, "git", local)
    monkeypatch.setattr(qa.tempfile, "gettempdir", lambda: str(tmp_path))
    (repo / "vercel.json").write_text("dirty")
    journal = qa.Journal(tmp_path)
    residual = tmp_path / ("checkout-" + journal.state["run"])
    residual.write_text("evidence")
    try:
        with qa.prepare(journal) as folder:
            assert folder.name == ("rc" if interrupted or qa.os.name == "nt" else "wt")
            assert qa.json.loads((folder / "vercel.json").read_text()) == config
            assert (folder / "lf.txt").read_bytes() == b"first\nsecond\n"
        assert residual.read_text() == "evidence"
    finally:
        journal.lock.close()


def test_no_disk_before_credentials(monkeypatch, tmp_path):
    monkeypatch.setattr(qa, "git", Mock(return_value="100644 blob abc 2\tfile"))
    monkeypatch.setattr(qa.shutil, "disk_usage", Mock(return_value=Mock(free=0)))
    with pytest.raises(qa.Blocked, match="Espaço"):
        with qa.prepare(Mock(path=tmp_path)):
            pytest.fail()


def test_remote_survives_missing_local_marker():
    state = {"steps": {}, "run": "r"}
    item = {"meta": {"orbitaRun": "r"}, "readyState": "READY", "url": "rc.vercel.app"}
    api = Mock(api=Mock(return_value={"deployments": [item]}))
    assert qa.reconcile(api, "p", state, None) == "https://rc.vercel.app"
    with pytest.raises(qa.Blocked, match="divergente"):
        qa.reconcile(api, "p", state, "https://other.vercel.app")
    api.api.return_value = {"deployments": []}
    assert qa.reconcile(api, "p", state, None) is None
    state["deploy_started"] = True
    with pytest.raises(qa.Blocked):
        qa.reconcile(api, "p", state, None)


def test_interrupted_checkpoint_cannot_create_new_run(tmp_path):
    (tmp_path / "estado.json.tmp").write_text("partial")
    with pytest.raises(qa.Blocked, match="Checkpoint ausente"):
        qa.Journal(tmp_path)


def test_windows_sharing_violation_preserves_previous_state(tmp_path, monkeypatch):
    journal = qa.Journal(tmp_path)
    journal.save()
    journal.lock.close()
    resumed = qa.Journal(tmp_path)
    replace = Path.replace
    attempts = []

    def locked(path, target):
        attempts.append(path)
        if len(attempts) == 1:
            raise PermissionError
        return replace(path, target)

    monkeypatch.setattr(Path, "replace", locked)
    try:
        resumed.step("preview", "aprovado")
        assert len(attempts) == 3
        assert "preview" not in next(tmp_path.glob("anterior-*/estado.json")).read_text()
    finally:
        resumed.lock.close()


def test_build_completes_during_resume(monkeypatch):
    monkeypatch.setattr(qa.time, "sleep", Mock())
    item = {"meta": {"orbitaRun": "r"}, "url": "rc.vercel.app"}
    api = Mock(api=Mock(side_effect=[
        {"deployments": [dict(item, readyState=status)]} for status in ("BUILDING", "READY")
    ]))
    state = {"steps": {}, "run": "r", "deploy_started": True}
    assert qa.reconcile(api, "p", state, None) == "https://rc.vercel.app"
    assert api.api.call_count == 2


def test_windows_status_respects_checkout_line_endings(tmp_path):
    def git(*args):
        return qa.git(*args, cwd=tmp_path)

    git("init")
    git("config", "core.autocrlf", "true")
    file = tmp_path / "file.txt"
    file.write_bytes(b"line\r\n")
    git("add", "file.txt")
    git("-c", "user.name=QA", "-c", "user.email=qa@example.invalid", "commit", "-m", "rc")
    git("update-index", "--really-refresh")
    file.write_bytes(b"line\r\n")
    assert git("status", "--porcelain") == ""


@pytest.mark.parametrize(("status", "kind", "edge", "approved"), [
    (302, "bound", True, True),
    (302, "different_host", True, False),
    (302, "other_redirect", True, False),
    (302, "bound", False, False),
    (401, "json", True, True),
    (401, "application", True, False),
    (403, "bound", True, False),
    (503, "application", True, False),
])
def test_classifies_http_response_without_disclosing_callback(monkeypatch, status, kind, edge, approved):
    from email.message import Message
    from io import BytesIO
    from urllib.error import HTTPError
    from urllib.parse import urlencode

    url = "https://unique.vercel.app" + qa.READINESS
    callback = "https://vercel.com/sso-api?" + urlencode({
        "url": "https://other.vercel.app" if kind == "different_host" else url,
        "nonce": "fixture-oculta",
    })
    headers = Message()
    if edge:
        headers["x-vercel-id"] = "fixture-edge"
    if status in (302, 403):
        headers["Location"] = callback if kind != "other_redirect" else "https://example.test/login"
    headers["Content-Type"] = "application/json"
    body = {"error": {"code": "401"}}
    if kind == "json":
        body["protection"] = {"vercel_auth_enabled": True, "vercel_auth_callback": callback}
    opener = Mock()
    opener.open.side_effect = HTTPError(url, status, "fixture", headers, BytesIO(qa.json.dumps(body).encode()))
    monkeypatch.setattr(qa, "build_opener", Mock(return_value=opener))
    result = qa.get_status(url)
    assert result["status"] == status
    assert (result["origem"] == "vercel_authentication") is approved
    assert "fixture-oculta" not in repr(result)
    assert opener.open.call_args.args[0].get_header("Accept") == "application/json"


def test_protection_failure_preserves_candidate_for_next_attempt(tmp_path, monkeypatch):
    from types import SimpleNamespace

    journal = qa.Journal(tmp_path)
    url = "https://unique.vercel.app"
    alias = "https://alias.vercel.app"
    monkeypatch.setattr(qa, "verify_deployment", Mock(return_value=(url, "dpl_x")))
    monkeypatch.setattr(qa, "deployment_alias", Mock(return_value="dpl_x"))
    monkeypatch.setattr(qa, "publish", Mock(side_effect=AssertionError("duplicação")))
    monkeypatch.setattr(qa, "get_status", Mock(return_value={
        "status": 302, "origem": "via_edge_vercel", "redirecionamento": True,
    }))
    try:
        with pytest.raises(qa.Blocked, match="HTTP 302"):
            qa.run_validated_preview(journal, SimpleNamespace(rollback=None, preview=None), Mock(),
                                     "prj_x", {}, alias, {}, url)
        assert journal.state["candidate_url"] == url
        assert journal.state["deployment_id"] == "dpl_x"
        assert journal.state["steps"]["preview"]["status"] == "bloqueado"
        qa.deployment_alias.assert_not_called()
        assert journal.state["protecao_preview"]["deployment"]["status"] == 302
        qa.publish.assert_not_called()
    finally:
        journal.lock.close()


def test_suite_retires_generated_accounts_when_runner_fails(tmp_path, monkeypatch):
    journal = qa.Journal(tmp_path)
    accounts = MagicMock()
    accounts.retire.return_value = {"contas_inativas": 2, "sessoes_revogadas_no_banco": 1}

    def provision(payload):
        payload["owner"] = ["fixture-owner", "fixture-senha"]
        payload["employee"] = ["fixture-employee", "fixture-senha"]

    def fail(args, *, data, timeout):
        payload = qa.json.loads(data)
        assert payload["owner"][1] == "fixture-senha"
        assert "fixture-senha" not in " ".join(args)
        assert journal.state["qa_accounts_pending"] is True
        raise TimeoutError

    accounts.provision.side_effect = provision
    monkeypatch.setattr(qa, "QAAccounts", Mock(return_value=accounts))
    monkeypatch.setattr(qa, "prompt", Mock(return_value="QA FICTICIO"))
    monkeypatch.setattr(qa, "hidden", Mock(return_value="fixture-bypass"))
    monkeypatch.setattr(qa, "invoke", fail)
    try:
        with pytest.raises(TimeoutError):
            qa.suite(journal, "https://preview.vercel.app", "https://alias.vercel.app", MagicMock())
        accounts.retire.assert_called_once()
        assert not journal.state.get("qa_accounts_pending")
        assert journal.state["steps"]["limpeza"]["contas_inativas"] == 2
        assert "fixture" not in (tmp_path / "estado.json").read_text()
    finally:
        journal.lock.close()


def test_interrupted_managed_accounts_are_cleaned_before_retry(tmp_path, monkeypatch):
    journal = qa.Journal(tmp_path)
    journal.state.update(qa_accounts_pending=True, qa_accounts_managed=True, suite_started=True)
    accounts = MagicMock()
    accounts.retire.return_value = {"contas_inativas": 2, "sessoes_revogadas_no_banco": 2}
    connect = MagicMock()
    monkeypatch.setattr(qa, "QAAccounts", Mock(return_value=accounts))
    try:
        qa.recover_qa_accounts(journal, connect)
        qa.recover_qa_accounts(journal, connect)
        accounts.retire.assert_called_once()
        assert not journal.state.get("qa_accounts_pending")
        assert journal.state["suite_started"] is True
        assert journal.state["steps"]["limpeza"]["sessoes_revogadas_no_banco"] == 2
    finally:
        journal.lock.close()


def legacy_acceptance(journal, *, errors=0):
    state = journal.state
    state.update(preview_url="https://unique.vercel.app", alias="https://alias.vercel.app", deployment_id="dpl_x")
    state["steps"].update(
        preview={"status": "aprovado"},
        suite={"status": "aprovado", "arquivo": "suite.json"},
        limpeza={"status": "aprovado", "arquivo": "suite.json", "contas_inativas": 2},
    )
    journal.write("suite.json", qa.json.dumps({
        "results": dict.fromkeys(qa.SUITE_GROUPS, "aprovado"),
        "cleanup": True,
        "protecao_deployment": {"status": 401, "comprovada": True},
        "protecao_alias": {"status": 401, "comprovada": True},
        "readiness_deployment": {"status": 200},
        "readiness_alias": {"status": 200},
        "viewport_390": {"violations": 0, "page_errors": errors},
        "viewport_1366": {"violations": 0, "page_errors": 0},
    }))


def test_completed_suite_resumes_acceptances_without_network_or_stale_error(tmp_path, monkeypatch):
    from types import SimpleNamespace

    journal = qa.Journal(tmp_path)
    try:
        legacy_acceptance(journal)
        journal.state["interrupcao"] = "Use contas distintas."
        journal.save()
        monkeypatch.setattr(qa, "git", Mock(side_effect=[qa.BRANCH, "", ""]))
        monkeypatch.setattr(qa, "authenticated_run", Mock(side_effect=AssertionError("reexecução")))
        monkeypatch.setattr(qa, "prompt", Mock(return_value=""))
        qa.run(journal, SimpleNamespace(rollback=None, preview=None, rotate_owner=False, rotate_database_owner=False, retire_runtime=None))
        persisted = qa.json.loads((tmp_path / "estado.json").read_text(encoding="utf-8"))
        report = (tmp_path / "relatorio.md").read_text(encoding="utf-8")
        assert "interrupcao" not in persisted
        assert f"Revisão do checkpoint: {persisted['revisao_checkpoint']}" in report
        assert "NO-GO" in report and "**suite** — aprovado" in report
        assert all(persisted["steps"][key]["status"] == "bloqueado" for key in ("neon", "lgpd", "whatsapp_real"))
        qa.authenticated_run.assert_not_called()
    finally:
        journal.lock.close()


def test_different_suite_neither_clears_interruptions_nor_approves(tmp_path):
    journal = qa.Journal(tmp_path)
    try:
        legacy_acceptance(journal, errors=1)
        journal.state["interrupcao"] = "Use contas distintas"
        with pytest.raises(qa.Blocked, match="diverge"):
            qa.reconcile_evidence(journal)
        assert journal.state["interrupcao"] == "Use contas distintas"
    finally:
        journal.lock.close()


def test_unrelated_interruption_survives_reconciliation(tmp_path):
    journal = qa.Journal(tmp_path)
    try:
        legacy_acceptance(journal)
        journal.state["interrupcao"] = "Permissão pendente"
        assert qa.reconcile_evidence(journal)
        assert journal.state["interrupcao"] == "Permissão pendente"
    finally:
        journal.lock.close()


def test_pwsh_empty_optional_answer_and_eof(monkeypatch):
    from io import StringIO

    monkeypatch.setattr(qa, "POWERSHELL_STDIO", True)
    monkeypatch.setattr(qa.sys, "stdin", StringIO('null\n""\n'))
    assert qa.prompt("Opcional") == ""
    assert qa.prompt("Opcional") == ""
    with pytest.raises(qa.Blocked, match="Entrada interrompida"):
        qa.prompt("Opcional")


def test_owner_drains_and_alters_before_opening_owner_connection(tmp_path, monkeypatch):
    from contextlib import contextmanager

    journal = qa.Journal(tmp_path)
    calls = []

    @contextmanager
    def connect(password, certificate, role):
        calls.append(("open", role))
        yield object()
        calls.append(("close", role))

    monkeypatch.setattr(qa, "connection", connect)
    monkeypatch.setattr(qa, "verify_runtime_preview", Mock())
    monkeypatch.setattr(qa, "prompt", Mock(return_value="ROTACIONAR OWNER DB"))
    monkeypatch.setattr(qa, "hidden", Mock(side_effect=["a" * 24, "a" * 24, "bypass", "admin"]))

    def drain(db, role, authorize):
        assert ("open", qa.OWNER) not in calls
        calls.append(("drain", role))
        return 1

    def rotate(db, role, new):
        assert calls[-1] == ("drain", role)
        calls.append(("rotate", role))

    monkeypatch.setattr(qa, "drain_pooler_residuals", drain)
    monkeypatch.setattr(qa, "rotate_database_owner", rotate)
    try:
        qa.rotate_verified_database_owner(journal, "https://unique.vercel.app", "https://alias.vercel.app", tmp_path / "ca")
        assert journal.state["steps"]["rotacao_owner"]["sessoes_pooler_drenadas"] == 1
        assert calls.count(("open", qa.OWNER)) == 1
    finally:
        journal.lock.close()


def test_owner_resume_requests_only_new_owner_password_and_preview_token(tmp_path, monkeypatch):
    journal = qa.Journal(tmp_path)
    journal.step("rotacao_owner", "bloqueado", troca_iniciada=True)
    credentials = Mock(side_effect=["a" * 24, "bypass"])
    connect = MagicMock()
    monkeypatch.setattr(qa, "hidden", credentials)
    monkeypatch.setattr(qa, "connection", connect)
    monkeypatch.setattr(qa, "verify_runtime_preview", Mock())
    monkeypatch.setattr(qa, "prompt", Mock(side_effect=AssertionError("confirmação repetida")))
    monkeypatch.setattr(qa, "rotate_database_owner", Mock(side_effect=AssertionError("troca repetida")))
    try:
        certificate = tmp_path / "ca"
        qa.rotate_verified_database_owner(journal, "https://unique.vercel.app", "https://alias.vercel.app", certificate)
        connect.assert_called_once_with("a" * 24, certificate, qa.OWNER)
        assert credentials.call_count == 2
        assert "STAGING / PostgreSQL / mission_control_owner / senha nova" in credentials.call_args_list[0].args[0]
        assert journal.state["steps"]["rotacao_owner"]["status"] == "aprovado"
    finally:
        journal.lock.close()


def test_database_owner_reuses_approved_preview_without_runtime_credentials(tmp_path, monkeypatch):
    from types import SimpleNamespace

    journal = qa.Journal(tmp_path)
    journal.state.update(vercel_project="prj_test", alias="https://alias.vercel.app",
                         preview_url="https://unique.vercel.app", deployment_id="dpl_test")
    monkeypatch.setattr(qa, "project_config", Mock())
    monkeypatch.setattr(qa, "reconcile_evidence", Mock(return_value=True))
    monkeypatch.setattr(qa, "verify_deployment", Mock(return_value=("https://unique.vercel.app", "dpl_test")))
    monkeypatch.setattr(qa, "deployment_alias", Mock(return_value="dpl_test"))
    monkeypatch.setattr(qa, "require_protection", Mock())
    monkeypatch.setattr(qa, "verify_env", Mock(side_effect=AssertionError("senha runtime solicitada")))
    monkeypatch.setattr(qa, "rotate_verified_database_owner", Mock())
    monkeypatch.setattr(qa, "finish_acceptances", Mock())
    try:
        certificate = tmp_path / "ca"
        qa.run_preview(journal, SimpleNamespace(retire_runtime=None, rotate_database_owner=True), certificate, Mock())
        qa.rotate_verified_database_owner.assert_called_once_with(
            journal, "https://unique.vercel.app", "https://alias.vercel.app", certificate,
        )
        qa.verify_env.assert_not_called()
    finally:
        journal.lock.close()


def test_runtime_successor_deploy_has_distinct_checkpoint_and_git_ref(tmp_path, monkeypatch):
    journal = qa.Journal(tmp_path)
    journal.checkout = tmp_path / "checkout"
    journal.checkout.mkdir()
    journal.files = {}
    journal.state.update(deploy_started=True, candidate_url="https://original.vercel.app")
    attempt = {"run": "other-run", "branch": "qa/runtime-isolated"}
    monkeypatch.setattr(qa, "verify_package", Mock())
    seen = {}

    def deploy(args, **kwargs):
        seen["args"] = args
        seen["env"] = dict(kwargs["env"])
        return Mock(returncode=0, stdout="https://successor.vercel.app\n", stderr="")

    monkeypatch.setattr(qa, "invoke", deploy)
    try:
        qa.publish(journal, {"id": "prj_x", "accountId": "team_x", "name": "stage"}, "team", ["vercel"],
                   {"MISSION_CONTROL_DATABASE_URL": "fixture-secret"}, attempt=attempt)
        assert journal.state["candidate_url"] == "https://original.vercel.app"
        assert attempt["candidate_url"] == "https://successor.vercel.app"
        assert "githubCommitRef=qa/runtime-isolated" in seen["args"]
        assert "orbitaRun=other-run" in seen["args"]
        assert "fixture-secret" not in repr(seen["args"])
        assert seen["env"]["MISSION_CONTROL_DATABASE_URL"] == "fixture-secret"
        assert "fixture-secret" not in (tmp_path / "estado.json").read_text()
    finally:
        journal.lock.close()


def test_runtime_cutover_restores_alias_when_draining_fails_before_revocation(tmp_path, monkeypatch):
    journal = qa.Journal(tmp_path)
    journal.state["deployment_id"] = "old"
    attempt = {"role": "mission_control_runtime_x", "marker": "fixture-marker", "smoke": True}
    attempt["prova_conexao"] = {"deployment_id": "new", "role": attempt["role"], "metodo": "bloqueio_linha_qa"}
    alias = "https://alias.vercel.app"
    candidate = "https://successor.vercel.app"
    destination = ["old"]
    order = []

    def move(api, host, target):
        assert host == alias
        destination[0] = target
        order.append(target)

    monkeypatch.setattr(qa, "deployment_alias", lambda *_: destination[0])
    monkeypatch.setattr(qa, "set_preview_alias", move)
    monkeypatch.setattr(qa, "require_protection", Mock())
    monkeypatch.setattr(qa, "verify_runtime_preview", Mock())
    monkeypatch.setattr(qa, "verify_runtime_role", Mock())
    monkeypatch.setattr(qa, "prompt", Mock(side_effect=["TRANSFERIR ALIAS", "REVOGAR RUNTIME"]))
    monkeypatch.setattr(qa, "drain_pooler_residuals", Mock(side_effect=qa.RotationError("sessão ativa")))
    monkeypatch.setattr(qa, "retire_runtime", Mock())
    try:
        with pytest.raises(qa.RotationError, match="sessão ativa"):
            qa.finish_runtime_cutover(journal, attempt, Mock(), Mock(), candidate, alias, "fixture", "new")
        assert order == ["new", "old"]
        assert not attempt.get("revocation_started")
        qa.retire_runtime.assert_not_called()
    finally:
        journal.lock.close()


def test_runtime_cutover_preserves_successor_when_revocation_reply_is_uncertain(tmp_path, monkeypatch):
    journal = qa.Journal(tmp_path)
    journal.state["deployment_id"] = "old"
    attempt = {"role": "mission_control_runtime_x", "marker": "fixture-marker", "cutover_started": True, "smoke": True}
    attempt["prova_conexao"] = {"deployment_id": "new", "role": attempt["role"], "metodo": "bloqueio_linha_qa"}
    monkeypatch.setattr(qa, "deployment_alias", Mock(return_value="new"))
    monkeypatch.setattr(qa, "set_preview_alias", Mock())
    monkeypatch.setattr(qa, "require_protection", Mock())
    monkeypatch.setattr(qa, "verify_runtime_preview", Mock())
    monkeypatch.setattr(qa, "verify_runtime_role", Mock())
    monkeypatch.setattr(qa, "prompt", Mock(return_value="REVOGAR RUNTIME"))
    monkeypatch.setattr(qa, "drain_pooler_residuals", Mock(return_value=0))
    monkeypatch.setattr(qa, "retire_runtime", Mock(side_effect=TimeoutError))
    try:
        with pytest.raises(TimeoutError):
            qa.finish_runtime_cutover(journal, attempt, Mock(), Mock(),
                                      "https://successor.vercel.app", "https://alias.vercel.app", "fixture", "new")
        assert attempt["revocation_started"]
        qa.set_preview_alias.assert_not_called()
    finally:
        journal.lock.close()


@pytest.mark.parametrize("branch", [None, "qa/runtime-isolated"])
def test_runtime_preview_rejects_inherited_or_scoped_admin_configuration(branch):
    entries = {"MISSION_CONTROL_MIGRATION_DATABASE_URL": [{"gitBranch": branch}]}
    with pytest.raises(qa.Blocked, match="acesso administrativo"):
        qa.verify_preview_env_scope(entries, "qa/runtime-isolated")
    qa.verify_preview_env_scope(
        {"MISSION_CONTROL_MIGRATION_DATABASE_URL": [{"gitBranch": qa.BRANCH}]}, "qa/runtime-isolated",
    )


def test_resume_reuses_runtime_role_and_deployment_without_preparing_again(tmp_path, monkeypatch):
    journal = qa.Journal(tmp_path)
    attempt = {
        "run": str(qa.uuid4()), "role": "mission_control_runtime_1c21002ca25e",
        "branch": "qa/runtime-" + "a" * 32, "deploy_started": True, "tls": True,
        "candidate_url": "https://successor.vercel.app",
    }
    journal.state.update(
        preview_url="https://original.vercel.app", deployment_id="original", alias="https://alias.vercel.app",
        runtime_preparacao=attempt,
    )
    journal.state["steps"]["rotacao_owner"] = {"status": "aprovado"}
    api = Mock(api=Mock(return_value={"gitBranch": qa.BRANCH, "verified": True}))
    monkeypatch.setattr(qa, "reconcile_evidence", Mock(return_value=True))
    monkeypatch.setattr(qa, "verify_deployment", Mock(side_effect=[
        ("https://original.vercel.app", "original"), ("https://successor.vercel.app", "successor"),
    ]))
    monkeypatch.setattr(qa, "deployment_alias", Mock(return_value="original"))
    monkeypatch.setattr(qa, "preview_env", Mock(return_value={}))
    monkeypatch.setattr(qa, "require_protection", Mock())
    monkeypatch.setattr(qa, "verify_runtime_preview", Mock())
    monkeypatch.setattr(qa, "verify_runtime_role", Mock())
    monkeypatch.setattr(qa, "hidden", Mock(return_value="fixture"))
    monkeypatch.setattr(qa, "connection", MagicMock())
    monkeypatch.setattr(qa, "recover_deployment", Mock(return_value=attempt["candidate_url"]))
    monkeypatch.setattr(qa, "prepare_runtime_successor", Mock(side_effect=AssertionError("repetiu publicação")))
    monkeypatch.setattr(qa, "prove_successor", Mock(side_effect=qa.Blocked("prova pendente")))
    monkeypatch.setattr(qa, "finish_runtime_cutover", Mock())
    try:
        with pytest.raises(qa.Blocked, match="prova pendente"):
            qa.rotate_runtime(journal, tmp_path / "ca", api, "prj", {})
        qa.prepare_runtime_successor.assert_not_called()
        qa.finish_runtime_cutover.assert_not_called()
        qa.recover_deployment.assert_called_once_with(api, "prj", attempt["run"], polls=60)
        assert journal.state["deployment_id"] == "original"
    finally:
        journal.lock.close()


def test_previous_checkpoint_is_read_only(tmp_path, capsys):
    journal = qa.Journal(tmp_path)
    try:
        legacy_acceptance(journal)
        run = qa.uuid4()
        journal.state.update(
            rc="4ac4b40cb8bbeb392845cb4a9a91bc7a5b1ea9bc",
            runtime_preparacao=dict(run=str(run), marker="orbita-qa-" + run.hex,
                                    branch="qa/runtime-" + run.hex, role="mission_control_runtime_" + run.hex[:12]),
        )
        journal.save()
    finally:
        journal.lock.close()
    before = {p: p.read_bytes() for p in tmp_path.iterdir() if p.is_file()}
    qa.inspect_previous(tmp_path)
    output = capsys.readouterr().out
    assert run.hex[:12] in output and run.hex not in output and "vercel.app" not in output
    assert before == {p: p.read_bytes() for p in tmp_path.iterdir() if p.is_file()}
    (tmp_path / "suite.json").write_text("{}")
    with pytest.raises(qa.Blocked):
        qa.inspect_previous(tmp_path)


def test_whatsapp_requires_current_rc_and_human_attestation(tmp_path, monkeypatch):
    evidence = tmp_path / "whatsapp.json"
    journal = qa.Journal(tmp_path)
    try:
        journal.state["steps"]["whatsapp_real"] = {"status": "aprovado"}
        record = {"referencia": "teste", "verificacoes": dict.fromkeys(qa.ACCEPTANCE_ITEMS["whatsapp_real"], True)}
        for rc in (None, "0" * 40, qa.RC):
            if rc:
                record["rc"] = rc
            evidence.write_text(qa.json.dumps(record))
            prompts = Mock(side_effect=[str(evidence), "ACEITE CONFERIDO"])
            monkeypatch.setattr(qa, "prompt", prompts)
            if rc != qa.RC:
                with pytest.raises(qa.Blocked):
                    qa.attest(journal, "whatsapp_real")
                assert prompts.call_count == 1
            else:
                qa.attest(journal, "whatsapp_real")
                assert prompts.call_count == 2
                assert journal.state["steps"]["whatsapp_real"]["rc"] == qa.RC
    finally:
        journal.lock.close()
