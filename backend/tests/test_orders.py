import asyncio
from datetime import UTC, datetime, timedelta
from uuid import uuid4

import pytest
from tests.test_catalog import ORIGIN, ROOT, category, create_account, sign_in

ORDERS = "/api/v1/admin/orders"
pytestmark = [pytest.mark.anyio, pytest.mark.postgres]


async def catalog_product(
    client, category_id, name="Hambúrguer de teste", price=2000, groups=None
):
    payload = {
        "category_id": category_id,
        "name": name,
        "price_cents": price,
        "groups": groups or [],
    }
    response = await client.post(ROOT + "/products", headers=ORIGIN, json=payload)
    assert response.status_code == 201
    return response.json(), payload


async def preview(client, draft):
    response = await client.post(ORDERS + "/quote", headers=ORIGIN, json=draft)
    assert response.status_code == 200
    return response.json()


def order_payload(draft, quote, **overrides):
    return {
        **draft,
        "quote_token": quote["quote_token"],
        "idempotency_key": str(uuid4()),
        "customer": "Cliente de teste",
        "payment": "pix",
        **overrides,
    }


def line(product, **kwargs):
    return {
        "kind": "product",
        "catalog_id": product["id"],
        "revision": product["revision"],
        "quantity": 1,
        **kwargs,
    }


async def test_order_snapshots_promotions_and_concurrent_registration(
    access, api_client
):
    app, engine = access
    async with api_client(app) as client:
        await sign_in(client, create_account(engine, "OWNER"))
        group = await category(client)
        product, original = await catalog_product(
            client,
            group["id"],
            groups=[
                {
                    "name": "Adicionais",
                    "kind": "addon",
                    "options": [{"name": "Bacon", "surcharge_cents": 275}],
                }
            ],
        )
        promotion = await client.post(
            ROOT + "/offers/promotions",
            headers=ORIGIN,
            json={
                "name": "Promoção de teste",
                "product_ids": [product["id"]],
                "mode": "percent",
                "amount": 15,
                "ends_at": (datetime.now(UTC) + timedelta(days=1)).isoformat(),
            },
        )
        assert promotion.status_code == 201
        draft = {
            "fulfillment": "delivery",
            "delivery_cents": 500,
            "discount_cents": 50,
            "lines": [
                line(
                    product,
                    quantity=2,
                    note="Sem cebola",
                    selections=[
                        {"source": "product", "group": 0, "options": ["Bacon"]}
                    ],
                )
            ],
        }
        quote = await preview(client, draft)
        assert (quote["subtotal_cents"], quote["total_cents"]) == (3950, 4400)
        assert quote["items"][0]["promotion_id"] == promotion.json()["id"]
        body = order_payload(
            draft,
            quote,
            external_reference="  WhatsApp-0007   ",
            address="Endereço de teste",
            phone="+55 (88) 99999-0000",
        )
        requests = await asyncio.gather(
            *(client.post(ORDERS, headers=ORIGIN, json=body) for _ in range(2))
        )
        assert sorted(result.status_code for result in requests) == [200, 201]
        order = requests[0].json()
        assert order["id"] == requests[1].json()["id"]
        assert order["phone"] == "+5588999990000"
        assert len(order["history"]) == 1
        assert (
            await client.post(
                ORDERS, headers=ORIGIN, json={**body, "customer": "Nome diferente"}
            )
        ).status_code == 409
        assert (
            await client.post(
                ORDERS,
                headers=ORIGIN,
                json={
                    **body,
                    "idempotency_key": str(uuid4()),
                    "external_reference": "whatsapp-0007",
                },
            )
        ).status_code == 409
        changed = await client.patch(
            ROOT + "/products/" + product["id"],
            headers=ORIGIN,
            json={**original, "name": "Novo nome", "price_cents": 4000, "revision": 1},
        )
        assert changed.status_code == 200
        assert (
            await client.post(
                ORDERS,
                headers=ORIGIN,
                json={
                    **body,
                    "idempotency_key": str(uuid4()),
                    "external_reference": None,
                },
            )
        ).status_code == 409
        saved = (await client.get(ORDERS + "/" + order["id"])).json()
        assert saved["items"][0]["name"] == product["name"]
        assert saved["items"][0]["choices"][0]["surcharge_cents"] == 275
        assert saved["total_cents"] == 4400
        assert (
            await client.get(
                ORDERS, params={"q": "WhatsApp-0007", "limit": 1, "status": "pending"}
            )
        ).json()["total"] == 1
        assert (await client.get(ORDERS, params={"offset": 1, "limit": 1})).json()[
            "items"
        ] == []


