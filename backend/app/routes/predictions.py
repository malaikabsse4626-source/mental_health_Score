import hmac
from datetime import datetime, timezone
from typing import Annotated

from fastapi import APIRouter, Depends, Header, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import INTERNAL_API_KEY
from ..db import get_db
from ..dependencies import get_current_user
from ..models import Profile, Submission, User
from ..schemas import HistoryItemOut, PredictionOut, PredictionPersistIn

router = APIRouter(tags=["predictions"])


@router.post("/predictions", response_model=PredictionOut)
def persist_prediction(
    payload: PredictionPersistIn,
    internal_key: Annotated[str | None, Header(alias="X-Internal-Key")] = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PredictionOut:
    if internal_key is None or not hmac.compare_digest(internal_key, INTERNAL_API_KEY):
        raise HTTPException(status_code=403, detail="Prediction writes must come from the scoring service.")

    row = Submission(
        user_id=user.id,
        features=payload.features.model_dump(mode="json"),
        prediction=payload.score,
        model_version=payload.model_version,
    )
    db.add(row)
    profile = db.get(Profile, user.id)
    if profile is not None:
        profile.age = payload.features.age
        profile.gender = payload.features.gender
        profile.country = payload.features.country
        profile.academic_level = payload.features.academic_level
        profile.stress_level = payload.features.stress_level
        profile.most_used_platform = payload.features.most_used_platform
        profile.purpose_of_use = payload.features.purpose_of_use
        profile.avg_daily_usage_hours = payload.features.avg_daily_usage_hours
        profile.daily_unlocks = payload.features.daily_unlocks
        profile.study_hours = payload.features.study_hours
        profile.physical_activity_hours = payload.features.physical_activity_hours
        profile.sleep_hours_per_night = payload.features.sleep_hours_per_night
    db.commit()
    db.refresh(row)
    return PredictionOut(
        submission_id=row.id,
        score=row.prediction,
        model_version=row.model_version,
        created_at=row.created_at or datetime.now(timezone.utc),
    )


@router.get("/history", response_model=list[HistoryItemOut])
def prediction_history(
    limit: int = Query(default=20, ge=1, le=100),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[HistoryItemOut]:
    rows = db.scalars(
        select(Submission)
        .where(Submission.user_id == user.id)
        .order_by(Submission.created_at.desc(), Submission.id.desc())
        .limit(limit)
    ).all()
    return [
        HistoryItemOut(
            id=row.id,
            created_at=row.created_at,
            prediction=row.prediction,
            model_version=row.model_version,
            features=row.features or {},
        )
        for row in rows
    ]
