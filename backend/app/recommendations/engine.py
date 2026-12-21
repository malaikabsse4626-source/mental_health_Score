"""Transparent content-based wellness recommendations; no intervention outcomes are fabricated."""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from copy import deepcopy
from datetime import date, datetime, timedelta, timezone
import hashlib
import json
import math
from typing import Any

RECOMMENDATION_VERSION = "content-ranker-v1.0"
SCORE_MODEL_VERSION = "rf-e8b046afe2"

_ENUMS = {
    "gender": {"Male", "Female"},
    "academic_level": {"High School", "Undergraduate", "Graduate"},
    "most_used_platform": {
        "Facebook", "LinkedIn", "Instagram", "Snapchat", "Twitter", "YouTube",
        "TikTok", "LINE", "KakaoTalk", "VKontakte", "WhatsApp", "WeChat",
    },
    "purpose_of_use": {"Networking", "Education", "Entertainment", "News"},
    "stress_level": {"Low", "Medium", "High", "Very High"},
}

_DRIVER_LABELS = {
    "sleep_gap": "reported sleep compared with the user's sleep goal",
    "movement_gap": "reported activity compared with the user's activity goal",
    "stress": "the user's reported stress level",
    "usage_excess": "usage compared with the user's goal or supplied cohort reference",
    "unlock_excess": "unlocks compared with the user's goal or supplied cohort reference",
    "study_excess": "study hours compared with the user's goal or supplied cohort reference",
    "social_low": "recent self-reported social connection",
    "checkin_change": "the direction of recent self-reported check-ins",
}

# The catalog contains low-risk, optional habits. Weights define transparent matching,
# not estimated effectiveness or clinical recommendations.
_ACTIONS = (
    {
        "id": "sleep_wind_down",
        "title": "Set a gentle wind-down cue",
        "tag": "sleep",
        "drivers": {"sleep_gap": 0.9, "stress": 0.2},
        "cadence": "daily",
        "duration_minutes": 10,
        "steps": [
            "Choose a realistic time to start winding down.",
            "Try one quiet, screen-free activity before bed.",
            "Adjust the routine if it does not fit your schedule.",
        ],
    },
    {
        "id": "movement_break",
        "title": "Add a short movement break",
        "tag": "movement",
        "drivers": {"movement_gap": 1.0, "stress": 0.1},
        "cadence": "3 times this week",
        "duration_minutes": 10,
        "steps": [
            "Choose an accessible activity you enjoy, such as a walk or stretch.",
            "Start with ten minutes or less if that feels more manageable.",
            "Skip or adapt it whenever movement is not appropriate for you.",
        ],
    },
    {
        "id": "stress_pause",
        "title": "Make room for a brief reset",
        "tag": "stress",
        "drivers": {"stress": 0.9, "checkin_change": 0.15},
        "cadence": "daily, when useful",
        "duration_minutes": 5,
        "steps": [
            "Pause between tasks for a few minutes.",
            "Try a comfortable breathing, stretching, or grounding exercise.",
            "Stop if an exercise feels uncomfortable and choose another reset.",
        ],
    },
    {
        "id": "notification_window",
        "title": "Try one notification window",
        "tag": "digital_balance",
        "drivers": {"usage_excess": 0.8, "unlock_excess": 0.65},
        "cadence": "once this week",
        "duration_minutes": 5,
        "steps": [
            "Pick one optional notification or app to quiet during a chosen task.",
            "Keep alerts you rely on for study, work, safety, or connection.",
            "Review whether the change suited you before keeping it.",
        ],
    },
    {
        "id": "phone_check_window",
        "title": "Choose a planned phone-check moment",
        "tag": "digital_balance",
        "drivers": {"unlock_excess": 0.85, "usage_excess": 0.35},
        "cadence": "once this week",
        "duration_minutes": 5,
        "steps": [
            "Choose one routine moment to check non-urgent updates.",
            "Keep your phone available for essential communication.",
            "Change or drop the experiment if it creates friction.",
        ],
    },
    {
        "id": "study_rest_rhythm",
        "title": "Plan a study-and-rest rhythm",
        "tag": "study_balance",
        "drivers": {"study_excess": 0.85, "sleep_gap": 0.25, "stress": 0.15},
        "cadence": "for one study session",
        "duration_minutes": 10,
        "steps": [
            "Choose one priority for your next study session.",
            "Add a short break at a point that works for you.",
            "Keep your course deadlines and personal needs in view.",
        ],
    },
    {
        "id": "purposeful_platform_use",
        "title": "Make one online session intentional",
        "tag": "digital_balance",
        "drivers": {"usage_excess": 0.85, "unlock_excess": 0.25},
        "cadence": "once this week",
        "duration_minutes": 3,
        "steps": [
            "Before opening an app, name what you want to do there.",
            "Use the platform for that purpose, then decide whether to continue.",
            "Keep useful education, news, or social connection in your routine.",
        ],
    },
    {
        "id": "social_connection",
        "title": "Make one low-pressure connection",
        "tag": "connection",
        "drivers": {"social_low": 0.75, "stress": 0.2},
        "cadence": "once this week",
        "duration_minutes": 10,
        "steps": [
            "Choose a person or community that feels comfortable to you.",
            "Send a short message or plan a brief conversation if you wish.",
            "It is also okay to choose quiet time instead.",
        ],
    },
    {
        "id": "checkin_reflection",
        "title": "Notice one pattern in your check-ins",
        "tag": "reflection",
        "drivers": {"checkin_change": 0.65},
        "cadence": "once this week",
        "duration_minutes": 5,
        "steps": [
            "Look at a recent check-in and note one thing that stood out.",
            "Consider what support or routine would feel useful next.",
            "Treat patterns as observations, not proof that one activity caused a change.",
        ],
    },
)
_ACTION_IDS = {action["id"] for action in _ACTIONS}
_ACTION_TAGS = {action["tag"] for action in _ACTIONS}


