"""Rotas da interface administrativa do Mission Control."""

from pathlib import Path

from fastapi import APIRouter
from fastapi.responses import FileResponse, HTMLResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles

from app.version import VERSION

# ==================== CONFIGURAÇÕES ====================

WEB_DIRECTORY = Path(__file__).resolve().parent / "web"

router = APIRouter(
    prefix="/mission-control",
    include_in_schema=False,
)

PAGE_HEADERS = {
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "X-Robots-Tag": "noindex, nofollow",
    "Content-Security-Policy": (
        "default-src 'none'; "
        "script-src 'self'; "
        "style-src 'self'; "
        "img-src 'self' https://orbita088.vercel.app; "
        "font-src 'self'; "
        "connect-src 'self'; "
        "base-uri 'none'; "
        "form-action 'self'; "
        "frame-ancestors 'none'; "
        "object-src 'none'"
    ),
}

# ==================== ROTAS DA INTERFACE ====================


@router.get("")
@router.get("/")
async def mission_control_redirect() -> RedirectResponse:
    """Redireciona para a página de autenticação."""

    return RedirectResponse(
        url="/mission-control/login",
        status_code=307,
        headers={"Cache-Control": "no-store"},
    )


@router.get("/login")
def login_page() -> HTMLResponse:
    """Disponibiliza a página de autenticação."""

    template = (WEB_DIRECTORY / "login.html").read_text(encoding="utf-8")
    return HTMLResponse(template.replace("{{VERSION}}", VERSION), headers=PAGE_HEADERS)


@router.get("/convite")
async def invitation_page() -> FileResponse:
    return FileResponse(WEB_DIRECTORY / "invitation.html", media_type="text/html", headers=PAGE_HEADERS)


@router.get("/dashboard")
async def dashboard_page() -> FileResponse:
    """Disponibiliza a interface administrativa."""

    return FileResponse(
        WEB_DIRECTORY / "dashboard.html",
        media_type="text/html",
        headers=PAGE_HEADERS,
    )


# ==================== ARQUIVOS ESTÁTICOS ====================


def mount_web_assets(app) -> None:
    """Disponibiliza os estilos e scripts administrativos."""

    app.mount(
        "/mission-control/assets/css",
        StaticFiles(directory=WEB_DIRECTORY / "css"),
        name="mission-control-css",
    )

    app.mount(
        "/mission-control/assets/js",
        StaticFiles(directory=WEB_DIRECTORY / "js"),
        name="mission-control-js",
    )
    app.mount(
        "/mission-control/assets/images",
        StaticFiles(directory=WEB_DIRECTORY / "images"),
        name="mission-control-images",
    )
