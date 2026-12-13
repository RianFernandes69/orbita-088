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
        "external_reference": str(uuid4()),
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
                    "external_reference": "outra-venda",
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
            "free_delivery_confirmed": True,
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


async def test_owner_test_order_lifecycle_and_report_cutoffs(access, api_client):
    from sqlalchemy import text
    from app.schemas.merchandising import FORTALEZA

    app, engine = access
    app.state.settings = app.state.settings.model_copy(update={"public_catalog_enabled": True})
    owner = create_account(engine, "OWNER")
    employee = create_account(engine, "EMPLOYEE")
    async with api_client(app) as client, api_client(app) as staff:
        await sign_in(client, owner)
        await sign_in(staff, employee)
        group = await category(client)
        item, _ = await catalog_product(client, group["id"], price=5400)
        draft = {"fulfillment": "pickup", "lines": [line(item)]}
        quote = await preview(client, draft)
        test_payload = order_payload(draft, quote, is_test=True)
        assert (await staff.post(ORDERS, headers=ORIGIN, json=test_payload)).status_code == 403
        explicit = await client.post(ORDERS, headers=ORIGIN, json=test_payload)
        assert explicit.status_code == 201
        marked = explicit.json()
        assert marked["is_test"] and marked["history"][0]["action"] == "test_created"
        legacy_payload = order_payload(draft, quote)
        real = (await client.post(ORDERS, headers=ORIGIN, json=legacy_payload)).json()
        path = ORDERS + "/" + real["id"]
        for revision, status in enumerate(("confirmed", "preparing", "ready", "completed"), 1):
            finished = await client.patch(path + "/status", headers=ORIGIN, json={"revision": revision, "status": status})
            assert finished.status_code == 200
        invitation_path = "/api/v1/admin/reviews/invitations/" + real["id"]
        invitation = await client.post(invitation_path, headers=ORIGIN)
        assert invitation.status_code == 201
        token = invitation.json()["token"]
        with engine.begin() as db:
            february_registration = datetime(2026, 2, 1, 2, 59, 59, tzinfo=UTC)
            february_completion = datetime(2026, 2, 1, 3, tzinfo=UTC)
            assert february_registration.astimezone(FORTALEZA).day == 31
            db.execute(
                text("UPDATE admin_orders SET created_at=:created, completed_at=:completed WHERE id=:id"),
                {"created": february_registration, "completed": february_completion, "id": real["id"]},
            )
        url = ORDERS + "/metrics?period=custom&start=2026-02-01&end=2026-02-01"
        report = (await client.get(url)).json()
        assert report["total"] == 0
        assert report["previous"]["total"] == 1
        assert report["completed"] == 1
        assert report["reconciled_cents"] is None
        assert report["revenue_cents"] == report["average_cents"] == 5400
        assert report["daily"] == [{"date": "2026-02-01", "orders": 0, "completed": 1, "revenue_cents": 5400}]
        assert report["top_products"][0]["revenue_cents"] == 5400
        following = (await client.get(
            ORDERS + "/metrics?period=custom&start=2026-02-02&end=2026-02-02"
        )).json()
        assert following["revenue_cents"] == 0
        assert following["previous"]["completed"] == 1
        assert following["previous"]["revenue_cents"] == following["previous"]["average_cents"] == 5400
        payload = {"revision": 5, "confirmed": True, "reason": "Simulação validada"}
        assert (await client.post(path + "/test/delete", headers=ORIGIN, json=payload)).status_code == 409
        assert (await staff.patch(path + "/test", headers=ORIGIN, json=payload)).status_code == 403
        assert (await client.patch(path + "/test", headers=ORIGIN, json={**payload, "confirmed": False})).status_code == 422
        assert (await client.patch(path + "/test", headers=ORIGIN, json={**payload, "reason": " "})).status_code == 422
        attempts = await asyncio.gather(*(
            client.patch(path + "/test", headers=ORIGIN, json=payload) for _ in range(2)
        ))
        assert [attempt.status_code for attempt in attempts] == [200, 200]
        change = attempts[0]
        assert attempts[1].json() == change.json()
        assert (await client.patch(
            path + "/test", headers=ORIGIN, json={**payload, "reason": "Motivo diferente"}
        )).status_code == 409
        assert change.json()["history"][-1]["reason"] == payload["reason"]
        assert (await client.post(invitation_path, headers=ORIGIN)).status_code == 409
        denied_review = await client.post(
            "/api/v1/reviews", headers=ORIGIN, json={"token": token, "rating": 5, "name": "QA"},
        )
        assert denied_review.status_code == 422
        report = (await client.get(url)).json()
        assert report["completed"] == report["revenue_cents"] == report["previous"]["total"] == 0
        assert report["top_products"] == []
        payload["revision"] = 6
        assert (await staff.post(path + "/test/delete", headers=ORIGIN, json=payload)).status_code == 403
        attempts = await asyncio.gather(*(
            client.post(path + "/test/delete", headers=ORIGIN, json=payload) for _ in range(2)
        ))
        assert [attempt.status_code for attempt in attempts] == [204, 204]
        assert (await client.get(path)).status_code == 404
        assert (await client.post(ORDERS, headers=ORIGIN, json=legacy_payload)).status_code == 409
        result = (await client.get(ORDERS + "?q=" + real["code"])).json()
        assert result["total"] == 0
        audit = await client.get("/api/v1/admin/audit", params={"q": real["code"], "action": "order_test_deleted", "success": True})
        assert audit.status_code == 200
        assert len(audit.json()) == 1
        assert audit.json()[0]["order_id"] == real["id"]
        assert audit.json()[0]["resource_name"] == real["code"]
        new = (await client.post(ORDERS, headers=ORIGIN, json=order_payload(draft, quote))).json()
        assert new["code"] > real["code"] > marked["code"]
        with engine.connect() as db:
            actions = db.execute(
                text("SELECT action FROM admin_order_events WHERE order_id=:id ORDER BY revision"),
                {"id": real["id"]},
            ).scalars().all()
            assert actions == [None] * 5 + ["test_classified", "test_deleted"]
            assert db.execute(
                text("SELECT count(*) FROM order_review_invitations WHERE order_id=:id AND expires_at <= now()"),
                {"id": real["id"]},
            ).scalar_one() == 1


