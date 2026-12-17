"""All configuration comes from environment variables (see .env.example)."""
import logging
import os
import secrets

log = logging.getLogger("app")


def _normalize_db_url(url: str) -> str:
    """Accept the URL exactly as Neon/Supabase/Render show it and make SQLAlchemy use psycopg 3."""
    if url.startswith("postgres://"):
        url = "postgresql://" + url[len("postgres://"):]
    if url.startswith("postgresql://"):
        url = "postgresql+psycopg://" + url[len("postgresql://"):]
    return url


def _csv_set(name: str) -> set[str]:
    return {x.strip().lower() for x in os.getenv(name, "").split(",") if x.strip()}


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
FRONTEND_URL = os.getenv("FRONTEND_URL", CORS_ORIGINS[0] if CORS_ORIGINS else "http://localhost:5500").rstrip("/")

LOGIN_MAX_FAILURES = int(os.getenv("LOGIN_MAX_FAILURES", "5"))
LOGIN_WINDOW_SECONDS = int(os.getenv("LOGIN_WINDOW_SECONDS", "900"))

# Roles are granted by listing an email here (comma separated). There is no sign-up path to a role.
ADMIN_EMAILS = _csv_set("ADMIN_EMAILS")
RESEARCHER_EMAILS = _csv_set("RESEARCHER_EMAILS")

# Password-reset email. If SMTP_HOST is empty the reset link is written to the server log instead.
SMTP_HOST = os.getenv("SMTP_HOST", "")
SMTP_PORT = int(os.getenv("SMTP_PORT", "587"))
SMTP_USER = os.getenv("SMTP_USER", "")
SMTP_PASSWORD = os.getenv("SMTP_PASSWORD", "")
MAIL_FROM = os.getenv("MAIL_FROM", SMTP_USER or "no-reply@example.com")
RESET_TOKEN_MINUTES = int(os.getenv("RESET_TOKEN_MINUTES", "30"))

# Bump when the privacy policy changes: users are asked to accept the new version.
CONSENT_VERSION = os.getenv("CONSENT_VERSION", "2026-12")

# Research rules
MIN_GROUP_SIZE = int(os.getenv("MIN_GROUP_SIZE", "5"))   # no aggregate or export below this many consenting users
MIN_DAYS_FOR_TRAINING = int(os.getenv("MIN_DAYS_FOR_TRAINING", "14"))
MIN_COMPLETENESS = float(os.getenv("MIN_COMPLETENESS", "0.7"))

# A connected app's authorization lapses after this many days unless the user renews it.
CONNECTION_VALID_DAYS = int(os.getenv("CONNECTION_VALID_DAYS", "90"))
