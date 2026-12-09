import asyncio

import pytest

from tests.test_catalog import ORIGIN, category, create_account, sign_in
from tests.test_orders import ORDERS, catalog_product, line, order_payload, preview

pytestmark = [pytest.mark.anyio, pytest.mark.postgres]


async def test_registration_prevents_promotion_phantoms_until_commit(access, api_client, monkeypatch):
    from threading import Event

    from sqlalchemy import text
    from sqlalchemy.exc import OperationalError
    from sqlalchemy.orm import Session

    from app.services import orders as order_service

    app, engine = access
    priced, release = Event(), Event()
    async with api_client(app) as client:
        await sign_in(client, create_account(engine, "OWNER"))
        group = await category(client)
        product, _ = await catalog_product(client, group["id"])
        draft = {"fulfillment": "pickup", "lines": [line(product)]}
        payload = order_payload(draft, await preview(client, draft))
        original = order_service.price_order

        def pause_after_read(*args, **kwargs):
            result = original(*args, **kwargs)
            priced.set()
            assert release.wait(10)
            return result

        monkeypatch.setattr(order_service, "price_order", pause_after_read)
        task = asyncio.create_task(client.post(ORDERS, headers=ORIGIN, json=payload))
        try:
            assert await asyncio.to_thread(priced.wait, 5)
            with Session(engine) as db, pytest.raises(OperationalError) as conflict:
                db.execute(text("LOCK TABLE catalog_offers IN ROW EXCLUSIVE MODE NOWAIT"))
            assert conflict.value.orig.sqlstate == "55P03"
        finally:
            release.set()
            result = await task
        assert result.status_code == 201
