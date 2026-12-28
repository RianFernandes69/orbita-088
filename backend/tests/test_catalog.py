import asyncio
from uuid import uuid4

import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.access import hash_password
from app.models.access import AuditEvent, User

# CONTRATOS DO CATÁLOGO COM POSTGRESQL

ROOT = "/api/v1/admin/catalog"
ORIGIN = {"Origin": "http://localhost:5173", "X-Mission-Control": "1"}
PASSWORD = "fixture-de-teste-catálogo"
pytestmark = [pytest.mark.anyio, pytest.mark.postgres]


def create_account(engine, role):
    email = f"{uuid4().hex}@example.test"
    with Session(engine) as db:
        db.add(
            User(
                name="Conta de teste",
                email=email,
                password_hash=hash_password(PASSWORD),
                role=role,
            )
        )
        db.commit()
    return email


async def sign_in(client, email):
    assert (
        await client.post(
            "/api/v1/auth/login",
            headers=ORIGIN,
            json={"email": email, "password": PASSWORD},
        )
    ).status_code == 200


async def category(client, name="Categoria de teste"):
    response = await client.post(
        ROOT + "/categories", headers=ORIGIN, json={"name": name}
    )
    assert response.status_code == 201
    return response.json()


async def test_catalog_permission_and_origin(access, api_client):
    app, engine = access
    employee = create_account(engine, "EMPLOYEE")
    owner = create_account(engine, "OWNER")
    async with api_client(app) as client:
        assert (await client.get(ROOT + "/products")).status_code == 401
        await sign_in(client, employee)
        assert (await client.get(ROOT + "/categories")).status_code == 403
        assert (
            await client.post(
                ROOT + "/categories", headers=ORIGIN, json={"name": "Teste"}
            )
        ).status_code == 403
        assert (
            await client.get(ROOT + "/images/produtos/batata-simples.webp")
        ).status_code == 403
        await sign_in(client, owner)
        assert (
            await client.post(ROOT + "/categories", json={"name": "Teste"})
        ).status_code == 403
        assert (
            await client.get(ROOT + "/images/produtos/batata-simples.webp")
        ).headers["content-type"] == "image/webp"


async def test_persists_products_categories_and_audit(access, api_client):
    app, engine = access
    owner = create_account(engine, "OWNER")
    async with api_client(app) as client:
        await sign_in(client, owner)
        group = await category(client)
        payload = {
            "category_id": group["id"],
            "name": "Bebida de teste",
            "price_cents": 949,
            "groups": [
                {
                    "name": "Volume",
                    "kind": "variation",
                    "minimum": 1,
                    "maximum": 1,
                    "options": [
                        {"name": "Copo", "surcharge_cents": 0},
                        {"name": "Jarra", "surcharge_cents": 550},
                    ],
                }
            ],
        }
        made = await client.post(ROOT + "/products", headers=ORIGIN, json=payload)
        assert made.status_code == 201
        product = made.json()
        key = f"{ROOT}/products/{product['id']}"
        assert (await client.get(key)).json()["groups"][0]["options"][1][
            "surcharge_cents"
        ] == 550
        assert (
            await client.get(
                ROOT + "/products", params={"q": "Bebida", "sort": "price"}
            )
        ).json()["available"] == 1
        assert (await client.get(ROOT + "/products", params={"q": "%"})).json()[
            "matched"
        ] == 0
        assert (await client.get(ROOT + "/categories")).json()[0]["product_count"] == 1
        update = await client.patch(
            key,
            headers=ORIGIN,
            json={**payload, "price_cents": 1050, "revision": product["revision"]},
        )
        assert update.status_code == 200
        assert update.json()["revision"] == product["revision"] + 1
        assert (
            await client.patch(
                key + "/availability",
                headers=ORIGIN,
                json={"active": False, "revision": product["revision"]},
            )
        ).status_code == 409
        assert (
            await client.patch(
                key + "/availability",
                headers=ORIGIN,
                json={"active": False, "revision": update.json()["revision"]},
            )
        ).status_code == 200
        assert (
            await client.get(ROOT + "/products", params={"availability": "unavailable"})
        ).json()["matched"] == 1
        change = await client.patch(
            f"{ROOT}/categories/{group['id']}",
            headers=ORIGIN,
            json={
                "name": "Categoria renomeada",
                "position": 2,
                "active": False,
                "revision": group["revision"],
            },
        )
        assert change.status_code == 200
        assert (
            await client.patch(
                key + "/availability",
                headers=ORIGIN,
                json={"active": True, "revision": update.json()["revision"] + 1},
            )
        ).json()["effective_active"] is False
        assert (await client.get(key)).json()["category"] == "Categoria renomeada"
        assert (await client.delete(key, headers=ORIGIN)).status_code == 405
    with Session(engine) as db:
        assert (
            db.scalar(
                select(func.count())
                .select_from(AuditEvent)
                .where(AuditEvent.catalog_resource_id.is_not(None))
            )
            == 6
        )


