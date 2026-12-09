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
