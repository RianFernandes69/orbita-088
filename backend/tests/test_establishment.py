from datetime import time

import pytest
from sqlalchemy.orm import Session

from app.models.establishment import Establishment
from tests.test_catalog import ORIGIN, create_account, sign_in

pytestmark = [pytest.mark.anyio, pytest.mark.postgres]


async def test_establishment_update_validation_and_permissions(access, api_client):
    app, engine = access
    with Session(engine) as session:
        session.add(Establishment(
            id=1, revision=1, name="Órbita 088", city="Tianguá, Ceará",
            whatsapp="5588996344919", opens_at=time(18), closes_at=time(2),
        ))
        session.commit()

    route = "/api/v1/admin/establishment"
    async with api_client(app) as client:
        await sign_in(client, create_account(engine, "EMPLOYEE"))
        assert (await client.get(route)).status_code == 403
        assert (await client.patch(route, headers=ORIGIN, json={})).status_code == 403

        await sign_in(client, create_account(engine, "OWNER"))
        initial = (await client.get(route)).json()
        invalid = {**initial, "closes_at": initial["opens_at"]}
        assert (await client.patch(route, headers=ORIGIN, json=invalid)).status_code == 422
        edited = {**initial, "opens_at": "17:30"}
        saved = await client.patch(route, headers=ORIGIN, json=edited)
        assert saved.status_code == 200
        assert saved.json() == {**initial, "opens_at": "17:30:00", "revision": 2}
        assert (await client.get(route)).json() == saved.json()
        assert (await client.patch(route, headers=ORIGIN, json=edited)).status_code == 409
