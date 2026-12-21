import logging
import os
import secrets

log = logging.getLogger("backend")


def _database_url() -> str:
    value = os.getenv("DATABASE_URL", "sqlite:///./backend/dev.db").strip()
    if not value:
        raise RuntimeError("DATABASE_URL must not be empty.")
    if value.startswith("postgres://"):
        value = "postgresql://" + value[len("postgres://") :]
    if value.startswith("postgresql://"):
        value = "postgresql+psycopg://" + value[len("postgresql://") :]
    return value


DATABASE_URL = _database_url()

APP_ENV = os.getenv("APP_ENV", "development").strip().lower()
SECRET_KEY = os.getenv("SECRET_KEY", "").strip()
if not SECRET_KEY:
    if APP_ENV == "production":
        raise RuntimeError("SECRET_KEY is required when APP_ENV=production.")
    SECRET_KEY = secrets.token_urlsafe(48)
    log.warning("SECRET_KEY is unset; local development tokens expire when the server restarts.")

ACCESS_TOKEN_MINUTES = int(os.getenv("ACCESS_TOKEN_MINUTES", "60"))
if ACCESS_TOKEN_MINUTES < 1:
    raise RuntimeError("ACCESS_TOKEN_MINUTES must be a positive integer.")

LOGIN_MAX_FAILURES = int(os.getenv("LOGIN_MAX_FAILURES", "5"))
LOGIN_WINDOW_SECONDS = int(os.getenv("LOGIN_WINDOW_SECONDS", "900"))
if LOGIN_MAX_FAILURES < 1 or LOGIN_WINDOW_SECONDS < 1:
    raise RuntimeError("Login rate-limit values must be positive integers.")

CORS_ORIGINS = [
    origin.strip().rstrip("/")
    for origin in os.getenv(
        "CORS_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173,"
        "http://localhost:8080,http://127.0.0.1:8080,"
        "http://localhost:8081,http://127.0.0.1:8081",
    ).split(",")
    if origin.strip()
]

INTERNAL_API_KEY = os.getenv("INTERNAL_API_KEY", "").strip()
if not INTERNAL_API_KEY:
    if APP_ENV == "production":
        raise RuntimeError("INTERNAL_API_KEY is required when APP_ENV=production.")
    INTERNAL_API_KEY = "local-development-only-inference-key"
    log.warning("INTERNAL_API_KEY is using its development-only default.")

ADMIN_EMAILS = {
    value.strip().lower()
    for value in os.getenv("ADMIN_EMAILS", "").split(",")
    if value.strip()
}