async def test_invalid_catalog_payloads_fail_without_writes(access, api_client):
    app, engine = access
    owner = create_account(engine, "OWNER")
    async with api_client(app) as client:
        await sign_in(client, owner)
        group = await category(client)
        assert (
            await client.post(
                ROOT + "/categories", headers=ORIGIN, json={"name": group["name"]}
            )
        ).status_code == 409
        payload = {
            "name": "Produto de teste",
            "category_id": group["id"],
            "price_cents": 1099,
        }
        for invalid in (
            {"price_cents": -1},
            {"position": -1},
            {"position": 100000},
            {"position": 1.5},
            {"position": "1"},
            {"price_cents": 10.05},
            {"price_cents": 10_000_000},
            {"price_cents": "R$ 10,99"},
            {"price_cents": 1e3},
            {"price_cents": True},
            {
                "groups": [
                    {
                        "name": "Extra",
                        "kind": "addon",
                        "options": [{"name": "Teste", "surcharge_cents": 10_000_000}],
                    }
                ]
            },
            {
                "groups": [
                    {
                        "name": "Extra",
                        "kind": "addon",
                        "options": [{"name": "Teste", "surcharge_cents": -1}],
                    }
                ]
            },
            {"category_id": str(uuid4())},
            {"image": "../../.env"},
            {"image": "https://example.test/produto.png"},
            {
                "groups": [
                    {
                        "name": "Extra",
                        "kind": "addon",
                        "minimum": 2,
                        "maximum": 1,
                        "options": [{"name": "Teste"}],
                    }
                ]
            },
            {
                "groups": [
                    {
                        "name": "Extra",
                        "kind": "addon",
                        "maximum": 2,
                        "options": [{"name": "Igual"}, {"name": "igual"}],
                    }
                ]
            },
        ):
            assert (
                await client.post(
                    ROOT + "/products", headers=ORIGIN, json={**payload, **invalid}
                )
            ).status_code == 422
        assert (await client.get(ROOT + "/products")).json()["total"] == 0
        maximum = {
            **payload,
            "price_cents": 9_999_999,
            "groups": [
                {
                    "name": "Extra",
                    "kind": "addon",
                    "options": [{"name": "Teste", "surcharge_cents": 9_999_999}],
                }
            ],
        }
        made = await client.post(ROOT + "/products", headers=ORIGIN, json=maximum)
        assert made.status_code == 201
        result = made.json()
        assert result["price_cents"] == 9_999_999
        assert result["groups"][0]["options"][0]["surcharge_cents"] == 9_999_999


async def test_concurrent_editors_cannot_overwrite_fresh_revision(access, api_client):
    app, engine = access
    first_owner = create_account(engine, "OWNER")
    second_owner = create_account(engine, "OWNER")
    async with api_client(app) as first, api_client(app) as second:
        await sign_in(first, first_owner)
        await sign_in(second, second_owner)
        item = await category(first)
        path = f"{ROOT}/categories/{item['id']}"
        responses = await asyncio.gather(
            first.patch(
                path,
                headers=ORIGIN,
                json={"name": "Versão A", "revision": item["revision"]},
            ),
            second.patch(
                path,
                headers=ORIGIN,
                json={"name": "Versão B", "revision": item["revision"]},
            ),
        )
        assert sorted(response.status_code for response in responses) == [200, 409]
        current = (await first.get(ROOT + "/categories")).json()[0]
        assert current["revision"] == item["revision"] + 1


async def test_grouped_products_and_operator_photo(access, api_client, monkeypatch):
    from app.services import catalog_photos

    app, engine = access
    owner = create_account(engine, "OWNER")
    employee = create_account(engine, "EMPLOYEE")
    path = "categorias/hamburgueres.jpg"
    monkeypatch.setattr(catalog_photos, "image_path", lambda _: None)
    async with api_client(app) as client:
        await sign_in(client, owner)
        first = await category(client, "Bebidas")
        second = await category(client, "Entradas")
        for group, name, position in (
            (second, "A entrada", 0),
            (first, "A bebida", 2),
            (first, "Z bebida", 1),
        ):
            result = await client.post(
                ROOT + "/products",
                headers=ORIGIN,
                json={
                    "category_id": group["id"],
                    "name": name,
                    "price_cents": 900,
                    "position": position,
                    "image": path,
                },
            )
            assert result.status_code == 201
        results = await client.get(ROOT + "/products?grouped=true&sort=category")
        assert [item["name"] for item in results.json()["items"]] == [
            "Z bebida",
            "A bebida",
            "A entrada",
        ]
        key = results.json()["items"][0]["id"]
        photo = "/api/v1/admin/orders/catalog/products/" + key + "/image"
        await sign_in(client, employee)
        assert (await client.get(ROOT + "/images/" + path)).status_code == 403
        response = await client.get(photo, follow_redirects=False)
        assert response.status_code == 307
        assert response.headers["location"] == (
            "https://orbita088.vercel.app/images/v811/hamburgueres-240.webp"
        )


