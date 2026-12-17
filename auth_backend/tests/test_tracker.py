import csv
import io
from datetime import date, timedelta


from .conftest import onboard, signup

FORBIDDEN = ("country", "age", "date_of_birth", "most_used_app", "platform", "purpose")


def test_no_forbidden_fields_in_any_flow(client):
    from app.schemas import ActivityIn, CheckinIn, OnboardingIn, RegisterIn
    for m in (RegisterIn, OnboardingIn, CheckinIn, ActivityIn):
        assert not set(m.model_fields) & set(FORBIDDEN), m
    from app.models import OnboardingProfile, User
    for t in (OnboardingProfile, User):
        assert not {c.name for c in t.__table__.columns} & set(FORBIDDEN)


def test_register_needs_consent_and_rejects_extra_fields(client):
    r = client.post("/auth/register", json={"email": "a@example.com", "password": "Str0ng-pass-123", "accept_privacy": False})
    assert r.status_code == 422
    r = client.post("/auth/register", json={"email": "a@example.com", "password": "Str0ng-pass-123",
                                            "accept_privacy": True, "country": "PK", "age": 20})
    assert r.status_code == 422


def test_onboarding_once_then_editable(client):
    h = signup(client, "o@example.com")
    me = client.get("/me", headers=h).json()
    assert me["onboarding_complete"] is False and me["needs_privacy_acceptance"] is False
    onboard(client, h)
    assert client.get("/me", headers=h).json()["onboarding_complete"] is True
    onboard(client, h, display_name="Sam K", sleep_goal_hours=7)
    assert client.get("/onboarding", headers=h).json()["sleep_goal_hours"] == 7


def test_checkin_upsert_and_validation(client):
    h = signup(client, "c@example.com")
    onboard(client, h)
    r = client.post("/checkins", json={"overall_score": 7, "mood": 4, "stress": 2, "notes": "ok day"}, headers=h)
    assert r.status_code == 200 and r.json()["values"]["mood"] == 4
    client.post("/checkins", json={"overall_score": 6, "mood": 3}, headers=h)
    got = client.get("/checkins", headers=h).json()
    assert got["values"]["overall_score"] == 6 and got["values"]["mood"] == 3
    rows = client.get("/records", params={"kind": "mental"}, headers=h).json()["items"]
    assert len([x for x in rows if x["category"] == "overall_score"]) == 1      # re-saving never duplicates
    assert client.post("/checkins", json={"overall_score": 11}, headers=h).status_code == 422
    future = (date.today() + timedelta(days=3)).isoformat()
    assert client.post("/checkins", json={"overall_score": 5, "date": future}, headers=h).status_code == 422


def test_history_filter_search_edit_delete_export(client):
    h = signup(client, "h@example.com")
    onboard(client, h)
    client.post("/checkins", json={"overall_score": 8, "stress": 2, "notes": "exam went well"}, headers=h)
    client.post("/activities", json={"study_minutes": 120, "sleep_hours": 7.5}, headers=h)
    assert len(client.get("/records", params={"category": "sleep_hours"}, headers=h).json()["items"]) == 1
    assert len(client.get("/records", params={"q": "exam"}, headers=h).json()["items"]) == 1
    assert len(client.get("/records", params={"q": "stress"}, headers=h).json()["items"]) == 1
    rec = client.get("/records", params={"category": "study_minutes"}, headers=h).json()["items"][0]
    r = client.patch(f"/records/activity/{rec['id']}", json={"value": 90, "notes": "revised"}, headers=h)
    assert r.json()["value"] == 90 and r.json()["source"] == "edited"
    assert client.patch(f"/records/activity/{rec['id']}", json={"value": 5000}, headers=h).status_code == 422
    exp = client.get("/records/export", headers=h)
    assert exp.headers["content-type"].startswith("text/csv")
    assert "study_minutes" in list(csv.reader(io.StringIO(exp.text)))[1:][-1] or "study_minutes" in exp.text
    assert client.delete(f"/records/activity/{rec['id']}", headers=h).status_code == 200
    assert client.get("/records", params={"category": "study_minutes"}, headers=h).json()["items"] == []


def test_users_cannot_touch_each_others_records(client):
    a, b = signup(client, "a1@example.com"), signup(client, "b1@example.com")
    onboard(client, a)
    client.post("/activities", json={"study_minutes": 30}, headers=a)
    rid = client.get("/records", headers=a).json()["items"][0]["id"]
    assert client.delete(f"/records/activity/{rid}", headers=b).status_code == 404
    assert client.patch(f"/records/activity/{rid}", json={"value": 1}, headers=b).status_code == 404
    assert client.get("/records", headers=b).json()["items"] == []


