from fastapi import APIRouter

from app.api.v1.admin import router as admin_router
from app.api.v1.auth import router as auth_router
from app.api.v1.catalog import router as catalog_router
from app.api.v1.catalog_images import router as images_router
from app.api.v1.catalog_images import upload_router
from app.api.v1.employee_invitations import admin as admin_invites, public as public_invites
from app.api.v1.establishment import router as establishment_router
from app.api.v1.health import liveness
from app.api.v1.health import router as health_router
from app.api.v1.merchandising import router as merchandising_router
from app.api.v1.orders import router as orders_router
from app.api.v1.public_menu import admin as publication_router
from app.api.v1.public_menu import public as public_catalog_router

from app.api.v1.reviews import admin as admin_reviews, public as public_reviews

# ROTAS

router = APIRouter()
router.include_router(health_router, prefix="/api/v1")
router.add_api_route("/status", liveness, methods=["GET"], tags=["Saúde"])

router.include_router(auth_router, prefix="/api/v1")
router.include_router(admin_router, prefix="/api/v1")
router.include_router(establishment_router, prefix="/api/v1")
router.include_router(catalog_router, prefix="/api/v1")
router.include_router(images_router, prefix="/api/v1")
router.include_router(upload_router, prefix="/api/v1")
router.include_router(merchandising_router, prefix="/api/v1")
router.include_router(orders_router, prefix="/api/v1")
router.include_router(publication_router, prefix="/api/v1")
router.include_router(public_catalog_router, prefix="/api/v1")
router.include_router(admin_reviews, prefix="/api/v1")
router.include_router(public_reviews, prefix="/api/v1")

router.include_router(admin_invites, prefix="/api/v1")
router.include_router(public_invites, prefix="/api/v1")