async def test_owner_delegates_catalog_actions_individually_and_revokes_sessions(access, api_client):
    from datetime import UTC, datetime, timedelta

    app, engine = access
    async with api_client(app) as owner, api_client(app) as employee, api_client(app) as manager:
        await sign_in(owner, create_account(engine, "OWNER"))
        await sign_in(manager, create_account(engine, "MANAGER"))
        account = create_account(engine, "EMPLOYEE")
        await sign_in(employee, account)
        staff_id = (await employee.get("/api/v1/auth/me")).json()["id"]
        user_path = f"/api/v1/admin/users/{staff_id}"
        group = await category(owner)
        product = {"name": "Produto de teste", "category_id": group["id"], "price_cents": 1400}
        created = await owner.post(ROOT + "/products", headers=ORIGIN, json=product)
        assert created.status_code == 201
        item = created.json()
        path = ROOT + "/products/" + item["id"]
        price = {"price_cents": 1600, "revision": item["revision"]}
        assert (await employee.patch(path + "/price", headers=ORIGIN, json=price)).status_code == 403
        grants = ["catalog:prices", "catalog:promotions"]
        update = {"delegated_permissions": grants}
        assert (await manager.patch(user_path, headers=ORIGIN, json=update)).status_code == 403
        assert (await owner.patch(
            user_path, headers=ORIGIN, json={"delegated_permissions": ["users:write"]},
        )).status_code == 422
        saved = await owner.patch(user_path, headers=ORIGIN, json=update)
        assert saved.status_code == 200 and saved.json()["delegated_permissions"] == grants

        assert (await employee.get("/api/v1/auth/me")).status_code == 401
        await sign_in(employee, account)
        assert (await employee.get(ROOT + "/products")).status_code == 200
        assert (await manager.patch(user_path, headers=ORIGIN, json={"name": "Outra conta"})).status_code == 403
        assert (await employee.patch(path + "/price", headers=ORIGIN, json={**price, "name": "Outro produto"})).status_code == 422
        changed = await employee.patch(path + "/price", headers=ORIGIN, json=price)
        assert changed.status_code == 200
        assert changed.json()["price_cents"] == 1600 and changed.json()["name"] == product["name"]
        assert (await employee.patch(path + "/price", headers=ORIGIN, json=price)).status_code == 409
        assert (await employee.patch(path, headers=ORIGIN, json={**product, "revision": 2})).status_code == 403
        assert (await employee.patch(
            path + "/availability", headers=ORIGIN, json={"active": False, "revision": 2},
        )).status_code == 403
        promo = {
            "name": "Promoção de teste",
            "mode": "percent",
            "amount": 10,
            "product_ids": [item["id"]],
            "ends_at": (datetime.now(UTC) + timedelta(days=1)).isoformat(),
        }
        assert (await employee.post(ROOT + "/offers/promotions", headers=ORIGIN, json=promo)).status_code == 201
        assert (await employee.get(ROOT + "/offers/combos")).status_code == 403
        assert (await employee.get(ROOT + "/publication/preview")).status_code == 403

        changed = await owner.patch(user_path, headers=ORIGIN, json={
            "delegated_permissions": ["catalog:availability", "catalog:publish"],
        })
        assert changed.status_code == 200
        assert (await employee.get("/api/v1/auth/me")).status_code == 401
        await sign_in(employee, account)
        assert (await employee.get(ROOT + "/publication/preview")).status_code == 200
        assert (await employee.patch(
            path + "/availability", headers=ORIGIN, json={"active": False, "revision": 2},
        )).status_code == 200
        assert (await employee.get(ROOT + "/offers/promotions")).status_code == 403
        assert (await owner.patch(user_path, headers=ORIGIN, json={"delegated_permissions": []})).status_code == 200
        await sign_in(employee, account)
        assert (await employee.get(ROOT + "/products")).status_code == 403
        audit_events = (await owner.get("/api/v1/admin/audit", params={"action": "permissions_changed"})).json()
        assert len(audit_events) == 3
        assert all(event["resource_id"] == staff_id for event in audit_events)
