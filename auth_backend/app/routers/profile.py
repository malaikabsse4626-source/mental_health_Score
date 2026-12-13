from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..db import get_db
from ..deps import current_user
from ..models import Submission, User
from ..schemas import (DeleteAccountIn, EmailChangeIn, PasswordChangeIn, ProfileUpdate,
                       SubmissionOut, TokenOut, UserOut, _check_password, age_from)
from ..security import hash_password, login_limiter, verify_password
from .auth import token_for

router = APIRouter(tags=["profile"])


def confirm_password(user: User, password: str) -> None:
    """400, not 401: a mistyped password must not log the user out."""
    key = ("confirm", user.id)
    login_limiter.check(key)
    if not verify_password(user.password_hash, password):
        login_limiter.fail(key)
        raise HTTPException(400, "Your current password is wrong.")
    login_limiter.reset(key)


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(current_user)):
    return user


@router.put("/me", response_model=UserOut)
def update_me(data: ProfileUpdate, user: User = Depends(current_user), db: Session = Depends(get_db)):
    changes = data.model_dump(exclude_unset=True)
    # These two are required columns, so a blank value leaves them as they are.
    for required in ("full_name", "date_of_birth"):
        if changes.get(required) is None:
            changes.pop(required, None)
    for name, value in changes.items():
        setattr(user.profile, name, value)
    if "date_of_birth" in changes:
        user.profile.age = age_from(changes["date_of_birth"])
    db.commit()
    return user


@router.put("/me/email", response_model=UserOut)
def change_email(data: EmailChangeIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    confirm_password(user, data.password)
    user.email = data.email
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "That email is already in use.")
    return user


@router.put("/me/password", response_model=TokenOut)
def change_password(data: PasswordChangeIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    confirm_password(user, data.current_password)
    try:
        _check_password(data.new_password, user.email)
    except ValueError as err:
        raise HTTPException(400, str(err))
    user.password_hash = hash_password(data.new_password)
    user.token_version += 1
    db.commit()
    return token_for(user)


@router.delete("/me", status_code=204)
def delete_me(data: DeleteAccountIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    confirm_password(user, data.password)
    db.delete(user)  # cascades to the profile and history
    db.commit()
    return Response(status_code=204)


@router.get("/history", response_model=list[SubmissionOut])
def history(
    limit: int = Query(20, ge=1, le=100), user: User = Depends(current_user), db: Session = Depends(get_db)
):
    query = select(Submission).where(Submission.user_id == user.id).order_by(Submission.id.desc())
    return db.scalars(query.limit(limit)).all()
