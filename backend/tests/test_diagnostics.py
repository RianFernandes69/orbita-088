import os
import shutil
import socket
import subprocess
import sys
from pathlib import Path

# REGRESSÃO DE SAÍDAS COM SEGREDOS FICTÍCIOS

BACKEND = Path(__file__).resolve().parents[1]
PASSWORD = "ficticia-senha-pg-93"
TOKEN = "ficticio-token-privado-74"


def test_connection_failure_outputs_are_safe(tmp_path):
    with socket.socket() as unavailable:
        unavailable.bind(("127.0.0.1", 0))
        port = unavailable.getsockname()[1]
        url = f"postgresql+psycopg://mission_control:{PASSWORD}@127.0.0.1:{port}/test"
        env = {
            **os.environ,
            "MISSION_CONTROL_DATABASE_URL": url,
            "MISSION_CONTROL_TEST_DATABASE_URL": url,
        }
        xml = tmp_path / "report.xml"
        pytest_run = subprocess.run(
            [
                sys.executable,
                "-m",
                "pytest",
                "tests/test_postgres.py",
                "-m",
                "postgres",
                "--showlocals",
                "--tb=long",
                f"--junitxml={xml}",
            ],
            cwd=BACKEND,
            env=env,
            capture_output=True,
            text=True,
            timeout=30,
        )
        migration = subprocess.run(
            [sys.executable, "-m", "alembic", "current"],
            cwd=BACKEND,
            env=env,
            capture_output=True,
            text=True,
            timeout=30,
        )

    assert pytest_run.returncode == 1
    assert migration.returncode == 1
    for output in (
        pytest_run.stdout + pytest_run.stderr,
        xml.read_text(encoding="utf-8"),
        migration.stdout + migration.stderr,
    ):
        assert "OperationalError" in output
        assert PASSWORD not in output
        assert "postgresql+psycopg://" not in output
        assert ".py:" in output


def test_generic_failure_preserves_type_and_chain(tmp_path):
    shutil.copy(BACKEND / "tests/conftest.py", tmp_path / "conftest.py")
    test = tmp_path / "test_falha.py"
    test.write_text(
        f"""import logging
def test_falha():
    token = {TOKEN!r}
    print(token)
    logging.warning(token)
    try:
        raise ValueError(token)
    except ValueError as exc:
        raise RuntimeError(token) from exc
""",
        encoding="utf-8",
    )
    result = subprocess.run(
        [
            sys.executable,
            "-m",
            "pytest",
            "-c",
            str(BACKEND / "pytest.ini"),
            "--showlocals",
            str(test),
        ],
        cwd=BACKEND,
        capture_output=True,
        text=True,
        timeout=30,
    )
    output = result.stdout + result.stderr
    assert result.returncode == 1
    assert "Falha: builtins.RuntimeError" in output
    assert "Causa: builtins.ValueError" in output
    assert "test_falha.py:" in output
    assert TOKEN not in output


def test_uncaptured_output_is_rejected():
    result = subprocess.run(
        [sys.executable, "-m", "pytest", "-s", "tests/test_postgres.py"],
        cwd=BACKEND,
        capture_output=True,
        text=True,
        timeout=30,
    )
    assert result.returncode == 4
    assert "captura protegida" in result.stderr
