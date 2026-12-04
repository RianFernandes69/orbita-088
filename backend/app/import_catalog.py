"""Importa explicitamente um snapshot do cardápio público em um catálogo vazio."""

import argparse
from pathlib import Path
from uuid import NAMESPACE_URL, uuid5

from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.db.session import build_engine
from app.models.catalog import Category, Product
from app.schemas.catalog import CategoryInput, Input, ProductInput
from app.services.access import audit
from app.services.catalog import image_path

# IMPORTAÇÃO CONTROLADA


class SourceProduct(ProductInput):
    source: int
    category: str


class Snapshot(Input):
    categories: list[CategoryInput]
    products: list[dict]


def import_snapshot(db: Session, snapshot: Snapshot) -> None:
    db.execute(
        text(
            "LOCK TABLE catalog_categories, catalog_products IN SHARE ROW EXCLUSIVE MODE"
        )
    )
    if db.scalar(select(func.count()).select_from(Category)) or db.scalar(
        select(func.count()).select_from(Product)
    ):
        raise ValueError("O catálogo já contém registros.")
    ids = {
        category.name: uuid5(
            NAMESPACE_URL, f"orbita088/catalog/categories/{category.name}"
        )
        for category in snapshot.categories
    }
    db.add_all(
        Category(id=ids[item.name], **item.model_dump()) for item in snapshot.categories
    )
    db.flush()
    for item in snapshot.products:
        if item["category"] not in ids:
            raise ValueError("Categoria ausente no snapshot.")
        product = SourceProduct.model_validate(
            {**item, "category_id": ids[item["category"]]}
        )
        if product.image and not image_path(product.image):
            raise ValueError("Imagem ausente no checkout.")
        key = uuid5(NAMESPACE_URL, f"orbita088/catalog/products/{product.source}")
        db.add(
            Product(
                id=key,
                source_id=product.source,
                **product.model_dump(exclude={"source", "category"}),
            )
        )
    audit(db, "catalog_imported", None)
    db.commit()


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
            import_snapshot(db, snapshot)
    except Exception as exc:
        print(
            f"Importação recusada ({type(exc).__name__}). Verifique a migration, o snapshot e se o banco está vazio."
        )
        return 1
    print(
        f"Importação concluída. {len(snapshot.products)} produtos em {len(snapshot.categories)} categorias."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
