from fastapi import APIRouter

from app.api.v1.health import liveness
from app.api.v1.health import router as health_router

# ROTAS

router = APIRouter()
router.include_router(health_router, prefix="/api/v1")
router.add_api_route("/status", liveness, methods=["GET"], tags=["Saúde"])
