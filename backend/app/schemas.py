import re
from datetime import date, datetime, time
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator

Gender = Literal["Male", "Female"]
AcademicLevel = Literal["High School", "Undergraduate", "Graduate"]
Platform = Literal[
    "Facebook",
    "LinkedIn",
    "Instagram",
    "Snapchat",
    "Twitter",
    "YouTube",
    "TikTok",
    "LINE",
    "KakaoTalk",
    "VKontakte",
    "WhatsApp",
    "WeChat",
]
Purpose = Literal["Networking", "Education", "Entertainment", "News"]
StressLevel = Literal["Low", "Medium", "High", "Very High"]
ActivityCategory = Literal[
    "study",
    "work",
    "exercise",
    "sleep",
    "screen_time",
    "social",
    "entertainment",
    "breaks",
    "other",
]
ConsentKind = Literal["privacy_policy", "research", "model_training"]
_NAME_OK = re.compile(r"^[^\W\d_]+(?:[ .'-][^\W\d_]+)*\.?$", re.UNICODE)


class APIModel(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid", from_attributes=True)


def _clean_name(value: str) -> str:
    value = " ".join(value.split())
    if not _NAME_OK.fullmatch(value):
        raise ValueError("Use letters, spaces, hyphens, apostrophes or dots only.")
    return value


class RegisterIn(APIModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    full_name: str = Field(min_length=2, max_length=60)
    accepted_privacy: Literal[True]

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        return value.lower()

    @field_validator("full_name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        return _clean_name(value)


class LoginIn(APIModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        return value.lower()


class EmailChangeIn(APIModel):
    email: EmailStr
    current_password: str = Field(min_length=1, max_length=128)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        return value.lower()


class PasswordChangeIn(APIModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)


class DeleteAccountIn(APIModel):
    password: str = Field(min_length=1, max_length=128)


class TokenOut(APIModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"


class ProfileUpdate(APIModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=60)
    gender: Gender | None = None
    academic_level: AcademicLevel | None = None
    sleep_goal_hours: float | None = Field(default=None, ge=3, le=14)
    focus_area: str | None = Field(default=None, max_length=60)
    finish_onboarding: bool = False

    @field_validator("full_name")
    @classmethod
    def validate_name(cls, value: str | None) -> str | None:
        return None if value is None else _clean_name(value)


class ProfileOut(APIModel):
    email: EmailStr
    member_since: datetime
    imported: bool
    full_name: str
    age: int | None = None
    date_of_birth: date | None = None
    gender: str | None = None
    country: str | None = None
    academic_level: str | None = None
    stress_level: str | None = None
    most_used_platform: str | None = None
    purpose_of_use: str | None = None
    avg_daily_usage_hours: float | None = None
    daily_unlocks: int | None = None
    study_hours: float | None = None
    physical_activity_hours: float | None = None
    sleep_hours_per_night: float | None = None
    onboarded: bool
    sleep_goal_hours: float | None = None
    focus_area: str | None = None
    is_admin: bool = False


class ProfileStateOut(APIModel):
    status: Literal["ready", "unverified"]
    profile: ProfileOut | None = None


class PredictIn(APIModel):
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
    stress_level: StressLevel

    @model_validator(mode="after")
    def validate_day_budget(self):
        total = self.study_hours + self.physical_activity_hours + self.sleep_hours_per_night
        if total > 24:
            raise ValueError("Study, activity and sleep cannot add up to more than 24 hours.")
        return self


class PredictionOut(APIModel):
    ok: Literal[True] = True
    submission_id: int
    score: float
    model_version: str
    created_at: datetime


class PredictionPersistIn(APIModel):
    features: PredictIn
    score: float = Field(ge=0, le=10)
    model_version: str = Field(min_length=1, max_length=64)


class HistoryItemOut(APIModel):
    id: int
    created_at: datetime
    prediction: float
    model_version: str
    features: dict[str, str | int | float]


class SupportActivityStatusIn(APIModel):
    status: Literal["pending", "completed", "skipped"]


class SupportFeedbackIn(APIModel):
    activity_id: int = Field(gt=0)
    rating: int = Field(ge=1, le=5)


class SupportActivityOut(APIModel):
    id: int
    action_id: str
    title: str
    suggestion: str
    cadence: str
    duration_minutes: int
    relevance_score: float
    personalization_basis: str
    drivers: list[str]
    adaptation_note: str | None
    status: Literal["pending", "completed", "skipped"]
    completed_at: datetime | None
    feedback_rating: int | None = None


class SupportScorePointOut(APIModel):
    score: float
    model_version: str
    predicted_at: datetime


class SupportPlanOut(APIModel):
    id: int
    status: Literal["active", "superseded"]
    current_score: float
    score_model_version: str
    recommendation_version: str
    created_at: datetime
    prediction_created_at: datetime
    recommendations: list[SupportActivityOut]
    daily_plan: list[str]
    weekly_plan: list[str]
    next_step: str | None
    context: dict[str, str | None]
    safety: dict[str, str]
    score_history: list[SupportScorePointOut]


class CheckinIn(APIModel):
    entry_date: date
    overall_score: int = Field(ge=1, le=10)
    mood: int = Field(ge=1, le=5)
    stress: int = Field(ge=1, le=5)
    anxiety: int = Field(ge=1, le=5)
    energy: int = Field(ge=1, le=5)
    sleep_quality: int = Field(ge=1, le=5)
    pressure: int = Field(ge=1, le=5)
    social: int = Field(ge=1, le=5)
    physical_activity: int = Field(ge=1, le=5)
    notes: str | None = Field(default=None, max_length=1000)


class ActivityIn(APIModel):
    entry_date: date
    category: ActivityCategory
    minutes: int = Field(ge=1, le=1440)
    sessions: int | None = Field(default=None, ge=0, le=5000)
    label: str | None = Field(default=None, max_length=60)
    notes: str | None = Field(default=None, max_length=500)


class ReminderSettingsIn(APIModel):
    daily_checkin: bool
    missing_entries: bool
    weekly_summary: bool
    authorization_expiry: bool
    reminder_time: time


class ConsentIn(APIModel):
    kind: ConsentKind
    granted: bool


class ConnectionIn(APIModel):
    app_name: str = Field(min_length=1, max_length=60)
    method: Literal["manual", "file_import"]


class CheckinOut(CheckinIn):
    id: str
    user_id: str
    source: str
    created_at: datetime
    updated_at: datetime


class ActivityOut(ActivityIn):
    id: str
    user_id: str
    source: str
    connection_id: str | None = None
    created_at: datetime
    updated_at: datetime


class ConnectionOut(ConnectionIn):
    id: str
    user_id: str
    status: Literal["connected", "disconnected"]
    consented_at: datetime
    disconnected_at: datetime | None = None
    created_at: datetime
    updated_at: datetime


class ConnectionStatusIn(APIModel):
    connected: bool


class UsageRow(APIModel):
    entry_date: date
    minutes: int = Field(ge=1, le=1440)
    sessions: int | None = Field(default=None, ge=0, le=5000)


class UsageImportIn(APIModel):
    rows: list[UsageRow] = Field(max_length=10000)
    source: Literal["manual", "import"] = "import"


class ReminderSettingsOut(ReminderSettingsIn):
    user_id: str
    created_at: datetime
    updated_at: datetime


class ReferralServiceOut(APIModel):
    id: str
    name: str
    service_type: str
    city_or_campus: str | None = None
    phone: str | None = None
    whatsapp: str | None = None
    email: EmailStr | None = None
    booking_url: str | None = None
    opening_hours: str | None = None
    cost: str | None = None
    languages: list[str]
    eligibility: str
    crisis_flag: bool
    last_verified: date | None = None
    notes: str | None = None
    sort_order: int
    is_active: bool


class ResearchDailyOut(APIModel):
    date: date
    avg_score: float
    entries: int


class ResearchOverviewOut(APIModel):
    participants: int
    research_consented: int
    training_eligible: int
    checkins_30d: int
    expected_30d: int
    checkins_total: int
    checkins_without_notes: int
    checkins_without_activity: int
    people_under_7_checkins: int
    daily: list[ResearchDailyOut]


class ResearchDatasetRow(APIModel):
    research_id: str
    entry_date: date
    overall_score: int
    mood: int
    stress: int
    anxiety: int
    energy: int
    sleep_quality: int
    pressure: int
    social: int
    physical_activity: int
    study_minutes: int
    work_minutes: int
    exercise_minutes: int
    sleep_minutes: int
    screen_time_minutes: int
    social_minutes: int
    entertainment_minutes: int
    breaks_minutes: int
    other_minutes: int
    model_training_allowed: bool

