from pathlib import Path

import psycopg
import pytest
from sqlalchemy.engine import URL

from tools import transfer_database as transfer


@pytest.fixture(autouse=True)
def clean_pg_environment(monkeypatch):
    import os

    for name in os.environ:
        if name.upper().startswith("PG"):
            monkeypatch.delenv(name)


def endpoint(host="example.test", username="owner", **options):
    return URL.create(
        "postgresql+psycopg", host=host, port=5432, database="postgres",
        username=username, password="sample:@/#?%", query=options,
    ).render_as_string(hide_password=False)


def test_connection_options_decode_secrets_and_keep_verified_tls(monkeypatch):
    monkeypatch.setenv("ORB_TRANSFER_CONNECT_TIMEOUT", "23")
    options, _ = transfer.connection_options(endpoint(sslmode="verify-full", channel_binding="require"))
    assert options["password"] == "sample:@/#?%"
    assert options["connect_timeout"] == 23
    assert options["channel_binding"] == "require"
    assert options["sslmode"] == "verify-full"
    assert Path(options["sslrootcert"]).is_file()
    assert options["gssencmode"] == "disable"


def test_pooler_identity_requires_matching_project_before_opening_connection(monkeypatch):
    project = "abcdefghijklmnopqrst"
    host = "aws-0-sa-east-1.pooler.supabase.com"
    uri = endpoint(host, "owner." + project, sslmode="verify-full")
    monkeypatch.setenv("ORB_TRANSFER_TARGET_URL", uri)
    expected = f"{host}:5432/postgres@{project}"
    assert transfer.connection_options(uri)[1] == expected
    with pytest.raises(transfer.TransferError, match="identidade"):
        with transfer.connection("ORB_TRANSFER_TARGET_URL", "mission_control", target_id=expected[:-1] + "a"):
            pytest.fail("Conectou ao projeto incorreto")
    with pytest.raises(transfer.TransferError, match="sufixo"):
        transfer.connection_options(endpoint(host, sslmode="verify-full"))


@pytest.mark.parametrize("options", [
    {"sslmode": "require"},
    {"sslmode": "verify-full", "hostaddr": "127.0.0.1"},
    {"sslmode": "verify-full", "channel_binding": "disable"},
    {"sslmode": "verify-full", "connect_timeout": "100"},
])
def test_rejects_unsafe_connection_options(options):
    with pytest.raises(transfer.TransferError):
        transfer.connection_options(endpoint(**options))


def test_libpq_environment_is_rejected(monkeypatch):
    monkeypatch.setenv("PGOPTIONS", "-c search_path=other")
    with pytest.raises(transfer.TransferError, match="herdada"):
        transfer.connection_options(endpoint(sslmode="verify-full"))


@pytest.mark.parametrize(("error", "category"), [
    (psycopg.errors.InvalidPassword("fixture secreto"), "autenticação"),
    (psycopg.errors.ConnectionTimeout("fixture secreto"), "timeout"),
    (psycopg.OperationalError("could not translate host: fixture secreto"), "DNS"),
    (psycopg.OperationalError("certificate verify failed: fixture secreto"), "TLS"),
    (psycopg.errors.UndefinedTable("fixture secreto"), "SQL"),
])
def test_diagnostic_does_not_report_driver_text(error, category):
    message = str(transfer.database_error(error))
    assert category in message
    assert "fixture" not in message


def test_connection_failure_does_not_create_directory(monkeypatch, tmp_path):
    monkeypatch.setenv("ORB_TRANSFER_SOURCE_URL", endpoint(sslmode="verify-full"))

    def fail(**kwargs):
        raise psycopg.errors.ConnectionTimeout("fixture secreto")

    monkeypatch.setattr(transfer.psycopg, "connect", fail)
    target = tmp_path / "novo"
    with pytest.raises(transfer.TransferError, match="timeout"):
        transfer.backup(target, "public")
    assert not target.exists()
