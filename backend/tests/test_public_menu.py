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
