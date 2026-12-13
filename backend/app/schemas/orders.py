from typing import Annotated, Literal, Self
from uuid import UUID

from pydantic import Field, StringConstraints, field_validator, model_validator

from app.schemas.access import Input
from app.schemas.catalog import Cents, Label, Revision

Status = Literal[
    "pending",
    "confirmed",
    "preparing",
    "ready",
    "out_for_delivery",
    "completed",
    "cancelled",
]
OrderNote = Annotated[str, StringConstraints(strip_whitespace=True, max_length=600)]
Quantity = Annotated[int, Field(strict=True, ge=1, le=99)]


class OptionSelection(Input):
    source: Literal["product", "category"]
    group: Annotated[int, Field(strict=True, ge=0, le=11)]
    options: Annotated[list[Label], Field(min_length=1, max_length=60)]


class ComponentSelection(Input):
    # Índices estáveis na revisão do combo retornada pelo cardápio operacional.
    group: Annotated[int, Field(strict=True, ge=-1, le=11)]
    option: Annotated[int, Field(strict=True, ge=0, le=29)]
    selections: Annotated[list[OptionSelection], Field(max_length=24)] = Field(
        default_factory=list
    )


class CatalogLine(Input):
    kind: Literal["product", "combo"]
    catalog_id: UUID
    quantity: Quantity
    selections: Annotated[list[OptionSelection], Field(max_length=24)] = Field(
        default_factory=list
    )
    components: Annotated[list[ComponentSelection], Field(max_length=42)] = Field(
        default_factory=list
    )

    @model_validator(mode="after")
    def validate_kind(self) -> Self:
        if (self.kind == "product" and self.components) or (
            self.kind == "combo" and self.selections
        ):
            raise ValueError("Seleções incompatíveis com o tipo da linha.")
        return self


class OrderLine(CatalogLine):
    revision: Revision
    note: OrderNote = ""


class QuoteInput(Input):
    fulfillment: Literal["pickup", "delivery"]
    delivery_cents: Cents = 0
    free_delivery_confirmed: Annotated[bool, Field(strict=True)] = False
    discount_cents: Cents = 0
    lines: Annotated[list[OrderLine], Field(min_length=1, max_length=30)]

    @model_validator(mode="after")
    def validate_delivery(self) -> Self:
        if self.fulfillment == "pickup" and self.delivery_cents:
            raise ValueError("Retirada não possui taxa de entrega.")
        return self


class OrderInput(QuoteInput):
    is_test: Annotated[bool, Field(strict=True)] = False
    idempotency_key: UUID
    quote_token: Annotated[str, StringConstraints(pattern=r"^[a-f0-9]{64}$")]
    external_reference: (
        Annotated[
            str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)
        ]
        | None
    ) = None
    customer: Label
    phone: (
        Annotated[
            str,
            StringConstraints(strip_whitespace=True, pattern=r"^\+?[0-9 ()-]{8,23}$"),
        ]
        | None
    ) = None
    address: (
        Annotated[
            str, StringConstraints(strip_whitespace=True, min_length=1, max_length=400)
        ]
        | None
    ) = None
    note: OrderNote = ""
    payment: Literal["cash", "pix", "credit", "debit"]

    @model_validator(mode="after")
    def validate_address(self) -> Self:
        if (self.fulfillment == "delivery") != bool(self.address):
            raise ValueError("Informe o endereço somente para entrega.")
        if self.phone:
            digits = "".join(c for c in self.phone if c.isdigit())
            if not 8 <= len(digits) <= 15:
                raise ValueError("Informe um telefone com 8 a 15 dígitos.")
            self.phone = ("+" if self.phone.startswith("+") else "") + digits
        if self.external_reference:
            self.external_reference = self.external_reference.casefold()
            if len(self.external_reference) > 120:
                raise ValueError("Referência externa muito longa.")
        return self


class StatusInput(Input):
    status: Status
    revision: Revision
    reason: Annotated[str, StringConstraints(strip_whitespace=True, max_length=400)] = (
        ""
    )


class TestOrderInput(Input):
    revision: Revision
    confirmed: Literal[True]
    reason: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=400, pattern=r"^[^\x00]*$")
    ]

    @field_validator("confirmed", mode="before")
    @classmethod
    def validate_confirmation(cls, value):
        if value is not True:
            raise ValueError("Confirme a operação explicitamente.")
        return value
