import asyncio
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.bootstrap import OwnerExists, create_initial_owner
from app.core.access import COOKIE, DUMMY_HASH, PASSWORDS, digest, hash_password, verifies
from app.core.config import Settings
from app.models.access import AuditEvent, LoginBucket, LoginSession, User
from app.schemas.access import UserCreate
from app.services.access import now

# DADOS FICTÍCIOS E ISOLAMENTO

ORIGIN = "http://localhost:5173"
HEADERS = {"Origin": ORIGIN, "X-Mission-Control": "1"}
PASSWORD = "teste-ficticio-010203"
NEW_PASSWORD = "teste-ficticio-040506"
API = "/api/v1"


def test_password_hash_uses_salt_and_checks_password():
    first, second = hash_password(PASSWORD), hash_password(PASSWORD)
    assert first != second
    assert not PASSWORDS.check_needs_rehash(DUMMY_HASH)
    assert first.startswith("$argon2id$")
    assert verifies(first, PASSWORD)
    assert not verifies(first, NEW_PASSWORD)
    assert not verifies(DUMMY_HASH, PASSWORD)


def owner(engine, email="owner@example.test"):
    with Session(engine) as db:
        return create_initial_owner(
            db, UserCreate(name="Responsável", email=email, password=PASSWORD)
        )


async def login(client, email="owner@example.test", password=PASSWORD):
    return await client.post(
        API + "/auth/login",
        headers=HEADERS,
        json={"email": email, "password": password},
    )


# FLUXOS COM POSTGRESQL


@pytest.mark.postgres
@pytest.mark.anyio
async def test_login_csrf_refresh_logout_and_expiry(access, api_client):
    app, engine = access
    owner(engine, " OWNER@Example.Test ")
    async with api_client(app) as client:
        assert (await client.get(API + "/auth/me")).status_code == 401
        assert (await client.post(API + "/auth/login", json={})).status_code == 403
        assert (
            await client.post(API + "/auth/login", headers=HEADERS, content="x" * 16385)
        ).status_code == 413
        invalid = await login(client, password=NEW_PASSWORD)
        unknown = await login(client, email="unknown@example.test")
        assert invalid.status_code == unknown.status_code == 401
        assert invalid.headers["Cache-Control"] == "no-store"
        assert invalid.json()["message"] == unknown.json()["message"]
        valid = await login(client, email=" OWNER@Example.Test ")
        assert valid.status_code == 200
        assert valid.json()["email"] == "owner@example.test"
        assert "password_hash" not in valid.json()
        assert "httponly" in valid.headers["set-cookie"].lower()
        assert "samesite=strict" in valid.headers["set-cookie"].lower()
        old = client.cookies.get(COOKIE)
        assert (
            await client.post(API + "/auth/refresh", headers=HEADERS)
        ).status_code == 204
        async with api_client(app) as replay:
            assert (
                await replay.get(
                    API + "/auth/me", headers={"Cookie": f"{COOKIE}={old}"}
                )
            ).status_code == 401
        with Session(engine) as db:
            session = db.scalar(select(LoginSession))
            session.expires_at = now() - timedelta(seconds=1)
            db.commit()
        assert (await client.get(API + "/auth/me")).status_code == 401
        assert (await login(client)).status_code == 200
        assert (
            await client.post(API + "/auth/logout", headers=HEADERS)
        ).status_code == 204
        assert (await client.get(API + "/auth/me")).status_code == 401


