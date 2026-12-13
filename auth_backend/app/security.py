import threading
import time
from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError
from fastapi import HTTPException

from .config import ACCESS_TOKEN_MINUTES, LOGIN_MAX_FAILURES, LOGIN_WINDOW_SECONDS, SECRET_KEY

_ph = PasswordHasher()  # argon2id with library defaults
# Verified against when the email is unknown, so "no such user" costs the same time as "wrong password".
DUMMY_HASH = _ph.hash("not-a-real-password")


def hash_password(password: str) -> str:
    return _ph.hash(password)


def verify_password(stored_hash: str, password: str) -> bool:
    try:
        return _ph.verify(stored_hash, password)
    except (VerificationError, InvalidHashError):
        return False


def create_access_token(user_id: int, version: int = 0) -> str:
    now = datetime.now(timezone.utc)
    payload = {"sub": str(user_id), "ver": version, "iat": now, "exp": now + timedelta(minutes=ACCESS_TOKEN_MINUTES)}
    return jwt.encode(payload, SECRET_KEY, algorithm="HS256")


def decode_access_token(token: str) -> dict:
    # algorithms is pinned so a token cannot pick its own (e.g. "none").
    return jwt.decode(token, SECRET_KEY, algorithms=["HS256"], options={"require": ["exp", "sub"]})


class LoginLimiter:
    """In-memory failed-login limiter keyed by (client ip, email).

    Limits: it is per process (several workers = several counters) and resets on restart.
    For real traffic put the limit at the edge (Cloudflare) or in Redis."""

    def __init__(self, max_failures: int, window: int):
        self.max, self.window = max_failures, window
        self._hits: dict[tuple, deque] = defaultdict(deque)
        self._lock = threading.Lock()

    def _prune(self, q: deque, now: float):
        while q and now - q[0] > self.window:
            q.popleft()

    def check(self, key: tuple):
        now = time.monotonic()
        with self._lock:
            q = self._hits[key]
            self._prune(q, now)
            if len(q) >= self.max:
                retry = int(self.window - (now - q[0])) + 1
                raise HTTPException(
                    status_code=429,
                    detail="Too many failed attempts. Try again later.",
                    headers={"Retry-After": str(retry)},
                )

    def fail(self, key: tuple):
        with self._lock:
            self._hits[key].append(time.monotonic())

    def reset(self, key: tuple):
        with self._lock:
            self._hits.pop(key, None)


login_limiter = LoginLimiter(LOGIN_MAX_FAILURES, LOGIN_WINDOW_SECONDS)
