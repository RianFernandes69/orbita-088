from pathlib import Path
from typing import Annotated, Literal, Self
from uuid import UUID

from pydantic import Field, StringConstraints, model_validator

from app.schemas.access import Input

# VALIDAÇÃO E CONTRATOS

Label = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)
]
Cents = Annotated[int, Field(strict=True, ge=0, le=9_999_999)]
Position = Annotated[int, Field(strict=True, ge=0, le=99_999)]
Revision = Annotated[int, Field(strict=True, ge=1)]
Asset = Annotated[
    str,
    StringConstraints(
        max_length=220,
        pattern=r"^(categorias|produtos|v811|biblioteca)/[a-zA-Z0-9_-]+\.(webp|png|jpg|jpeg)$",
    ),
]
_APP_ROOT = Path(__file__).resolve().parents[1]
_BUNDLED_IMAGES = _APP_ROOT / "homologacao_assets" / "images"
IMAGE_ROOT = _BUNDLED_IMAGES if _BUNDLED_IMAGES.is_dir() else _APP_ROOT.parents[1] / "images"


class Option(Input):
    name: Label
    surcharge_cents: Cents = 0
    active: bool = True


class Group(Input):
    name: Label
    kind: Literal["variation", "addon"]
    minimum: Annotated[int, Field(strict=True, ge=0, le=60)] = 0
    maximum: Annotated[int, Field(strict=True, ge=1, le=60)] = 1
    active: bool = True
    options: Annotated[list[Option], Field(min_length=1, max_length=60)]

    @model_validator(mode="after")
    def selection_rules(self) -> Self:
        names = {option.name.casefold() for option in self.options}
        available = sum(option.active for option in self.options)
        if len(names) != len(self.options):
            raise ValueError("As opções precisam ter nomes distintos.")
        if not self.minimum <= self.maximum <= len(self.options) or (
            self.active and available < self.minimum
        ):
            raise ValueError(
                "Confira os limites de seleção e a disponibilidade das opções."
            )
        return self


Groups = Annotated[list[Group], Field(max_length=12)]


class PriceEdit(Input):
    price_cents: Cents
    revision: Revision


class CategoryInput(Input):
    name: Label
    active: bool = True
    position: Position = 0
    groups: Groups = Field(default_factory=list)


class CategoryEdit(CategoryInput):
    revision: Revision


class CategoryView(CategoryEdit):
    id: UUID
    product_count: int


class ProductInput(Input):
    name: Label
    category_id: UUID
    description: Annotated[
        str, StringConstraints(strip_whitespace=True, max_length=1500)
    ] = ""
    image: Asset | None = None
    price_cents: Cents
    active: bool = True
    position: Position = 0
    groups: Groups = Field(default_factory=list)


class ProductEdit(ProductInput):
    revision: Revision


class Availability(Input):
    active: bool
    revision: Revision


class ProductView(ProductEdit):
    id: UUID
    category: str
    category_active: bool
    effective_active: bool


class CatalogPage(Input):
    items: list[ProductView]
    matched: int
    total: int
    available: int