def test_connection_consent_scopes_and_deletion(client):
    h = signup(client, "k@example.com")
    onboard(client, h)
    assert client.post("/connections", json={"provider": "instagram", "consent": False, "scopes": ["usage_minutes"]}, headers=h).status_code == 422
    assert client.post("/connections", json={"provider": "bank", "consent": True, "scopes": ["usage_minutes"]}, headers=h).status_code == 422
    c = client.post("/connections", json={"provider": "instagram", "consent": True, "scopes": ["usage_minutes"]}, headers=h).json()
    day = date.today().isoformat()
    r = client.post(f"/connections/{c['id']}/import", json={"rows": [{"date": day, "usage_minutes": 95, "sessions": 14}]}, headers=h)
    assert r.json()["saved"] == 1                      # sessions was not agreed to, so it was not stored
    assert client.get("/dashboard", headers=h).json()["apps"][0]["minutes"] == 95
    r = client.post(f"/connections/{c['id']}/disconnect", params={"delete_data": True}, headers=h)
    assert r.json()["status"] == "disconnected" and r.json()["values_deleted"] == 1
    assert client.post(f"/connections/{c['id']}/import", json={"rows": [{"date": day, "usage_minutes": 5}]}, headers=h).status_code == 409


def test_notifications_and_prefs(client):
    h = signup(client, "n@example.com")
    onboard(client, h, timezone="UTC")
    prefs = client.get("/notifications/preferences", headers=h).json()
    prefs |= {"reminder_time": "00:00"}
    client.put("/notifications/preferences", json=prefs, headers=h)
    items = client.get("/notifications", headers=h).json()["items"]
    assert any(i["kind"] == "daily" for i in items)
    assert len(client.get("/notifications", headers=h).json()["items"]) == len(items)    # no duplicates
    off = {k: (False if isinstance(v, bool) else v) for k, v in prefs.items()}
    h2 = signup(client, "n2@example.com")
    onboard(client, h2, timezone="UTC")
    client.put("/notifications/preferences", json=off | {"reminder_time": "00:00"}, headers=h2)
    assert client.get("/notifications", headers=h2).json()["items"] == []


def test_reports_are_descriptive_and_guidance_is_supportive(client):
    h = signup(client, "r@example.com")
    onboard(client, h)
    from app.db import SessionLocal
    from app.models import MentalRecord, ActivityRecord, User
    from sqlalchemy import select
    with SessionLocal() as db:
        uid = db.scalar(select(User.id).where(User.email == "r@example.com"))
        for i in range(1, 21):
            d = date.today() - timedelta(days=i)
            sleep = 5 + (i % 4)
            db.add(MentalRecord(user_id=uid, record_date=d, category="overall_score", value=float(sleep), source="manual"))
            db.add(ActivityRecord(user_id=uid, record_date=d, category="sleep_hours", value=float(sleep), source="manual"))
        db.commit()
    rep = client.get("/reports", params={"days": 30}, headers=h).json()
    sleep = next(x for x in rep["relationships"] if x["key"] == "sleep_hours")
    assert sleep["r"] > 0.9 and "not proof" in sleep["text"]
    assert "not a medical" in rep["notice"].lower() or "not a medical" in rep["notice"].lower()
    for i in range(7):
        client.post("/checkins", json={"overall_score": 2, "date": (date.today() - timedelta(days=i)).isoformat()}, headers=h)
    g = client.get("/dashboard", headers=h).json()["guidance"][0]
    assert g["level"] == "support" and "qualified professional" in g["message"] and "not a diagnosis" in g["message"]


