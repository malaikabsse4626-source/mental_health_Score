from collections import defaultdict
import csv
from datetime import date, datetime, timedelta, timezone
import logging
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException
from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..recommendations import RECOMMENDATION_VERSION, generate_action_plan
from ..db import get_db
from ..dependencies import get_current_user
from ..models import (
    ActivityEntry,
    DailyCheckin,
    Profile,
    Submission,
    SupportPlan,
    SupportPlanActivity,
    SupportRecommendationFeedback,
    User,
)
from ..schemas import (
    PredictIn,
    SupportActivityOut,
    SupportActivityStatusIn,
    SupportFeedbackIn,
    SupportPlanOut,
    SupportScorePointOut,
)

router = APIRouter(prefix="/support", tags=["support"])
log = logging.getLogger("backend.support")


def _quantile(values: list[float], percentile: float) -> float:
    values.sort()
    index = (len(values) - 1) * percentile
    lower = int(index)
    upper = min(lower + 1, len(values) - 1)
    return values[lower] + (values[upper] - values[lower]) * (index - lower)


def _load_cohort_references() -> dict[str, dict[str, float]]:
    dataset = (
        Path(__file__).resolve().parents[2]
        / "datasets"
        / "Student Social Media And Mental Health Impact.csv"
    )
    columns = {
        "avg_daily_usage_hours": "Avg_Daily_Usage_Hours",
        "daily_unlocks": "Daily_Unlocks",
        "study_hours": "Study_Hours",
    }
    try:
        with dataset.open("r", encoding="utf-8-sig", newline="") as stream:
            reader = csv.DictReader(stream)
            if reader.fieldnames is None or not set(columns.values()).issubset(reader.fieldnames):
                raise ValueError("Dataset is missing the required behavioral columns.")
            values = {key: [] for key in columns}
            row_count = 0
            for row_count, row in enumerate(reader, start=1):
                for feature, column in columns.items():
                    raw = row.get(column)
                    if raw is None or raw.strip() == "":
                        raise ValueError(f"Dataset row {row_count} has no value for {column}.")
                    value = float(raw)
                    upper = 2000 if feature == "daily_unlocks" else 24
                    if not 0 <= value <= upper:
                        raise ValueError(
                            f"Dataset row {row_count} has an out-of-range {column} value."
                        )
                    values[feature].append(value)
            if row_count < 5:
                raise ValueError("Dataset must have at least five data rows.")
        return {
            feature: {
                "q75": _quantile(data, 0.75),
                "q95": _quantile(data, 0.95),
            }
            for feature, data in values.items()
        }
    except (OSError, csv.Error, ValueError) as error:
        log.warning("Behavioral cohort references unavailable: %s", error)
        return {}


_COHORT_REFERENCES = _load_cohort_references()


def _utc(value: datetime) -> datetime:
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)


def _active_plan(db: Session, user_id: str) -> SupportPlan | None:
    return db.scalar(
        select(SupportPlan).where(
            SupportPlan.user_id == user_id,
            SupportPlan.is_active.is_(True),
        )
    )


def _plan_response(db: Session, plan: SupportPlan) -> SupportPlanOut:
    prediction = db.get(Submission, plan.prediction_id)
    if prediction is None:
        raise HTTPException(status_code=409, detail="The score estimate for this plan is no longer available.")
    activities = db.scalars(
        select(SupportPlanActivity)
        .where(
            SupportPlanActivity.plan_id == plan.id,
            SupportPlanActivity.user_id == plan.user_id,
        )
        .order_by(SupportPlanActivity.relevance_score.desc(), SupportPlanActivity.id)
    ).all()
    recent_feedback = db.scalars(
        select(SupportRecommendationFeedback)
        .where(SupportRecommendationFeedback.user_id == plan.user_id)
        .order_by(
            SupportRecommendationFeedback.created_at.desc(),
            SupportRecommendationFeedback.id.desc(),
        )
        .limit(100)
    ).all()
    ratings: dict[str, int] = {}
    for item in recent_feedback:
        feedback_activity = db.get(SupportPlanActivity, item.activity_id)
        if feedback_activity is not None:
            ratings.setdefault(feedback_activity.action_id, item.rating)

    score_rows = db.scalars(
        select(Submission)
        .where(Submission.user_id == plan.user_id)
        .order_by(Submission.created_at.desc(), Submission.id.desc())
        .limit(10)
    ).all()
    score_history = [
        SupportScorePointOut(
            score=row.prediction,
            model_version=row.model_version,
            predicted_at=row.created_at,
        )
        for row in reversed(score_rows)
    ]
    payload = plan.payload
    return SupportPlanOut(
        id=plan.id,
        status=plan.status,
        current_score=plan.current_score,
        score_model_version=plan.score_model_version,
        recommendation_version=plan.recommendation_version,
        created_at=plan.created_at,
        prediction_created_at=prediction.created_at,
        recommendations=[
            SupportActivityOut(
                id=activity.id,
                action_id=activity.action_id,
                title=activity.title,
                suggestion=activity.suggestion,
                cadence=activity.cadence,
                duration_minutes=activity.duration_minutes,
                relevance_score=activity.relevance_score,
                personalization_basis=activity.personalization_basis,
                drivers=activity.drivers,
                adaptation_note=activity.adaptation_note,
                status=activity.status,
                completed_at=activity.completed_at,
                feedback_rating=ratings.get(activity.action_id),
            )
            for activity in activities
        ],
        daily_plan=payload.get("daily_plan", []),
        weekly_plan=payload.get("weekly_plan", []),
        next_step=payload.get("next_step"),
        context=payload.get("context", {}),
        safety=payload.get("safety", {}),
        score_history=score_history,
    )