async def test_public_codes_are_unique_under_concurrency_and_search_exactly(
    access, api_client
):
    app, engine = access
    async with api_client(app) as client:
        await sign_in(client, create_account(engine, "OWNER"))
        group = await category(client)
        product, _ = await catalog_product(client, group["id"])
        draft = {"fulfillment": "pickup", "lines": [line(product)]}
        quote = await preview(client, draft)
        responses = await asyncio.gather(
            *(
                client.post(ORDERS, headers=ORIGIN, json=order_payload(draft, quote))
                for _ in range(4)
            )
        )
        assert all(response.status_code == 201 for response in responses)
        orders = [response.json() for response in responses]
        assert len({order["code"] for order in orders}) == 4
        canonical = orders[0]
        code = canonical["code"]
        imported = await client.post(
            ORDERS,
            headers=ORIGIN,
            json=order_payload(
                draft, quote, external_reference=code, note="Recebido manualmente"
            ),
        )
        assert imported.status_code == 201
        assert imported.json()["external_reference"] == code.lower()
        assert imported.json()["code"] not in {order["code"] for order in orders}
        result = await client.get(ORDERS, params={"q": code.lower()})
        assert result.json()["total"] == 1
        assert result.json()["items"][0]["id"] == canonical["id"]
        by_reference = await client.get(ORDERS, params={"q": code[1:]})
        assert by_reference.json()["items"][0]["id"] == imported.json()["id"]
        changed = await client.patch(
            f'{ORDERS}/{canonical["id"]}/status',
            headers=ORIGIN,
            json={"status": "cancelled", "revision": canonical["revision"], "reason": "Teste"},
        )
        assert changed.status_code == 200
        assert changed.json()["code"] == code


