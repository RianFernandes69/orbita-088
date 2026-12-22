import asyncio
from datetime import UTC, datetime
from datetime import timedelta
from uuid import UUID, uuid4

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.access import digest
from app.models.access import LoginBucket
from app.models.reviews import Review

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
        submitted_at = datetime(2026, 12, 1, 12, tzinfo=UTC)
        monkeypatch.setattr("app.api.v1.reviews.now", lambda: submitted_at)
        concurrent = await asyncio.gather(
            *(visitor.post(PUBLIC, headers=ORIGIN, json=payload) for _ in range(2))
        )
        assert sorted(response.status_code for response in concurrent) == [201, 422]
        with Session(engine) as db:
            assert db.scalar(select(Review.status_changed_at)) == submitted_at
        assert (await employee.post(invitation, headers=ORIGIN)).status_code == 409
        read_only = await employee.get(ADMIN, params={"q": order["code"], "status": "pending"})
        assert read_only.status_code == 200
        assert read_only.json()["total"] == 1
        assert read_only.json()["items"][0]["name"] == "Cliente"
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
                "verified_purchase": True,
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


async def test_open_review_half_stars_and_moderation(access, api_client, monkeypatch):
    app, engine = access
    app.state.settings = app.state.settings.model_copy(update={"public_catalog_enabled": True})
    async with api_client(app) as owner, api_client(app) as visitor:
        await sign_in(owner, create_account(engine, "OWNER"))
        clock = [datetime.now(UTC)]
        monkeypatch.setattr("app.services.access.now", lambda: clock[0])
        monkeypatch.setattr("app.api.v1.reviews.now", lambda: clock[0])
        submitted_at = clock[0]
        assert (await visitor.post(PUBLIC, json={"rating": 0.5})).status_code == 403
        for invalid in (0, 5.5, 0.25, 1.2, "2.5", True, None):
            assert (await visitor.post(PUBLIC, headers=ORIGIN, json={"rating": invalid})).status_code == 422
        key = str(uuid4())
        headers = {**ORIGIN, "Idempotency-Key": key}
        responses = await asyncio.gather(*[
            visitor.post(PUBLIC, headers=headers, json={"rating": 0.5}) for _ in range(2)
        ])
        assert [response.status_code for response in responses] == [201, 201]
        assert (await visitor.post(PUBLIC, headers=ORIGIN, json={"rating": 1})).status_code == 201
        assert (await visitor.post(PUBLIC, headers=ORIGIN, json={"rating": 1.5})).status_code == 429
        for step in range(3, 11):
            clock[0] += timedelta(minutes=1)
            assert (await visitor.post(PUBLIC, headers=ORIGIN, json={"rating": step / 2})).status_code == 201
        assert (await visitor.get(PUBLIC)).json()["total"] == 0
        pending = (await owner.get(ADMIN, params={"status": "pending"})).json()
        assert pending["total"] == 10 and pending["average"] == 2.75
        assert all(count == 1 for count in pending["distribution"].values())
        assert sorted(item["rating"] for item in pending["items"]) == [step / 2 for step in range(1, 11)]
        assert all(item["name"] == "Cliente anônimo" and not item["verified_purchase"]
                   and item["order_id"] is None and item["comment"] == "" for item in pending["items"])
        half = (await owner.get(ADMIN, params={"rating": "0.5"})).json()["items"][0]
        assert half["id"] == key
        with Session(engine) as db:
            assert db.get(Review, UUID(key)).status_changed_at == submitted_at
        clock[0] += timedelta(minutes=1)
        published_at = clock[0]
        assert (await owner.patch(ADMIN + "/" + key, headers=ORIGIN,
                                  json={"revision": 1, "status": "published"})).status_code == 200
        assert (await visitor.get(PUBLIC)).json()["items"] == [
            {"name": "Cliente anônimo", "rating": 0.5, "verified_purchase": False, "comment": "", "reply": ""}
        ]
        clock[0] += timedelta(minutes=1)
        url = ADMIN + "/" + key
        with Session(engine) as db:
            assert db.get(Review, UUID(key)).status_changed_at == published_at
        reply = await owner.patch(url, headers=ORIGIN, json={
            "revision": 2, "status": "published", "reply": "Obrigado"
        })
        assert reply.status_code == 200
        with Session(engine) as db:
            assert db.get(Review, UUID(key)).status_changed_at == published_at
        rejected = await owner.patch(url, headers=ORIGIN, json={"revision": 3, "status": "rejected"})
        assert rejected.status_code == 200
        with Session(engine) as db:
            assert db.get(Review, UUID(key)).status_changed_at == clock[0]
        assert (await visitor.get(PUBLIC)).json()["total"] == 0
        events = (await owner.get("/api/v1/admin/audit")).json()
    assert any(event["action"] == "review_published" and event["review_id"] == key for event in events)
