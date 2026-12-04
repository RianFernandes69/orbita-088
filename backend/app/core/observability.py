import json
import logging
import traceback
from datetime import UTC, datetime
from pathlib import Path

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