async def test_combo_variations_availability_transitions_and_metrics(
    access, api_client
):
    app, engine = access
    async with api_client(app) as client:
        await sign_in(client, create_account(engine, "OWNER"))
        group = await category(client)
        drink, _ = await catalog_product(
            client,
            group["id"],
            "Bebida de teste",
            600,
            [
                {
                    "name": "Tamanho",
                    "kind": "variation",
                    "minimum": 1,
                    "options": [
                        {"name": "Grande", "surcharge_cents": 200},
                        {"name": "Médio", "surcharge_cents": 100},
                    ],
                },
                {
                    "name": "Extra",
                    "kind": "addon",
                    "options": [{"name": "Gelo", "surcharge_cents": 100}],
                },
            ],
        )
        burger, _ = await catalog_product(client, group["id"])
        created = await client.post(
            ROOT + "/offers/combos",
            headers=ORIGIN,
            json={
                "name": "Combo de teste",
                "price_cents": 2500,
                "fixed": [{"product_id": burger["id"]}],
                "groups": [
                    {
                        "name": "Bebida",
                        "options": [
                            {
                                "product_id": drink["id"],
                                "variant_group": "Tamanho",
                                "variation": "Grande",
                            }
                        ],
                    }
                ],
            },
        )
        assert created.status_code == 201
        combo = created.json()
        draft = {
            "fulfillment": "pickup",
            "lines": [
                {
                    "kind": "combo",
                    "catalog_id": combo["id"],
                    "revision": 1,
                    "quantity": 1,
                    "components": [
                        {
                            "group": 0,
                            "option": 0,
                            "selections": [
                                {"source": "product", "group": 1, "options": ["Gelo"]}
                            ],
                        }
                    ],
                }
            ],
        }
        assert (
            await client.post(
                ORDERS + "/quote",
                headers=ORIGIN,
                json={**draft, "lines": [{**draft["lines"][0], "components": []}]},
            )
        ).status_code == 422
        q = await preview(client, draft)
        assert q["total_cents"] == 2600
        assert q["items"][0]["components"][1]["choices"][0]["included"] is True
        response = await client.post(
            ORDERS, headers=ORIGIN, json=order_payload(draft, q)
        )
        assert response.status_code == 201
        path = ORDERS + "/" + response.json()["id"] + "/status"
        assert (
            await client.patch(
                path, headers=ORIGIN, json={"status": "completed", "revision": 1}
            )
        ).status_code == 409
        assert (
            await client.patch(
                path, headers=ORIGIN, json={"status": "cancelled", "revision": 1}
            )
        ).status_code == 422
        async with api_client(app) as cashier:
            await sign_in(cashier, create_account(engine, "EMPLOYEE"))
            competitive = await asyncio.gather(
                client.patch(
                    path, headers=ORIGIN, json={"status": "confirmed", "revision": 1}
                ),
                cashier.patch(
                    path, headers=ORIGIN, json={"status": "confirmed", "revision": 1}
                ),
            )
        assert sorted(response.status_code for response in competitive) == [200, 409]
        for revision, status in enumerate(("preparing", "ready"), 2):
            assert (
                await client.patch(
                    path, headers=ORIGIN, json={"status": status, "revision": revision}
                )
            ).status_code == 200
        assert (
            await client.patch(
                path, headers=ORIGIN, json={"status": "out_for_delivery", "revision": 4}
            )
        ).status_code == 409
        completed = await client.patch(
            path, headers=ORIGIN, json={"status": "completed", "revision": 4}
        )
        assert completed.status_code == 200
        assert [event["status"] for event in completed.json()["history"]] == [
            "pending",
            "confirmed",
            "preparing",
            "ready",
            "completed",
        ]
        metrics = (await client.get(ORDERS + "/metrics")).json()
        assert (
            metrics["total"],
            metrics["revenue_cents"],
            metrics["average_cents"],
        ) == (1, 2600, 2600)
        await client.patch(
            ROOT + "/products/" + drink["id"] + "/availability",
            headers=ORIGIN,
            json={"active": False, "revision": 1},
        )
        assert (
            await client.post(ORDERS + "/quote", headers=ORIGIN, json=draft)
        ).status_code == 409


async def test_order_permission_validation_and_local_period(access, api_client):
    app, engine = access
    async with api_client(app) as client:
        assert (await client.get(ORDERS)).status_code == 401
        await sign_in(client, create_account(engine, "OWNER"))
        group = await category(client)
        product, _ = await catalog_product(client, group["id"])
        await sign_in(client, create_account(engine, "EMPLOYEE"))
        for path in (ROOT + "/products", "/api/v1/admin/users", "/api/v1/admin/reviews"):
            assert (await client.get(path)).status_code == 403
        assert (await client.get("/api/v1/auth/me")).json()["role"] == "EMPLOYEE"
        assert (await client.get(ORDERS + "/catalog")).json()["items"][0][
            "id"
        ] == product["id"]
        draft = {"fulfillment": "pickup", "lines": [line(product)]}
        for invalid in (
            {"delivery_cents": 1},
            {"lines": [line(product, quantity=0)]},
            {"discount_cents": "1"},
        ):
            assert (
                await client.post(
                    ORDERS + "/quote", headers=ORIGIN, json={**draft, **invalid}
                )
            ).status_code == 422
        assert (
            await client.post(
                ORDERS + "/quote", headers=ORIGIN, json={**draft, "discount_cents": 1}
            )
        ).status_code == 403
        q = await preview(client, draft)
        assert (
            await client.post(ORDERS, json=order_payload(draft, q))
        ).status_code == 403
        assert (
            await client.post(ORDERS, headers=ORIGIN, json=order_payload(draft, q))
        ).status_code == 201
        metrics = (await client.get(ORDERS + "/metrics")).json()
        assert metrics["counts"]["pending"] == 1
        assert "revenue_cents" not in metrics
        assert "top_products" not in metrics
        past = await client.get(
            ORDERS + "/metrics",
            params={"period": "custom", "start": "2000-01-01", "end": "2000-01-02"},
        )
        assert past.json()["total"] == 0


