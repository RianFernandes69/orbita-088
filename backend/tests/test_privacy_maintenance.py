from datetime import UTC, datetime, timedelta
from uuid import UUID

import pytest
from sqlalchemy.orm import Session

from app.models.access import LoginSession
from app.models.orders import Order
from app.models.reviews import Review, ReviewInvitation
from app.privacy_maintenance import maintain
from tests.test_catalog import ORIGIN, category, create_account, sign_in
from tests.test_orders import ORDERS, catalog_product, line, order_payload, preview


@pytest.mark.anyio
@pytest.mark.postgres
async def test_privacy_dry_run_and_redaction_keep_financial_snapshot(access, api_client):
    app, engine = access
    async with api_client(app) as client:
        await sign_in(client, create_account(engine, "OWNER"))
        group = await category(client)
        product, _ = await catalog_product(client, group["id"])
        draft = {"fulfillment": "pickup", "lines": [line(product, note="Anotação fictícia")]}
        payload = order_payload(draft, await preview(client, draft), note="Rascunho fictício")
        response = await client.post(ORDERS, headers=ORIGIN, json=payload)
        assert response.status_code == 201
        created = response.json()
        path = ORDERS + "/" + created["id"]
        for revision, status in enumerate(("confirmed", "preparing", "ready", "completed"), 1):
            response = await client.patch(
                path + "/status", headers=ORIGIN,
                json={"revision": revision, "status": status, "reason": "Observação de teste"},
            )
            assert response.status_code == 200

        key = UUID(created["id"])
        before = datetime.now(UTC).date() + timedelta(days=2)
        with Session(engine) as db:
            options = dict(orders_before=before, reviews_before=None, purge_expired=False)
            assert maintain(db, **options, held_orders={key}, apply=False) == {"orders": 0}
            assert maintain(db, **options, held_orders=set(), apply=False) == {"orders": 1}
            assert db.get(Order, key).note == "Rascunho fictício"
            assert maintain(db, **options, held_orders=set(), apply=True) == {"orders": 1}
            db.commit()
            assert maintain(db, **options, held_orders=set(), apply=True) == {"orders": 0}

        with Session(engine) as db:
            expired_at = datetime.now(UTC) - timedelta(days=1)
            db.add(LoginSession(
                digest="f" * 64, user_id=db.get(Order, key).created_by,
                expires_at=expired_at, deadline=expired_at,
            ))
            db.add(ReviewInvitation(order_id=key, digest="e" * 64, expires_at=expired_at))
            db.add(Review(
                id=key,
                order_id=key, name="Nome fictício", rating=5, comment="Comentário fictício",
                reply="", status="published", revision=1,
            ))
            db.commit()
            cleanup = dict(orders_before=None, reviews_before=before, purge_expired=True, held_orders=set())
            expected = {"reviews": 1, "sessions": 1, "invitations": 1}
            assert maintain(db, **cleanup, apply=False) == expected
            assert db.get(Review, key).status == "published"
            assert maintain(db, **cleanup, apply=True) == expected
            db.commit()
            assert db.get(Review, key).status == "hidden"
            assert db.get(Review, key).rating == 5
            assert db.get(LoginSession, "f" * 64) is None
            assert db.get(ReviewInvitation, key) is None

        retained = (await client.get(path)).json()
        assert retained["code"] == created["code"]
        assert retained["total_cents"] == created["total_cents"]
        assert retained["items"][0]["line_cents"] == created["items"][0]["line_cents"]
        assert retained["note"] == retained["items"][0]["note"] == ""
        assert all(event["reason"] == "" for event in retained["history"])
        assert (await client.post(ORDERS, headers=ORIGIN, json=payload)).status_code == 409
