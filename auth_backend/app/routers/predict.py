from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from .. import ml
from ..db import get_db
from ..deps import current_user
from ..features import to_frame
from ..models import Submission, User
from ..schemas import PredictIn, PredictOut

router = APIRouter(tags=["predict"])

PROFILE_HABITS = (
    "stress_level", "most_used_platform", "purpose_of_use", "avg_daily_usage_hours",
    "daily_unlocks", "study_hours", "physical_activity_hours", "sleep_hours_per_night",
)


@router.post("/predict", response_model=PredictOut)
def predict(data: PredictIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    features = data.model_dump()
    score = round(float(ml.get_model().predict(to_frame(features))[0]), 2)
    row = Submission(user_id=user.id, features=features, prediction=score, model_version=ml.model_version)
    db.add(row)
    for name in PROFILE_HABITS:
        setattr(user.profile, name, features[name])
    db.commit()
    return PredictOut(
        submission_id=row.id, predicted_mental_health_score=score,
        model_version=row.model_version, created_at=row.created_at,
    )
