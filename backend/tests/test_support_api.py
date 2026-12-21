import unittest
from datetime import date, datetime, timedelta, timezone

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, func, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from backend.app.db import Base, get_db
from backend.app.dependencies import get_current_user
from backend.app.models import (
    DailyCheckin,
    Profile,
    Submission,
    SupportPlan,
    User,
)
from backend.app.routes.support import router


FEATURES = {
    "age": 20,
    "gender": "Female",
    "country": "USA",
    "academic_level": "Undergraduate",
    "most_used_platform": "Instagram",
    "purpose_of_use": "Entertainment",
    "avg_daily_usage_hours": 5.0,
    "daily_unlocks": 170,
    "study_hours": 4.0,
    "physical_activity_hours": 0.2,
    "sleep_hours_per_night": 6.0,
    "stress_level": "High",
}


class SupportApiTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        Base.metadata.create_all(self.engine)
        self.Session = sessionmaker(bind=self.engine, expire_on_commit=False)
        self.db = self.Session()
        self.user = self._add_user("owner")
        self.other_user = self._add_user("other")
        self._add_prediction(self.user, 5.2)
        self._add_prediction(self.other_user, 7.1)
        self.db.commit()

        self.app = FastAPI()
        self.app.include_router(router)
        self.app.dependency_overrides[get_db] = self._get_db
        self.app.dependency_overrides[get_current_user] = lambda: self.user
        self.client = TestClient(self.app)

    def tearDown(self):
        self.client.close()
        self.db.close()
        Base.metadata.drop_all(self.engine)
        self.engine.dispose()

    def _get_db(self):
        session = self.Session()
        try:
            yield session
        finally:
            session.close()

    def _add_user(self, suffix: str) -> User:
        user = User(
            id=f"{suffix}-user",
            email=f"{suffix}@example.test",
            password_hash="unused-test-hash",
            full_name=suffix,
        )
        self.db.add(user)
        self.db.flush()
        self.db.add(Profile(user_id=user.id, full_name=suffix))
        self.db.flush()
        return user

    def _add_prediction(self, user: User, score: float) -> Submission:
        row = Submission(
            user_id=user.id,
            features=FEATURES,
            prediction=score,
            model_version="rf-e8b046afe2",
            created_at=datetime.now(timezone.utc),
        )
        self.db.add(row)
        self.db.flush()
        return row

    def test_generate_is_idempotent_and_returns_existing_plan(self):
        first = self.client.post("/support/generate-plan")
        second = self.client.post("/support/generate-plan")
        fetched = self.client.get("/support/plan")

        self.assertEqual(first.status_code, 200, first.text)
        self.assertEqual(second.status_code, 200, second.text)
        self.assertEqual(fetched.status_code, 200, fetched.text)
        self.assertIsNone(first.json().get("target_score"))
        self.assertEqual(first.json()["id"], second.json()["id"])
        self.assertEqual(second.json()["id"], fetched.json()["id"])
        self.assertEqual(first.json()["current_score"], 5.2)
        self.assertTrue(first.json()["recommendations"])
        count = self.db.scalar(
            select(func.count()).select_from(SupportPlan).where(SupportPlan.user_id == self.user.id)
        )
        self.assertEqual(count, 1)

    def test_completion_updates_only_the_authenticated_users_active_plan(self):
        generated = self.client.post("/support/generate-plan").json()
        activity = generated["recommendations"][0]

        updated = self.client.patch(
            f"/support/activities/{activity['id']}",
            json={"status": "completed"},
        )
        self.assertEqual(updated.status_code, 200, updated.text)
        saved = next(item for item in updated.json()["recommendations"] if item["id"] == activity["id"])
        self.assertEqual(saved["status"], "completed")
        self.assertIsNotNone(saved["completed_at"])

        self.app.dependency_overrides[get_current_user] = lambda: self.other_user
        denied = self.client.patch(
            f"/support/activities/{activity['id']}",
            json={"status": "completed"},
        )
        self.assertEqual(denied.status_code, 404)
        self.assertIsNone(self.client.get("/support/plan").json())

    def test_feedback_creates_a_new_plan_version_and_keeps_prior_version(self):
        first = self.client.post("/support/generate-plan").json()
        activity = first["recommendations"][0]

        response = self.client.post(
            "/support/feedback",
            json={"activity_id": activity["id"], "rating": 5},
        )

        self.assertEqual(response.status_code, 200, response.text)
        self.assertNotEqual(first["id"], response.json()["id"])
        self.assertEqual(response.json()["recommendations"][0]["feedback_rating"], 5)
        rows = self.db.scalars(
            select(SupportPlan)
            .where(SupportPlan.user_id == self.user.id)
            .order_by(SupportPlan.id)
        ).all()
        self.assertEqual([row.status for row in rows], ["superseded", "active"])

    def test_latest_unscored_checkin_blocks_plan_refresh(self):
        self.db.add(
            DailyCheckin(
                user_id=self.user.id,
                entry_date=date.today(),
                overall_score=5,
                mood=2,
                stress=4,
                anxiety=3,
                energy=2,
                sleep_quality=2,
                pressure=4,
                social=2,
                physical_activity=2,
                updated_at=datetime.now(timezone.utc) + timedelta(minutes=1),
            )
        )
        self.db.commit()

        response = self.client.post("/support/generate-plan")
        self.assertEqual(response.status_code, 409)
        self.assertIn("has not been scored", response.json()["detail"])

    def test_plan_routes_require_authentication(self):
        self.app.dependency_overrides.pop(get_current_user)
        response = self.client.get("/support/plan")
        self.assertEqual(response.status_code, 401)


if __name__ == "__main__":
    unittest.main()
