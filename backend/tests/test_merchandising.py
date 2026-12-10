import asyncio
from datetime import UTC, datetime, timedelta
from io import BytesIO
from uuid import uuid4

import pytest
from app.models.access import AuditEvent
from PIL import Image
from sqlalchemy import event, select
from sqlalchemy.orm import Session
from tests.test_catalog import ORIGIN, ROOT, category, create_account, sign_in

pytestmark = [pytest.mark.anyio, pytest.mark.postgres]


async def product(client, category_id, **fields):
    payload = {
        "category_id": category_id,
        "name": "Produto teste",
        "price_cents": 999,
        **fields,
    }
    response = await client.post(ROOT + "/products", headers=ORIGIN, json=payload)
    assert response.status_code == 201
    return response.json()


async def test_promotion_priority_period_and_revision(access, api_client):
    app, engine = access
    owner = create_account(engine, "OWNER")
    async with api_client(app) as client:
        await sign_in(client, owner)
        group = await category(client)
        item = await product(client, group["id"])
        path = ROOT + "/offers/promotions"
        now = datetime.now(UTC)
        payload = {
            "name": "Teste de promoção",
            "mode": "percent",
            "amount": 15,
            "product_ids": [item["id"]],
            "ends_at": (now + timedelta(days=2)).isoformat(),
        }
        made = await client.post(path, json=payload, headers=ORIGIN)
        assert made.status_code == 201
        assert made.json()["state"] == "active"
        preview = await client.post(path + "/preview", json=payload, headers=ORIGIN)
        assert preview.json()[0]["final_cents"] == 849
        assert (
            await client.post(path, json={**payload, "amount": 101}, headers=ORIGIN)
        ).status_code == 422
        assert (
            await client.post(
                path, json={**payload, "ends_at": "2020-01-01T20:00"}, headers=ORIGIN
            )
        ).status_code == 422
        contender = await client.post(
            path,
            json={
                **payload,
                "name": "Outra",
                "mode": "fixed",
                "amount": 200,
                "product_ids": [],
                "category_ids": [group["id"]],
            },
            headers=ORIGIN,
        )
        assert contender.status_code == 201
        winner = await client.get(f"{ROOT}/products/{item['id']}/promotion")
        assert winner.json() == {"id": contender.json()["id"], "price_cents": 799}
        assert (await client.get(f"{ROOT}/products/{item['id']}")).json()[
            "price_cents"
        ] == 999
        future = await client.post(
            path,
            json={**payload, "starts_at": (now + timedelta(days=1)).isoformat()},
            headers=ORIGIN,
        )
        assert future.json()["state"] == "scheduled"
        assert (await client.get(path, params={"status": "scheduled"})).json()[
            "total"
        ] == 1
        key = path + "/" + made.json()["id"]
        changes = await asyncio.gather(
            *(
                client.patch(
                    key, headers=ORIGIN, json={**payload, "revision": 1, "name": name}
                )
                for name in ("Edição A", "Edição B")
            )
        )
        assert sorted(response.status_code for response in changes) == [200, 409]
        ended = await client.post(
            path,
            json={
                **payload,
                "starts_at": "2020-01-01T18:00",
                "ends_at": "2020-01-01T21:00",
            },
            headers=ORIGIN,
        )
        assert ended.json()["starts_at"] == "2020-01-01T21:00:00Z"
        assert ended.json()["state"] == "ended"
        assert (
            await client.post(
                path + "/" + ended.json()["id"] + "/archive",
                headers=ORIGIN,
                json={"revision": 1},
            )
        ).status_code == 204


async def test_combo_inventory_reference_and_prices(access, api_client):
    app, engine = access
    async with api_client(app) as client:
        await sign_in(client, create_account(engine, "OWNER"))
        group = await category(client)
        base = await product(client, group["id"])
        option = await product(client, group["id"], price_cents=601, name="Opção teste")
        path = ROOT + "/offers/combos"
        payload = {
            "name": "Combo teste",
            "price_cents": 2000,
            "fixed": [{"product_id": base["id"], "quantity": 2}],
            "groups": [
                {"name": "Complemento", "options": [{"product_id": option["id"]}]}
            ],
        }
        made = await client.post(path, json=payload, headers=ORIGIN)
        assert made.status_code == 201
        assert made.json()["summary"]["savings_min_cents"] == 599
        assert (
            await client.post(
                path,
                json={**payload, "fixed": [{"product_id": str(uuid4())}]},
                headers=ORIGIN,
            )
        ).status_code == 422
        assert (
            await client.post(
                path,
                json={**payload, "fixed": [{"product_id": base["id"], "quantity": 0}]},
                headers=ORIGIN,
            )
        ).status_code == 422
        updated = await client.patch(
            path + "/" + made.json()["id"],
            json={**payload, "revision": 1, "price_cents": 1999},
            headers=ORIGIN,
        )
        assert updated.json()["summary"]["savings_min_cents"] == 600
        await client.patch(
            f"{ROOT}/products/{option['id']}/availability",
            headers=ORIGIN,
            json={"active": False, "revision": option["revision"]},
        )
        assert not (await client.get(path)).json()["items"][0]["summary"]["available"]
        assert (
            await client.post(
                path + "/" + made.json()["id"] + "/archive",
                json={"revision": 2},
                headers=ORIGIN,
            )
        ).status_code == 204


