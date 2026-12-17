import re
from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator

Gender = Literal["Male", "Female"]
AcademicLevel = Literal["High School", "Undergraduate", "Graduate"]
Platform = Literal[
    "Facebook", "LinkedIn", "Instagram", "Snapchat", "Twitter", "YouTube",
    "TikTok", "LINE", "KakaoTalk", "VKontakte", "WhatsApp", "WeChat",
]
Purpose = Literal["Networking", "Education", "Entertainment", "News"]
Stress = Literal["Low", "Medium", "High", "Very High"]

# Tiny denylist. For real use, check against a breached-password service (e.g. HIBP k-anonymity API).
COMMON_PASSWORDS = {
    "password123", "password1234", "1234567890", "12345678910", "qwertyuiop",
    "qwerty12345", "iloveyou123", "admin12345", "welcome1234", "letmein1234",
}

_NAME_OK = re.compile(r"^[^\W\d_]+(?:[ .'\-][^\W\d_]+)*\.?$", re.UNICODE)


class _Base(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)


def _check_name(v: str) -> str:
    v = " ".join(v.split())
    if not _NAME_OK.match(v):
        raise ValueError("Use letters, spaces, hyphens, apostrophes or dots only.")
    return v


def _blank_to_none(v):
    return None if isinstance(v, str) and v.strip() == "" else v


def age_from(dob: date) -> int:
    today = date.today()
    return today.year - dob.year - ((today.month, today.day) < (dob.month, dob.day))


def _check_dob(v: date | None) -> date | None:
    if v is not None and not 18 <= age_from(v) <= 100:
        raise ValueError("You must be between 18 and 100 years old.")
    return v


def _check_password(pw: str, email: str) -> None:
    if not all(re.search(p, pw) for p in (r"[A-Z]", r"[a-z]", r"\d", r"[^A-Za-z0-9]")):
        raise ValueError("Password needs a capital letter, a small letter, a number and a symbol.")
    if pw.lower() in COMMON_PASSWORDS:
        raise ValueError("That password is too common. Choose another.")
    local = email.split("@")[0]
    if len(local) >= 4 and local in pw.lower():
        raise ValueError("Password must not contain your email name.")


# ---------- Auth ----------
class RegisterIn(_Base):
    email: EmailStr
    password: str = Field(min_length=10, max_length=128)
    full_name: str = Field(min_length=2, max_length=60)
    date_of_birth: date
    gender: Gender | None = None
    country: str = Field(min_length=2, max_length=56)
    academic_level: AcademicLevel

    _blank = field_validator("gender", mode="before")(_blank_to_none)
    _dob = field_validator("date_of_birth")(_check_dob)

    @field_validator("email")
    @classmethod
    def _lower_email(cls, v: str) -> str:
        return v.lower()

    @field_validator("full_name")
    @classmethod
    def _name(cls, v: str) -> str:
        return _check_name(v)

    @model_validator(mode="after")
    def _password_rules(self):
        _check_password(self.password, self.email)
        return self


class LoginIn(_Base):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)

    @field_validator("email")
    @classmethod
    def _lower_email(cls, v: str) -> str:
        return v.lower()


class DeleteAccountIn(_Base):
    password: str = Field(min_length=1, max_length=128)


# ---------- Profile ----------
class ProfileUpdate(_Base):
    """Only the fields that are sent get changed. A blank value clears an optional field."""

    full_name: str | None = Field(default=None, min_length=2, max_length=60)
    date_of_birth: date | None = None
    gender: Gender | None = None
    country: str | None = Field(default=None, max_length=56)
    academic_level: AcademicLevel | None = None
    stress_level: Stress | None = None
    most_used_platform: Platform | None = None
    purpose_of_use: Purpose | None = None
    avg_daily_usage_hours: float | None = Field(default=None, ge=0, le=24)
    daily_unlocks: int | None = Field(default=None, ge=0, le=2000)
    study_hours: float | None = Field(default=None, ge=0, le=24)
    physical_activity_hours: float | None = Field(default=None, ge=0, le=24)
    sleep_hours_per_night: float | None = Field(default=None, ge=0, le=24)

    _blank = field_validator("*", mode="before")(_blank_to_none)
    _dob = field_validator("date_of_birth")(_check_dob)

    @field_validator("full_name")
    @classmethod
    def _name(cls, v: str | None) -> str | None:
        return None if v is None else _check_name(v)


class EmailChangeIn(_Base):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)

    @field_validator("email")
    @classmethod
    def _lower_email(cls, v: str) -> str:
        return v.lower()


class PasswordChangeIn(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=10, max_length=128)


class ProfileOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    full_name: str
    age: int
    date_of_birth: date | None
    gender: str | None
    country: str | None
    academic_level: str | None
    stress_level: str | None
    most_used_platform: str | None
    purpose_of_use: str | None
    avg_daily_usage_hours: float | None
    daily_unlocks: int | None
    study_hours: float | None
    physical_activity_hours: float | None
    sleep_hours_per_night: float | None

    @model_validator(mode="after")
    def _current_age(self):
        if self.date_of_birth:
            self.age = age_from(self.date_of_birth)
        return self


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    email: str
    created_at: datetime
    profile: ProfileOut


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


# ---------- Prediction ----------
class PredictIn(_Base):
    """Same fields as your original StudentData. Age is limited to 18-24 because that is the
    range the model was trained on; a random forest cannot extrapolate beyond it."""

    age: int = Field(ge=18, le=24)
    gender: Gender
    country: str = Field(min_length=1, max_length=56)
    academic_level: AcademicLevel
    most_used_platform: Platform
    purpose_of_use: Purpose
    avg_daily_usage_hours: float = Field(ge=0, le=24)
    daily_unlocks: int = Field(ge=0, le=2000)
    study_hours: float = Field(ge=0, le=24)
    physical_activity_hours: float = Field(ge=0, le=24)
    sleep_hours_per_night: float = Field(ge=0, le=24)
    stress_level: Stress

    @model_validator(mode="after")
    def _time_budget(self):
        total = self.study_hours + self.physical_activity_hours + self.sleep_hours_per_night
        if total > 24:
            raise ValueError(
                f"Study, activity and sleep add up to {total:.1f} hours, which is more than a day."
            )
        return self


class PredictOut(BaseModel):
    submission_id: int
    predicted_mental_health_score: float
    model_version: str
    created_at: datetime


class SubmissionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    created_at: datetime
    prediction: float
    model_version: str
    features: dict
