from functools import wraps
from inspect import iscoroutinefunction
from time import perf_counter

from fastapi.routing import APIRoute

from app.core.performance import performance


def mark_endpoint_finished() -> None:
    if (sample := performance.get()) is not None:
        sample.endpoint_finished = perf_counter()


class MeasuredRoute(APIRoute):
    def __init__(self, path, endpoint, **kwargs):
        if iscoroutinefunction(endpoint):
            @wraps(endpoint)
            async def wrapped(*args, **kwargs):
                result = await endpoint(*args, **kwargs)
                mark_endpoint_finished()
                return result
        else:
            @wraps(endpoint)
            def wrapped(*args, **kwargs):
                result = endpoint(*args, **kwargs)
                mark_endpoint_finished()
                return result

        super().__init__(path, wrapped, **kwargs)

    def get_route_handler(self):
        handler = super().get_route_handler()

        async def handle(request):
            response = await handler(request)
            if (sample := performance.get()) is not None and sample.endpoint_finished is not None:
                sample.add("response_build_ms", perf_counter() - sample.endpoint_finished)
            return response

        return handle
