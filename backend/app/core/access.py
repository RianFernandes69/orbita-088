from hashlib import sha256
from threading import BoundedSemaphore

from argon2 import PasswordHasher
from argon2.exceptions import VerificationError

from app.core.performance import timed

# CREDENCIAIS E PERMISSÕES

PASSWORDS = PasswordHasher()
PASSWORD_SLOTS = BoundedSemaphore(4)
# Hash de preenchimento para que logins sem usuário ainda executem Argon2.
# Mantém os mesmos parâmetros de PASSWORDS sem calcular um hash no import.
DUMMY_HASH = (
    "$argon2id$v=19$m=65536,t=3,p=4$y57QRmg3CyB6RJW2LIwrGw"
    "$nPfeYqFaRJKMeuieE0i5qeHSgnN2+IN0DUIgPCkbK1s"
)
COOKIE = "mission_control_session"
PERMISSIONS = {
    "OWNER": frozenset(
        {
            "users:read",
            "users:write",
            "establishment:manage",
            "audit:read",
            "catalog:write",
            "catalog:publish",
            "orders:operate",
            "orders:read_pii",
            "orders:discount",
            "orders:finance",
            "orders:test",
            "reviews:read",
            "reviews:manage",
        }
    ),
    "MANAGER": frozenset({"users:read", "users:write", "catalog:write", "orders:operate", "reviews:read", "reviews:manage"}),
    "EMPLOYEE": frozenset({"orders:operate", "reviews:read"}),
}


@timed("password_verify_ms")
def verifies(password_hash: str, password: str) -> bool:
    try:
        with PASSWORD_SLOTS:
            return PASSWORDS.verify(password_hash, password)
    except VerificationError:
        return False


def hash_password(password: str) -> str:
    with PASSWORD_SLOTS:
        return PASSWORDS.hash(password)


def digest(value: str) -> str:
    return sha256(value.encode()).hexdigest()
