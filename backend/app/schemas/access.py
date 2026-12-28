import re
from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, StringConstraints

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
Role = Literal["OWNER", "MANAGER", "EMPLOYEE"]
InvitationRole = Literal["MANAGER", "EMPLOYEE"]
DelegatedPermission = Literal["catalog:prices", "catalog:promotions", "catalog:availability", "catalog:publish"]
DelegatedPermissions = Annotated[list[DelegatedPermission], Field(max_length=4)]


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", hide_input_in_errors=True)


class Login(Input):
    email: Email
    password: Annotated[str, StringConstraints(min_length=1, max_length=256)]
    second_factor: Annotated[str, StringConstraints(min_length=6, max_length=40)] | None = None


class MfaPassword(Input):
    current_password: Annotated[str, StringConstraints(min_length=1, max_length=256)]


class MfaConfirm(MfaPassword):
    setup: Annotated[str, StringConstraints(min_length=1, max_length=512)]
    code: Annotated[str, StringConstraints(pattern=r"^[0-9]{6}$")]


class MfaDisable(MfaPassword):
    code: Annotated[str, StringConstraints(min_length=6, max_length=40)]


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
    delegated_permissions: DelegatedPermissions | None = None


# RESPOSTAS PÚBLICAS


class UserView(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    email: str
    role: Role
    delegated_permissions: DelegatedPermissions = Field(default_factory=list)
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


class InvitationCreate(Input):
    email: Email
    name: Name | None = None
    role: InvitationRole = "EMPLOYEE"


class InvitationAccept(Input):
    token: Annotated[str, StringConstraints(min_length=43, max_length=43, pattern=r"^[A-Za-z0-9_-]+$")]
    email: Email
    name: Name
    password: Password


class InvitationView(BaseModel):
    id: UUID
    email: str
    name: str | None = None
    role: InvitationRole = "EMPLOYEE"
    created_at: datetime
    expires_at: datetime
    status: Literal["pending", "accepted", "expired", "revoked"]


class InvitationIssued(InvitationView):
    token: str
