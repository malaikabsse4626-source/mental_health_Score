import re
import datetime as dt
from typing import Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator
from .catalog import PROVIDERS, SCOPES

# Tiny denylist. For real use, check against a breached-password service (e.g. HIBP k-anonymity API).
COMMON_PASSWORDS = {
    "password123", "password1234", "1234567890", "12345678910", "qwertyuiop",
    "qwerty12345", "iloveyou123", "admin12345", "welcome1234", "letmein1234",
}
_NAME_OK = re.compile(r"^[^\W\d_]+(?:[ .'\-][^\W\d_]+)*\.?$", re.UNICODE)

class _Base(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")

def _blank_to_none(v):
    return None if isinstance(v, str) and v.strip() == "" else v

def check_password(pw: str, email: str = "") -> str:
    if not all(re.search(p, pw) for p in (r"[A-Z]", r"[a-z]", r"\d", r"[^A-Za-z0-9]")):
        raise ValueError("Password needs a capital letter, a small letter, a number and a symbol.")
    if pw.lower() in COMMON_PASSWORDS:
        raise ValueError("That password is too common. Choose another.")
    local = email.split("@")[0]
    if len(local) >= 4 and local in pw.lower():
        raise ValueError("Password must not contain your email name.")
    return pw

# ---------- Auth ----------
class RegisterIn(_Base):
    email: EmailStr
    password: str = Field(min_length=10, max_length=128)
    accept_privacy: bool

    @field_validator("email")
    @classmethod
    def _lower(cls, v: str) -> str:
        return v.lower()

    @model_validator(mode="after")
    def _rules(self):
        if not self.accept_privacy:
            raise ValueError("You must accept the Privacy Policy to create an account.")
        check_password(self.password, self.email)
        return self

class LoginIn(_Base):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)

    @field_validator("email")
    @classmethod
    def _lower(cls, v: str) -> str:
        return v.lower()

class ForgotIn(_Base):
    email: EmailStr

    @field_validator("email")
    @classmethod
    def _lower(cls, v: str) -> str:
        return v.lower()

class ResetIn(_Base):
    token: str = Field(min_length=20, max_length=200)
    new_password: str = Field(min_length=10, max_length=128)

    @field_validator("new_password")
    @classmethod
    def _pw(cls, v: str) -> str:
        return check_password(v)

class PasswordChangeIn(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=10, max_length=128)

class DeleteAccountIn(_Base):
    password: str = Field(min_length=1, max_length=128)

# ---------- Onboarding ----------
Occupation = Literal["student", "working", "both", "other"]
AcademicLevel = Literal["High School", "Undergraduate", "Graduate"]
Gender = Literal["Female", "Male", "Non-binary", "Prefer not to say"]

class OnboardingIn(_Base):
    display_name: str = Field(min_length=2, max_length=40)
    occupation: Occupation
    academic_level: AcademicLevel | None = None
    gender: Gender | None = None
    sleep_goal_hours: float = Field(default=8.0, ge=4, le=12)
    timezone: str = "UTC"

    _blank = field_validator("academic_level", "gender", mode="before")(_blank_to_none)

    @field_validator("display_name")
    @classmethod
    def _name(cls, v: str) -> str:
        v = " ".join(v.split())
        if not _NAME_OK.match(v):
            raise ValueError("Use letters, spaces, hyphens, apostrophes or dots only.")
        return v

    @field_validator("timezone")
    @classmethod
    def _tz(cls, v: str) -> str:
        try:
            ZoneInfo(v)
        except (ZoneInfoNotFoundError, ValueError, OSError):
            raise ValueError("Unknown time zone.")
        return v

# ---------- Consent ----------
class ConsentIn(_Base):
    consent_type: Literal["privacy_policy", "research_data", "model_training"]
    granted: bool

# ---------- Check-in and activities ----------
class CheckinIn(_Base):
    date: dt.date | None = None
    overall_score: int = Field(ge=1, le=10)
    mood: int | None = Field(default=None, ge=1, le=5)
    stress: int | None = Field(default=None, ge=1, le=5)
    anxiety: int | None = Field(default=None, ge=1, le=5)
    energy: int | None = Field(default=None, ge=1, le=5)
    sleep_quality: int | None = Field(default=None, ge=1, le=5)
    work_pressure: int | None = Field(default=None, ge=1, le=5)
    social_interaction: int | None = Field(default=None, ge=1, le=5)
    physical_activity: int | None = Field(default=None, ge=1, le=5)
    notes: str | None = Field(default=None, max_length=500)

    _blank = field_validator("notes", mode="before")(_blank_to_none)

class ActivityIn(_Base):
    date: dt.date | None = None
    study_minutes: float | None = Field(default=None, ge=0, le=1440)
    work_minutes: float | None = Field(default=None, ge=0, le=1440)
    exercise_minutes: float | None = Field(default=None, ge=0, le=1440)
    sleep_hours: float | None = Field(default=None, ge=0, le=24)
    screen_minutes: float | None = Field(default=None, ge=0, le=1440)
    social_minutes: float | None = Field(default=None, ge=0, le=1440)
    entertainment_minutes: float | None = Field(default=None, ge=0, le=1440)
    break_minutes: float | None = Field(default=None, ge=0, le=1440)
    other_minutes: float | None = Field(default=None, ge=0, le=1440)
    other_notes: str | None = Field(default=None, max_length=200)

    _blank = field_validator("other_notes", mode="before")(_blank_to_none)

class RecordPatch(_Base):
    value: float | None = None
    notes: str | None = Field(default=None, max_length=500)

# ---------- Connections ----------
class ConnectIn(_Base):
    provider: str
    consent: bool
    scopes: list[str] = Field(min_length=1)

    @model_validator(mode="after")
    def _ok(self):
        if self.provider not in PROVIDERS:
            raise ValueError("Unsupported app.")
        if not self.consent:
            raise ValueError("Consent is required to connect an app.")
        bad = [s for s in self.scopes if s not in SCOPES]
        if bad:
            raise ValueError("Unknown data type requested.")
        return self

class ImportRow(_Base):
    date: dt.date
    usage_minutes: float | None = Field(default=None, ge=0, le=1440)
    sessions: float | None = Field(default=None, ge=0, le=5000)
    peak_hour: float | None = Field(default=None, ge=0, le=23)

class ImportIn(_Base):
    rows: list[ImportRow] = Field(min_length=1, max_length=800)

# ---------- Notifications ----------
class NotificationPrefIn(_Base):
    daily_reminder: bool
    reminder_time: str = Field(pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    missing_entries: bool
    weekly_summary: bool
    expiry_alerts: bool
    browser_alerts: bool

