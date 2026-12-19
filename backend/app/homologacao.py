"""Cardápio de homologação na mesma origem da API."""

from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import FileResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles

from app.web_routes import PAGE_HEADERS


class StorefrontStaticFiles(StaticFiles):
    async def get_response(self, path, scope):
        response = await super().get_response(path, scope)
        if path in {"alien.jpg", "eclipse.jpg", "gravidade-zero.jpg"} and response.status_code == 200:
            response.headers["content-type"] = "image/png"
        return response


def mount_homologacao(app: FastAPI) -> None:
    if not app.state.settings.public_catalog_enabled:
        return
    bundled = Path(__file__).with_name("homologacao_assets")
    root = bundled if bundled.is_dir() else Path(__file__).resolve().parents[2]
    if not (root / "index.html").is_file():
        return

    @app.get("/homologacao", include_in_schema=False)
    def redirect():
        return RedirectResponse("/homologacao/")

    @app.get("/homologacao/", include_in_schema=False)
    def storefront():
        return FileResponse(root / "index.html", headers=PAGE_HEADERS)

    @app.get("/homologacao/privacidade.html", include_in_schema=False)
    def privacy():
        return FileResponse(root / "privacidade.html", headers=PAGE_HEADERS)

    for directory in ("css", "fonts", "images", "js"):
        app.mount(
            f"/homologacao/{directory}",
            StorefrontStaticFiles(directory=root / directory) if directory == "images" else StaticFiles(directory=root / directory),
            name=f"homologacao-{directory}",
        )
