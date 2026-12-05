"""Referências às fotografias oficiais disponíveis no site público."""

import json
from pathlib import Path

OFFICIAL_ORIGIN = "https://orbita088.vercel.app"
OFFICIAL_IMAGES = frozenset(
    json.loads(
        Path(__file__)
        .resolve()
        .parents[1]
        .joinpath("official_images.json")
        .read_text(encoding="utf-8")
    )
)
