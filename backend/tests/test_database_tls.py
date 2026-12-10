import pytest
from pydantic import ValidationError

from app.core.config import Settings


@pytest.mark.parametrize("uri", [
    "postgresql+psycopg://database.example.test/db",
    "postgresql+psycopg://database.example.test/db?sslmode=require",
    "postgresql+psycopg://127.0.0.1/db?hostaddr=192.0.2.10",
    "postgresql+psycopg://127.0.0.1/db?service=remote",
])
def test_database_requires_verified_tls_for_remote_connections(uri):
    with pytest.raises(ValidationError):
        Settings(_env_file=None, database_url=uri)


@pytest.mark.parametrize("uri", [
    "postgresql+psycopg://127.0.0.1/db",
    "postgresql+psycopg://[::1]/db",
    "postgresql+psycopg://[2001:db8::1]/db?sslmode=verify-full",
    "postgresql+psycopg://database.example.test/db?sslmode=verify-full",
])
def test_database_accepts_isolated_loopback_and_verified_remote_configuration(uri):
    assert Settings(_env_file=None, database_url=uri).database_url is not None


def test_automatic_tls_uses_certifi_and_preserves_explicit_ca(monkeypatch):
    import certifi
    from app.db import session

    monkeypatch.setattr(session, "create_engine", lambda url, **options: (url, options))
    for ca in ("", "&sslrootcert=%2Fetc%2Fproject-ca.pem"):
        settings = Settings(
            _env_file=None,
            database_url="postgresql+psycopg://database.example.test/db?sslmode=verify-full" + ca,
        )
        url, options = session.build_engine(settings)
        assert url.query["sslmode"] == "verify-full"
        assert options["connect_args"]["gssencmode"] == "disable"
        if ca:
            assert url.query["sslrootcert"] == "/etc/project-ca.pem"
            assert "sslrootcert" not in options["connect_args"]
        else:
            assert options["connect_args"]["sslrootcert"] == certifi.where()


def test_supavisor_session_and_runtime_settings_are_separate(monkeypatch):
    from app.db import session

    monkeypatch.setattr(session, "create_engine", lambda url, **options: (url, options))
    settings = Settings(
        _env_file=None,
        database_url="postgresql+psycopg://role@aws-0-sa-east-1.pooler.supabase.com:5432/postgres?sslmode=verify-full",
        migration_database_url="postgresql+psycopg://owner@db.example.supabase.co/postgres?sslmode=verify-full",
        database_pool_size=2,
        database_max_overflow=0,
        database_prepare_statements=False,
    )
    runtime_url, runtime = session.build_engine(settings)
    migration_url, migration = session.build_engine(settings, migration=True)
    assert runtime_url.host.endswith(".pooler.supabase.com")
    assert migration_url.host == "db.example.supabase.co"
    assert runtime["pool_size"] == 2 and runtime["max_overflow"] == 0
    assert runtime["connect_args"]["prepare_threshold"] is None
    assert migration["poolclass"] is session.NullPool
    assert "pool_size" not in migration


def test_supavisor_transaction_url_is_rejected():
    with pytest.raises(ValidationError, match="modo sessão"):
        Settings(
            _env_file=None,
            database_url="postgresql+psycopg://role@aws-0-sa-east-1.pooler.supabase.com:6543/postgres?sslmode=verify-full",
        )