def _generate_plan(db: Session, user: User) -> SupportPlan | None:
    latest_prediction = db.scalar(
        select(Submission)
        .where(Submission.user_id == user.id)
        .order_by(Submission.created_at.desc(), Submission.id.desc())
        .limit(1)
    )
    if latest_prediction is None:
        return None

    checkins = db.scalars(
        select(DailyCheckin)
        .where(
            DailyCheckin.user_id == user.id,
            DailyCheckin.entry_date >= date.today() - timedelta(days=14),
        )
        .order_by(DailyCheckin.entry_date.desc())
        .limit(30)
    ).all()
    latest_checkin = checkins[0] if checkins else None
    if (
        latest_checkin is not None
        and latest_checkin.updated_at is not None
        and _utc(latest_checkin.updated_at) > _utc(latest_prediction.created_at)
    ):
        raise HTTPException(
            status_code=409,
            detail="Your latest check-in has not been scored yet. Finish the score estimate before refreshing your plan.",
        )

    try:
        features = PredictIn.model_validate(latest_prediction.features)
    except ValidationError as error:
        raise HTTPException(
            status_code=409,
            detail="Your latest score does not contain valid model inputs. Complete the score information form first.",
        ) from error

    activity_rows = db.scalars(
        select(ActivityEntry).where(
            ActivityEntry.user_id == user.id,
            ActivityEntry.entry_date >= date.today() - timedelta(days=6),
            ActivityEntry.category.in_(("exercise", "screen_time", "study")),
        )
    ).all()
    minutes_by_category: dict[str, int] = defaultdict(int)
    for activity in activity_rows:
        minutes_by_category[activity.category] += activity.minutes
    activity_summary = {
        "exercise_minutes_last_7_days": minutes_by_category["exercise"],
        "screen_time_minutes_last_7_days": minutes_by_category["screen_time"],
        "study_minutes_last_7_days": minutes_by_category["study"],
    }
    checkin_inputs = [
        {
            "entry_date": row.entry_date.isoformat(),
            "overall_score": row.overall_score,
            "stress": row.stress,
            "sleep_quality": row.sleep_quality,
            "social": row.social,
            "physical_activity": row.physical_activity,
        }
        for row in checkins
    ]
    cutoff = datetime.now(timezone.utc) - timedelta(days=90)
    feedback_rows = db.scalars(
        select(SupportRecommendationFeedback)
        .where(
            SupportRecommendationFeedback.user_id == user.id,
            SupportRecommendationFeedback.created_at >= cutoff,
        )
        .order_by(
            SupportRecommendationFeedback.created_at.desc(),
            SupportRecommendationFeedback.id.desc(),
        )
        .limit(100)
    ).all()
    feedback: dict[str, int] = {}
    for row in feedback_rows:
        activity = db.get(SupportPlanActivity, row.activity_id)
        if activity is not None:
            feedback.setdefault(activity.action_id, row.rating)

    interaction_rows = db.scalars(
        select(SupportPlanActivity)
        .where(
            SupportPlanActivity.user_id == user.id,
            SupportPlanActivity.status.in_(("completed", "skipped")),
            SupportPlanActivity.updated_at >= datetime.now(timezone.utc) - timedelta(days=7),
        )
        .order_by(SupportPlanActivity.updated_at.desc())
        .limit(100)
    ).all()
    interactions = [
        {
            "action_id": activity.action_id,
            "status": activity.status,
            "date": activity.updated_at.date().isoformat(),
        }
        for activity in interaction_rows
    ]

    profile = db.get(Profile, user.id)
    try:
        generated = generate_action_plan(
            profile=features.model_dump(mode="json"),
            current_score=latest_prediction.prediction,
            goals={
                "sleep_hours": profile.sleep_goal_hours if profile is not None else None,
                "movement_minutes_per_week": 150,
            },
            checkins=checkin_inputs,
            activity_summary=activity_summary,
            interaction_history=interactions,
            feedback=feedback,
            preferred_tags={
                "Understand my mood": ["reflection"],
                "Sleep better": ["sleep"],
                "Manage stress": ["stress"],
                "Balance study and rest": ["study_balance"],
                "Cut down screen time": ["digital_balance"],
            }.get(profile.focus_area or "", []),
            reference_profiles=_COHORT_REFERENCES,
        )
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error

    existing = db.scalar(
        select(SupportPlan).where(
            SupportPlan.user_id == user.id,
            SupportPlan.input_signature == generated["input_signature"],
        )
    )
    if existing is not None:
        if not existing.is_active:
            active = _active_plan(db, user.id)
            if active is not None:
                active.is_active = False
                active.status = "superseded"
            existing.is_active = True
            existing.status = "active"
            db.commit()
        return existing

    active = _active_plan(db, user.id)
    previous_statuses: dict[str, str] = {}
    if active is not None:
        previous_statuses = {
            row.action_id: row.status
            for row in db.scalars(
                select(SupportPlanActivity).where(SupportPlanActivity.plan_id == active.id)
            ).all()
        }
        active.is_active = False
        active.status = "superseded"

    plan = SupportPlan(
        user_id=user.id,
        prediction_id=latest_prediction.id,
        input_signature=generated["input_signature"],
        current_score=latest_prediction.prediction,
        score_model_version=latest_prediction.model_version,
        recommendation_version=RECOMMENDATION_VERSION,
        payload=generated,
    )
    db.add(plan)
    try:
        db.flush()
        for item in generated["recommendations"]:
            status = previous_statuses.get(item["action_id"], "pending")
            db.add(
                SupportPlanActivity(
                    plan_id=plan.id,
                    user_id=user.id,
                    action_id=item["action_id"],
                    title=item["title"],
                    suggestion=item["suggestion"],
                    cadence=item["cadence"],
                    duration_minutes=item["duration_minutes"],
                    relevance_score=item["relevance_score"],
                    personalization_basis=item["personalization_basis"],
                    drivers=item["drivers"],
                    adaptation_note=item["adaptation_note"],
                    status=status,
                    completed_at=(
                        datetime.now(timezone.utc) if status == "completed" else None
                    ),
                )
            )
        db.commit()
        db.refresh(plan)
        return plan
    except IntegrityError:
        db.rollback()
        concurrent = db.scalar(
            select(SupportPlan).where(
                SupportPlan.user_id == user.id,
                SupportPlan.input_signature == generated["input_signature"],
            )
        )
        if concurrent is not None:
            return concurrent
        raise


