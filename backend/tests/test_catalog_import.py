import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.import_catalog import Snapshot, import_snapshot
from app.models.catalog import Category, Product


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
