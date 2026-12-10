from time import perf_counter

from sqlalchemy import event
from sqlalchemy.orm import Session
from sqlalchemy.pool import QueuePool

from app.core.performance import performance, span, timed


class MeasuredPool(QueuePool):
    def connect(self):
        with span("db_checkout_ms", count="db_checkouts"):
            return super().connect()


class MeasuredSession(Session):
    @timed("db_commit_ms")
    def commit(self):
        return super().commit()

    @timed("db_rollback_ms")
    def rollback(self):
        return super().rollback()


def instrument_engine(engine) -> None:
    @event.listens_for(engine, "do_connect")
    def connect(dialect, _record, args, kwargs):
        with span("db_connect_ms", count="db_connection_opens"):
            return dialect.connect(*args, **kwargs)

    @event.listens_for(engine, "before_cursor_execute")
    def start(_conn, _cursor, _sql, _parameters, context, _many):
        if (sample := performance.get()) is not None:
            context.mission_control_start = perf_counter()
            sample.add("sql_count")

    def finish(context):
        sample = performance.get()
        started = getattr(context, "mission_control_start", None)
        if sample is not None and started is not None:
            sample.add("db_query_ms", perf_counter() - started)

    @event.listens_for(engine, "after_cursor_execute")
    def success(_conn, _cursor, _sql, _parameters, context, _many):
        finish(context)

    @event.listens_for(engine, "handle_error")
    def failure(context):
        finish(context.execution_context)