def _number(value: Any, name: str, low: float, high: float) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValueError(f"{name} must be a number.")
    result = float(value)
    if not math.isfinite(result) or result < low or result > high:
        raise ValueError(f"{name} must be between {low:g} and {high:g}.")
    return result


def _validate_profile(profile: Mapping[str, Any]) -> dict[str, Any]:
    if not isinstance(profile, Mapping):
        raise ValueError("profile must be an object containing the existing score-model inputs.")
    result = dict(profile)
    required = (
        "age", "gender", "country", "academic_level", "most_used_platform",
        "purpose_of_use", "avg_daily_usage_hours", "daily_unlocks", "study_hours",
        "physical_activity_hours", "sleep_hours_per_night", "stress_level",
    )
    missing = [name for name in required if name not in result or result[name] is None]
    if missing:
        raise ValueError("Missing profile fields: " + ", ".join(missing))

    result["age"] = int(_number(result["age"], "age", 18, 24))
    if result["age"] != profile["age"]:
        raise ValueError("age must be a whole number.")
    for name, values in _ENUMS.items():
        if result[name] not in values:
            raise ValueError(f"{name} must be one of: {', '.join(sorted(values))}.")
    for name in ("country",):
        if not isinstance(result[name], str) or not result[name].strip():
            raise ValueError(f"{name} must be a non-empty string.")
        result[name] = result[name].strip()
    for name in ("avg_daily_usage_hours", "study_hours", "physical_activity_hours",
                 "sleep_hours_per_night"):
        result[name] = _number(result[name], name, 0, 24)
    unlocks = _number(result["daily_unlocks"], "daily_unlocks", 0, 2000)
    if not unlocks.is_integer():
        raise ValueError("daily_unlocks must be a whole number.")
    result["daily_unlocks"] = int(unlocks)
    if (result["study_hours"] + result["physical_activity_hours"]
            + result["sleep_hours_per_night"] > 24):
        raise ValueError("study, physical activity, and sleep hours cannot exceed 24 hours.")
    return result