async def test_commercial_identity_across_operators(access, api_client):
    app, engine = access
    async with api_client(app) as owner, api_client(app) as staff:
        await sign_in(owner, create_account(engine, "OWNER"))
        await sign_in(staff, create_account(engine, "EMPLOYEE"))
        product, _ = await catalog_product(owner, (await category(owner))["id"])
        draft = {"fulfillment": "pickup", "lines": [line(product)]}
        quote = await preview(owner, draft)
        body = order_payload(draft, quote, external_reference="  Venda-007  ")
        for ref in (None, "", "   ", "---"):
            invalid = await owner.post(ORDERS, headers=ORIGIN, json={**body, "external_reference": ref})
            assert invalid.status_code == 422

        other = order_payload(draft, quote, external_reference="venda-007")
        results = await asyncio.gather(
            owner.post(ORDERS, headers=ORIGIN, json=body),
            staff.post(ORDERS, headers=ORIGIN, json=other),
        )
        assert sorted(r.status_code for r in results) == [201, 409]
        winner = next(i for i, r in enumerate(results) if r.status_code == 201)
        clients = (owner, staff)
        payload = (body, other)[winner]
        replay = await clients[winner].post(ORDERS, headers=ORIGIN, json=payload)
        assert replay.status_code == 200
        assert replay.json()["id"] == results[winner].json()["id"]
        assert (await clients[1 - winner].post(ORDERS, headers=ORIGIN, json=payload)).status_code == 409
        distinct = await staff.post(ORDERS, headers=ORIGIN, json={**other, "external_reference": "venda-008",
                                                                "idempotency_key": str(uuid4())})
        assert distinct.status_code == 201
        assert distinct.json()["id"] != replay.json()["id"]


async def test_free_delivery_requires_explicit_confirmation(access, api_client):
    app, engine = access
    async with api_client(app) as client:
        await sign_in(client, create_account(engine, "OWNER"))
        product, _ = await catalog_product(client, (await category(client))["id"])
        draft = {"fulfillment": "delivery", "lines": [line(product)]}
        free = {**draft, "free_delivery_confirmed": True}
        quote = await preview(client, free)
        assert quote["total_cents"] == quote["subtotal_cents"] == 2000
        for invalid in (draft, {**draft, "delivery_cents": 0}, {**free, "delivery_cents": 1},
                        {**free, "fulfillment": "pickup"}, {**free, "free_delivery_confirmed": "true"}):
            result = await client.post(ORDERS + "/quote", headers=ORIGIN, json=invalid)
            assert result.status_code == 422
        body = order_payload(draft, quote, address="Rua de teste")
        assert (await client.post(ORDERS, headers=ORIGIN, json=body)).status_code == 422
        body["free_delivery_confirmed"] = True
        assert (await client.post(ORDERS, headers=ORIGIN, json=body)).status_code == 201
        assert (await client.post(ORDERS, headers=ORIGIN, json=body)).status_code == 200


async def test_replay_before_reference_and_fee_confirmation(access, api_client):
    from sqlalchemy import update

    from app.models.orders import Order
    from app.schemas.orders import OrderInput
    from app.services.order_pricing import signature

    app, engine = access
    async with api_client(app) as client:
        await sign_in(client, create_account(engine, "OWNER"))
        product, _ = await catalog_product(client, (await category(client))["id"])
        draft = {"fulfillment": "delivery", "lines": [line(product)], "free_delivery_confirmed": True}
        body = order_payload(draft, await preview(client, draft), address="Rua de teste")
        created = await client.post(ORDERS, headers=ORIGIN, json=body)
        assert created.status_code == 201

        # Reconstitui a assinatura e os campos de um registro da versão anterior.
        del body["free_delivery_confirmed"], body["external_reference"]
        legacy = OrderInput(**body)
        original = legacy.model_dump(
            mode="json", exclude={"idempotency_key", "quote_token", "is_test", "free_delivery_confirmed"}
        )
        with engine.begin() as db:
            db.execute(
                update(Order).where(Order.idempotency_key == legacy.idempotency_key)
                .values(external_reference=None, fingerprint=signature(original))
            )
        replay = await client.post(ORDERS, headers=ORIGIN, json=body)
        assert replay.status_code == 200
        assert replay.json()["id"] == created.json()["id"]
        assert replay.json()["total_cents"] == created.json()["total_cents"]
        body["idempotency_key"] = str(uuid4())
        assert (await client.post(ORDERS, headers=ORIGIN, json=body)).status_code == 422
