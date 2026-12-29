"""Confere o logradouro e o bairro na base postal de Tianguá."""

import json
import re
import unicodedata
from urllib.parse import quote
from urllib.request import urlopen


class AddressLookupUnavailable(Exception):
    pass


def normalized_name(value: str) -> str:
    decomposed = unicodedata.normalize("NFKD", value.casefold())
    unaccented = "".join(char for char in decomposed if not unicodedata.combining(char))
    return " ".join(re.findall(r"[a-z0-9]+", unaccented))


def street_parts(value: str) -> tuple[str, str]:
    names = {"r": "rua", "av": "avenida", "tv": "travessa", "rod": "rodovia"}
    first, _, rest = normalized_name(value).partition(" ")
    street_type = names.get(first, first)
    if street_type in names.values() and rest:
        return street_type, rest
    return "", normalized_name(value)


def address_matches_tiangua(street: str, district: str) -> bool:
    street_type, name = street_parts(street)
    if len(name) < 3:
        return False
    url = f"https://viacep.com.br/ws/CE/Tiangua/{quote(name, safe='')}/json/"
    try:
        with urlopen(url, timeout=3) as response:
            records = json.loads(response.read(256_000))
    except (OSError, ValueError) as exc:
        raise AddressLookupUnavailable from exc
    if not isinstance(records, list):
        raise AddressLookupUnavailable

    for record in records:
        if not isinstance(record, dict) or record.get("ibge") != "2313401":
            continue
        match_type, match_name = street_parts(record.get("logradouro") or "")
        if (
            name == match_name
            and (not street_type or street_type == match_type)
            and normalized_name(district) == normalized_name(record.get("bairro") or "")
        ):
            return True
    return False
