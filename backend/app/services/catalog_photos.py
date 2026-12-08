from fastapi import HTTPException, Response
from fastapi.responses import FileResponse, RedirectResponse
from sqlalchemy.orm import Session

from app.services.catalog import image_path
from app.services.catalog_images import LIBRARY, asset_key, image_asset, image_storage
from app.services.official_photos import (
    OFFICIAL_ALIASES,
    OFFICIAL_IMAGES,
    OFFICIAL_ORIGIN,
)


def photo_response(
    db: Session, asset: str, *, cache: str = "private, no-store"
) -> Response:
    headers = {"X-Content-Type-Options": "nosniff", "Cache-Control": cache}
    if asset.startswith(LIBRARY):
        key = asset_key(asset)
        data = (
            image_storage(db).read(key) if key and asset == image_asset(key) else None
        )
        if data is not None:
            return Response(data, media_type="image/webp", headers=headers)
    elif path := image_path(asset):
        return FileResponse(path, headers=headers)
    else:
        asset = OFFICIAL_ALIASES.get(asset, asset)
    if asset in OFFICIAL_IMAGES:
        # A função Vercel pode ser empacotada com raiz backend/. Use o mesmo
        # arquivo público conhecido quando a cópia local não estiver presente.
        return RedirectResponse(f"{OFFICIAL_ORIGIN}/images/{asset}", headers=headers)
    raise HTTPException(404)
