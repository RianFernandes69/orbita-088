from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.performance import MeasuredRoute
from app.db.session import get_session
from app.schemas.errors import ErrorResponse
from app.schemas.health import HealthResponse
from app.services.health import check_database

router = APIRouter(tags=["Saúde"], route_class=MeasuredRoute)

# ROTAS


@router.get("/health/live")
def liveness() -> HealthResponse:
    return HealthResponse(status="ok")


@router.get("/health/ready", responses={503: {"model": ErrorResponse}})
def readiness(session: Annotated[Session, Depends(get_session)]) -> HealthResponse:
    check_database(session)
    return HealthResponse(status="ok")