def _optional_goal(goals: Mapping[str, Any], name: str, low: float, high: float) -> float | None:
    value = goals.get(name)
    return None if value is None else _number(value, name, low, high)


def _validate_reference(reference: Mapping[str, Any] | None) -> dict[str, dict[str, float]]:
    if reference is None:
        return {}
    if not isinstance(reference, Mapping):
        raise ValueError("reference_profiles must be an object keyed by feature name.")
    result: dict[str, dict[str, float]] = {}
    allowed = {"avg_daily_usage_hours", "daily_unlocks", "study_hours"}
    for name, values in reference.items():
        if name not in allowed:
            continue
        if not isinstance(values, Mapping) or "q75" not in values or "q95" not in values:
            raise ValueError(f"reference_profiles[{name}] must include q75 and q95.")
        q75 = _number(values["q75"], f"{name}.q75", 0, 2000 if name == "daily_unlocks" else 24)
        q95 = _number(values["q95"], f"{name}.q95", 0, 2000 if name == "daily_unlocks" else 24)
        if q95 < q75:
            raise ValueError(f"{name}.q95 must be greater than or equal to q75.")
        result[name] = {"q75": q75, "q95": q95}
    return result


def _percentile_signal(value: float, q75: float, q95: float) -> float:
    if value <= q75:
        return 0.0
    span = q95 - q75
    if span <= 0:
        return 1.0
    return min(1.0, (value - q75) / span)


def _history_signals(
    history: Sequence[Mapping[str, Any]] | None,
) -> tuple[float, float, float, float, float]:
    if history is None:
        return 0.0, 0.0, 0.0, 0.0, 0.0
    if isinstance(history, (str, bytes)) or not isinstance(history, Sequence):
        raise ValueError("checkins must be a list of check-in objects.")
    today = date.today()
    recent: list[Mapping[str, Any]] = []
    prior: list[Mapping[str, Any]] = []
    social_ratings: list[float] = []
    sleep_quality_ratings: list[float] = []
    activity_ratings: list[float] = []
    stress_ratings: list[float] = []
    for item in history:
        if not isinstance(item, Mapping):
            raise ValueError("Each check-in must be an object.")
        try:
            day = date.fromisoformat(str(item["entry_date"]))
        except (KeyError, TypeError, ValueError) as exc:
            raise ValueError("Each check-in requires an entry_date in YYYY-MM-DD format.") from exc
        if day > today:
            continue
        if today - timedelta(days=7) < day <= today:
            recent.append(item)
        elif today - timedelta(days=14) < day <= today - timedelta(days=7):
            prior.append(item)
        if "social" in item and item["social"] is not None and today - timedelta(days=7) < day <= today:
            social_ratings.append(_number(item["social"], "checkin social rating", 1, 5))
        if today - timedelta(days=7) < day <= today:
            for key, target in (
                ("sleep_quality", sleep_quality_ratings),
                ("physical_activity", activity_ratings),
                ("stress", stress_ratings),
            ):
                if key in item and item[key] is not None:
                    target.append(_number(item[key], f"checkin {key} rating", 1, 5))

    change_signal = 0.0
    if len(recent) >= 3 and len(prior) >= 3:
        recent_scores = [_number(row.get("overall_score"), "checkin overall_score", 1, 10)
                         for row in recent]
        prior_scores = [_number(row.get("overall_score"), "checkin overall_score", 1, 10)
                        for row in prior]
        change_signal = min(1.0, max(0.0, (sum(prior_scores) / len(prior_scores)
                                            - sum(recent_scores) / len(recent_scores)) / 4))
    social_signal = 0.0
    if social_ratings:
        social_signal = min(1.0, max(0.0, (3.0 - sum(social_ratings) / len(social_ratings)) / 2))
    sleep_quality_signal = (
        min(1.0, max(0.0, (3.0 - sum(sleep_quality_ratings) / len(sleep_quality_ratings)) / 2))
        if sleep_quality_ratings else 0.0
    )
    activity_signal = (
        min(1.0, max(0.0, (3.0 - sum(activity_ratings) / len(activity_ratings)) / 2))
        if activity_ratings else 0.0
    )
    stress_signal = (
        min(1.0, max(0.0, (sum(stress_ratings) / len(stress_ratings) - 3.0) / 2))
        if stress_ratings else 0.0
    )
    return change_signal, social_signal, sleep_quality_signal, activity_signal, stress_signal


