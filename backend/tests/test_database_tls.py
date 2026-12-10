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
