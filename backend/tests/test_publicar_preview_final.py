from tools import publicar_preview_final as preview


def test_only_preview_pinned_and_secrets_not_in_arguments():
    args = preview.deployment_command(['vercel'], 'a' * 40, 'fixture', {'MISSION_CONTROL_DATABASE_URL': 'synthetic-secret'})
    assert '--environment=preview' in args
    assert '--prod' not in args and 'synthetic-secret' not in args
    assert 'MISSION_CONTROL_DATABASE_URL' in args
    assert 'githubCommitRef=qa/orbita-088-candidata-final' in args
    assert '--no-wait' in args


def test_valid_vault_no_reset(monkeypatch):
    monkeypatch.setattr(preview.staging, 'vault_staging_role', lambda role: 'fixture')
    monkeypatch.setattr(preview, 'runtime_values', lambda pwd, ca: {'validated': pwd == 'fixture'})
    monkeypatch.setattr(preview.staging, 'secret_prompt', lambda _: (_ for _ in ()).throw(AssertionError('not needed')))
    assert preview.recover_runtime('ca') == {'validated': True}


def test_network_error_never_prompts_reset(monkeypatch):
    import psycopg
    import pytest
    monkeypatch.setattr(preview.staging, 'vault_staging_role', lambda role: 'fixture')
    def fail(*_):
        raise psycopg.OperationalError('connection timeout expired')
    monkeypatch.setattr(preview, 'runtime_values', fail)
    monkeypatch.setattr('builtins.input', lambda _: pytest.fail('reset forbidden'))
    with pytest.raises(preview.transfer.TransferError, match='timeout'):
        preview.recover_runtime('ca')


def test_absent_vault_reset_requires_confirmation(monkeypatch):
    import pytest
    monkeypatch.setattr(preview.staging, 'vault_staging_role', lambda role: None)
    monkeypatch.setattr('builtins.input', lambda _: 'NAO')
    with pytest.raises(preview.previous.Blocked, match='cancelada'):
        preview.recover_runtime('ca')


def test_reset_only_successor_then_validate(monkeypatch, capsys):
    from contextlib import nullcontext
    import psycopg
    calls = []
    vault = ['wrong']
    def vault_entry(role, password=None, *, replace=False):
        assert role == preview.staging.RUNTIME
        if password is not None:
            assert replace
            vault[0] = password
            calls.append('vault')
        return vault[0]
    def values(password, ca):
        if password == 'wrong':
            raise psycopg.OperationalError('password authentication failed')
        assert password == vault[0] and calls == ['vault', 'alter']
        return {'fixture': 'ok'}
    class Pgconn:
        ssl_in_use = True
        def encrypt_password(self, password, role, algorithm):
            assert role == preview.staging.RUNTIME.encode('ascii')
            assert algorithm == b'scram-sha-256'
            return b'synthetic-verifier'
    class DB:
        pgconn = Pgconn()
        def __enter__(self): return self
        def __exit__(self,*_): pass
        def transaction(self): return nullcontext()
        def execute(self, statement, params=None):
            if isinstance(statement, str):
                if 'current_user' in statement: return Result(('postgres','postgres'))
                if 'version_num' in statement: return Result((preview.staging.FINAL,))
                return Result((True,))
            rendered = statement.as_string()
            assert rendered.startswith('ALTER ROLE "' + preview.staging.RUNTIME + '" PASSWORD ')
            assert vault[0] not in rendered
            calls.append('alter')
    class Result:
        def __init__(self, value): self.value = value
        def fetchone(self): return self.value
    monkeypatch.setattr(preview.staging, 'vault_staging_role', vault_entry)
    monkeypatch.setattr(preview, 'runtime_values', values)
    monkeypatch.setattr('builtins.input', lambda _: 'REDEFINIR RUNTIME')
    monkeypatch.setattr(preview.staging, 'secret_prompt', lambda _: 'fixture-admin')
    monkeypatch.setattr(preview.staging, 'connect', lambda _: DB())
    monkeypatch.setattr(preview.staging, 'role_states', lambda _: preview.staging.EXPECTED)
    monkeypatch.setattr(preview.staging, 'writer_sessions', lambda _: 0)
    assert preview.recover_runtime('ca') == {'fixture': 'ok'}
    assert vault[0] not in capsys.readouterr().out