def _validate_activity_summary(summary: Mapping[str, Any] | None) -> dict[str, float]:
    if summary is None:
        return {}
    if not isinstance(summary, Mapping):
        raise ValueError("activity_summary must be an object.")
    bounds = {
        "exercise_minutes_last_7_days": 10080,
        "screen_time_minutes_last_7_days": 10080,
        "study_minutes_last_7_days": 10080,
    }
    result: dict[str, float] = {}
    for key, maximum in bounds.items():
        if key in summary and summary[key] is not None:
            result[key] = _number(summary[key], key, 0, maximum)
    return result


def _recent_decisions(
    decisions: Sequence[Mapping[str, Any]] | None,
) -> tuple[set[str], set[str]]:
    if decisions is None:
        return set(), set()
    if isinstance(decisions, (str, bytes)) or not isinstance(decisions, Sequence):
        raise ValueError("interaction_history must be a list of action outcomes.")
    today = date.today()
    completed: set[str] = set()
    skipped: set[str] = set()
    for item in decisions:
        if not isinstance(item, Mapping) or not isinstance(item.get("action_id"), str):
            raise ValueError("Each interaction requires an action_id and status.")
        if item["action_id"] not in _ACTION_IDS:
            raise ValueError(f"Unknown recommendation action id: {item['action_id']}.")
        status = item.get("status")
        if status not in {"completed", "skipped"}:
            raise ValueError("Interaction status must be 'completed' or 'skipped'.")
        try:
            day = date.fromisoformat(str(item.get("date", today.isoformat())))
        except ValueError as exc:
            raise ValueError("Interaction date must use YYYY-MM-DD format.") from exc
        if today - timedelta(days=7) < day <= today:
            (completed if status == "completed" else skipped).add(item["action_id"])
    return completed, skipped


def _feedback_map(feedback: Mapping[str, Any] | None) -> dict[str, float]:
    if feedback is None:
        return {}
    if not isinstance(feedback, Mapping):
        raise ValueError("feedback must map action ids to helpfulness ratings from 1 to 5.")
    result: dict[str, float] = {}
    for action_id, raw_rating in feedback.items():
        if not isinstance(action_id, str):
            raise ValueError("Feedback action ids must be strings.")
        if action_id not in _ACTION_IDS:
            raise ValueError(f"Unknown recommendation action id: {action_id}.")
        rating = _number(raw_rating, f"feedback[{action_id}]", 1, 5)
        result[action_id] = (rating - 3) * 0.08
    return result


def _canonical_signature(values: Mapping[str, Any]) -> str:
    encoded = json.dumps(values, sort_keys=True, separators=(",", ":"), default=str)
    return hashlib.sha256(encoded.encode("utf-8")).hexdigest()


