import json
import logging
import traceback
from datetime import UTC, datetime
from pathlib import Path

from psycopg import Error as PostgresError
from sqlalchemy.exc import DBAPIError

# CONFIGURAÇÃO DO LOGGER


logger = logging.getLogger("mission_control")
logger.setLevel(logging.INFO)
logger.propagate = False
logger.addHandler(logging.StreamHandler())


# REGISTRO DE EVENTOS


def log_event(level: int, event: str, **fields: object) -> None:
    logger.log(
        level,
        json.dumps(
            {
                "timestamp": datetime.now(UTC).isoformat(),
                "level": logging.getLevelName(level),
                "event": event,
                **fields,
            },
            ensure_ascii=False,
        ),
    )


def error_location(exc: Exception) -> list[dict[str, object]]:
    return [
        {
            "file": Path(frame.filename).name,
            "function": frame.name,
            "line": frame.lineno,
        }
        for frame in traceback.extract_tb(exc.__traceback__)[-8:]
    ]


def postgres_sqlstate(exc: BaseException) -> str | None:
    driver_error = exc.orig if isinstance(exc, DBAPIError) else exc
    return driver_error.sqlstate if isinstance(driver_error, PostgresError) else None
