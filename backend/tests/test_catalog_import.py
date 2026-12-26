import pytest
from app.import_catalog import Snapshot, import_snapshot
from app.models.catalog import Category, Product
from sqlalchemy import select
from sqlalchemy.orm import Session


@pytest.mark.postgres
def test_catalog_import_is_additive_and_preserves_existing_records(access):
    _, engine = access
    snapshot = Snapshot.model_validate(
        {
            "categories": [{"name": "Bebidas"}],
            "products": [
                {
                    "source": 70,
                    "category": "Bebidas",
                    "name": "Água",
                    "price_cents": 500,
                },
                {
                    "source": 71,
                    "category": "Bebidas",
                    "name": "Suco",
                    "price_cents": 800,
                    "image": "produtos/batata-simples.webp",
                },
            ],
        }
    )
    with Session(engine) as db:
        category = Category(name="bebidas", position=12, active=True, groups=[])
        db.add(category)
        db.flush()
        db.add(
            Product(
                name="Água",
                category_id=category.id,
                position=3,
                active=True,
                price_cents=750,
                description="Manual",
                groups=[],
            )
        )
        db.commit()
        assert import_snapshot(db, snapshot) == (0, 1)
        imported = db.scalar(select(Product).where(Product.source_id == 71))
        imported.name = "Suco revisado"
        imported.price_cents = 925
        db.commit()
        assert import_snapshot(db, snapshot) == (0, 0)
        assert db.scalar(select(Category)).position == 12
        assert [
            (p.name, p.price_cents)
            for p in db.scalars(select(Product).order_by(Product.price_cents))
        ] == [("Água", 750), ("Suco revisado", 925)]


@pytest.mark.postgres
def test_encoding_repair_is_idempotent_and_preserves_edits(access):
    from app.repair_catalog import repair

    _, engine = access
    snapshot = {
        "categories": [{"name": "Sanduíches"}],
        "products": [
            {
                "source": 71,
                "category": "Sanduíches",
                "name": "Pão",
                "description": "Pão artesanal",
                "price_cents": 800,
            }
        ],
    }
    corrupt = Snapshot.model_validate(
        {
            "categories": [{"name": "SanduÃ­ches"}],
            "products": [
                {
                    **snapshot["products"][0],
                    "category": "SanduÃ­ches",
                    "name": "PÃ£o",
                    "description": "PÃ£o artesanal",
                }
            ],
        }
    )
    source = Snapshot.model_validate(snapshot)
    with Session(engine) as db:
        assert import_snapshot(db, corrupt) == (1, 1)
        product = db.scalar(select(Product))
        product.description = "Descrição revisada pelo proprietário"
        product.price_cents = 925
        product_id, category_id = product.id, product.category_id
        db.commit()
        expected = dict(
            products_found=1,
            categories_found=1,
            changed_products=1,
            changed_categories=1,
            conflicts=0,
        )
        assert repair(db, source) == expected
        assert product.name == "PÃ£o"
        assert repair(db, source, apply=True) == expected
        assert (product.id, product.category_id) == (product_id, category_id)
        assert product.name == "Pão"
        assert db.get(Category, category_id).name == "Sanduíches"
        assert product.description == "Descrição revisada pelo proprietário"
        assert product.price_cents == 925
        assert repair(db, source, apply=True) == {
            **expected,
            "changed_products": 0,
            "changed_categories": 0,
        }


def test_official_photo_survives_missing_static_bundle(monkeypatch):
    from app.services import catalog_photos
    from fastapi import HTTPException

    monkeypatch.setattr(catalog_photos, "image_path", lambda _: None)
    photo = catalog_photos.photo_response(None, "v811/batata-simples-240.webp")
    assert photo.status_code == 307
    assert photo.headers["location"] == (
        "https://orbita088.vercel.app/images/v811/batata-simples-240.webp"
    )
    assert photo.headers["cache-control"] == "private, no-store"
    with pytest.raises(HTTPException) as error:
        catalog_photos.photo_response(None, "produtos/arquivo-inexistente.webp")
    assert error.value.status_code == 404


@pytest.mark.postgres
def test_official_snapshot_has_all_products_categories_and_photos(access, tmp_path):
    import shutil
    import subprocess
    from pathlib import Path

    from app.repair_catalog import repair
    from app.services.official_photos import OFFICIAL_IMAGES

    node = shutil.which("node")
    if not node:
        pytest.skip("Node.js indisponível para exportar o cardápio oficial")
    repository = Path(__file__).resolve().parents[2]
    output = tmp_path / "catálogo.json"
    subprocess.run(
        [node, "tools/exportar-catalogo.mjs", "--output", str(output)],
        cwd=repository,
        check=True,
    )
    snapshot = Snapshot.model_validate_json(output.read_text(encoding="utf-8"))
    assert {item["image"] for item in snapshot.products} == OFFICIAL_IMAGES - {"v811/hamburgueres-240.webp"}
    _, engine = access
    with Session(engine) as db:
        assert import_snapshot(db, snapshot) == (6, 45)
        assert repair(db, snapshot) == {
            "products_found": 45,
            "categories_found": 6,
            "changed_products": 0,
            "changed_categories": 0,
            "conflicts": 0,
        }
