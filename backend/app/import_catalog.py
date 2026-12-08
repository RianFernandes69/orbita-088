"""Importa explicitamente um snapshot do cardápio público sem alterar registros existentes."""

import argparse
from pathlib import Path
from uuid import NAMESPACE_URL, uuid5

from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.db.session import build_engine
from app.models.catalog import Category, Product
from app.schemas.catalog import CategoryInput, Input, ProductInput
from app.services.access import audit
from app.services.catalog import image_path
from app.services.official_photos import OFFICIAL_REFERENCES

# IMPORTAÇÃO CONTROLADA


class SourceProduct(ProductInput):
    source: int
    category: str


class Snapshot(Input):
    categories: list[CategoryInput]
    products: list[dict]


def import_snapshot(db: Session, snapshot: Snapshot) -> tuple[int, int]:
    db.execute(
        text(
            "LOCK TABLE catalog_categories, catalog_products IN SHARE ROW EXCLUSIVE MODE"
        )
    )

    def normalize(name: str) -> str:
        return name.strip().casefold()

    existing_categories = list(db.scalars(select(Category).order_by(Category.id)))
    known_ids = {row.id for row in existing_categories}
    categories = {normalize(row.name): row.id for row in existing_categories}
    ids = {}
    inserted_categories = 0
    for item in snapshot.categories:
        label = normalize(item.name)
        key = uuid5(NAMESPACE_URL, f"orbita088/catalog/categories/{item.name}")
        if key in known_ids:
            ids[item.name] = key
            continue
        if label not in categories:
            db.add(Category(id=key, **item.model_dump()))
            categories[label] = key
            inserted_categories += 1
        ids[item.name] = categories[label]
    db.flush()

    existing = db.execute(
        select(Product.source_id, Product.category_id, Product.name)
    ).all()
    sources = {source for source, _, _ in existing if source is not None}
    names = {(category, normalize(name)) for _, category, name in existing}
    inserted_products = 0
    for item in snapshot.products:
        if item["category"] not in ids:
            raise ValueError("Categoria ausente no snapshot.")
        product = SourceProduct.model_validate(
            {**item, "category_id": ids[item["category"]]}
        )
        key = product.category_id, normalize(product.name)
        if product.source in sources or key in names:
            continue
        if (
            product.image
            and product.image not in OFFICIAL_REFERENCES
            and not image_path(product.image)
        ):
            raise ValueError("Imagem ausente no checkout.")
        db.add(
            Product(
                id=uuid5(NAMESPACE_URL, f"orbita088/catalog/products/{product.source}"),
                source_id=product.source,
                **product.model_dump(exclude={"source", "category"}),
            )
        )
        sources.add(product.source)
        names.add(key)
        inserted_products += 1
    if inserted_products or inserted_categories:
        audit(db, "catalog_imported", None)
    db.commit()
    return inserted_categories, inserted_products


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("snapshot", type=Path)
    args = parser.parse_args()
    try:
        if args.snapshot.stat().st_size > 2_000_000:
            raise ValueError("Snapshot muito grande.")
        snapshot = Snapshot.model_validate_json(
            args.snapshot.read_text(encoding="utf-8-sig")
        )
        engine = build_engine(Settings())
        if engine is None:
            raise ValueError("Banco não configurado.")
        with Session(engine) as db:
            categories, products = import_snapshot(db, snapshot)
    except Exception as exc:
        print(
            f"Importação recusada ({type(exc).__name__}). Verifique a conexão, a migration e o snapshot."
        )
        return 1
    print(
        f"Importação concluída. {products} produtos e {categories} categorias adicionados; registros existentes foram preservados."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
