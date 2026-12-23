from datetime import datetime, timedelta

import pytest
from cryptography.fernet import Fernet
from pydantic import SecretStr
from pyotp import TOTP
from sqlalchemy.orm import Session

from app.core.access import COOKIE
from app.models.access import UserMfa
from app.services import mfa
from test_access import API, HEADERS, PASSWORD, login, owner


@pytest.mark.postgres
@pytest.mark.anyio
async def test_mfa_enrollment_login_recovery_and_disable(access, api_client, monkeypatch):
    app, engine = access
    user_id = owner(engine)
    app.state.settings = app.state.settings.model_copy(
        update={"mfa_key": SecretStr(Fernet.generate_key().decode("ascii"))}
    )
    auth = API + "/auth"
    password = {"current_password": PASSWORD}

    async with api_client(app) as enrolled, api_client(app) as previous, api_client(app) as fresh:
        assert (await login(enrolled)).status_code == 200
        assert (await login(previous)).status_code == 200
        setup = await enrolled.post(auth + "/mfa/setup", headers=HEADERS, json=password)
        assert setup.status_code == 200
        enrollment = setup.json()
        assert set("".join(enrollment["matrix"])) == {"0", "1"}
        totp = TOTP(enrollment["secret"])
        current = datetime.now()
        monkeypatch.setattr(mfa, "totp_clock", lambda: current)
        earlier = totp.at(current - timedelta(seconds=30))
        latest = totp.at(current)
        enabled = await enrolled.post(
            auth + "/mfa/enable",
            headers=HEADERS,
            json={**password, "setup": enrollment["setup"], "code": earlier},
        )
        assert enabled.status_code == 200
        codes = enabled.json()["recovery_codes"]
        assert len(set(codes)) == 8
        assert (await previous.get(auth + "/me")).status_code == 401
        assert (await enrolled.get(auth + "/me")).status_code == 200
        with Session(engine) as db:
            stored = db.get(UserMfa, user_id)
            assert enrollment["secret"] not in stored.encrypted_secret
            assert set(codes).isdisjoint(stored.recovery_digests)

        prompt = await login(fresh)
        assert prompt.status_code == 428
        assert COOKIE not in fresh.cookies
        credentials = {"email": "owner@example.test", "password": PASSWORD}

        async def challenge(code):
            return await fresh.post(
                auth + "/login", headers=HEADERS, json={**credentials, "second_factor": code}
            )

        assert (await challenge(earlier)).status_code == 401
        assert (await challenge(latest)).status_code == 200
        assert (await challenge(latest)).status_code == 401
        assert (await challenge(codes[0])).status_code == 200
        assert (await challenge(codes[0])).status_code == 401
        disabled = await enrolled.post(
            auth + "/mfa/disable", headers=HEADERS, json={**password, "code": codes[1]}
        )
        assert disabled.status_code == 204
        assert (await fresh.get(auth + "/me")).status_code == 401
        assert (await login(fresh)).status_code == 200
        assert (await enrolled.post(auth + "/sessions/end-others", headers=HEADERS, json={})).status_code == 204
        assert (await fresh.get(auth + "/me")).status_code == 401
        assert (await enrolled.get(auth + "/me")).status_code == 200
