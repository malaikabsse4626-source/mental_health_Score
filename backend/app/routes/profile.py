from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..db import get_db
from ..dependencies import get_current_user
from ..models import Profile, User
from ..routes.auth import _profile_state
from ..schemas import ProfileStateOut, ProfileUpdate

router = APIRouter(prefix="/profile", tags=["profile"])


@router.patch("", response_model=ProfileStateOut)
def update_profile(
    payload: ProfileUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ProfileStateOut:
    profile = db.get(Profile, user.id)
    if profile is None:
        raise HTTPException(status_code=404, detail="Profile not found.")

    changes = payload.model_dump(exclude_unset=True)
    finish_onboarding = changes.pop("finish_onboarding", False)
    name = changes.pop("full_name", None)
    if name is not None:
        profile.full_name = name
        user.full_name = name
    for key, value in changes.items():
        setattr(profile, key, value)
    if finish_onboarding:
        profile.onboarded_at = datetime.now(timezone.utc)

    db.commit()
    db.refresh(user)
    return _profile_state(user)
