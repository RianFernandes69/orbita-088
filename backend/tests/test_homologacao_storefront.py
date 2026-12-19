import pytest

from app.core.config import Settings
from app.main import create_app


@pytest.mark.anyio
async def test_homologacao_documents_contain_commercial_navigation(api_client):
    app = create_app(Settings(_env_file=None, public_catalog_enabled=True))
    async with api_client(app) as client:
        for route in ("/homologacao/", "/homologacao/privacidade.html"):
            response = await client.get(route, headers={"Accept-Encoding": "identity"})
            assert response.status_code == 200
            policy = response.headers["content-security-policy"]
            assert "sandbox allow-scripts allow-same-origin allow-forms" in policy
            assert "allow-popups" not in policy
            assert "wa.me" not in response.text
            assert "https://orbita088.vercel.app" not in policy
            assert response.headers["cache-control"] == "no-store"
        admin = await client.get("/mission-control/login")
        assert "sandbox" not in admin.headers["content-security-policy"]


@pytest.mark.anyio
async def test_homologacao_compression_cache_and_content(api_client):
    app = create_app(Settings(_env_file=None, public_catalog_enabled=True))
    async with api_client(app) as client:
        for route in ("/homologacao/", "/homologacao/css/style.css", "/homologacao/js/script.js"):
            identity = await client.get(route, headers={"Accept-Encoding": "identity"})
            compressed = await client.get(route, headers={"Accept-Encoding": "gzip"})
            assert compressed.status_code == identity.status_code == 200
            assert compressed.content == identity.content
            assert compressed.headers["content-encoding"] == "gzip"
            assert "accept-encoding" in compressed.headers["vary"].lower()
            assert "accept-encoding" in identity.headers["vary"].lower()
            assert compressed.headers["etag"] == identity.headers["etag"]
            assert compressed.headers["etag"].startswith("W/")
            rejected = await client.get(route, headers={"Accept-Encoding": "gzip;q=0, *;q=1"})
            assert "content-encoding" not in rejected.headers
        css = await client.get("/homologacao/css/style.css")
        assert css.headers["cache-control"] == "private, no-cache"
        versioned_css = await client.get("/homologacao/css/style.css?v=8.12.14")
        assert versioned_css.headers["cache-control"] == "private, max-age=300"
        assert versioned_css.content == css.content
        versioned_cached = await client.get(
            "/homologacao/css/style.css?v=8.12.14",
            headers={"If-None-Match": versioned_css.headers["etag"]},
        )
        assert versioned_cached.status_code == 304
        assert versioned_cached.headers["cache-control"] == "private, max-age=300"
        javascript = await client.get("/homologacao/js/script.js?v=8.12.14")
        assert javascript.headers["cache-control"] == "private, no-cache"
        assert "content-encoding" in (await client.get(
            "/homologacao/css/style.css", headers={"Accept-Encoding": "*;q=1"}
        )).headers
        head = await client.head("/homologacao/css/style.css", headers={"Accept-Encoding": "gzip"})
        assert head.status_code == 200 and head.content == b""
        assert "accept-encoding" in head.headers["vary"].lower()
        cached = await client.get("/homologacao/css/style.css", headers={"If-None-Match": css.headers["etag"]})
        assert cached.status_code == 304
        assert cached.headers["cache-control"] == "private, no-cache"
        assert "accept-encoding" in cached.headers["vary"].lower()
        image = await client.get("/homologacao/images/v811/hero-burger-sem-anel.webp", headers={"Accept-Encoding": "gzip"})
        assert image.status_code == 200
        assert "content-encoding" not in image.headers
        assert image.headers["cache-control"] == "private, max-age=31536000, immutable"
        partial = await client.get("/homologacao/css/style.css", headers={"Range": "bytes=0-15", "Accept-Encoding": "gzip"})
        assert partial.status_code == 206
        assert "content-encoding" not in partial.headers
        assert len(partial.content) == 16
        old_image = await client.get("/homologacao/images/alien.jpg")
        assert old_image.headers["content-type"] == "image/png"
        assert old_image.headers["cache-control"] == "private, no-cache"
