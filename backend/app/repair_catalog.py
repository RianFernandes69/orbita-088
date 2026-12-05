"""Corrige mojibake do cardápio por identidade, preservando alterações manuais."""

import argparse
from copy import deepcopy
from pathlib import Path
from uuid import NAMESPACE_URL, uuid5

from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.db.session import build_engine
from app.import_catalog import Snapshot
from app.models.catalog import Category, Product
from app.services.access import audit

ENCODINGS = ("cp1252", "latin-1", "cp850", "cp437")


def mojibake(original: str) -> set[str]:
    if original.isascii():
        return set()
    first = {
        original.encode("utf-8").decode(enc, errors="replace") for enc in ENCODINGS
    }
    return (
        first
        | {
            value.encode("utf-8").decode(enc, errors="replace")
            for value in first
            for enc in ("cp1252", "latin-1")
        }
    ) - {original}


def correct(value: str, canonical: str) -> str:
    return canonical if value in mojibake(canonical) else value


def matching(value: str, candidates: list[dict]) -> dict | None:
    found = [
        item
        for item in candidates
        if value == item["name"] or value in mojibake(item["name"])
    ]
    return found[0] if len(found) == 1 else None


def groups_repaired(existing: list[dict], canonical: list[dict]) -> list[dict]:
    result = deepcopy(existing)
    for group in result:
        source = matching(group["name"], canonical)
        if not source:
            continue
        group["name"] = correct(group["name"], source["name"])
        for option in group["options"]:
            match = matching(option["name"], source["options"])
            if match:
                option["name"] = correct(option["name"], match["name"])
        if len({option["name"].casefold() for option in group["options"]}) != len(
            group["options"]
        ):
            return existing
    return result


def repair(db: Session, source: Snapshot, *, apply: bool = False) -> dict[str, int]:
    if apply:
        db.execute(
            text(
                "LOCK TABLE catalog_categories, catalog_products IN SHARE ROW EXCLUSIVE MODE"
            )
        )
    originals = {item["source"]: item for item in source.products}
    ids = {
        uuid5(NAMESPACE_URL, f"orbita088/catalog/categories/{label}"): category
        for category in source.categories
        for label in {category.name} | mojibake(category.name)
    }
    rows = list(db.scalars(select(Product).where(Product.source_id.in_(originals))))
    linked: dict = {}
    for product in rows:
        linked.setdefault(product.category_id, set()).add(
            originals[product.source_id]["category"]
        )
    canonical_categories = {category.name: category for category in source.categories}
    result = dict(
        products_found=len(rows),
        categories_found=0,
        changed_products=0,
        changed_categories=0,
        conflicts=0,
    )
    for product in rows:
        expected = originals[product.source_id]
        changes = {
            "name": correct(product.name, expected["name"]),
            "description": correct(
                product.description, expected.get("description", "")
            ),
            "groups": groups_repaired(product.groups, expected.get("groups", [])),
        }
        if any(getattr(product, key) != value for key, value in changes.items()):
            result["changed_products"] += 1
            if apply:
                for key, value in changes.items():
                    setattr(product, key, value)
    categories = list(db.scalars(select(Category)))
    names = {category.name: category.id for category in categories}
    for category in categories:
        expected = ids.get(category.id)
        references = linked.get(category.id, set())
        if not expected and len(references) == 1:
            expected = canonical_categories.get(next(iter(references)))
        if not expected:
            continue
        result["categories_found"] += 1
        label = correct(category.name, expected.name)
        if label != category.name and label in names:
            result["conflicts"] += 1
            label = category.name
        groups = groups_repaired(
            category.groups, [group.model_dump() for group in expected.groups]
        )
        if (label, groups) != (category.name, category.groups):
            result["changed_categories"] += 1
            if apply:
                names[label] = category.id
                category.name, category.groups = label, groups
    if apply:
        if result["changed_categories"] or result["changed_products"]:
            audit(db, "catalog_encoding_repaired", None)
        db.commit()
    return result


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("snapshot", type=Path)
    parser.add_argument(
        "--apply",
        action="store_true",
        help="Grava as correções. Sem esta opção, somente simula.",
    )
    args = parser.parse_args()
    try:
        if args.snapshot.stat().st_size > 2_000_000:
            raise ValueError("Snapshot muito grande.")
        source = Snapshot.model_validate_json(
            args.snapshot.read_text(encoding="utf-8-sig")
        )
        engine = build_engine(Settings())
        if engine is None:
            raise ValueError("Banco não configurado.")
        with Session(engine) as db:
            result = repair(db, source, apply=args.apply)
    except Exception as exc:
        print(
            f"Reparação interrompida ({type(exc).__name__}). Confira a conexão, migrations e snapshot."
        )
        return 1
    print(
        ("Aplicado" if args.apply else "Simulação")
        + " · "
        + " · ".join(f"{key}={value}" for key, value in result.items())
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
