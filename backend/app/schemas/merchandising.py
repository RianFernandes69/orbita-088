from datetime import UTC, datetime
from typing import Annotated, Literal, Self
from uuid import UUID
from zoneinfo import ZoneInfo

from pydantic import Field, StringConstraints, model_validator

from app.schemas.access import Input
from app.schemas.catalog import Asset, Cents, Label, Position, Revision

FORTALEZA = ZoneInfo("America/Fortaleza")
Description = Annotated[str, StringConstraints(strip_whitespace=True, max_length=1500)]
Quantity = Annotated[int, Field(strict=True, ge=1, le=30)]


class Promotion(Input):
    name: Label
    description: Description = ""
    active: bool = True
    product_ids: Annotated[list[UUID], Field(max_length=100)] = Field(
        default_factory=list
    )
    category_ids: Annotated[list[UUID], Field(max_length=50)] = Field(
        default_factory=list
    )
    mode: Literal["percent", "fixed", "price"]
    amount: Cents
    starts_at: datetime | None = None
    ends_at: datetime

    @model_validator(mode="after")
    def validate_rules(self) -> Self:
        if not (self.product_ids or self.category_ids):
            raise ValueError("Selecione os produtos ou as categorias participantes.")
        if self.mode == "percent" and not 1 <= self.amount <= 100:
            raise ValueError("Informe um percentual entre 1 e 100.")
        if self.mode == "fixed" and self.amount == 0:
            raise ValueError("Informe um desconto maior que zero.")
        self.starts_at = local_time(self.starts_at or datetime.now(UTC))
        self.ends_at = local_time(self.ends_at)
        if self.ends_at <= self.starts_at:
            raise ValueError("O encerramento deve ocorrer após o início.")
        return self


def local_time(value: datetime) -> datetime:
    return (value if value.tzinfo else value.replace(tzinfo=FORTALEZA)).astimezone(UTC)


class ComboOption(Input):
    product_id: UUID
    quantity: Quantity = 1
    variation: Label | None = None
    variant_group: Label | None = None

    @model_validator(mode="after")
    def validate_variation(self) -> Self:
        if (self.variation is None) != (self.variant_group is None):
            raise ValueError("Selecione o grupo e a opção da variação.")
        return self


class ComboGroup(Input):
    name: Label
    options: Annotated[list[ComboOption], Field(min_length=1, max_length=20)]


class Combo(Input):
    name: Label
    description: Description = ""
    active: bool = True
    image: Asset | None = None
    price_cents: Cents
    position: Position = 0
    fixed: Annotated[list[ComboOption], Field(max_length=30)] = Field(
        default_factory=list
    )
    groups: Annotated[list[ComboGroup], Field(max_length=12)] = Field(
        default_factory=list
    )

    @model_validator(mode="after")
    def validate_components(self) -> Self:
        if not (self.fixed or self.groups):
            raise ValueError("Adicione componentes ao combo.")
        for options in (self.fixed, *(group.options for group in self.groups)):
            identities = {
                (item.product_id, item.variant_group, item.variation)
                for item in options
            }
            if len(identities) != len(options):
                raise ValueError("Consolide componentes duplicados na quantidade.")
        if len({group.name.casefold() for group in self.groups}) != len(self.groups):
            raise ValueError("Os grupos de escolha precisam ter nomes distintos.")
        return self


class PromotionEdit(Promotion):
    revision: Revision


class ComboEdit(Combo):
    revision: Revision


class Archive(Input):
    revision: Revision
