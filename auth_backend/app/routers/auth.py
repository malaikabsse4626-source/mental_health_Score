import hashlib
import secrets
from datetime import timedelta

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .. import config
from ..audit import log
from ..db import get_db
from ..deps import current_user
from ..mailer import send_reset_email
from ..models import NotificationPreference, PasswordResetToken, User, aware, utcnow
from ..schemas import ForgotIn, LoginIn, PasswordChangeIn, RegisterIn, ResetIn
from ..security import (DUMMY_HASH, LoginLimiter, create_access_token, hash_password, login_limiter,
                        verify_password)
from ..services import get_subject, set_consent

router = APIRouter(prefix="/auth", tags=["auth"])
reset_limiter = LoginLimiter(3, 3600)   # 3 reset requests per hour per address and client


def role_for(email: str) -> str:
    if email in config.ADMIN_EMAILS:
        return "admin"
    if email in config.RESEARCHER_EMAILS:
        return "researcher"
    return "user"


def token_out(user: User) -> dict:
    return {"access_token": create_access_token(user.id, user.token_version), "token_type": "bearer", "role": user.role}


@router.post("/register", status_code=201)
def register(data: RegisterIn, db: Session = Depends(get_db)):
    user = User(email=data.email, password_hash=hash_password(data.password), role=role_for(data.email))
    db.add(user)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "An account with this email already exists.")
    db.add(NotificationPreference(user_id=user.id))
    get_subject(db, user.id)
    set_consent(db, user, "privacy_policy", True)
    log(db, user.id, "register", "user", user.id, role=user.role)
    db.commit()
    return token_out(user)


@router.post("/login")
def login(data: LoginIn, request: Request, db: Session = Depends(get_db)):
    key = (request.client.host if request.client else "", data.email)
    login_limiter.check(key)
    user = db.scalar(select(User).where(User.email == data.email))
    ok = verify_password(user.password_hash if user else DUMMY_HASH, data.password)
    if not (user and ok and user.is_active):
        login_limiter.fail(key)
        log(db, user.id if user else None, "login_failed", "user", None)
        db.commit()
        raise HTTPException(401, "Wrong email or password.")
    login_limiter.reset(key)
    wanted = role_for(user.email)
    if wanted != "user" or user.role != "user":
        user.role = wanted            # list changes in ADMIN_EMAILS / RESEARCHER_EMAILS take effect at next login
    user.last_login_at = utcnow()
    log(db, user.id, "login", "user", user.id, role=user.role)
    db.commit()
    return token_out(user)


@router.post("/logout")
def logout(user: User = Depends(current_user), db: Session = Depends(get_db)):
    """The browser forgets its token; this records the event. Use /auth/logout-all to end every session."""
    log(db, user.id, "logout", "user", user.id, role=user.role)
    db.commit()
    return {"ok": True}


@router.post("/logout-all")
def logout_all(user: User = Depends(current_user), db: Session = Depends(get_db)):
    user.token_version += 1
    log(db, user.id, "logout_all", "user", user.id, role=user.role)
    db.commit()
    return {"ok": True}


@router.post("/password")
def change_password(data: PasswordChangeIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    from ..schemas import check_password
    if not verify_password(user.password_hash, data.current_password):
        raise HTTPException(403, "Current password is wrong.")
    try:
        check_password(data.new_password, user.email)
    except ValueError as e:
        raise HTTPException(422, str(e))
    user.password_hash = hash_password(data.new_password)
    user.token_version += 1
    log(db, user.id, "password_changed", "user", user.id, role=user.role)
    db.commit()
    return token_out(user)


@router.post("/forgot")
def forgot(data: ForgotIn, request: Request, tasks: BackgroundTasks, db: Session = Depends(get_db)):
    """Always answers the same way, so it cannot be used to find out which emails have accounts."""
    key = (request.client.host if request.client else "", data.email)
    reset_limiter.check(key)
    reset_limiter.fail(key)
    user = db.scalar(select(User).where(User.email == data.email))
    if user and user.is_active:
        raw = secrets.token_urlsafe(32)
        db.add(PasswordResetToken(
            user_id=user.id, token_hash=hashlib.sha256(raw.encode()).hexdigest(),
            expires_at=utcnow() + timedelta(minutes=config.RESET_TOKEN_MINUTES)))
        log(db, user.id, "password_reset_requested", "user", user.id, role=user.role)
        db.commit()
        tasks.add_task(send_reset_email, user.email, f"{config.FRONTEND_URL}/reset.html?token={raw}")
    return {"ok": True, "message": "If that email has an account, a reset link is on its way."}


@router.post("/reset")
def reset(data: ResetIn, db: Session = Depends(get_db)):
    row = db.scalar(select(PasswordResetToken).where(
        PasswordResetToken.token_hash == hashlib.sha256(data.token.encode()).hexdigest()))
    if row is None or row.used_at is not None or aware(row.expires_at) < utcnow():
        raise HTTPException(400, "This reset link is invalid or has expired. Request a new one.")
    user = db.get(User, row.user_id)
    user.password_hash = hash_password(data.new_password)
    user.token_version += 1             # every old session ends
    row.used_at = utcnow()
    log(db, user.id, "password_reset_done", "user", user.id, role=user.role)
    db.commit()
    return {"ok": True}
