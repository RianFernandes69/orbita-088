from fastapi import APIRouter

from app.api.v1.health import liveness, router as health_router

router = APIRouter()
router.include_router(health_router, prefix="/api/v1")
router.add_api_route("/status", liveness, methods=["GET"], tags=["Saúde"])
