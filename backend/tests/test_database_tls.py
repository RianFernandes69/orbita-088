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


@pytest.fixture
def direct_ca(monkeypatch):
    import base64
    from pathlib import Path

    import certifi

    bundle = Path(certifi.where()).read_bytes()
    start = bundle.index(b"-----BEGIN CERTIFICATE-----")
    end = bundle.index(b"-----END CERTIFICATE-----", start) + len(b"-----END CERTIFICATE-----")
    pem = bundle[start:end] + b"\n"
    encoded = base64.b64encode(pem).decode("ascii")
    monkeypatch.setenv("MISSION_CONTROL_DATABASE_CA_PEM_BASE64", encoded + "\r\n")
    return pem


def test_runtime_uses_private_custom_ca_and_migrations_keep_separate_trust(monkeypatch, direct_ca):
    from pathlib import Path
    import os

    import certifi
    from app.db import session

    monkeypatch.setattr(session, "create_engine", lambda url, **options: (url, options))
    settings = Settings(
        _env_file=None,
        database_url="postgresql+psycopg://owner@db.example.test/db?sslmode=verify-full",
        migration_database_url="postgresql+psycopg://other@migration.example.test/db?sslmode=verify-full",
    )
    url, options = session.build_engine(settings)
    path = Path(options["connect_args"]["sslrootcert"])
    assert path.read_bytes() == direct_ca
    assert options["connect_args"]["gssencmode"] == "disable"
    assert url.host == "db.example.test" and url.query["sslmode"] == "verify-full"
    if os.name == "posix":
        assert path.stat().st_mode & 0o777 == 0o600
        assert path.parent.stat().st_mode & 0o777 == 0o700
    assert session.build_engine(settings)[1]["connect_args"]["sslrootcert"] == str(path)
    assert session.build_engine(settings, migration=True)[1]["connect_args"]["sslrootcert"] == certifi.where()


@pytest.mark.parametrize("query", ["", "?sslmode=verify-full&sslrootcert=another.pem"])
def test_custom_ca_rejects_ambiguous_or_unverified_tls(direct_ca, query):
    with pytest.raises(ValidationError, match="exige sslmode=verify-full"):
        Settings(_env_file=None, database_url="postgresql+psycopg://127.0.0.1/db" + query)


@pytest.mark.parametrize("payload", [
    b"-----BEGIN CERTIFICATE-----\nZm9v\n-----END CERTIFICATE-----",
    b"-----BEGIN PRIVATE KEY-----\nZm9v\n-----END PRIVATE KEY-----",
    b"a" * (33 * 1024),
])
def test_custom_ca_rejects_invalid_content_without_echoing_it(payload):
    import base64

    value = base64.b64encode(payload).decode("ascii")
    with pytest.raises(ValidationError) as error:
        Settings(_env_file=None, database_ca_pem_base64=value)
    assert "certificados PEM de CA" in str(error.value)
    assert value not in str(error.value)


def test_custom_ca_rejects_malformed_base64():
    with pytest.raises(ValidationError, match="PEM de CA"):
        Settings(_env_file=None, database_ca_pem_base64="!!!")
