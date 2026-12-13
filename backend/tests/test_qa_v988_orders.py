import os
from datetime import UTC, datetime, timedelta
from uuid import uuid4

import pytest
from sqlalchemy import delete, select
from sqlalchemy.engine import make_url
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.access import AuditEvent, User
from app.models.orders import Order, OrderEvent
from app.models.reviews import Review, ReviewInvitation
from tests.test_catalog import ORIGIN, category, create_account, sign_in
from tests.test_orders import ORDERS, catalog_product, line, order_payload, preview

pytestmark = [pytest.mark.anyio, pytest.mark.postgres]


@pytest.fixture
def qa_access(request):
    value = os.getenv("MISSION_CONTROL_TEST_DATABASE_URL")
    if not value:
        pytest.skip("PostgreSQL local descartável ausente")
    url = make_url(value)
    if (
        url.drivername != "postgresql+psycopg"
        or url.host not in {"127.0.0.1", "::1"}
        or url.query
    ):
        pytest.fail("Use PostgreSQL descartável em loopback, com URL sem parâmetros")
    return request.getfixturevalue("access")


def seed_order(db, owner, created, *, status, cents, completed=None, quantity=1):
    order = Order(
        created_by=owner,
        idempotency_key=uuid4(),
        fingerprint="fixture",
        customer="Cliente fictício",
        fulfillment="pickup",
        payment="pix",
        note="",
        status=status,
        items=[{
            "kind": "product",
            "catalog_id": "fixture",
            "name": "Item fictício",
            "quantity": quantity,
            "line_cents": cents,
        }],
        subtotal_cents=cents,
        delivery_cents=0,
        discount_cents=0,
        total_cents=cents,
        created_at=created,
        completed_at=completed,
    )
    db.add(order)
    db.flush()
    return order


async def test_fortaleza_separates_registration_and_completion_cohorts(qa_access, api_client):
    app, engine = qa_access
    email = create_account(engine, "OWNER")
    start = datetime(2026, 1, 10, 3, tzinfo=UTC)
    before = start - timedelta(microseconds=1)
    end = start + timedelta(days=1)
    with Session(engine) as db:
        owner = db.scalar(select(User.id).where(User.email == email))
        seed_order(db, owner, before, status="completed", cents=5400, completed=start, quantity=2)
        seed_order(db, owner, before, status="completed", cents=9000, completed=before)
        seed_order(db, owner, before, status="completed", cents=8000, completed=end)
        db.commit()

    params = {"period": "custom", "start": "2026-01-10", "end": "2026-01-10"}
    async with api_client(app) as client:
        await sign_in(client, email)
        response = await client.get(f"{ORDERS}/metrics", params=params)
        assert response.status_code == 200
        snapshot = response.json()
        assert snapshot["total"] == snapshot["counts"]["completed"] == 0
        assert snapshot["recent"] == []
        assert snapshot["completed"] == 1
        assert snapshot["revenue_cents"] == snapshot["average_cents"] == 5400
        assert snapshot["top_products"] == [{"name": "Item fictício", "quantity": 2, "revenue_cents": 5400}]

        with Session(engine) as db:
            seed_order(db, owner, start, status="cancelled", cents=18000)
            seed_order(db, owner, start, status="completed", cents=101,
                       completed=end - timedelta(microseconds=1), quantity=3)
            db.commit()
        response = await client.get(f"{ORDERS}/metrics", params=params)
        assert response.status_code == 200
        snapshot = response.json()
        assert snapshot["total"] == 2
        assert snapshot["counts"]["cancelled"] == snapshot["counts"]["completed"] == 1
        assert snapshot["completed"] == 2
        assert snapshot["revenue_cents"] == 5501
        assert snapshot["average_cents"] == 2751
        assert snapshot["top_products"] == [{"name": "Item fictício", "quantity": 5, "revenue_cents": 5501}]


