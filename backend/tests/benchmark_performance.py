"""Execute a partir de backend/ com PYTHONPATH=. e PostgreSQL descartável."""
import argparse
import asyncio
import json
import logging
import math
import os
from collections import defaultdict
from statistics import median
from time import perf_counter

import httpx
from sqlalchemy import event, text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.observability import logger
from app.db.session import build_engine
from app.main import create_app
from tests.test_catalog import ORIGIN, PASSWORD, create_account


def summarize(values):
    ordered = sorted(values)
    return {
        "n": len(ordered),
        "p50": round(median(ordered), 2),
        "p95": round(ordered[math.ceil(len(ordered) * .95) - 1], 2),
        "p99": round(ordered[math.ceil(len(ordered) * .99) - 1], 2),
    }


async def relay(reader, writer, delay):
    while data := await reader.read(65536):
        await asyncio.sleep(delay)
        writer.write(data)
        await writer.drain()


async def start_proxy(port, rtt):
    async def connection(reader, writer):
        upstream_reader, upstream = await asyncio.open_connection("127.0.0.1", port)
        directions = [
            asyncio.create_task(relay(reader, upstream, rtt / 2000)),
            asyncio.create_task(relay(upstream_reader, writer, rtt / 2000)),
        ]
        try:
            await asyncio.wait(directions, return_when=asyncio.FIRST_COMPLETED)
        finally:
            for task in directions:
                task.cancel()
            await asyncio.gather(*directions, return_exceptions=True)
            upstream.close()
            writer.close()

    return await asyncio.start_server(connection, "127.0.0.1", 0)


async def seed(engine, app, size):
    with engine.connect() as db:
        if db.scalar(text("SELECT EXISTS (SELECT 1 FROM admin_users)")):
            raise RuntimeError("A fixture exige um banco recém-migrado e vazio")
    email = create_account(engine, "OWNER")
    with Session(engine) as db:
        actor = db.scalar(text("SELECT id FROM admin_users WHERE email=:email"), {"email": email})
        db.execute(text("CREATE TABLE perf_fixture (email text, orders integer)"))
        db.execute(text("INSERT INTO perf_fixture VALUES (:email, :size)"), {"email": email, "size": size})
        db.execute(text("""
            INSERT INTO admin_orders
                (id, created_by, idempotency_key, fingerprint, customer, fulfillment,
                 payment, note, status, revision, items, subtotal_cents, delivery_cents,
                 discount_cents, total_cents, created_at, completed_at, is_test)
            SELECT gen_random_uuid(), :actor, gen_random_uuid(), 'qa', 'Cliente ficticio',
                'pickup', (ARRAY['pix','card','cash'])[i % 3 + 1], '',
                CASE WHEN i % 5 = 0 THEN 'cancelled' ELSE 'completed' END,
                1, jsonb_build_array(jsonb_build_object(
                    'kind','product','catalog_id', 'fixture-' || (i % 30),
                    'name','Produto QA ' || (i % 30),'quantity',1,'line_cents',5400)),
                5400,0,0,5400, now() - (i * 90.0 / :size) * interval '1 day',
                CASE WHEN i % 5 <> 0 THEN now() - (i * 90.0 / :size) * interval '1 day' END,
                i % 25 = 0
            FROM generate_series(1, :size) AS i
        """), {"actor": actor, "size": size})
        db.commit()
    async with app.router.lifespan_context(app), httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app, client=("192.0.2.1", 1)),
        base_url="http://test", headers=ORIGIN,
    ) as client:
        async def post(path, data, expected=201):
            response = await client.post("/api/v1" + path, json=data)
            if response.status_code != expected:
                raise RuntimeError(f"Fixture: {path} retornou {response.status_code}")
            return response.json()
        await post("/auth/login", {"email": email, "password": PASSWORD}, 200)
        catalog = "/admin/catalog"
        category = await post(catalog + "/categories", {"name": "Categoria QA"})
        product = await post(catalog + "/products", {
            "name": "Produto QA", "category_id": category["id"], "price_cents": 5400,
        })
        for index in range(20):
            await post(catalog + "/offers/combos", {
                "name": f"Combo QA {index}", "price_cents": 3500,
                "fixed": [{"product_id": product["id"]}],
            })
    with engine.begin() as db:
        db.execute(text("ANALYZE"))


PATHS = {
    "ready": "/health/ready", "profile": "/auth/me",
    "metrics": "/admin/orders/metrics?period=month30",
    "orders": "/admin/orders",
    "team": "/admin/users", "audit": "/admin/audit",
    "categories": "/admin/catalog/categories",
    "products": "/admin/catalog/products?grouped=true&sort=category",
    "combos": "/admin/catalog/offers/combos",
}


