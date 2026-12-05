from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from fastapi.responses import FileResponse
from sqlalchemy import func, or_, select

from app.api.access_dependencies import Database, require
from app.api.v1.auth import PrivateRoute
from app.models.access import User
from app.models.catalog import Category, Product
from app.schemas.catalog import (
    Asset,
    Availability,
    CatalogPage,
    CategoryEdit,
    CategoryInput,
    CategoryView,
    ProductEdit,
    ProductInput,
    ProductView,
)
from app.services.catalog import (
    check_revision,
    find,
    image_path,
    save,
    validate_image,
    validated_category,
)
from app.services.catalog_images import (
    LIBRARY,
    asset_key,
    image_asset,
    image_storage,
)

# CONTRATOS E CONSULTAS

router = APIRouter(prefix="/admin/catalog", tags=["Catálogo"], route_class=PrivateRoute)
Owner = Annotated[User, Depends(require("catalog:write"))]
Search = Annotated[str, Query(max_length=120)]
Limit = Annotated[int, Query(ge=1, le=100)]
Offset = Annotated[int, Query(ge=0, le=100_000)]
ActiveFilter = Literal["all", "available", "unavailable"]
Sort = Literal["name", "price", "category"]

AVAILABLE = Product.active & Category.active
ORDER = {
    "name": (func.lower(Product.name),),
    "price": (Product.price_cents, func.lower(Product.name)),
    "category": (func.lower(Category.name), Product.position, func.lower(Product.name)),
}


def category_view(category: Category, product_count: int) -> CategoryView:
    return CategoryView.model_validate(
        {
            **CategoryEdit.model_validate(category, from_attributes=True).model_dump(),
            "id": category.id,
            "product_count": product_count,
        }
    )


def product_view(product: Product, category: Category) -> ProductView:
    return ProductView.model_validate(
        {
            **ProductEdit.model_validate(product, from_attributes=True).model_dump(),
            "id": product.id,
            "category": category.name,
            "category_active": category.active,
            "effective_active": product.active and category.active,
        }
    )


@router.get("/categories", response_model=list[CategoryView])
def categories(_: Owner, db: Database):
    query = (
        select(Category, func.count(Product.id))
        .outerjoin(Product, Product.category_id == Category.id)
        .group_by(Category.id)
        .order_by(Category.position, Category.name)
    )
    return [category_view(category, count) for category, count in db.execute(query)]


@router.post("/categories", response_model=CategoryView, status_code=201)
def create_category(
    payload: CategoryInput, actor: Owner, db: Database, request: Request
):
    category = Category(**payload.model_dump())
    db.add(category)
    save(db, category, actor, request, "catalog_category_created")
    return category_view(category, 0)


@router.patch("/categories/{key}", response_model=CategoryView)
def update_category(
    key: UUID, payload: CategoryEdit, actor: Owner, db: Database, request: Request
):
    category = find(db, Category, key)
    check_revision(category, payload.revision)
    for field, value in payload.model_dump(exclude={"revision"}).items():
        setattr(category, field, value)
    category.revision += 1
    save(db, category, actor, request, "catalog_category_updated")
    count = db.scalar(
        select(func.count()).select_from(Product).where(Product.category_id == key)
    )
    return category_view(category, count)


@router.get("/products", response_model=CatalogPage)
def products(
    _: Owner,
    db: Database,
    q: Search = "",
    category_id: UUID | None = None,
    availability: ActiveFilter = "all",
    sort: Sort = "name",
    limit: Limit = 20,
    offset: Offset = 0,
):
    joined = select(Product, Category).join(
        Category, Product.category_id == Category.id
    )
    total, available = db.execute(
        select(func.count(), func.count().filter(AVAILABLE))
        .select_from(Product)
        .join(Category, Product.category_id == Category.id)
    ).one()
    if term := q.strip():
        joined = joined.where(
            or_(
                Product.name.icontains(term, autoescape=True),
                Product.description.icontains(term, autoescape=True),
            )
        )
    if category_id:
        joined = joined.where(Product.category_id == category_id)
    if availability != "all":
        joined = joined.where(AVAILABLE if availability == "available" else ~AVAILABLE)
    matched = db.scalar(select(func.count()).select_from(joined.subquery()))
    page = joined.order_by(*ORDER[sort], Product.id).limit(limit).offset(offset)
    return CatalogPage(
        items=[
            product_view(product, category) for product, category in db.execute(page)
        ],
        matched=matched,
        total=total,
        available=available,
    )


@router.get("/products/{key}", response_model=ProductView)
def product_details(key: UUID, _: Owner, db: Database):
    product = find(db, Product, key)
    return product_view(product, find(db, Category, product.category_id))


def validate_product(db: Database, payload: ProductInput) -> Category:
    validate_image(db, payload.image)
    return validated_category(db, payload.category_id)


@router.post("/products", response_model=ProductView, status_code=201)
def create_product(payload: ProductInput, actor: Owner, db: Database, request: Request):
    category = validate_product(db, payload)
    product = Product(**payload.model_dump())
    db.add(product)
    save(db, product, actor, request, "catalog_product_created")
    return product_view(product, category)


@router.patch("/products/{key}", response_model=ProductView)
def update_product(
    key: UUID, payload: ProductEdit, actor: Owner, db: Database, request: Request
):
    product = find(db, Product, key)
    check_revision(product, payload.revision)
    category = validate_product(db, payload)
    for field, value in payload.model_dump(exclude={"revision"}).items():
        setattr(product, field, value)
    product.revision += 1
    save(db, product, actor, request, "catalog_product_updated")
    return product_view(product, category)


@router.patch("/products/{key}/availability", response_model=ProductView)
def set_availability(
    key: UUID, payload: Availability, actor: Owner, db: Database, request: Request
):
    product = find(db, Product, key)
    check_revision(product, payload.revision)
    product.active = payload.active
    product.revision += 1
    save(db, product, actor, request, "catalog_product_availability")
    return product_view(product, find(db, Category, product.category_id))


@router.get("/images/{asset:path}", response_class=FileResponse)
def image(asset: Asset, _: Owner, db: Database):
    if asset.startswith(LIBRARY):
        key = asset_key(asset)
        data = (
            image_storage(db).read(key) if key and asset == image_asset(key) else None
        )
        if data is None:
            raise HTTPException(404)
        return Response(
            data, media_type="image/webp", headers={"X-Content-Type-Options": "nosniff"}
        )
    path = image_path(asset)
    if path is None:
        raise HTTPException(404)
    return FileResponse(path, headers={"X-Content-Type-Options": "nosniff"})
