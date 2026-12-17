from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

import jwt
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from .db import get_db
from .models import OnboardingProfile, User
from .security import decode_access_token

_bearer = HTTPBearer(auto_error=False)
BACKFILL_DAYS = 60


def current_user(
    cred: HTTPAuthorizationCredentials | None = Depends(_bearer), db: Session = Depends(get_db)
) -> User:
    error = HTTPException(401, "Please log in again.", headers={"WWW-Authenticate": "Bearer"})
    if cred is None:
        raise error
    try:
        claims = decode_access_token(cred.credentials)
        user = db.get(User, int(claims["sub"]))
    except (jwt.PyJWTError, ValueError):
        raise error
    if user is None or not user.is_active or claims.get("ver", 0) != user.token_version:
        raise error
    return user


def require_role(*roles: str):
    """Role-based access control: the role comes from the database, never from the token or the client."""
    def dep(user: User = Depends(current_user)) -> User:
        if user.role not in roles:
            raise HTTPException(403, "You do not have access to this area.")
        return user
    return dep


def user_tz(db: Session, user: User) -> ZoneInfo:
    prof = db.get(OnboardingProfile, user.id)
    try:
        return ZoneInfo(prof.timezone) if prof else ZoneInfo("UTC")
    except Exception:
        return ZoneInfo("UTC")


def today_for(db: Session, user: User) -> date:
    return datetime.now(timezone.utc).astimezone(user_tz(db, user)).date()


def resolve_date(db: Session, user: User, requested: date | None) -> date:
    """Default is the user's local today. Past days can be filled in (BACKFILL_DAYS); the future cannot."""
    today = today_for(db, user)
    d = requested or today
    if d > today:
        raise HTTPException(422, "You cannot record a day that has not happened yet.")
    if d < today - timedelta(days=BACKFILL_DAYS):
        raise HTTPException(422, f"You can only add or change entries from the last {BACKFILL_DAYS} days.")
    return d