def generate_action_plan(
    profile: Mapping[str, Any],
    current_score: float,
    target_score: float | None = None,
    *,
    goals: Mapping[str, Any] | None = None,
    checkins: Sequence[Mapping[str, Any]] | None = None,
    activity_summary: Mapping[str, Any] | None = None,
    interaction_history: Sequence[Mapping[str, Any]] | None = None,
    feedback: Mapping[str, Any] | None = None,
    preferred_tags: Sequence[str] | None = None,
    avoided_tags: Sequence[str] | None = None,
    reference_profiles: Mapping[str, Any] | None = None,
    previous_plan: Mapping[str, Any] | None = None,
    max_recommendations: int | None = None,
) -> dict[str, Any]:
    """Rank optional habits using behavior, cohort context, and feedback.

    The score model's estimate is accepted as context only. It does not predict treatment
    effects, diagnose conditions, or estimate that completing an action will change a score.
    A target score is optional and is intentionally omitted in the current application workflow.
    """
    clean_profile = _validate_profile(profile)
    current = _number(current_score, "current_score", 0, 10)
    target = None if target_score is None else _number(target_score, "target_score", 0, 10)
    if target is not None and target < current:
        raise ValueError("target_score must be at least current_score because lower scores indicate greater concern.")
    if goals is not None and not isinstance(goals, Mapping):
        raise ValueError("goals must be an object.")
    clean_goals = dict(goals or {})
    sleep_goal = _optional_goal(clean_goals, "sleep_hours", 3, 14)
    movement_goal = _optional_goal(clean_goals, "movement_minutes_per_week", 0, 1000)
    usage_goal = _optional_goal(clean_goals, "daily_usage_hours", 0, 24)
    unlock_goal = _optional_goal(clean_goals, "daily_unlocks", 0, 2000)
    study_goal = _optional_goal(clean_goals, "study_hours", 0, 24)
    references = _validate_reference(reference_profiles)
    clean_activity_summary = _validate_activity_summary(activity_summary)
    if preferred_tags is not None and (
        isinstance(preferred_tags, (str, bytes))
        or not isinstance(preferred_tags, Sequence)
        or any(not isinstance(tag, str) for tag in preferred_tags)
    ):
        raise ValueError("preferred_tags must be a list of strings.")
    if avoided_tags is not None and (
        isinstance(avoided_tags, (str, bytes))
        or not isinstance(avoided_tags, Sequence)
        or any(not isinstance(tag, str) for tag in avoided_tags)
    ):
        raise ValueError("avoided_tags must be a list of strings.")
    if max_recommendations is not None:
        if isinstance(max_recommendations, bool) or not isinstance(max_recommendations, int):
            raise ValueError("max_recommendations must be a whole number.")
        if not 1 <= max_recommendations <= 5:
            raise ValueError("max_recommendations must be between 1 and 5.")
    for tag in set(preferred_tags or []) | set(avoided_tags or []):
        if tag not in _ACTION_TAGS:
            raise ValueError(f"Unknown recommendation tag: {tag}.")

    goals_for_signature = {
        "sleep_hours": sleep_goal,
        "movement_minutes_per_week": movement_goal,
        "daily_usage_hours": usage_goal,
        "daily_unlocks": unlock_goal,
        "study_hours": study_goal,
    }
    input_signature = _canonical_signature({
        "version": RECOMMENDATION_VERSION,
        "as_of_date": date.today().isoformat(),
        "profile": clean_profile,
        "current_score": current,
        "target_score": target,
        "goals": goals_for_signature,
        "checkins": list(checkins or []),
        "activity_summary": clean_activity_summary,
        "interaction_history": list(interaction_history or []),
        "feedback": dict(feedback or {}),
        "preferred_tags": list(preferred_tags or []),
        "avoided_tags": list(avoided_tags or []),
        "reference_profiles": references,
        "max_recommendations": max_recommendations,
    })
    if (isinstance(previous_plan, Mapping)
            and previous_plan.get("input_signature") == input_signature
            and previous_plan.get("recommendation_version") == RECOMMENDATION_VERSION):
        return deepcopy(dict(previous_plan))

    if sleep_goal is None:
        sleep_goal = 7.0
    if movement_goal is None:
        movement_goal = 150.0
    sleep_signal = min(1.0, max(0.0, (sleep_goal - clean_profile["sleep_hours_per_night"])
                                / max(sleep_goal, 1)))
    movement_hours_goal = movement_goal / (7 * 60)
    movement_signal = min(1.0, max(
        0.0,
        (movement_hours_goal - clean_profile["physical_activity_hours"])
        / max(movement_hours_goal, 1 / 60),
    ))
    if "exercise_minutes_last_7_days" in clean_activity_summary:
        movement_signal = max(
            movement_signal,
            min(1.0, max(
                0.0,
                (movement_goal - clean_activity_summary["exercise_minutes_last_7_days"])
                / max(movement_goal, 1),
            )),
        )
    stress_order = {"Low": 0, "Medium": 1, "High": 2, "Very High": 3}
    stress_signal = stress_order[clean_profile["stress_level"]] / 3

    def excess_signal(feature: str, value: float, personal_goal: float | None) -> float:
        if personal_goal is not None:
            return min(1.0, max(0.0, (value - personal_goal) / max(24 - personal_goal, 1)))
        reference = references.get(feature)
        if reference is None:
            return 0.0
        return _percentile_signal(value, reference["q75"], reference["q95"])

    usage_signal = excess_signal(
        "avg_daily_usage_hours", clean_profile["avg_daily_usage_hours"], usage_goal
    )
    unlock_signal = excess_signal("daily_unlocks", clean_profile["daily_unlocks"], unlock_goal)
    study_signal = excess_signal("study_hours", clean_profile["study_hours"], study_goal)
    checkin_change, social_signal, sleep_checkin_signal, activity_checkin_signal, stress_checkin_signal = (
        _history_signals(checkins)
    )
    sleep_signal = max(sleep_signal, sleep_checkin_signal)
    movement_signal = max(movement_signal, activity_checkin_signal)
    signals = {
        "sleep_gap": sleep_signal,
        "movement_gap": movement_signal,
        "stress": max(stress_signal, stress_checkin_signal),
        "usage_excess": max(
            usage_signal,
            excess_signal(
                "avg_daily_usage_hours",
                clean_activity_summary.get("screen_time_minutes_last_7_days", 0) / (7 * 60),
                usage_goal,
            ) if "screen_time_minutes_last_7_days" in clean_activity_summary else 0.0,
        ),
        "unlock_excess": unlock_signal,
        "study_excess": max(
            study_signal,
            excess_signal(
                "study_hours",
                clean_activity_summary.get("study_minutes_last_7_days", 0) / (7 * 60),
                study_goal,
            ) if "study_minutes_last_7_days" in clean_activity_summary else 0.0,
        ),
        "social_low": social_signal,
        "checkin_change": checkin_change,
    }

    completed, skipped = _recent_decisions(interaction_history)
    feedback_adjustments = _feedback_map(feedback)
    preferred = set(preferred_tags or [])
    avoided = set(avoided_tags or [])
    platform = clean_profile["most_used_platform"]
    purpose = clean_profile["purpose_of_use"]
    level = clean_profile["academic_level"]
    gap = target - current if target is not None else None
    score_context_weight = 1 + (10 - current) / 10 * 0.2

    ranked: list[dict[str, Any]] = []
    for action in _ACTIONS:
        if action["tag"] in avoided:
            continue
        contributions = {
            driver: weight * signals[driver]
            for driver, weight in action["drivers"].items()
            if signals[driver] > 0
        }
        relevance = sum(contributions.values()) * score_context_weight
        if action["tag"] in preferred:
            relevance += 0.18
        if action["id"] in feedback_adjustments:
            relevance += feedback_adjustments[action["id"]]
        if action["id"] in completed:
            relevance -= 0.28
        if action["id"] in skipped:
            relevance -= 0.16
        relevance = min(1.0, max(0.0, relevance))
        if relevance == 0:
            continue
        goal_adjustment = (
            (gap / 10) * max(0.0, 1 - action["duration_minutes"] / 15) * 0.15
            if gap is not None else 0.0
        )
        relevance = min(1.0, relevance * (1 + goal_adjustment))
        if action["id"] in completed:
            adaptation_note = "Recently completed; this plan favors other options rather than assuming an effect."
        elif action["id"] in skipped:
            adaptation_note = "Previously skipped; consider a smaller version or leave it out."
        elif action["id"] in feedback_adjustments and feedback_adjustments[action["id"]] < 0:
            adaptation_note = "Your earlier feedback lowered this option's priority."
        else:
            adaptation_note = None

        if contributions:
            main_driver = max(contributions, key=contributions.get)
            why = _DRIVER_LABELS[main_driver]
        elif action["tag"] in preferred:
            why = "a preference you chose"
        elif action["id"] in feedback_adjustments:
            why = "your earlier helpfulness feedback"
        else:
            why = "a low-effort option to support reflection"

        suggestion = " ".join(action["steps"])
        if action["id"] == "purposeful_platform_use":
            purpose_context = {
                "Education": "For education, keep useful study resources and course notifications available.",
                "Entertainment": "For entertainment, choose an optional stopping point that suits your routine.",
                "Networking": "For networking, keep the contacts and updates that matter to you.",
                "News": "For news, choose a time to catch up while keeping urgent updates available.",
            }[purpose]
            suggestion += " " + purpose_context
        elif action["id"] == "notification_window":
            suggestion += f" You can choose whether this includes {platform}."
        elif action["id"] == "study_rest_rhythm":
            suggestion += f" Adapt it to your {level.lower()} workload."
        elif action["id"] == "phone_check_window":
            suggestion += f" If helpful, use it for non-urgent checks on {platform}."

        driver_names = sorted(contributions, key=contributions.get, reverse=True)
        ranked.append({
            "action_id": action["id"],
            "title": action["title"],
            "tag": action["tag"],
            "suggestion": suggestion,
            "cadence": action["cadence"],
            "duration_minutes": action["duration_minutes"],
            "relevance_score": round(relevance, 4),
            "personalization_basis": why,
            "drivers": driver_names[:3],
            "adaptation_note": adaptation_note,
        })

    ranked.sort(key=lambda row: (-row["relevance_score"], row["action_id"]))
    # The target gap slightly favors shorter actions and broadens the plan, without
    # changing which behavioral signals are addressed or mapping scores to clinical tiers.
    count = min(4, 3 + math.ceil(2 * gap / 10)) if gap is not None else 4
    limit = min(max_recommendations or 5, count, len(ranked))
    selected = ranked[:limit]
    plan = {
        "recommendation_version": RECOMMENDATION_VERSION,
        "score_model_version": SCORE_MODEL_VERSION,
        "input_signature": input_signature,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "current_score": round(current, 2),
        "target_score": round(target, 2) if target is not None else None,
        "target_gap": round(gap, 2) if gap is not None else None,
        "target_gap_note": (
            "A larger gap modestly favors shorter actions and broadens the plan; "
            "this is a planning heuristic, not a forecast or guarantee."
            if gap is not None else None
        ),
        "recommendations": [
            {key: value for key, value in item.items() if key != "tag"}
            for item in selected
        ],
        "daily_plan": [
            item["action_id"] for item in selected
            if item["cadence"] in {"daily", "daily, when useful"}
        ],
        "weekly_plan": [item["action_id"] for item in selected],
        "next_step": (
            None if selected else
            "No clear behavior-based priority stands out from these inputs. Add a personal goal "
            "or preference, or continue with your usual check-ins."
        ),
        "context": {
            "academic_level": level,
            "purpose_of_use": purpose,
            "platform": platform,
            "reference_note": (
                "Cohort percentiles describe only the supplied dataset; they are not health thresholds."
                if references else None
            ),
            "score_context_note": (
                "The current estimate modestly scales behavior-derived priorities; it is not a diagnosis."
            ),
            "demographic_note": (
                "Age, gender, and country are validated but do not change ranking."
            ),
        },
        "safety": {
            "disclaimer": (
                "General wellness ideas only. This is not a diagnosis, treatment, or clinical advice. "
                "Completing an activity does not imply it caused a score change."
            ),
            "urgent_support": (
                "If you may harm yourself or are in immediate danger, contact local emergency services "
                "or a crisis support line now."
            ),
        },
    }
    return plan