@pytest.mark.postgres
@pytest.mark.anyio
async def test_users_permissions_revocation_and_audit(access, api_client):
    app, engine = access
    owner_id = owner(engine)
    source = {
        "name": "Atendimento",
        "email": "staff@example.test",
        "password": PASSWORD,
    }
    async with api_client(app) as admin, api_client(app) as employee:
        assert (await login(admin)).status_code == 200
        created = await admin.post(API + "/admin/users", headers=HEADERS, json=source)
        assert created.status_code == 201
        staff = created.json()["id"]
        assert (
            await admin.post(API + "/admin/users", headers=HEADERS, json=source)
        ).status_code == 409
        assert (
            await admin.patch(
                f"{API}/admin/users/{staff}", headers=HEADERS, json={"active": False}
            )
        ).status_code == 422
        assert (await login(employee, source["email"])).status_code == 200
        assert (await employee.get(f"{API}/admin/users/{owner_id}")).status_code == 403
        assert (
            await employee.patch(
                f"{API}/admin/users/{staff}", headers=HEADERS, json={"role": "OWNER"}
            )
        ).status_code == 403
        assert (await employee.get(API + "/admin/audit")).status_code == 403
        changed = await employee.post(
            API + "/auth/change-password",
            headers=HEADERS,
            json={"current_password": PASSWORD, "new_password": NEW_PASSWORD},
        )
        assert changed.status_code == 204
        assert (await employee.get(API + "/auth/me")).status_code == 401
        assert (await login(employee, source["email"], NEW_PASSWORD)).status_code == 200
        assert (
            await admin.post(f"{API}/admin/users/{staff}/deactivate", headers=HEADERS)
        ).status_code == 200
        assert (await employee.get(API + "/auth/me")).status_code == 401
        assert (await login(employee, source["email"], NEW_PASSWORD)).status_code == 401
        filtered = await admin.get(API + "/admin/users", params={"active": "false", "q": "STAFF@"})
        assert [user["id"] for user in filtered.json()] == [staff]
        assert (await admin.get(API + "/admin/users", params={"active": "true", "q": "staff@"})).json() == []
        assert (
            await admin.post(f"{API}/admin/users/{staff}/activate", headers=HEADERS)
        ).status_code == 200
        assert (
            await admin.post(
                f"{API}/admin/users/{owner_id}/deactivate", headers=HEADERS
            )
        ).status_code == 409
        assert (
            await admin.patch(
                f"{API}/admin/users/{owner_id}",
                headers=HEADERS,
                json={"role": "EMPLOYEE"},
            )
        ).status_code == 409
        assert (await login(employee, source["email"], NEW_PASSWORD)).status_code == 200
        staff_path = f"{API}/admin/users/{staff}"
        assert (await employee.delete(staff_path, headers=HEADERS)).status_code == 403
        assert (await admin.delete(f"{API}/admin/users/{owner_id}", headers=HEADERS)).status_code == 403
        assert (await admin.delete(staff_path, headers=HEADERS)).status_code == 204
        assert (await employee.get(API + "/auth/me")).status_code == 401
        assert (await login(employee, source["email"], NEW_PASSWORD)).status_code == 401
        assert (await admin.get(staff_path)).status_code == 404
        assert (await admin.post(staff_path + "/activate", headers=HEADERS)).status_code == 404
        assert all(user["id"] != staff for user in (await admin.get(API + "/admin/users")).json())
        assert (await admin.post(API + "/admin/users", headers=HEADERS, json=source)).status_code == 201
        secondary = await admin.post(
            API + "/admin/users",
            headers=HEADERS,
            json={**source, "name": "Proprietário de teste", "email": "other-owner@example.test", "role": "OWNER"},
        )
        assert secondary.status_code == 201
        secondary_path = f"{API}/admin/users/{secondary.json()['id']}"
        assert (await admin.delete(secondary_path, headers=HEADERS)).status_code == 403
        assert (await admin.post(secondary_path + "/deactivate", headers=HEADERS)).status_code == 200
        assert (await admin.delete(secondary_path, headers=HEADERS)).status_code == 204
        assert (await admin.post(secondary_path + "/activate", headers=HEADERS)).status_code == 404
        assert (await admin.get(API + "/auth/me")).json()["role"] == "OWNER"
        response = await admin.get(API + "/admin/audit")
        assert response.status_code == 200
        actions = {event["action"] for event in response.json()}
        assert {
            "user_created",
            "access_denied",
            "password_changed",
            "user_deactivated",
            "user_activated",
            "user_deleted",
            "login_invalid",
        } <= actions
        assert PASSWORD not in response.text and NEW_PASSWORD not in response.text