async def test_delivery_requires_dispatch_and_cancellations_do_not_generate_revenue(
    access, api_client
):
    app, engine = access
    async with api_client(app) as client:
        await sign_in(client, create_account(engine, "OWNER"))
        group = await category(client)
        item, _ = await catalog_product(client, group["id"], price=1999)
        draft = {
            "fulfillment": "delivery",
            "delivery_cents": 101,
            "lines": [line(item)],
        }
        quote = await preview(client, draft)
        assert (
            await client.post(ORDERS, headers=ORIGIN, json=order_payload(draft, quote))
        ).status_code == 422

        async def create():
            response = await client.post(
                ORDERS,
                headers=ORIGIN,
                json=order_payload(draft, quote, address="Rua de teste"),
            )
            assert response.status_code == 201
            return ORDERS + "/" + response.json()["id"] + "/status"

        delivery = await create()
        for revision, status in enumerate(("confirmed", "preparing", "ready"), 1):
            assert (
                await client.patch(
                    delivery,
                    headers=ORIGIN,
                    json={"status": status, "revision": revision},
                )
            ).status_code == 200
        assert (
            await client.patch(
                delivery, headers=ORIGIN, json={"status": "completed", "revision": 4}
            )
        ).status_code == 409
        assert (
            await client.patch(
                delivery,
                headers=ORIGIN,
                json={"status": "out_for_delivery", "revision": 4},
            )
        ).status_code == 200
        assert (
            await client.patch(
                delivery, headers=ORIGIN, json={"status": "completed", "revision": 5}
            )
        ).status_code == 200

        cancelled = await create()
        response = await client.patch(
            cancelled,
            headers=ORIGIN,
            json={
                "status": "cancelled",
                "revision": 1,
                "reason": "Teste de desistência",
            },
        )
        assert response.json()["history"][-1]["reason"] == "Teste de desistência"
        assert (
            await client.patch(
                cancelled, headers=ORIGIN, json={"status": "confirmed", "revision": 2}
            )
        ).status_code == 409
        metrics = (await client.get(ORDERS + "/metrics")).json()
        assert metrics["total"] == 2
        assert metrics["counts"]["cancelled"] == 1
        assert metrics["revenue_cents"] == metrics["average_cents"] == 2100
        assert sum(row["quantity"] for row in metrics["top_products"]) == 1


async def test_employee_sees_only_identity_needed_for_preparation_and_dispatch(
    access, api_client
):
    app, engine = access
    async with api_client(app) as client:
        await sign_in(client, create_account(engine, "OWNER"))
        group = await category(client)
        product, _ = await catalog_product(client, group["id"])
        draft = {
            "fulfillment": "delivery",
            "lines": [line(product, note="Embalar separadamente")],
        }
        created = await client.post(
            ORDERS, headers=ORIGIN,
            json=order_payload(
                draft, await preview(client, draft), customer="Cliente\tSobrenome",
                phone="+5588999990000", address="Rua de teste",
                external_reference="ref-privada", note="Entregar no portão",
            ),
        )
        assert created.status_code == 201
        owner_view = created.json()
        path = ORDERS + "/" + owner_view["id"]
        await sign_in(client, create_account(engine, "EMPLOYEE"))
        for query in ("Sobrenome", "999990000", "ref-privada"):
            assert (await client.get(ORDERS, params={"q": query})).json()["total"] == 0
        assert (await client.get(ORDERS, params={"q": "Cliente"})).json()["total"] == 1
        preparing = (await client.get(path)).json()
        assert preparing["customer"] == "Cliente"
        assert preparing["phone"] is preparing["address"] is preparing["external_reference"] is None
        assert preparing["items"][0]["note"] == "Embalar separadamente"
        for revision, status in enumerate(("confirmed", "preparing", "ready", "cancelled"), 1):
            changed = await client.patch(
                path + "/status", headers=ORIGIN,
                json={"status": status, "revision": revision, "reason": "Motivo de teste"},
            )
            assert changed.status_code == 200
            if status == "ready":
                assert changed.json()["address"] == "Rua de teste"
                assert changed.json()["phone"] == "+5588999990000"
        done = (await client.get(path)).json()
        assert done["phone"] is done["address"] is None
        assert done["note"] == done["items"][0]["note"] == ""
        assert done["history"][-1]["reason"] == ""
        assert done["total_cents"] == owner_view["total_cents"]
