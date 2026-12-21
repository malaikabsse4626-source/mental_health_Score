from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..db import get_db
from ..config import ADMIN_EMAILS
from ..models import Consent, Profile, User
from ..schemas import (
    DeleteAccountIn,
    EmailChangeIn,
    LoginIn,
    PasswordChangeIn,
    ProfileOut,
    ProfileStateOut,
    RegisterIn,
    TokenOut,
)
from ..security import (
    _dummy_hash,
    create_access_token,
    hash_password,
    login_limiter,
    verify_password,
)
from ..dependencies import get_current_user

router = APIRouter(prefix="/auth", tags=["authentication"])


def _profile_state(user: User) -> ProfileStateOut:
    profile = user.profile
    if profile is None:
        raise HTTPException(status_code=500, detail="The account profile is missing.")
    return ProfileStateOut(
        status="ready",
        profile=ProfileOut(
            email=user.email,
            member_since=user.created_at,
            imported=False,
            full_name=profile.full_name,
            age=profile.age,
            date_of_birth=profile.date_of_birth,
            gender=profile.gender,
            country=profile.country,
            academic_level=profile.academic_level,
            stress_level=profile.stress_level,
            most_used_platform=profile.most_used_platform,
            purpose_of_use=profile.purpose_of_use,
            avg_daily_usage_hours=profile.avg_daily_usage_hours,
            daily_unlocks=profile.daily_unlocks,
            study_hours=profile.study_hours,
            physical_activity_hours=profile.physical_activity_hours,
            sleep_hours_per_night=profile.sleep_hours_per_night,
            onboarded=profile.onboarded_at is not None,
            sleep_goal_hours=profile.sleep_goal_hours,
            focus_area=profile.focus_area,
            is_admin=user.is_admin or user.email in ADMIN_EMAILS,
        ),
    )


def _issue_token(user: User) -> TokenOut:
    return TokenOut(access_token=create_access_token(user.id, user.token_version))


@router.post("/register", response_model=TokenOut, status_code=201)
def register(payload: RegisterIn, db: Session = Depends(get_db)) -> TokenOut:
    existing = db.scalar(select(User.id).where(User.email == payload.email))
    if existing is not None:
        raise HTTPException(status_code=409, detail="An account with this email already exists.")

    user = User(
        email=payload.email,
        password_hash=hash_password(payload.password),
        full_name=payload.full_name,
        is_admin=payload.email in ADMIN_EMAILS,
    )
    user.profile = Profile(full_name=payload.full_name)
    try:
        db.add(user)
        db.flush()
        db.add(Consent(user_id=user.id, kind="privacy_policy", granted=True))
        db.commit()
        db.refresh(user)
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=409,
            detail="An account with this email already exists.",
        ) from None
    return _issue_token(user)


@router.post("/login", response_model=TokenOut)
def login(
    payload: LoginIn,
    request: Request,
    db: Session = Depends(get_db),
) -> TokenOut:
    ip = request.client.host if request.client else "unknown"
    key = (ip, payload.email)
    login_limiter.check(key)
    user = db.scalar(select(User).where(User.email == payload.email))
    password_hash = user.password_hash if user is not None else _dummy_hash
    if user is None or not verify_password(password_hash, payload.password):
        login_limiter.fail(key)
        raise HTTPException(status_code=401, detail="Wrong email or password.")
    login_limiter.reset(key)
    return _issue_token(user)


@router.get("/me", response_model=ProfileStateOut)
def current_account(user: User = Depends(get_current_user)) -> ProfileStateOut:
    return _profile_state(user)


@router.post("/change-email")
def change_email(
    payload: EmailChangeIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, bool]:
    if not verify_password(user.password_hash, payload.current_password):
        raise HTTPException(status_code=400, detail="Your current password is wrong.")
    if db.scalar(select(User.id).where(User.email == payload.email, User.id != user.id)):
        raise HTTPException(status_code=409, detail="That email is already in use.")
    user.email = payload.email
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="That email is already in use.") from None
    return {"ok": True}


@router.post("/change-password", response_model=TokenOut)
def change_password(
    payload: PasswordChangeIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TokenOut:
    if not verify_password(user.password_hash, payload.current_password):
        raise HTTPException(status_code=400, detail="Your current password is wrong.")
    user.password_hash = hash_password(payload.new_password)
    user.token_version += 1
    db.commit()
    return _issue_token(user)


@router.delete("/me")
def delete_account(
    payload: DeleteAccountIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, bool]:
    if not verify_password(user.password_hash, payload.password):
        raise HTTPException(status_code=400, detail="Your current password is wrong.")
    db.delete(user)
    db.commit()
    return {"ok": True}