async def test_administrative_guards_keep_order_history_and_number(qa_access, api_client):
    app, engine = qa_access
    owner = create_account(engine, "OWNER")
    employee = create_account(engine, "EMPLOYEE")
    async with api_client(app) as client:
        await sign_in(client, owner)
        group = await category(client)
        product, _ = await catalog_product(client, group["id"])
        draft = {"fulfillment": "pickup", "lines": [line(product)]}
        quote = await preview(client, draft)
        body = order_payload(draft, quote, phone="+5588999990000")
        initial = await client.post(ORDERS, headers=ORIGIN, json=body)
        assert initial.status_code == 201
        order = initial.json()
        path = f"{ORDERS}/{order['id']}/status"
        change = {"revision": 1, "status": "cancelled", "reason": "Cancelamento fictício"}
        incomplete_csrf = {"Origin": ORIGIN["Origin"]}
        assert (await client.patch(path, headers=incomplete_csrf, json=change)).status_code == 403
        assert (await client.patch(path, headers=ORIGIN, json=change)).status_code == 200

        replay = await client.post(ORDERS, headers=ORIGIN, json=body)
        assert replay.status_code == 200
        assert replay.json()["code"] == order["code"]
        next_order = await client.post(
            ORDERS, headers=ORIGIN, json={**body, "idempotency_key": str(uuid4()), "external_reference": str(uuid4())}
        )
        assert next_order.status_code == 201
        assert int(next_order.json()["code"][4:]) > int(order["code"][4:])

    async with api_client(app) as client:
        await sign_in(client, employee)
        assert (await client.get("/api/v1/admin/audit")).status_code == 403
        snapshot = (await client.get(f"{ORDERS}/metrics")).json()
        assert {"completed", "revenue_cents", "average_cents", "top_products"}.isdisjoint(snapshot)
        detail = await client.get(f"{ORDERS}/{order['id']}")
        assert detail.status_code == 200
        assert "5588999990000" not in detail.text

    with Session(engine) as db:
        events = db.scalars(
            select(OrderEvent).order_by(OrderEvent.revision).where(
                OrderEvent.order_id == order["id"]
            )
        ).all()
        actor = db.scalar(select(User.id).where(User.email == owner))
        assert [(event.revision, event.status, event.actor_id) for event in events] == [
            (1, "pending", actor),
            (2, "cancelled", actor),
        ]
        assert events[1].reason == "Cancelamento fictício"
        employee_id = db.scalar(select(User.id).where(User.email == employee))
        assert db.scalar(select(AuditEvent.id).where(
            AuditEvent.actor_id == employee_id,
            AuditEvent.action == "access_denied",
            AuditEvent.success.is_(False),
        )) is not None


@pytest.mark.parametrize("dependent", [OrderEvent, Review, ReviewInvitation])
async def test_each_order_dependency_blocks_physical_removal(qa_access, dependent):
    _, engine = qa_access
    email = create_account(engine, "OWNER")
    timestamp = datetime(2026, 1, 10, 3, tzinfo=UTC)
    with Session(engine) as db:
        owner = db.scalar(select(User.id).where(User.email == email))
        order = seed_order(db, owner, timestamp, status="completed", cents=5400, completed=timestamp)
        key, number = order.id, order.number
        fields = {
            OrderEvent: {"actor_id": owner, "status": "completed", "revision": 1, "reason": ""},
            Review: {"rating": 5, "name": "Cliente", "comment": "", "reply": "",
                     "status": "hidden", "revision": 1},
            ReviewInvitation: {"digest": "digest-ficticio", "expires_at": timestamp},
        }
        db.add(dependent(order_id=key, **fields[dependent]))
        db.commit()

        with pytest.raises(IntegrityError) as rejected, db.begin_nested():
            db.execute(delete(Order).where(Order.id == key))
        version = int(db.connection().exec_driver_sql("SHOW server_version_num").scalar_one())
        # PostgreSQL 18 distingue ON DELETE RESTRICT da violação genérica de FK.
        assert rejected.value.orig.sqlstate == ("23001" if version >= 180000 else "23503")
        assert db.get(Order, key).number == number
        assert db.scalar(select(dependent.order_id)) == key


async def test_sensitive_actions_require_original_login_not_refresh(qa_access, api_client):
    from app.models.access import LoginSession
    from app.services.access import ABSOLUTE

    app, engine = qa_access
    email = create_account(engine, "OWNER")
    async with api_client(app) as client:
        await sign_in(client, email)
        with Session(engine) as db:
            owner = db.scalar(select(User.id).where(User.email == email))
            session = db.scalar(select(LoginSession).where(LoginSession.user_id == owner))
            current = datetime.now(UTC)
            session.deadline = current + ABSOLUTE - timedelta(minutes=16)
            order = seed_order(db, owner, current, status="pending", cents=5400)
            path = f"{ORDERS}/{order.id}/test"
            db.commit()

        payload = {"confirmed": True, "reason": "Simulação QA", "revision": 1}
        assert (await client.post("/api/v1/auth/refresh", headers=ORIGIN)).status_code == 204
        denied = await client.patch(path, headers=ORIGIN, json=payload)
        assert denied.status_code == 403
        assert denied.json()["code"] == "recent_auth_required"
        with Session(engine) as db:
            assert db.scalar(select(AuditEvent.id).where(
                AuditEvent.action == "recent_auth_required",
                AuditEvent.success.is_(False),
            )) is not None
            assert db.scalar(select(Order.revision)) == 1

        await sign_in(client, email)
        assert (await client.patch(path, headers=ORIGIN, json=payload)).status_code == 200


