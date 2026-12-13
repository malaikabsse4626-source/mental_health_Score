from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import Profile, User
from ..schemas import LoginIn, RegisterIn, TokenOut, age_from
from ..security import (DUMMY_HASH, create_access_token, hash_password, login_limiter,
                        verify_password)

router = APIRouter(prefix="/auth", tags=["auth"])


def token_for(user: User) -> dict:
    return {"access_token": create_access_token(user.id, user.token_version), "user": user}


@router.post("/register", response_model=TokenOut, status_code=201)
def register(data: RegisterIn, db: Session = Depends(get_db)):
    user = User(email=data.email, password_hash=hash_password(data.password))
    user.profile = Profile(
        **data.model_dump(exclude={"email", "password"}), age=age_from(data.date_of_birth)
    )
    db.add(user)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "An account with this email already exists.")
    return token_for(user)


@router.post("/login", response_model=TokenOut)
def login(data: LoginIn, request: Request, db: Session = Depends(get_db)):
    key = (request.client.host if request.client else "", data.email)
    login_limiter.check(key)
    user = db.scalar(select(User).where(User.email == data.email))
    ok = verify_password(user.password_hash if user else DUMMY_HASH, data.password)
    if not (user and ok and user.is_active):
        login_limiter.fail(key)
        raise HTTPException(401, "Wrong email or password.")
    login_limiter.reset(key)
    return token_for(user)