async def benchmark(engine, app, email, args):
    results = defaultdict(list)
    phases = defaultdict(list)

    class PhaseHandler(logging.Handler):
        def emit(self, record):
            line = json.loads(record.getMessage())
            if line["event"] == "request_completed" and "timings" in line:
                phases[line["request_id"]].append(line["timings"])

    capture = PhaseHandler()
    if args.telemetry or args.capture:
        logger.setLevel(logging.INFO)
        logger.handlers = [capture]

    async with app.router.lifespan_context(app), httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app, client=("192.0.2.1", 1)),
        base_url="http://test", headers=ORIGIN,
    ) as client:
        bind = app.state.session_factory.kw["bind"]
        statements = 0

        @event.listens_for(bind, "before_cursor_execute")
        def count(*_):
            nonlocal statements
            statements += 1

        async def hit(name):
            method, path, options = "GET", PATHS.get(name), {}
            if name in {"login", "logout"}:
                method, path = "POST", f"/auth/{name}"
                if name == "login":
                    options["json"] = {"email": email, "password": PASSWORD}
            started = perf_counter()
            response = await client.request(method, "/api/v1" + path, **options)
            elapsed = (perf_counter() - started) * 1000
            if not response.is_success:
                raise RuntimeError(f"{name}: HTTP {response.status_code}")
            if name == "metrics":
                data = response.json()
                assert data["revenue_cents"] == data["completed"] * 5400
            return elapsed, response.headers["X-Request-ID"]

        def clear_limits():
            # Somente este banco dedicado, entre blocos de até 10 logins.
            with engine.begin() as db:
                db.execute(text("TRUNCATE admin_login_limits"))

        clear_limits()
        first_ready, first_key = await hit("ready")
        if args.auth:
            for index in range(args.samples):
                if index % 10 == 0:
                    clear_limits()
                for name in ("login", "logout"):
                    started = statements
                    elapsed, key = await hit(name)
                    results[name].append((elapsed, statements - started, key))
        clear_limits()
        await hit("login")
        gate = asyncio.Semaphore(args.concurrency)
        for name in args.routes:
            await hit(name)
            started = statements
            async def sample():
                async with gate:
                    return await hit(name)
            values = await asyncio.gather(*(sample() for _ in range(args.samples)))
            per_request = (statements - started) / args.samples
            results[name] = [(elapsed, per_request, key) for elapsed, key in values]

    output = {"first_ready_ms": round(first_ready, 2), "routes": {}}
    if phases.get(first_key):
        output["first_ready_timings"] = phases[first_key][0]
    for name, records in results.items():
        output["routes"][name] = {
            **summarize([row[0] for row in records]),
            "sql_per_request": round(sum(row[1] for row in records) / len(records), 2),
            "samples_ms": [round(row[0], 3) for row in records],
        }
        fields = defaultdict(list)
        for _, _, key in records:
            for timing in phases.get(key, ()):
                for phase, value in timing.items():
                    fields[phase].append(value)
        if fields:
            output["routes"][name]["timings_p50"] = {phase: round(median(values), 2) for phase, values in fields.items()}
    print(json.dumps(output))


async def main(args):
    url = make_url(os.environ["MISSION_CONTROL_TEST_DATABASE_URL"])
    if (
        url.drivername != "postgresql+psycopg" or url.host != "127.0.0.1"
        or url.query or not url.database or not url.database.startswith("orbita_perf_")
    ):
        raise SystemExit("Use banco descartável orbita_perf_* em 127.0.0.1, sem parâmetros na URL")
    base = {"_env_file": None, "auth_origin": ORIGIN["Origin"], "auth_secure_cookie": False}
    direct = Settings(**base, database_url=url.render_as_string(hide_password=False))
    logger.setLevel(logging.WARNING)
    engine = build_engine(direct)
    proxy = None
    try:
        if args.seed:
            await seed(engine, create_app(direct), args.seed)
            return
        with engine.connect() as db:
            email = db.scalar(text("SELECT email FROM perf_fixture"))
        if args.rtt:
            proxy = await start_proxy(url.port or 5432, args.rtt)
            url = url.set(port=proxy.sockets[0].getsockname()[1])
        settings = Settings(
            **base,
            database_url=url.render_as_string(hide_password=False),
            performance_sample_percent=100 if args.telemetry else 0,
        )
        await benchmark(engine, create_app(settings), email, args)
    finally:
        if proxy is not None:
            proxy.close()
            await proxy.wait_closed()
        engine.dispose()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--seed", type=int)
    parser.add_argument("--samples", type=int, default=120)
    parser.add_argument("--rtt", type=float, default=0)
    parser.add_argument("--concurrency", type=int, default=1)
    parser.add_argument("--routes", nargs="*", choices=PATHS, default=["metrics"])
    parser.add_argument("--auth", action="store_true")
    parser.add_argument("--telemetry", action="store_true")
    parser.add_argument("--capture", action="store_true", help="Mesmo coletor local com instrumentação desligada")
    args = parser.parse_args()
    if args.samples < 1 or args.concurrency < 1 or args.rtt < 0 or (args.seed is not None and args.seed < 1):
        parser.error("Use amostras, concorrência e registros positivos, e RTT não negativo")
    asyncio.run(main(args))
