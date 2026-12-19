"""Frozen commercial release, checked independently of synthetic QA fixtures."""
import copy
import json
from collections import Counter
from pathlib import Path
from uuid import UUID

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.access import User
from app.models.public_menu import MenuRelease
from app.services.order_pricing import signature
from tests.test_catalog import create_account

REFERENCE = json.loads(Path(__file__).with_name("commercial_catalog_reference.json").read_text(encoding="utf-8"))
COUNTS = {"Hambúrgueres": 15, "Entradas": 6, "Sanduíches": 11, "Bebidas": 5, "Sucos": 3, "Sobremesas": 5}


def reference_payload():
    catalog = REFERENCE["catalog"]
    assert signature(catalog) == REFERENCE["release_digest"]
    assert not catalog["combos"] and not catalog["promotions"]
    return {
        "release_id": REFERENCE["release_id"],
        "categories": catalog["categories"],
        "products": [{**p, "effective_cents": p["price_cents"], "promotion": None} for p in catalog["products"]],
        "combos": catalog["combos"],
    }


def require_commercial_catalog(actual):
    names = {c["id"]: c["name"] for c in actual["categories"]}
    assert len(names) == len(actual["categories"]) == len(COUNTS)
    products = actual["products"]
    assert len({p["id"] for p in products}) == len(products) == 45
    assert Counter(names.get(p["category_id"]) for p in products) == COUNTS
    assert actual == reference_payload()


@pytest.mark.parametrize("mutation", ["empty", "missing", "category", "fixture", "duplicate", "price", "image", "description", "groups", "order"])
def test_commercial_gate_rejects_regression(mutation):
    actual = copy.deepcopy(reference_payload())
    require_commercial_catalog(actual)
    products = actual["products"]
    if mutation == "empty":
        products.clear()
    elif mutation == "missing":
        products.pop()
    elif mutation == "category":
        actual["categories"].pop()
    elif mutation == "fixture":
        products[0]["name"] = "Hambúrguer QA Privacidade"
    elif mutation == "duplicate":
        products[-1] = products[0]
    elif mutation == "price":
        products[0]["price_cents"] += 1
    elif mutation == "image":
        products[0]["image"] = "v811/wrong.webp"
    elif mutation == "description":
        products[0]["description"] = "Alteração não autorizada"
    elif mutation == "groups":
        products[0]["groups"] = {"product": [], "category": []}
    elif mutation == "order":
        products.reverse()
    with pytest.raises(AssertionError):
        require_commercial_catalog(actual)


@pytest.mark.postgres
@pytest.mark.anyio
async def test_commercial_release_database_api_and_images(access, api_client):
    app, engine = access
    email = create_account(engine, "OWNER")
    with Session(engine) as db:
        owner = db.scalar(select(User).where(User.email == email))
        release = MenuRelease(id=UUID(REFERENCE["release_id"]), actor_id=owner.id, active=True,
                              digest=REFERENCE["release_digest"], catalog=REFERENCE["catalog"], assets=REFERENCE["assets"])
        db.add(release)
        db.commit()
        assert signature(release.catalog) == release.digest
    app.state.settings = app.state.settings.model_copy(update={"public_catalog_enabled": True})
    async with api_client(app) as client:
        response = await client.get("/api/v1/catalog")
        assert response.status_code == 200
        require_commercial_catalog(response.json())
        for asset in REFERENCE["assets"]:
            response = await client.get("/api/v1/catalog/images/" + asset)
            assert response.status_code == 200
            assert response.headers["content-type"].startswith("image/")
            assert response.content
