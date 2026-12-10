import asyncio
from datetime import UTC, datetime

import pytest
from sqlalchemy.orm import Session

from app.core.access import digest
from app.models.access import LoginBucket

from tests.test_catalog import ORIGIN, category, create_account, sign_in
from tests.test_orders import ORDERS, catalog_product, line, order_payload, preview

ADMIN = "/api/v1/admin/reviews"
PUBLIC = "/api/v1/reviews"
pytestmark = [pytest.mark.anyio, pytest.mark.postgres]


async def test_verified_review_workflow(access, api_client, monkeypatch):
    app, engine = access
    app.state.settings = app.state.settings.model_copy(
        update={"public_catalog_enabled": True}
    )
    async with (
        api_client(app) as owner,
        api_client(app) as employee,
        api_client(app) as visitor,
    ):
        await sign_in(owner, create_account(engine, "OWNER"))
        await sign_in(employee, create_account(engine, "EMPLOYEE"))
        group = await category(owner)
        product, _ = await catalog_product(owner, group["id"])
        draft = {"fulfillment": "pickup", "lines": [line(product)]}
        quote = await preview(owner, draft)
        registered = await asyncio.gather(
            *(
                owner.post(ORDERS, headers=ORIGIN, json=order_payload(draft, quote))
                for _ in range(2)
            )
        )
        assert [response.status_code for response in registered] == [201, 201]
        order, other = [response.json() for response in registered]
        assert {order["code"], other["code"]} == {"ORB-000001", "ORB-000002"}
        search = await employee.get(ORDERS, params={"q": order["code"]})
        assert [record["id"] for record in search.json()["items"]] == [order["id"]]
        invitation = ADMIN + "/invitations/" + order["id"]
        assert (await employee.post(invitation, headers=ORIGIN)).status_code == 409
        for status in ("confirmed", "preparing", "ready", "completed"):
            response = await employee.patch(
                ORDERS + "/" + order["id"] + "/status",
                headers=ORIGIN,
                json={"status": status, "revision": order["revision"]},
            )
            assert response.status_code == 200
            order = response.json()

        original = (await employee.post(invitation, headers=ORIGIN)).json()["token"]
        issued = await employee.post(invitation, headers=ORIGIN)
        token = issued.json()["token"]
        assert issued.headers["Cache-Control"] == "no-store"
        monkeypatch.setattr(
            "app.services.access.now", lambda: datetime(2026, 12, 1, tzinfo=UTC)
        )
        payload = {
            "token": token,
            "rating": 2,
            "name": "Cliente",
            "comment": "<b>Experiência</b>",
        }
        assert (await visitor.post(PUBLIC, json=payload)).status_code == 403
        assert (
            await visitor.post(
                PUBLIC, headers=ORIGIN, json={**payload, "token": original}
            )
        ).status_code == 422
        assert (
            await visitor.post(PUBLIC, headers=ORIGIN, json={**payload, "rating": 6})
        ).status_code == 422
        concurrent = await asyncio.gather(
            *(visitor.post(PUBLIC, headers=ORIGIN, json=payload) for _ in range(2))
        )
        assert sorted(response.status_code for response in concurrent) == [201, 422]
        assert (await employee.post(invitation, headers=ORIGIN)).status_code == 409
        assert (await employee.get(ADMIN)).status_code == 403
        assert (await visitor.get(PUBLIC)).json()["total"] == 0

        listed = (
            await owner.get(
                ADMIN, params={"q": order["code"], "status": "pending", "rating": 2}
            )
        ).json()
        assert listed["average"] == 2 and listed["total"] == listed["pending"] == 1
        assert (
            listed["distribution"]["2"] == 1 and listed["evolution"][0]["average"] == 2
        )
        key = ADMIN + "/" + order["id"]
        moderation = {
            "revision": listed["items"][0]["revision"],
            "status": "published",
            "reply": "Obrigado",
        }
        assert (
            await employee.patch(key, headers=ORIGIN, json=moderation)
        ).status_code == 403
        published = await owner.patch(key, headers=ORIGIN, json=moderation)
        assert published.status_code == 200
        assert (
            await owner.patch(key, headers=ORIGIN, json=moderation)
        ).status_code == 409
        result = (await visitor.get(PUBLIC)).json()
        assert result["average"] == 2 and result["items"] == [
            {
                "name": "Cliente",
                "rating": 2,
                "comment": "<b>Experiência</b>",
                "reply": "Obrigado",
            }
        ]
        events = (await owner.get("/api/v1/admin/audit")).json()
        assert any(
            event["action"] == "review_published"
            and event["review_order_id"] == order["id"]
            for event in events
        )
        hidden = await owner.patch(
            key,
            headers=ORIGIN,
            json={
                **moderation,
                "revision": published.json()["revision"],
                "status": "hidden",
            },
        )
        assert hidden.status_code == 200
        assert (await visitor.get(PUBLIC)).json()["total"] == 0
        assert (await owner.get(ADMIN, params={"status": "hidden"})).json()[
            "total"
        ] == 1
        republished = await owner.patch(
            key, headers=ORIGIN,
            json={**moderation, "revision": hidden.json()["revision"]},
        )
        assert republished.status_code == 200
        classification = await owner.patch(
            ORDERS + "/" + order["id"] + "/test",
            headers=ORIGIN,
            json={"revision": order["revision"], "confirmed": True, "reason": "Avaliação de QA"},
        )
        assert classification.status_code == 200
        assert (await visitor.get(PUBLIC)).json()["items"] == []
        assert (await owner.get(ADMIN)).json()["total"] == 0
        assert (
            await owner.patch(key, headers=ORIGIN, json={**moderation, "revision": republished.json()["revision"]})
        ).status_code == 404
        for _ in range(6):
            throttled = await visitor.post(PUBLIC, headers=ORIGIN, json=payload)
        assert throttled.status_code == 429
    with Session(engine) as db:
        assert db.get(LoginBucket, digest("reviews:global")).attempts == 8
