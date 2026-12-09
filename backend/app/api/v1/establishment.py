from datetime import time
from typing import Annotated, Self

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

from app.api.access_dependencies import Database, require
from app.api.v1.auth import PrivateRoute
from app.models.access import User
from app.models.establishment import Establishment
from app.services.access import audit

router = APIRouter(prefix="/admin/establishment", tags=["Estabelecimento"], route_class=PrivateRoute)
Admin = Annotated[User, Depends(require("establishment:manage"))]
Label = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]


class SettingsInput(BaseModel):
    model_config = ConfigDict(from_attributes=True, extra="forbid")
    revision: int = Field(ge=1)
    name: Label
    city: Label
    whatsapp: str = Field(pattern=r"^55[1-9][0-9][0-9]{8,9}$")
    opens_at: time
    closes_at: time

    @model_validator(mode="after")
    def valid_hours(self) -> Self:
        hours = (self.opens_at, self.closes_at)
        if hours[0] == hours[1] or any(t.tzinfo or t.second or t.microsecond for t in hours):
            raise ValueError("Informe horários diferentes, com precisão de minutos e no horário local.")
        return self


@router.get("", response_model=SettingsInput)
def read_settings(_: Admin, db: Database):
    settings = db.get(Establishment, 1)
    if settings is None:
        raise HTTPException(503)
    return settings


@router.patch("", response_model=SettingsInput)
def update_settings(payload: SettingsInput, actor: Admin, db: Database, request: Request):
    settings = db.get(Establishment, 1, with_for_update=True)
    if settings is None:
        raise HTTPException(503)
    if settings.revision != payload.revision:
        raise HTTPException(409)

    for field, value in payload.model_dump(exclude={"revision"}).items():
        setattr(settings, field, value)
    settings.revision += 1
    audit(db, "establishment_updated", request.state.request_id, actor=actor.id)
    db.commit()
    return settings
