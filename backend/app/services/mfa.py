"""Enrollment and verification using PyOTP and authenticated encryption."""

from secrets import token_hex
from datetime import datetime

import pyotp
import segno
from cryptography.fernet import Fernet, InvalidToken
from fastapi import HTTPException, Request

from app.core.access import digest
from app.models.access import LoginSession, User, UserMfa

SETUP_SECONDS = 600


def totp_clock() -> datetime:
    return datetime.now()


def cipher(request: Request) -> Fernet:
    key = request.app.state.settings.mfa_key
    if key is None:
        raise HTTPException(503)
    return Fernet(key.get_secret_value().encode("ascii"))


def setup_context(user: User, session: LoginSession) -> str:
    return f"setup:{user.id}:{session.digest}:"


def start_setup(request: Request, user: User, session: LoginSession) -> dict:
    encryption = cipher(request)
    secret = pyotp.random_base32()
    setup = encryption.encrypt((setup_context(user, session) + secret).encode()).decode()
    uri = pyotp.TOTP(secret).provisioning_uri(user.email, issuer_name="Órbita 088")
    qr = segno.make_qr(uri, error="M")
    return {"setup": setup, "secret": secret, "matrix": ["".join(map(str, row)) for row in qr.matrix]}


def timecode(secret: str, code: str) -> int | None:
    if len(code) != 6 or not code.isascii() or not code.isdecimal():
        return None
    try:
        return pyotp.TOTP(secret).verify_and_get_timecode(code, for_time=totp_clock(), valid_window=1)
    except pyotp.OTPVerificationError:
        return None


def confirm_setup(request: Request, user: User, session: LoginSession, setup: str, code: str):
    encryption = cipher(request)
    prefix = setup_context(user, session)
    try:
        payload = encryption.decrypt(setup.encode("ascii"), ttl=SETUP_SECONDS).decode("ascii")
    except (InvalidToken, UnicodeError):
        raise HTTPException(409) from None
    if not payload.startswith(prefix):
        raise HTTPException(409)
    secret = payload[len(prefix):]
    counter = timecode(secret, code)
    if counter is None:
        return None
    recovery = [token_hex(16) for _ in range(8)]
    factor = UserMfa(
        user_id=user.id,
        encrypted_secret=encryption.encrypt(f"{user.id}:{secret}".encode()).decode(),
        last_timecode=counter,
        recovery_digests=[digest(value) for value in recovery],
    )
    return factor, recovery


def verify_factor(request: Request, factor: UserMfa, code: str) -> bool:
    encryption = cipher(request)
    try:
        payload = encryption.decrypt(factor.encrypted_secret.encode("ascii")).decode("ascii")
    except (InvalidToken, UnicodeError):
        raise HTTPException(503) from None
    prefix = f"{factor.user_id}:"
    if not payload.startswith(prefix):
        raise HTTPException(503)
    if len(code) == 32 and code.isascii() and all(char in "0123456789abcdef" for char in code):
        fingerprint = digest(code)
        if fingerprint not in factor.recovery_digests:
            return False
        factor.recovery_digests = [value for value in factor.recovery_digests if value != fingerprint]
        return True
    counter = timecode(payload[len(prefix):], code)
    if counter is None or counter <= factor.last_timecode:
        return False
    factor.last_timecode = counter
    return True
