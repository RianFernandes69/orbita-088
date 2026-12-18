import re
from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import AfterValidator, BaseModel, ConfigDict, StringConstraints

# CONTRATOS DE ENTRADA


def normalize_email(value: str) -> str:
    value = value.strip().lower()
    if not re.fullmatch(r"[^@\s]+@[^@\s.]+(?:\.[^@\s.]+)+", value, re.ASCII):
        raise ValueError("Informe um e-mail válido.")
    return value


Email = Annotated[
    str, StringConstraints(max_length=254), AfterValidator(normalize_email)
]
Name = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)
]
Password = Annotated[str, StringConstraints(min_length=12, max_length=256)]
Role = Literal["OWNER", "EMPLOYEE"]


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", hide_input_in_errors=True)


class Login(Input):
    email: Email
    password: Annotated[str, StringConstraints(min_length=1, max_length=256)]


class PasswordChange(Input):
    current_password: Annotated[str, StringConstraints(min_length=1, max_length=256)]
    new_password: Password


class UserCreate(Input):
    name: Name
    email: Email
    password: Password
    role: Role = "EMPLOYEE"


class UserEdit(Input):
    name: Name | None = None
    email: Email | None = None
    role: Role | None = None


# RESPOSTAS PÚBLICAS


class UserView(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    email: str
    role: Role
    active: bool
    created_at: datetime
    updated_at: datetime
    last_login_at: datetime | None


class AuditView(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    actor_id: UUID | None
    resource_id: UUID | None
    catalog_resource_id: UUID | None
    review_order_id: UUID | None
    review_id: UUID | None = None
    order_id: UUID | None
    actor_name: str | None = None
    resource_name: str | None = None
    action: str
    success: bool
    request_id: str | None
    created_at: datetime
