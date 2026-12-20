from datetime import UTC, datetime, timedelta
import json
import sys
from uuid import UUID, uuid4

import pytest
from sqlalchemy.orm import Session

from app.models.access import AuditEvent, LoginSession
from app.models.orders import Order
from app.models.reviews import Review, ReviewInvitation
from app.privacy_maintenance import main, maintain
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
                reply="", status="rejected", revision=1, status_changed_at=expired_at,
            ))
            db.commit()
            cleanup = dict(orders_before=None, reviews_before=before, purge_expired=True, held_orders=set())
            expected = {"reviews": 1, "sessions": 1, "invitations": 1}
            assert maintain(db, **cleanup, apply=False) == expected
            assert db.get(Review, key).status == "rejected"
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


@pytest.mark.postgres
def test_review_retention_status_and_legacy(access):
    _, engine = access
    old = datetime.now(UTC) - timedelta(days=400)
    recent = datetime.now(UTC) - timedelta(days=2)
    ids = {name: uuid4() for name in ("pending", "published", "rejected", "hidden", "legacy", "recent", "held")}
    with Session(engine) as db:
        for name, key in ids.items():
            status = name if name in ("pending", "published", "rejected", "hidden") else "rejected"
            changed = None if name == "legacy" else recent if name == "recent" else old
            db.add(Review(id=key, name="Fixture", rating=4, comment="Fixture", reply="Fixture",
                          status=status, revision=1, status_changed_at=changed))
        db.add(AuditEvent(action="fixture", success=True, created_at=old))
        db.commit()
        assert maintain(db, orders_before=None, reviews_before=None, purge_expired=False,
                        held_orders=set(), audit_before=recent.date(), apply=True) == {"audit_for_review": 1}
        assert db.query(AuditEvent).count() == 1
        options = dict(orders_before=None, reviews_before=(recent - timedelta(days=90)).date(),
                       published_before=(recent - timedelta(days=365)).date(), purge_expired=False,
                       held_orders=set(), held_reviews={ids["held"]})
        assert maintain(db, **options, apply=False) == {"reviews": 2, "published_for_review": 1}
        proposed = {}
        applied = {}
        assert maintain(db, **options, apply=False, batch=1, manifest=proposed)["reviews"] == 2
        assert maintain(db, **options, apply=True, batch=1, manifest=applied) == {"reviews": 1, "published_for_review": 1}
        assert proposed == applied and len(applied["reviews"]) == 1
        db.commit()
        assert maintain(db, **options, apply=True) == {"reviews": 1, "published_for_review": 1}
        db.commit()
        assert maintain(db, **options, apply=True) == {"reviews": 0, "published_for_review": 1}
        for name, key in ids.items():
            row = db.get(Review, key)
            assert row.rating == 4
            assert (row.comment == "") == (name in ("rejected", "hidden"))


@pytest.mark.postgres
def test_cli_requires_authorization_and_rolls_back_changed_or_locked_batch(access, monkeypatch, capfd):
    _, engine = access
    key = uuid4()
    old = datetime.now(UTC) - timedelta(days=100)
    with Session(engine) as db:
        db.add(Review(id=key, name="Fixture", rating=4, comment="Fixture", reply="",
                      status="rejected", revision=1, status_changed_at=old))
        db.commit()
    monkeypatch.setenv("MISSION_CONTROL_DATABASE_URL", engine.url.render_as_string(hide_password=False))
    args = ["privacy_maintenance", "--reviews-before", datetime.now(UTC).date().isoformat(), "--batch", "1"]

    def execute(*extra):
        monkeypatch.setattr(sys, "argv", args + list(extra))
        main()
        return json.loads(capfd.readouterr().out)

    proposal = execute()
    apply = ("--apply", "--confirm-database", engine.url.database, "--confirm-manifest")
    authorization = ("--authorization-reference", "QA-disposable-fixture")
    with pytest.raises(SystemExit):
        execute(*apply, proposal["manifest_sha256"])
    with Session(engine) as db:
        review = db.get(Review, key)
        review.revision += 1
        db.commit()
    with pytest.raises(SystemExit):
        execute(*apply, proposal["manifest_sha256"], *authorization)
    with Session(engine) as db:
        assert db.get(Review, key).comment == "Fixture"
    proposal = execute()
    with Session(engine) as lock:
        lock.get(Review, key, with_for_update=True)
        with pytest.raises(SystemExit):
            execute(*apply, proposal["manifest_sha256"], *authorization)
        assert lock.get(Review, key).comment == "Fixture"
    assert execute(*apply, proposal["manifest_sha256"], *authorization)["reviews"] == 1
    with Session(engine) as db:
        assert db.get(Review, key).comment == ""
    assert execute()["reviews"] == 0
