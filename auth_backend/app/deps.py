import jwt
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from .db import get_db
from .models import User
from .security import decode_access_token

_bearer = HTTPBearer(auto_error=False)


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
