import os
import tempfile

# Configure BEFORE importing the app.
_tmp = tempfile.mkdtemp()
os.environ["DATABASE_URL"] = os.getenv("TEST_DATABASE_URL", f"sqlite:///{_tmp}/test.db")
os.environ["SECRET_KEY"] = "test-secret-key-test-secret-key-test"
os.environ["MODEL_PATH"] = os.getenv("TEST_MODEL_PATH", "Mental_Health_Model.pkl")
os.environ["LOGIN_MAX_FAILURES"] = "5"

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.db import SessionLocal
from app.models import Submission, User
from sqlalchemy import select

PW = "Sup3r-secret-pass"


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


def register(client, email="ana@example.com", **over):
    body = {"email": email, "password": PW, "full_name": "Ana Silva", "age": 21}
    body.update(over)
    return client.post("/auth/register", json=body)


def auth(token):
    return {"Authorization": f"Bearer {token}"}


PREDICT = {
    "age": 21, "gender": "Male", "country": "usa", "academic_level": "Undergraduate",
    "most_used_platform": "Instagram", "purpose_of_use": "Entertainment",
    "avg_daily_usage_hours": 5.0, "daily_unlocks": 170, "study_hours": 3.0,
    "physical_activity_hours": 1.5, "sleep_hours_per_night": 6.5, "stress_level": "High",
}


def test_health(client):
    r = client.get("/health").json()
    assert r["status"] == "ok" and r["model_loaded"] is True


def test_register_ok_and_duplicate(client):
    r = register(client)
    assert r.status_code == 201, r.text
    body = r.json()
    assert body["user"]["email"] == "ana@example.com"
    assert body["user"]["profile"]["full_name"] == "Ana Silva"
    assert "password" not in str(body).lower().replace("password_hash", "")
    assert register(client).status_code == 409
    assert register(client, email="ANA@Example.com").status_code == 409  # case-insensitive


@pytest.mark.parametrize("over,field", [
    ({"email": "not-an-email"}, "email"),
    ({"password": "short1"}, "password"),
    ({"password": "onlyletterspassword"}, None),
    ({"password": "1234567890"}, None),
    ({"password": "ana.silva-ana123"}, None),     # contains the email name
    ({"full_name": "A"}, "full_name"),
    ({"full_name": "Ana 123"}, "full_name"),
    ({"age": 17}, "age"),
    ({"age": "abc"}, "age"),
    ({"gender": "Robot"}, "gender"),
])
def test_register_validation(client, over, field):
    over = dict(over)
    over.setdefault("email", "ana.silva@example.com" if over.get("password") == "ana.silva-ana123" else "v@example.com")
    r = register(client, **over)
    assert r.status_code == 422, (over, r.text)
    if field:
        assert any(e["loc"][-1] == field for e in r.json()["detail"])


def test_login_flow_and_uniform_errors(client):
    ok = client.post("/auth/login", json={"email": "Ana@example.com", "password": PW})
    assert ok.status_code == 200 and ok.json()["access_token"]
    wrong = client.post("/auth/login", json={"email": "ana@example.com", "password": "nope-nope-1"})
    unknown = client.post("/auth/login", json={"email": "ghost@example.com", "password": "nope-nope-1"})
    assert wrong.status_code == unknown.status_code == 401
    assert wrong.json() == unknown.json()


def test_login_rate_limit(client):
    register(client, email="lock@example.com")
    for _ in range(5):
        assert client.post("/auth/login", json={"email": "lock@example.com", "password": "bad-bad-bad1"}).status_code == 401
    r = client.post("/auth/login", json={"email": "lock@example.com", "password": PW})
    assert r.status_code == 429 and "Retry-After" in r.headers


def test_me_requires_valid_token(client):
    assert client.get("/me").status_code == 401
    assert client.get("/me", headers=auth("garbage")).status_code == 401
    import jwt, time
    expired = jwt.encode({"sub": "1", "exp": int(time.time()) - 10}, os.environ["SECRET_KEY"], algorithm="HS256")
    assert client.get("/me", headers=auth(expired)).status_code == 401
    none_alg = jwt.encode({"sub": "1", "exp": int(time.time()) + 999}, key="", algorithm="none")
    assert client.get("/me", headers=auth(none_alg)).status_code == 401


def test_profile_update(client):
    token = client.post("/auth/login", json={"email": "ana@example.com", "password": PW}).json()["access_token"]
    me = client.get("/me", headers=auth(token)).json()
    assert me["profile"]["age"] == 21
    r = client.put("/me", headers=auth(token), json={
        "full_name": "  Ana   Maria  Silva ", "age": 22, "gender": "Female", "country": "India", "academic_level": ""})
    assert r.status_code == 200, r.text
    p = r.json()["profile"]
    assert p == {"full_name": "Ana Maria Silva", "age": 22, "gender": "Female", "country": "India", "academic_level": None}
    bad = client.put("/me", headers=auth(token), json={"full_name": "Ana", "age": 22, "gender": "X"})
    assert bad.status_code == 422


def test_predict_requires_auth_and_validates(client):
    assert client.post("/predict", json=PREDICT).status_code == 401
    token = client.post("/auth/login", json={"email": "ana@example.com", "password": PW}).json()["access_token"]
    h = auth(token)
    assert client.post("/predict", headers=h, json={**PREDICT, "age": 30}).status_code == 422
    assert client.post("/predict", headers=h, json={**PREDICT, "age": 10}).status_code == 422
    over = {**PREDICT, "study_hours": 12, "sleep_hours_per_night": 10, "physical_activity_hours": 4}
    assert client.post("/predict", headers=h, json=over).status_code == 422
    assert client.post("/predict", headers=h, json={**PREDICT, "stress_level": "Extreme"}).status_code == 422


def test_predict_saves_and_history_is_private(client):
    ta = client.post("/auth/login", json={"email": "ana@example.com", "password": PW}).json()["access_token"]
    r = client.post("/predict", headers=auth(ta), json=PREDICT)
    assert r.status_code == 200, r.text
    score = r.json()["predicted_mental_health_score"]
    assert 3.0 <= score <= 10.0
    # stress level should matter: Very High stress must not score above Low stress, all else equal
    low = client.post("/predict", headers=auth(ta), json={**PREDICT, "stress_level": "Low"}).json()["predicted_mental_health_score"]
    vh = client.post("/predict", headers=auth(ta), json={**PREDICT, "stress_level": "Very High"}).json()["predicted_mental_health_score"]
    assert low > vh
    hist = client.get("/history", headers=auth(ta)).json()
    assert len(hist) == 3 and hist[0]["features"]["country"] == "usa"

    tb = register(client, email="bob@example.com", full_name="Bob Lee").json()["access_token"]
    assert client.get("/history", headers=auth(tb)).json() == []


def test_country_grouping_is_case_insensitive():
    from app.features import group_country
    assert group_country("usa") == "USA" and group_country(" India ") == "India"
    assert group_country("Spain") == "Other"


def test_delete_account_cascades(client):
    t = register(client, email="del@example.com", full_name="Del Ete").json()["access_token"]
    client.post("/predict", headers=auth(t), json=PREDICT)
    assert client.request("DELETE", "/me", headers=auth(t), json={"password": "wrong-wrong-1"}).status_code == 403
    assert client.request("DELETE", "/me", headers=auth(t), json={"password": PW}).status_code == 204
    assert client.get("/me", headers=auth(t)).status_code == 401
    with SessionLocal() as db:
        assert db.scalar(select(User).where(User.email == "del@example.com")) is None
        assert db.scalars(select(Submission).where(Submission.user_id.not_in(select(User.id)))).all() == []
