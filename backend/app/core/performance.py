"""Tempos internos por requisição, sem atributos de entrada ou saída."""
from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass, field
from functools import wraps
from time import perf_counter


@dataclass(slots=True)
class RequestPerformance:
    values: dict[str, float] = field(default_factory=dict)
    endpoint_finished: float | None = None

    def add(self, name: str, value: float = 1) -> None:
        self.values[name] = self.values.get(name, 0) + value

    def fields(self) -> dict[str, int | float]:
        return {
            name: round(value * 1000, 3) if name.endswith("_ms") else int(value)
            for name, value in self.values.items()
        }


performance: ContextVar[RequestPerformance | None] = ContextVar("performance", default=None)


@contextmanager
def span(name: str, *, count: str | None = None):
    sample = performance.get()
    if sample is None:
        yield
        return
    started = perf_counter()
    try:
        yield
    finally:
        sample.add(name, perf_counter() - started)
        if count is not None:
            sample.add(count)


def timed(name: str):
    def decorate(function):
        @wraps(function)
        def wrapped(*args, **kwargs):
            with span(name):
                return function(*args, **kwargs)

        return wrapped

    return decorate