@router.get("/plan", response_model=SupportPlanOut | None)
def get_support_plan(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SupportPlanOut | None:
    plan = _active_plan(db, user.id)
    return _plan_response(db, plan) if plan is not None else None


@router.post("/generate-plan", response_model=SupportPlanOut | None)
def generate_support_plan(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SupportPlanOut | None:
    plan = _generate_plan(db, user)
    return _plan_response(db, plan) if plan is not None else None


@router.patch("/activities/{activity_id}", response_model=SupportPlanOut)
def update_recommendation_status(
    activity_id: int,
    payload: SupportActivityStatusIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SupportPlanOut:
    activity = db.scalar(
        select(SupportPlanActivity)
        .join(SupportPlan, SupportPlan.id == SupportPlanActivity.plan_id)
        .where(
            SupportPlanActivity.id == activity_id,
            SupportPlanActivity.user_id == user.id,
            SupportPlan.is_active.is_(True),
        )
    )
    if activity is None:
        raise HTTPException(status_code=404, detail="Recommendation activity not found.")
    activity.status = payload.status
    activity.completed_at = (
        datetime.now(timezone.utc) if payload.status == "completed" else None
    )
    db.commit()
    plan = db.get(SupportPlan, activity.plan_id)
    if plan is None:
        raise HTTPException(status_code=404, detail="Recommendation plan not found.")
    return _plan_response(db, plan)


@router.post("/feedback", response_model=SupportPlanOut)
def submit_recommendation_feedback(
    payload: SupportFeedbackIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SupportPlanOut:
    activity = db.scalar(
        select(SupportPlanActivity)
        .join(SupportPlan, SupportPlan.id == SupportPlanActivity.plan_id)
        .where(
            SupportPlanActivity.id == payload.activity_id,
            SupportPlanActivity.user_id == user.id,
            SupportPlan.is_active.is_(True),
        )
    )
    if activity is None:
        raise HTTPException(status_code=404, detail="Recommendation activity not found.")
    db.add(
        SupportRecommendationFeedback(
            user_id=user.id,
            activity_id=activity.id,
            rating=payload.rating,
        )
    )
    db.commit()
    plan = _generate_plan(db, user)
    if plan is None:
        raise HTTPException(status_code=409, detail="A score estimate is required to refresh your plan.")
    return _plan_response(db, plan)
