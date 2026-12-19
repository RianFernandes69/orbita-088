"""Cardápio de homologação na mesma origem da API."""

import re
from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import FileResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from starlette.datastructures import Headers, MutableHeaders
from starlette.middleware.gzip import GZipMiddleware
from starlette.types import ASGIApp, Receive, Scope, Send

from app.web_routes import PAGE_HEADERS


HOMOLOGACAO_HEADERS = {
    **PAGE_HEADERS,
    "Content-Security-Policy": (
        "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; "
        "font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'; "
        "frame-ancestors 'none'; object-src 'none', "
        "sandbox allow-scripts allow-same-origin allow-forms"
    ),
}


def accepts_gzip(encoding: str) -> bool:
    offers = {}
    for entry in encoding.split(","):
        name, *parameters = entry.lower().split(";")
        quality = 1.0
        for parameter in parameters:
            key, _, value = parameter.strip().partition("=")
            if key == "q":
                try:
                    quality = float(value)
                except ValueError:
                    quality = 0.0
        offers[name.strip()] = quality if 0 <= quality <= 1 else 0.0
    return offers.get("gzip", offers.get("*", 0.0)) > 0


class HomologacaoCompression:
    """Compress only public text resources of the isolated storefront."""

    def __init__(self, app: ASGIApp):
        self.app = app
        self.gzip = GZipMiddleware(app, minimum_size=1024, compresslevel=5)

    async def __call__(self, scope: Scope, receive: Receive, send: Send):
        path = scope.get("path", "")
        if (
            scope["type"] != "http"
            or scope.get("method") not in {"GET", "HEAD"}
            or not path.startswith("/homologacao/")
            or (path != "/homologacao/" and Path(path).suffix.lower() not in {".html", ".css", ".js", ".svg"})
        ):
            await self.app(scope, receive, send)
            return

        async def vary(message):
            if message["type"] == "http.response.start" and message["status"] in {200, 304}:
                headers = MutableHeaders(scope=message)
                if "accept-encoding" not in {value.strip().lower() for value in headers.get("vary", "").split(",")}:
                    headers.add_vary_header("Accept-Encoding")
                etag = headers.get("etag")
                if etag and not etag.startswith("W/"):
                    headers["etag"] = "W/" + etag
            await send(message)

        if scope["method"] == "GET" and accepts_gzip(Headers(scope=scope).get("accept-encoding", "")):
            # Normalize the negotiated coding for Starlette, including wildcard and case.
            selected = dict(scope)
            selected["headers"] = [
                (key, value) for key, value in scope["headers"] if key != b"accept-encoding"
            ] + [(b"accept-encoding", b"gzip")]
            await self.gzip(selected, receive, vary)
        else:
            await self.app(scope, receive, vary)


class StorefrontStaticFiles(StaticFiles):
    def __init__(self, *, directory, versioned=False, legacy_images=False):
        super().__init__(directory=directory)
        self.versioned = versioned
        self.legacy_images = legacy_images

    async def get_response(self, path, scope):
        response = await super().get_response(path, scope)
        if self.legacy_images and path in {"alien.jpg", "eclipse.jpg", "gravidade-zero.jpg"} and response.status_code == 200:
            response.headers["content-type"] = "image/png"
        if response.status_code in {200, 206, 304}:
            if self.versioned and Path(path).parts[:1] == ("v811",):
                response.headers["cache-control"] = "private, max-age=31536000, immutable"
            elif Path(path).suffix == ".css" and re.fullmatch(
                rb"v=\d+\.\d+\.\d+", scope.get("query_string", b"")
            ):
                # The immutable Preview URL and versioned stylesheet query identify this CSS.
                response.headers["cache-control"] = "private, max-age=300"
            else:
                response.headers["cache-control"] = "private, no-cache"
        return response


def mount_homologacao(app: FastAPI) -> None:
    if not app.state.settings.public_catalog_enabled:
        return
    bundled = Path(__file__).with_name("homologacao_assets")
    root = bundled if bundled.is_dir() else Path(__file__).resolve().parents[2]
    if not (root / "index.html").is_file():
        return

    app.add_middleware(HomologacaoCompression)

    @app.get("/homologacao", include_in_schema=False)
    def redirect():
        return RedirectResponse("/homologacao/")

    @app.get("/homologacao/", include_in_schema=False)
    def storefront():
        return FileResponse(root / "index.html", headers=HOMOLOGACAO_HEADERS)

    @app.get("/homologacao/privacidade.html", include_in_schema=False)
    def privacy():
        return FileResponse(root / "privacidade.html", headers=HOMOLOGACAO_HEADERS)

    for directory in ("css", "fonts", "images", "js"):
        app.mount(
            f"/homologacao/{directory}",
            StorefrontStaticFiles(
                directory=root / directory,
                versioned=directory in {"fonts", "images"},
                legacy_images=directory == "images",
            ),
            name=f"homologacao-{directory}",
        )
