import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session

import utils.cache as cache
from auth.rate_limit import limiter
from crud.user import add_user
from main import app
from schema.database import get_session
from schema.models import User, UserRole

PASSWORD = "made-up-for-tests"


@pytest.fixture
def client(session: Session):
    for name, role in (("boss", "admin"), ("ana", "user")):
        add_user(session, User(username=name, firstname=name, lastname="Test", role=UserRole(role),
                               email=f"{name}@example.test", password=PASSWORD))
    cache._store.clear()
    limiter.enabled = False
    app.dependency_overrides[get_session] = lambda: session
    yield TestClient(app)
    app.dependency_overrides.clear()
    limiter.enabled = True
    cache._store.clear()


def sign_in(client, name):
    body = client.post("/api/auth/login", data={"username": name, "password": PASSWORD}).json()
    return body, {"Authorization": f"Bearer {body['access_token']}"}


def test_on_until_an_admin_switches_it_off(client):
    ana, ana_auth = sign_in(client, "ana")
    assert ana["show_your_day"] is True
    _, boss_auth = sign_in(client, "boss")

    saved = client.put(f"/api/users/{ana['user_id']}", json={"show_your_day": False}, headers=boss_auth)
    assert saved.status_code == 200 and saved.json()["show_your_day"] is False
    assert sign_in(client, "ana")[0]["show_your_day"] is False
    assert client.get("/api/users/me", headers=ana_auth).json()["show_your_day"] is False
    assert sign_in(client, "boss")[0]["show_your_day"] is True

    # Changing something else leaves it alone, and it can go back on
    client.put(f"/api/users/{ana['user_id']}", json={"firstname": "Ann"}, headers=boss_auth)
    assert sign_in(client, "ana")[0]["show_your_day"] is False
    client.put(f"/api/users/{ana['user_id']}", json={"show_your_day": True}, headers=boss_auth)
    assert sign_in(client, "ana")[0]["show_your_day"] is True


def test_only_admins_can_change_it(client):
    ana, auth = sign_in(client, "ana")
    assert client.put(f"/api/users/{ana['user_id']}", json={"show_your_day": False}, headers=auth).status_code == 403
