from hashlib import sha256
from secrets import token_urlsafe
from threading import BoundedSemaphore

from argon2 import PasswordHasher
from argon2.exceptions import VerificationError

# CREDENCIAIS E PERMISSÕES

PASSWORDS = PasswordHasher()
PASSWORD_SLOTS = BoundedSemaphore(4)
DUMMY_HASH = PASSWORDS.hash(token_urlsafe(32))
COOKIE = "mission_control_session"
PERMISSIONS = {
    "OWNER": frozenset(
        {
            "users:read",
            "users:write",
            "establishment:manage",
            "audit:read",
            "catalog:write",
            "orders:operate",
            "orders:read_pii",
            "orders:discount",
            "orders:finance",
            "orders:test",
            "reviews:manage",
        }
    ),
    "EMPLOYEE": frozenset({"orders:operate"}),
}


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