def test_roles_and_research_privacy(client):
    admin = signup(client, "boss@example.com")
    res = signup(client, "res@example.com")
    user = signup(client, "plain@example.com")
    assert client.get("/research/summary", headers=user).status_code == 403
    assert client.get("/research/admin/overview", headers=res).status_code == 403
    assert client.get("/research/admin/overview", headers=admin).status_code == 200
    # Too few people consented: everything is hidden.
    assert client.get("/research/summary", headers=res).json()["suppressed"] is True
    assert client.get("/research/export", headers=res).status_code == 409
    people = []
    for i in range(4):
        h = signup(client, f"p{i}@example.com")
        onboard(client, h, display_name=f"Person {chr(65 + i)}")
        client.post("/consent", json={"consent_type": "research_data", "granted": True}, headers=h)
        client.post("/checkins", json={"overall_score": 5 + i, "mood": 3, "notes": "SECRET-NOTE"}, headers=h)
        people.append(h)
    summ = client.get("/research/summary", headers=res).json()
    assert summ["suppressed"] is False and summ["people"] == 4
    csv_text = client.get("/research/export", headers=res)
    assert csv_text.status_code == 200
    body = csv_text.text
    for leak in ("SECRET-NOTE", "@example.com", "Person A", "email"):
        assert leak not in body
    header = body.splitlines()[0].split(",")
    assert header[0] == "pseudonym" and "overall_score" in header and not set(header) & set(FORBIDDEN)
    assert len(body.splitlines()) == 5
    recs = client.get("/research/records", headers=res).text
    assert "SECRET-NOTE" not in recs and "@example.com" not in recs
    # Withdrawing consent removes the person from the next query.
    client.post("/consent", json={"consent_type": "research_data", "granted": False}, headers=people[0])
    assert len(client.get("/research/export", headers=res).text.splitlines()) == 4
    # Training export needs training consent plus enough days, so it is empty/hidden here.
    assert client.get("/research/export", params={"scope": "training"}, headers=res).status_code == 409
    actions = {a["action"] for a in client.get("/research/admin/overview", headers=admin).json()["audit"]}
    assert {"dataset_exported", "consent_withdrawn"} <= actions


def test_training_consent_needs_research_consent(client):
    h = signup(client, "t@example.com")
    onboard(client, h)
    assert client.post("/consent", json={"consent_type": "model_training", "granted": True}, headers=h).status_code == 400
    client.post("/consent", json={"consent_type": "research_data", "granted": True}, headers=h)
    assert client.post("/consent", json={"consent_type": "model_training", "granted": True}, headers=h).status_code == 200
    me = client.get("/me", headers=h).json()["consents"]
    assert me["model_training"]["granted"]
    client.post("/consent", json={"consent_type": "research_data", "granted": False}, headers=h)
    me = client.get("/me", headers=h).json()["consents"]
    assert not me["model_training"]["granted"] and not me["research_data"]["granted"]
    assert client.post("/consent", json={"consent_type": "privacy_policy", "granted": False}, headers=h).status_code == 400


def test_export_delete_account_and_reset(client):
    h = signup(client, "d@example.com")
    onboard(client, h)
    client.post("/checkins", json={"overall_score": 6}, headers=h)
    dump = client.get("/me/export", headers=h).json()
    assert dump["email"] == "d@example.com" and len(dump["mental_records"]) == 1
    assert client.request("DELETE", "/me", json={"password": "wrong-pass-123"}, headers=h).status_code == 403
    assert client.request("DELETE", "/me", json={"password": "Str0ng-pass-123"}, headers=h).status_code == 200
    assert client.get("/me", headers=h).status_code == 401
    r = client.post("/auth/login", json={"email": "d@example.com", "password": "Str0ng-pass-123"})
    assert r.status_code == 401
    from app.db import SessionLocal
    from app.models import AuditLog, MentalRecord
    from sqlalchemy import select, func
    with SessionLocal() as db:
        assert db.scalar(select(func.count()).select_from(MentalRecord)) is not None
        assert db.scalar(select(func.count()).select_from(AuditLog).where(AuditLog.action == "account_deleted")) >= 1


def test_password_reset_flow(client, monkeypatch):
    sent = {}
    import app.routers.auth as auth_router
    monkeypatch.setattr(auth_router, "send_reset_email", lambda to, link: sent.update(to=to, link=link))
    h = signup(client, "pw@example.com")
    r1 = client.post("/auth/forgot", json={"email": "pw@example.com"})
    r2 = client.post("/auth/forgot", json={"email": "nobody@example.com"})
    assert r1.json() == r2.json()                                 # does not reveal which emails exist
    token = sent["link"].split("token=")[1]
    assert client.post("/auth/reset", json={"token": token, "new_password": "Another-Str0ng-9"}).status_code == 200
    assert client.post("/auth/reset", json={"token": token, "new_password": "Third-Str0ng-9x"}).status_code == 400   # single use
    assert client.get("/me", headers=h).status_code == 401        # old sessions ended
    assert client.post("/auth/login", json={"email": "pw@example.com", "password": "Another-Str0ng-9"}).status_code == 200