def raster(size=(8, 8)):
    buffer = BytesIO()
    Image.new("RGBA", size, (223, 120, 15, 128)).save(buffer, "PNG")
    return buffer.getvalue()


async def test_upload_security_storage_and_audit(access, api_client):
    app, engine = access
    path = ROOT + "/library"
    async with api_client(app) as client:
        assert (await client.get(path)).status_code == 401
        await sign_in(client, create_account(engine, "EMPLOYEE"))
        assert (
            await client.post(path, headers=ORIGIN, content=raster())
        ).status_code == 403
        await sign_in(client, create_account(engine, "OWNER"))
        assert (await client.post(path, content=raster())).status_code == 403
        invalid = await client.post(
            path + "?name=falso.png", headers=ORIGIN, content=b"<svg onload='x'/>"
        )
        assert invalid.status_code == 422
        assert (
            await client.post(
                path, headers=ORIGIN, content=b"x" * (8 * 1024 * 1024 + 1)
            )
        ).status_code == 413
        assert (
            await client.post(path, headers=ORIGIN, content=raster((1, 8193)))
        ).status_code == 413
        made, duplicate = await asyncio.gather(
            *(
                client.post(
                    path, params={"name": name}, content=raster(), headers=ORIGIN
                )
                for name in ("../../Foto.jpg", "Foto repetida.png")
            )
        )
        assert made.status_code == duplicate.status_code == 201
        assert made.json()["id"] == duplicate.json()["id"]
        image = made.json()
        assert "/" not in image["name"]
        data = await client.get(ROOT + "/images/" + image["asset"])
        assert data.headers["content-type"] == "image/webp"
        with Image.open(BytesIO(data.content)) as rendered:
            assert rendered.mode == "RGBA"
            assert not rendered.getexif()
        endpoint = path + "/" + image["id"]
        assert (await client.delete(endpoint)).status_code == 403
        group = await category(client)
        item = await product(client, group["id"], image=image["asset"])
        legacy_asset = "produtos/batata-simples.webp"
        await product(client, group["id"], image=legacy_asset)
        project = await client.get(
            path, params={"source": "project", "q": "batata-simples"}
        )
        assert any(
            record["asset"] == legacy_asset and record["used"]
            for record in project.json()["items"]
        )
        assert (await client.get(path)).json()["items"][0]["used"]
        assert (await client.delete(endpoint, headers=ORIGIN)).status_code == 409
        updated = await client.patch(
            f"{ROOT}/products/{item['id']}",
            headers=ORIGIN,
            json={
                "category_id": group["id"],
                "name": item["name"],
                "price_cents": 999,
                "revision": 1,
            },
        )
        assert updated.status_code == 200
        assert (await client.delete(endpoint, headers=ORIGIN)).status_code == 204
        assert (await client.get(ROOT + "/images/" + image["asset"])).status_code == 404
    with Session(engine) as db:
        events = db.scalars(select(AuditEvent.action)).all()
        assert (
            events.count("catalog_image_uploaded")
            == events.count("catalog_image_deleted")
            == 1
        )


async def test_combo_page_loads_components_in_one_query(access, api_client):
    app, engine = access
    async with api_client(app) as client:
        await sign_in(client, create_account(engine, "OWNER"))
        group = await category(client)
        item = await product(client, group["id"])
        path = ROOT + "/offers/combos"
        for index in range(3):
            response = await client.post(path, headers=ORIGIN, json={
                "name": f"Combo {index}",
                "price_cents": 800,
                "fixed": [{"product_id": item["id"]}],
            })
            assert response.status_code == 201

        statements = []
        bind = app.state.session_factory.kw["bind"]

        def record(_conn, _cursor, statement, _parameters, _context, _executemany):
            statements.append(statement)

        event.listen(bind, "before_cursor_execute", record)
        try:
            page = await client.get(path)
        finally:
            event.remove(bind, "before_cursor_execute", record)

        assert page.status_code == 200
        assert len(page.json()["items"]) == 3
        assert all(item["summary"]["original_min_cents"] == 999 for item in page.json()["items"])
        assert sum("FROM catalog_products JOIN catalog_categories" in sql for sql in statements) == 1
        assert sum("FROM admin_users JOIN admin_sessions" in sql for sql in statements) == 1
        assert not any("FOR UPDATE" in sql for sql in statements)
