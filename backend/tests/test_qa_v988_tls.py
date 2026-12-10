from pathlib import Path

import certifi
import pytest

from app.core.config import Settings
from app.db.session import build_engine


@pytest.mark.parametrize("root", [None, "/fixtures/private-ca.pem"])
def test_remote_engine_passes_verified_tls_defaults_to_psycopg(monkeypatch, root):
    captured = {}

    def connect(*args, **kwargs):
        captured.update(kwargs)
        raise ConnectionAbortedError("Conexão interceptada antes da rede")

    monkeypatch.setattr("psycopg.connect", connect)
    url = "postgresql+psycopg://qa.example.test/qa?sslmode=verify-full"
    if root:
        url += f"&sslrootcert={root}"
    engine = build_engine(Settings(_env_file=None, database_url=url))
    try:
        with pytest.raises(ConnectionAbortedError):
            engine.connect()
        assert captured["host"] == "qa.example.test"
        assert captured["sslmode"] == "verify-full"
        assert captured["sslrootcert"] == (root or certifi.where())
        assert captured["gssencmode"] == "disable"
        assert captured["connect_timeout"] == 3
        if root is None:
            assert Path(captured["sslrootcert"]).is_file()
    finally:
        engine.dispose()
