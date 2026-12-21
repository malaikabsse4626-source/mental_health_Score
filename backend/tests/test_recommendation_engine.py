import json
import unittest
from datetime import date

from backend.app.recommendations import generate_action_plan


BASE_PROFILE = {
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


def plan(profile=None, **kwargs):
    return generate_action_plan(profile or BASE_PROFILE, 5.2, 6.5, **kwargs)


class RecommendationEngineTests(unittest.TestCase):
    def test_behavioral_profiles_with_same_score_receive_different_rankings(self):
        sleep_profile = {
            **BASE_PROFILE,
            "sleep_hours_per_night": 4.0,
            "physical_activity_hours": 0.5,
            "avg_daily_usage_hours": 2.0,
            "daily_unlocks": 50,
            "stress_level": "Low",
        }
        digital_profile = {
            **BASE_PROFILE,
            "sleep_hours_per_night": 8.0,
            "physical_activity_hours": 0.5,
            "stress_level": "Low",
        }
        references = {
            "avg_daily_usage_hours": {"q75": 3.0, "q95": 6.0},
            "daily_unlocks": {"q75": 100, "q95": 200},
        }

        sleep_plan = plan(sleep_profile, reference_profiles=references)
        digital_plan = plan(digital_profile, reference_profiles=references)

        self.assertEqual(sleep_plan["recommendations"][0]["action_id"], "sleep_wind_down")
        self.assertEqual(digital_plan["recommendations"][0]["action_id"], "notification_window")
        self.assertEqual(sleep_plan["current_score"], digital_plan["current_score"])

    def test_target_gap_broadens_plan_and_modestly_adjusts_shorter_options(self):
        at_target = generate_action_plan(BASE_PROFILE, 6.0, 6.0)
        larger_gap = generate_action_plan(BASE_PROFILE, 3.0, 8.0)

        self.assertEqual(
            at_target["recommendations"][0]["action_id"],
            larger_gap["recommendations"][0]["action_id"],
        )
        self.assertLess(len(at_target["recommendations"]), len(larger_gap["recommendations"]))
        self.assertGreater(
            larger_gap["recommendations"][0]["relevance_score"],
            at_target["recommendations"][0]["relevance_score"],
        )
        self.assertIn("not a forecast", larger_gap["target_gap_note"])

    def test_application_can_generate_plan_without_a_separate_target(self):
        result = generate_action_plan(BASE_PROFILE, 5.2)

        self.assertIsNone(result["target_score"])
        self.assertIsNone(result["target_gap"])
        self.assertIsNone(result["target_gap_note"])
        self.assertEqual(len(result["recommendations"]), 4)
        self.assertTrue(result["daily_plan"])

    def test_demographics_do_not_change_action_ranking(self):
        first = plan()
        second_profile = {
            **BASE_PROFILE,
            "age": 22,
            "gender": "Male",
            "country": "Canada",
        }
        second = plan(second_profile)

        self.assertEqual(
            [item["action_id"] for item in first["recommendations"]],
            [item["action_id"] for item in second["recommendations"]],
        )
        self.assertIn("do not change ranking", second["context"]["demographic_note"])

    def test_recent_completion_and_feedback_adapt_without_claiming_effect(self):
        initial = plan()
        first_id = initial["recommendations"][0]["action_id"]
        adapted = plan(
            interaction_history=[
                {"action_id": first_id, "status": "completed", "date": date.today().isoformat()}
            ],
            feedback={first_id: 1},
        )
        repeated = plan(
            interaction_history=[
                {"action_id": first_id, "status": "completed", "date": date.today().isoformat()}
            ],
            feedback={first_id: 1},
            previous_plan=adapted,
        )

        adapted_ids = [item["action_id"] for item in adapted["recommendations"]]
        self.assertNotEqual(adapted_ids[0], first_id)
        self.assertEqual(repeated, adapted)
        self.assertIn("does not imply", adapted["safety"]["disclaimer"])

    def test_checkin_history_informs_contextual_recommendations(self):
        today = date.today()
        checkins = []
        for days_ago in range(1, 8):
            checkins.append({
                "entry_date": (today.fromordinal(today.toordinal() - days_ago)).isoformat(),
                "overall_score": 4,
                "social": 2,
            })
        for days_ago in range(8, 15):
            checkins.append({
                "entry_date": (today.fromordinal(today.toordinal() - days_ago)).isoformat(),
                "overall_score": 8,
                "social": 4,
            })

        result = plan(checkins=checkins)
        selected = {item["action_id"] for item in result["recommendations"]}
        self.assertIn("social_connection", selected)
        self.assertIn("checkin_reflection", selected)

    def test_low_checkin_ratings_and_recent_activity_affect_recommendations(self):
        today = date.today()
        checkins = [
            {
                "entry_date": today.fromordinal(today.toordinal() - offset).isoformat(),
                "overall_score": 7,
                "stress": 5,
                "sleep_quality": 1,
                "social": 3,
                "physical_activity": 1,
            }
            for offset in range(1, 5)
        ]
        profile = {
            **BASE_PROFILE,
            "sleep_hours_per_night": 8,
            "physical_activity_hours": 1,
            "stress_level": "Low",
        }

        result = generate_action_plan(
            profile,
            6.5,
            checkins=checkins,
            activity_summary={
                "exercise_minutes_last_7_days": 20,
                "screen_time_minutes_last_7_days": 2100,
                "study_minutes_last_7_days": 1500,
            },
            reference_profiles={
                "avg_daily_usage_hours": {"q75": 3, "q95": 5},
                "study_hours": {"q75": 3, "q95": 6},
            },
        )
        selected = {item["action_id"] for item in result["recommendations"]}
        self.assertIn("sleep_wind_down", selected)
        self.assertIn("movement_break", selected)
        self.assertIn("stress_pause", selected)

    def test_validation_rejects_invalid_and_incomplete_inputs(self):
        with self.assertRaisesRegex(ValueError, "Missing profile fields"):
            generate_action_plan({}, 5, 7)
        with self.assertRaisesRegex(ValueError, "cannot exceed 24"):
            generate_action_plan(
                {**BASE_PROFILE, "study_hours": 20, "sleep_hours_per_night": 8},
                5,
                7,
            )
        with self.assertRaisesRegex(ValueError, "between 0 and 10"):
            generate_action_plan(BASE_PROFILE, -1, 7)
        with self.assertRaisesRegex(ValueError, "at least current_score"):
            generate_action_plan(BASE_PROFILE, 7, 6)
        with self.assertRaisesRegex(ValueError, "Unknown recommendation action id"):
            generate_action_plan(
                BASE_PROFILE,
                5,
                7,
                interaction_history=[{"action_id": "made_up", "status": "completed"}],
            )

    def test_no_behavior_signal_does_not_get_a_static_fallback_plan(self):
        steady_profile = {
            **BASE_PROFILE,
            "stress_level": "Low",
            "sleep_hours_per_night": 8,
            "physical_activity_hours": 1,
        }
        result = generate_action_plan(steady_profile, 7, 7)

        self.assertEqual(result["recommendations"], [])
        self.assertIsNotNone(result["next_step"])

    def test_plan_is_json_compatible_and_uses_platform_and_purpose_context(self):
        result = plan(
            preferred_tags=["digital_balance"],
            feedback={"purposeful_platform_use": 5},
            max_recommendations=5,
        )
        json.dumps(result)
        purposeful = next(
            item for item in result["recommendations"]
            if item["action_id"] == "purposeful_platform_use"
        )
        self.assertIn("entertainment", purposeful["suggestion"].lower())
        self.assertEqual(result["score_model_version"], "rf-e8b046afe2")
        self.assertTrue(result["daily_plan"])
        self.assertTrue(result["weekly_plan"])


if __name__ == "__main__":
    unittest.main()
