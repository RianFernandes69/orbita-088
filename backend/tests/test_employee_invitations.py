from datetime import timedelta

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.access import digest
from app.models.access import EmployeeInvitation, User
from app.services.access import now
from test_access import API, HEADERS, PASSWORD, login, owner

PATH = API + "/admin/employee-invitations"
ACCEPT = API + "/auth/employee-invitations/accept"


@pytest.mark.anyio
async def test_invitation_page_headers(api_client):
    from app.main import create_app
    from app.core.config import Settings

    async with api_client(create_app(Settings(_env_file=None))) as client:
        page = await client.get("/mission-control/convite")
        assert page.status_code == 200
        assert page.headers["referrer-policy"] == "no-referrer"
        assert page.headers["cache-control"] == "no-store"
        assert "invitation-form" in page.text


@pytest.mark.postgres
@pytest.mark.anyio
async def test_issue_accept_and_permissions(access, api_client):
    app, engine = access
    owner(engine)
    email = "staff-invite@example.test"
    async with api_client(app) as admin, api_client(app) as guest:
        assert (await guest.get(PATH)).status_code == 401
        assert (await login(admin)).status_code == 200
        assert (await admin.post(PATH, json={"email": email})).status_code == 403
        assert (await admin.post(PATH, headers=HEADERS, json={"email": email, "role": "OWNER"})).status_code == 422
        issued = await admin.post(PATH, headers=HEADERS, json={"email": email})
        assert issued.status_code == 201
        data = issued.json()
        assert data["role"] == "EMPLOYEE"
        assert data["status"] == "pending"
        assert issued.headers["cache-control"] == "no-store"
        token = data["token"]
        assert len(token) == 43
        with Session(engine) as db:
            record = db.scalar(select(EmployeeInvitation))
            assert record.token_digest == digest(token)
            assert record.token_digest != token
        listed = await admin.get(PATH)
        assert listed.json()[0]["status"] == "pending"
        assert "token" not in listed.json()[0]
        assert "token_digest" not in listed.json()[0]
        assert (await admin.post(PATH, headers=HEADERS, json={"email": email})).status_code == 409
        payload = {"token": token, "email": email, "name": "Funcionário teste", "password": PASSWORD}
        assert (await guest.post(ACCEPT, json=payload)).status_code == 403
        assert (await guest.post(ACCEPT, headers=HEADERS, json={**payload, "email": "wrong@example.test"})).status_code == 409
        assert (await guest.post(ACCEPT, headers=HEADERS, json={**payload, "role": "OWNER"})).status_code == 422
        assert (await guest.post(ACCEPT, headers=HEADERS, json=payload)).status_code == 204
        assert (await guest.post(ACCEPT, headers=HEADERS, json=payload)).status_code == 409
        assert (await admin.get(PATH)).json()[0]["status"] == "accepted"
        assert (await login(guest, email=email)).json()["role"] == "EMPLOYEE"
        assert (await guest.get(PATH)).status_code == 403
        assert (await guest.post(PATH, headers=HEADERS, json={"email": "other@example.test"})).status_code == 403
        assert (await admin.post(PATH + "/" + data["id"] + "/revoke", headers=HEADERS)).status_code == 409
        with Session(engine) as db:
            assert db.scalar(select(User.role).where(User.email == email)) == "EMPLOYEE"


