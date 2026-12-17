import os
import tempfile

_dir = tempfile.mkdtemp()
os.environ["DATABASE_URL"] = f"sqlite:///{_dir}/test.db"
os.environ["SECRET_KEY"] = "test-secret-key-test-secret-key-0123456789"
os.environ["MIN_GROUP_SIZE"] = "3"
os.environ["ADMIN_EMAILS"] = "boss@example.com"
os.environ["RESEARCHER_EMAILS"] = "res@example.com"
os.environ["CORS_ORIGINS"] = "http://localhost:5500"

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.security import login_limiter


@pytest.fixture()
def client():
    with TestClient(app) as c:
        login_limiter.__dict__.get("_hits", {}).clear() if hasattr(login_limiter, "_hits") else None
        yield c


def signup(client, email, password="Str0ng-pass-123"):
    r = client.post("/auth/register", json={"email": email, "password": password, "accept_privacy": True})
    assert r.status_code == 201, r.text
    return {"Authorization": "Bearer " + r.json()["access_token"]}


def onboard(client, h, **kw):
    body = {"display_name": "Sam Lee", "occupation": "student", "academic_level": "Undergraduate",
            "sleep_goal_hours": 8, "timezone": "Asia/Karachi"} | kw
    r = client.put("/onboarding", json=body, headers=h)
    assert r.status_code == 200, r.text
