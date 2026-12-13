"""All configuration comes from environment variables (see .env.example)."""
import logging
import os
import secrets
from pathlib import Path

log = logging.getLogger("app")


def _normalize_db_url(url: str) -> str:
    """Accept the URL exactly as Neon/Supabase/Render show it and make SQLAlchemy use psycopg 3."""
    if url.startswith("postgres://"):
        url = "postgresql://" + url[len("postgres://"):]
    if url.startswith("postgresql://"):
        url = "postgresql+psycopg://" + url[len("postgresql://"):]
    return url


DATABASE_URL = _normalize_db_url(os.getenv("DATABASE_URL", "sqlite:///./dev.db"))

SECRET_KEY = os.getenv("SECRET_KEY", "")
if not SECRET_KEY:
    # Dev convenience only: every restart invalidates all tokens. Set SECRET_KEY in production.
    SECRET_KEY = secrets.token_urlsafe(48)
    log.warning("SECRET_KEY is not set; using a random one. All logins reset on restart.")

ACCESS_TOKEN_MINUTES = int(os.getenv("ACCESS_TOKEN_MINUTES", "60"))

# Exact origins of your deployed frontend. Never "*" in production.
CORS_ORIGINS = [
    o.strip()
    for o in os.getenv("CORS_ORIGINS", "http://localhost:5500,http://127.0.0.1:5500").split(",")
    if o.strip()
]

MODEL_PATH = os.getenv("MODEL_PATH", str(Path(__file__).resolve().parent.parent / "Mental_Health_Model.pkl"))

LOGIN_MAX_FAILURES = int(os.getenv("LOGIN_MAX_FAILURES", "5"))
LOGIN_WINDOW_SECONDS = int(os.getenv("LOGIN_WINDOW_SECONDS", "900"))