async def test_report_groups_renamed_products_and_uses_one_connection(qa_access, api_client):
    from sqlalchemy import create_engine, event

    app, engine = qa_access
    email = create_account(engine, "OWNER")
    start = datetime(2026, 1, 10, 3, tzinfo=UTC)
    with Session(engine) as db:
        owner = db.scalar(select(User.id).where(User.email == email))
        seed_order(db, owner, start, status="completed", cents=5400, completed=start, quantity=2)
        later = start + timedelta(hours=1)
        renamed = seed_order(db, owner, later, status="completed", cents=101, completed=later)
        original = renamed.items[0]
        renamed.items = [
            {**original, "line_cents": 90 if index == 0 else 1,
             "name": "Nome atual" if index == 11 else "Nome anterior"}
            for index in range(12)
        ]
        renamed.payment = "card"
        seed_order(db, owner, later, status="cancelled", cents=901)
        seed_order(db, owner, start - timedelta(hours=1), status="cancelled", cents=10)
        db.commit()

    async with api_client(app) as client:
        await sign_in(client, email)
        pool = create_engine(engine.url, pool_size=1, max_overflow=0, pool_timeout=1)
        app.state.session_factory.configure(bind=pool)
        inserted = False

        @event.listens_for(pool, "after_cursor_execute")
        def insert_between_report_queries(_conn, _cursor, statement, _params, _ctx, _many):
            nonlocal inserted
            if not inserted and "admin_orders" in statement and "GROUP BY" in statement:
                with Session(engine) as writer:
                    seed_order(writer, owner, later, status="completed", cents=200, completed=later)
                    writer.commit()
                inserted = True

        params = {"period": "custom", "start": "2026-01-10", "end": "2026-01-10"}
        try:
            response = await client.get(f"{ORDERS}/metrics", params=params)
            assert inserted
            following = await client.get(f"{ORDERS}/metrics", params=params)
        finally:
            pool.dispose()
        assert response.status_code == 200
        result = response.json()
        assert following.status_code == 200
        assert following.json()["total"] == 4
        assert following.json()["revenue_cents"] == 5701
        assert result["period"]["timezone"] == "America/Fortaleza"
        assert result["total"] == result["daily"][0]["orders"] == 3
        assert result["completed"] == result["daily"][0]["completed"] == 2
        assert result["hours"] == {"0": 1, "1": 2}
        assert result["payment"] == {"pix": 2, "card": 1}
        assert result["cancellation_rate"] == pytest.approx(1 / 3)
        assert result["previous"]["total"] == result["previous"]["cancellation_rate"] == 1
        assert result["average_cents"] == 2751
        assert result["top_products"] == result["top_product_revenue"] == [
            {"name": "Nome atual", "quantity": 14, "revenue_cents": 5501}
        ]


async def test_classification_and_status_serialize_across_operators(qa_access, api_client):
    import asyncio

    app, engine = qa_access
    owner_email = create_account(engine, "OWNER")
    staff_email = create_account(engine, "EMPLOYEE")
    with Session(engine) as db:
        owner = db.scalar(select(User.id).where(User.email == owner_email))
        order = seed_order(db, owner, datetime.now(UTC), status="pending", cents=5400)
        key = order.id
        db.commit()

    async with api_client(app) as proprietor, api_client(app) as staff:
        await sign_in(proprietor, owner_email)
        await sign_in(staff, staff_email)
        classification, transition = await asyncio.gather(
            proprietor.patch(f"{ORDERS}/{key}/test", headers=ORIGIN, json={
                "revision": 1, "confirmed": True, "reason": "Simulação QA",
            }),
            staff.patch(f"{ORDERS}/{key}/status", headers=ORIGIN, json={
                "revision": 1, "status": "confirmed",
            }),
        )
        assert sorted([classification.status_code, transition.status_code]) == [200, 409]

    with Session(engine) as db:
        order = db.get(Order, key)
        events = db.scalars(select(OrderEvent).where(OrderEvent.order_id == key)).all()
        assert order.revision == 2
        assert len(events) == 1
        assert events[0].revision == 2
        if classification.status_code == 200:
            assert (order.is_test, order.status, events[0].action) == (
                True, "pending", "test_classified"
            )
        else:
            assert (order.is_test, order.status, events[0].action) == (
                False, "confirmed", None
            )
