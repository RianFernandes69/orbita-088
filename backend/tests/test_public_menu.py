import pytest

from tests.test_catalog import ORIGIN, ROOT, category, create_account, sign_in

PUBLISH = ROOT + "/publication"
MENU = "/api/v1/catalog"
pytestmark = [pytest.mark.anyio, pytest.mark.postgres]


async def test_preview_publish_restore_and_public_cache(access, api_client):
    app, engine = access
    async with api_client(app) as client:
        assert (await client.get(MENU)).status_code == 404
        await sign_in(client, create_account(engine, "EMPLOYEE"))
        assert (await client.get(PUBLISH + "/preview")).status_code == 403
        await sign_in(client, create_account(engine, "OWNER"))
        group = await category(client, "Bebidas")
        product = {
            "name": "Suco de teste",
            "category_id": group["id"],
            "price_cents": 600,
            "image": "produtos/batata-simples.webp",
        }
        response = await client.post(ROOT + "/products", headers=ORIGIN, json=product)
        assert response.status_code == 201
        item = response.json()
        first = (await client.get(PUBLISH + "/preview")).json()
        assert (
            await client.post(PUBLISH, headers=ORIGIN, json={"digest": "a" * 64})
        ).status_code == 409
        release = await client.post(
            PUBLISH, headers=ORIGIN, json={"digest": first["digest"]}
        )
        assert release.status_code == 201
        key = release.json()["id"]

        app.state.settings = app.state.settings.model_copy(
            update={"public_catalog_enabled": True}
        )
        async with api_client(app) as anonymous:
            public = await anonymous.get(MENU)
            assert public.status_code == 200
            assert public.json()["products"][0]["effective_cents"] == 600
            quote_payload = {
                "release_id": key,
                "lines": [
                    {
                        "kind": "product",
                        "catalog_id": item["id"],
                        "quantity": 2,
                        "expected_unit_cents": 600,
                    }
                ],
            }
            quoted = await anonymous.post(
                MENU + "/quote", headers=ORIGIN, json=quote_payload
            )
            assert quoted.status_code == 200
            assert quoted.headers["cache-control"] == "no-store"
            assert quoted.json()["subtotal_cents"] == 1200
            stale = {
                **quote_payload,
                "lines": [{**quote_payload["lines"][0], "expected_unit_cents": 500}],
            }
            rejected = await anonymous.post(MENU + "/quote", headers=ORIGIN, json=stale)
            assert rejected.status_code == 409
            assert rejected.json()["detail"] == "catalog_price_changed"

            assert (
                "actor_id" not in public.text
                and "revision" not in public.text
                and "source_id" not in public.text
            )
            assert (
                await anonymous.get(
                    MENU, headers={"If-None-Match": public.headers["etag"]}
                )
            ).status_code == 304
            assert (
                await anonymous.get(MENU + "/images/" + product["image"])
            ).status_code == 200

        change = await client.patch(
            ROOT + "/products/" + item["id"],
            headers=ORIGIN,
            json={**product, "price_cents": 750, "revision": 1},
        )
        assert change.status_code == 200
        assert (await client.get(MENU)).json()["products"][0]["effective_cents"] == 600
        latest = (await client.get(PUBLISH + "/preview")).json()
        assert (
            await client.post(
                PUBLISH, headers=ORIGIN, json={"digest": latest["digest"]}
            )
        ).status_code == 201
        assert (await client.get(MENU)).json()["products"][0]["effective_cents"] == 750
        assert (
            await client.post(MENU + "/quote", headers=ORIGIN, json=quote_payload)
        ).status_code == 409

        assert (
            await client.post(PUBLISH + "/" + key + "/restore", headers=ORIGIN)
        ).status_code == 200
        assert (await client.get(MENU)).json()["products"][0]["effective_cents"] == 600


async def test_public_order_replays_and_can_be_cancelled_by_staff(access, api_client, monkeypatch):
    from asyncio import gather
    from datetime import UTC, datetime
    from uuid import uuid4

    from app.api.v1 import public_menu

    class OpenStoreClock(datetime):
        @classmethod
        def now(cls, tz=None):
            return datetime(2026, 12, 26, 22, tzinfo=UTC).astimezone(tz)

    monkeypatch.setattr(public_menu, "datetime", OpenStoreClock)
    app, engine = access
    app.state.settings = app.state.settings.model_copy(
        update={"public_catalog_enabled": True, "public_orders_enabled": True}
    )
    orders = "/api/v1/admin/orders"

    async with api_client(app) as staff, api_client(app) as customer:
        await sign_in(staff, create_account(engine, "OWNER"))
        group = await category(staff, "Hambúrgueres")
        created = await staff.post(
            ROOT + "/products", headers=ORIGIN,
            json={"name": "Teste do cardápio", "category_id": group["id"], "price_cents": 1800},
        )
        assert created.status_code == 201
        preview = (await staff.get(PUBLISH + "/preview")).json()
        release = await staff.post(PUBLISH, headers=ORIGIN, json={"digest": preview["digest"]})
        assert release.status_code == 201
        payload = {
            "release_id": release.json()["id"], "attempt": str(uuid4()),
            "customer": "Cliente fictício", "phone": "88900000000", "fulfillment": "delivery", "payment": "pix",
            "address": {
                "city": "tiangua", "region": "centro", "street": "Av. Enfermeiro José Evangelista de Vasconcelos",
                "number": "12", "district": "Centro",
            },
            "expected_total_cents": 2300,
            "lines": [{
                "kind": "product", "catalog_id": created.json()["id"], "quantity": 1,
                "expected_unit_cents": 1800, "note": "Sem cebola",
            }],
        }
        path = MENU + "/orders"
        assert (await customer.post(path, json=payload)).status_code == 403

        class ClosedStoreClock(datetime):
            @classmethod
            def now(cls, tz=None):
                return datetime(2026, 12, 27, 5, tzinfo=UTC).astimezone(tz)

        with monkeypatch.context() as closed:
            closed.setattr(public_menu, "datetime", ClosedStoreClock)
            response = await customer.post(path, headers=ORIGIN, json=payload)
            assert response.status_code == 409
            assert response.json() == {"code": "store_closed"}
        assert (await customer.post(
            path, headers=ORIGIN, json={**payload, "expected_total_cents": 1800},
        )).status_code == 409
        first, retry = await gather(*[
            customer.post(path, headers=ORIGIN, json=payload) for _ in range(2)
        ])
        assert sorted([first.status_code, retry.status_code]) == [200, 201]
        assert first.json() == retry.json()
        assert set(first.json()) == {"code", "total_cents"}
        assert (await customer.post(
            path, headers=ORIGIN, json={**payload, "customer": "Outra pessoa"},
        )).status_code == 409

        active = await staff.get(orders, params={"status": "active"})
        assert active.status_code == 200
        assert active.json()["total"] == 1
        row = active.json()["items"][0]
        assert row["code"] == first.json()["code"]
        assert row["status"] == "pending"
        assert row["is_test"]
        order_path = orders + "/" + row["id"]
        detail = (await staff.get(order_path)).json()
        assert detail["items"][0]["note"] == "Sem cebola"
        assert detail["history"][0]["actor"] == "Cardápio Órbita"
        assert detail["delivery_cents"] == 500
        cancelled = await staff.patch(
            order_path + "/status", headers=ORIGIN,
            json={"status": "cancelled", "revision": row["revision"], "reason": "Ensaio"},
        )
        assert cancelled.status_code == 200
        assert cancelled.json()["status"] == "cancelled"
        assert (await staff.get(orders, params={"status": "active"})).json()["total"] == 0
