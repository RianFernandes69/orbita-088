"""Validação e armazenamento temporário da CA do runtime PostgreSQL."""

import base64
import hashlib
import os
import re
import ssl
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Lock

MAX_PEM_BYTES = 32 * 1024
CERTIFICATE = (
    rb"-----BEGIN CERTIFICATE-----\r?\n"
    rb"[A-Za-z0-9+/=][A-Za-z0-9+/=\r\n]*\r?\n"
    rb"-----END CERTIFICATE-----"
)
_cache_lock = Lock()
_cache_directory: TemporaryDirectory | None = None


def decode_database_ca(encoded: str) -> bytes:
    encoded = encoded.strip()
    try:
        if len(encoded) > 4 * ((MAX_PEM_BYTES + 2) // 3):
            raise ValueError
        pem = base64.b64decode(encoded, validate=True).strip()
        if len(pem) > MAX_PEM_BYTES or not re.fullmatch(rb"(?:" + CERTIFICATE + rb"\s*)+", pem):
            raise ValueError
        context = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
        context.load_verify_locations(cadata=pem.decode("ascii"))
        stats = context.cert_store_stats()
        if not stats["x509_ca"] or stats["x509_ca"] != stats["x509"]:
            raise ValueError
    except (ValueError, ssl.SSLError):
        raise ValueError("Informe certificados PEM de CA válidos em Base64.") from None
    return pem + b"\n"


def database_ca_file(pem: bytes) -> str:
    global _cache_directory
    with _cache_lock:
        if _cache_directory is None:
            _cache_directory = TemporaryDirectory(prefix="mission-control-ca-")
        path = Path(_cache_directory.name) / (hashlib.sha256(pem).hexdigest() + ".pem")
        if not path.is_file():
            # O diretório temporário é privado. O modo x impede sobrescrita.
            try:
                with open(path, "xb", opener=_private_file) as destination:
                    destination.write(pem)
            except OSError:
                path.unlink(missing_ok=True)
                raise
        return str(path)


def _private_file(path, flags):
    return os.open(path, flags, 0o600)