@pytest.mark.postgres
@pytest.mark.anyio
async def test_revocation_expiry_and_existing_account(access, api_client):
    app, engine = access
    owner(engine)
    async with api_client(app) as admin, api_client(app) as guest:
        assert (await login(admin)).status_code == 200

        async def issue(email):
            return (await admin.post(PATH, headers=HEADERS, json={"email": email})).json()

        async def accept(data):
            return await guest.post(ACCEPT, headers=HEADERS, json={
                "email": data["email"], "token": data["token"], "name": "Teste", "password": PASSWORD
            })

        revoked = await issue("revoked@example.test")
        response = await admin.post(PATH + "/" + revoked["id"] + "/revoke", headers=HEADERS)
        assert response.json()["status"] == "revoked"
        assert (await accept(revoked)).status_code == 409
        expired = await issue("expired@example.test")
        with Session(engine) as db:
            invitation = db.scalar(select(EmployeeInvitation).where(EmployeeInvitation.email == expired["email"]))
            invitation.created_at = now() - timedelta(days=3)
            invitation.expires_at = now() - timedelta(hours=1)
            db.commit()
        assert (await accept(expired)).status_code == 409
        assert any(r["status"] == "expired" for r in (await admin.get(PATH)).json())
        assert (await issue(expired["email"]))["status"] == "pending"
        clash = await issue("exists@example.test")
        assert (await admin.post(API + "/admin/users", headers=HEADERS, json={
            "email": clash["email"], "name": "Existente", "password": PASSWORD
        })).status_code == 201
        assert (await accept(clash)).status_code == 409
        assert (await admin.post(PATH, headers=HEADERS, json={"email": clash["email"]})).status_code == 409


@pytest.mark.postgres
@pytest.mark.anyio
async def test_concurrent_acceptance_is_single_use(access, api_client):
    import asyncio
    from sqlalchemy import func

    app, engine = access
    owner(engine)
    async with api_client(app) as admin, api_client(app) as first, api_client(app) as second:
        assert (await login(admin)).status_code == 200
        email = "race@example.test"
        issued = await admin.post(PATH, headers=HEADERS, json={"email": email})
        payload = {"token": issued.json()["token"], "email": email, "name": "Teste", "password": PASSWORD}
        responses = await asyncio.gather(
            first.post(ACCEPT, headers=HEADERS, json=payload),
            second.post(ACCEPT, headers=HEADERS, json=payload),
        )
        assert sorted(r.status_code for r in responses) == [204, 409]
        with Session(engine) as db:
            assert db.scalar(select(func.count()).select_from(User).where(User.email == email)) == 1


@pytest.mark.postgres
@pytest.mark.anyio
async def test_manager_invitation_and_team_scope(access, api_client):
    app, engine = access
    owner_id = owner(engine)
    manager_email = "manager@example.test"
    staff_email = "attendant@example.test"
    users = API + "/admin/users"
    async with api_client(app) as admin, api_client(app) as manager, api_client(app) as staff:
        assert (await login(admin)).status_code == 200
        issued = await admin.post(PATH, headers=HEADERS, json={
            "email": manager_email, "name": "Gerente teste", "role": "MANAGER"
        })
        assert issued.status_code == 201
        assert (await manager.post(ACCEPT, headers=HEADERS, json={
            "token": issued.json()["token"], "email": manager_email,
            "name": "Gerente teste", "password": PASSWORD
        })).status_code == 204
        assert (await login(manager, email=manager_email)).json()["role"] == "MANAGER"
        blocked_invite = await manager.post(PATH, headers=HEADERS, json={
            "email": "other-manager@example.test", "role": "MANAGER"
        })
        assert blocked_invite.status_code == 403
        assert (await manager.get(f"{users}/{owner_id}")).status_code == 403
        assert (await manager.post(f"{users}/{owner_id}/deactivate", headers=HEADERS)).status_code == 403
        assert (await manager.get(API + "/admin/catalog/publication/preview")).status_code == 403
        assert (await manager.get(API + "/admin/catalog/categories")).status_code == 200
        invitation = await manager.post(PATH, headers=HEADERS, json={"email": staff_email})
        assert invitation.status_code == 201
        assert (await staff.post(ACCEPT, headers=HEADERS, json={
            "token": invitation.json()["token"], "email": staff_email,
            "name": "Atendente teste", "password": PASSWORD
        })).status_code == 204
        staff_id = (await login(staff, email=staff_email)).json()["id"]
        assert [user["id"] for user in (await manager.get(users)).json()] == [staff_id]
        assert (await manager.patch(f"{users}/{staff_id}", headers=HEADERS, json={"role": "MANAGER"})).status_code == 403
        assert (await manager.delete(f"{users}/{staff_id}", headers=HEADERS)).status_code == 403
        assert (await manager.post(f"{users}/{staff_id}/deactivate", headers=HEADERS)).status_code == 200
        assert (await staff.get(API + "/auth/me")).status_code == 401