@pytest.mark.postgres
@pytest.mark.anyio
async def test_concurrent_bootstrap_and_refresh(access, api_client):
    app, engine = access

    def create(email):
        try:
            return owner(engine, email)
        except OwnerExists:
            return None

    emails = ("first@example.test", "second@example.test")
    created = await asyncio.gather(
        *(asyncio.to_thread(create, email) for email in emails)
    )
    assert sum(item is not None for item in created) == 1
    winner = emails[0 if created[0] else 1]
    async with api_client(app) as client, api_client(app) as duplicate:
        assert (await login(client, winner)).status_code == 200
        duplicate.cookies.set(COOKIE, client.cookies.get(COOKIE))
        responses = await asyncio.gather(
            *(
                c.post(API + "/auth/refresh", headers=HEADERS)
                for c in (client, duplicate)
            )
        )
        assert sorted(response.status_code for response in responses) == [204, 401]
    with Session(engine) as db:
        assert len(db.scalars(select(User)).all()) == 1
        assert len(db.scalars(select(LoginSession)).all()) == 1


@pytest.mark.postgres
@pytest.mark.anyio
async def test_rate_limit_and_credential_free_audit(access, api_client, monkeypatch):
    app, engine = access
    owner(engine)
    monkeypatch.setattr(
        "app.services.access.now", lambda: datetime(2026, 12, 1, tzinfo=UTC)
    )
    async with api_client(app) as client:
        responses = await asyncio.gather(
            *(login(client, password=NEW_PASSWORD) for _ in range(13))
        )
        assert sorted(response.status_code for response in responses) == [401] * 12 + [
            429
        ]
    with Session(engine) as db:
        failed = db.scalars(
            select(AuditEvent).where(AuditEvent.action == "login_invalid")
        ).all()
        assert db.get(LoginBucket, digest("global")).attempts == 12
        assert sorted(bucket.attempts for bucket in db.scalars(select(LoginBucket))) == [12, 12]
        assert len(failed) == 12
        assert all(
            event.actor_id is None and event.resource_id is None for event in failed
        )


@pytest.mark.postgres
@pytest.mark.anyio
async def test_concurrent_owner_deactivations_keep_one_active_owner(access, api_client):
    app, engine = access
    first = owner(engine)
    async with api_client(app) as left, api_client(app) as right:
        assert (await login(left)).status_code == 200
        response = await left.post(
            API + "/admin/users",
            headers=HEADERS,
            json={
                "name": "Segundo",
                "email": "second@example.test",
                "password": PASSWORD,
                "role": "OWNER",
            },
        )
        assert response.status_code == 201
        second = response.json()["id"]
        assert (await login(right, "second@example.test")).status_code == 200
        outcomes = await asyncio.gather(
            left.post(f"{API}/admin/users/{second}/deactivate", headers=HEADERS),
            right.post(f"{API}/admin/users/{first}/deactivate", headers=HEADERS),
        )
        assert sorted(item.status_code for item in outcomes) == [200, 401]
    with Session(engine) as db:
        assert (
            len(
                db.scalars(
                    select(User.id).where(User.role == "OWNER", User.active)
                ).all()
            )
            == 1
        )


def test_auth_configuration_outside_loopback_requires_secure_cookie():
    from pydantic import ValidationError

    with pytest.raises(ValidationError):
        Settings(
            _env_file=None,
            auth_origin="https://admin.example.test",
            auth_secure_cookie=False,
        )
    with pytest.raises(ValidationError):
        Settings(_env_file=None, auth_origin="http://admin.example.test")
