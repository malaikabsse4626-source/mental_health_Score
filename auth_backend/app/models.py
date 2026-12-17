from datetime import date, datetime, timezone

from sqlalchemy import JSON, Date, DateTime, Float, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(254), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    is_active: Mapped[bool] = mapped_column(default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    # Raised on every password change, which logs out all older tokens.
    token_version: Mapped[int] = mapped_column(Integer, default=0, server_default="0")

    profile: Mapped["Profile"] = relationship(
        back_populates="user", uselist=False, cascade="all, delete-orphan"
    )
    submissions: Mapped[list["Submission"]] = relationship(
        back_populates="user", cascade="all, delete-orphan", order_by="Submission.id.desc()"
    )


class Profile(Base):
    __tablename__ = "profiles"

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    full_name: Mapped[str] = mapped_column(String(60))
    age: Mapped[int] = mapped_column(Integer)
    gender: Mapped[str | None] = mapped_column(String(10), nullable=True)
    country: Mapped[str | None] = mapped_column(String(56), nullable=True)
    academic_level: Mapped[str | None] = mapped_column(String(20), nullable=True)
    date_of_birth: Mapped[date | None] = mapped_column(Date, nullable=True)

    # Latest habits: filled by each prediction and editable on the profile page.
    stress_level: Mapped[str | None] = mapped_column(String(10), nullable=True)
    most_used_platform: Mapped[str | None] = mapped_column(String(20), nullable=True)
    purpose_of_use: Mapped[str | None] = mapped_column(String(20), nullable=True)
    avg_daily_usage_hours: Mapped[float | None] = mapped_column(Float, nullable=True)
    daily_unlocks: Mapped[int | None] = mapped_column(Integer, nullable=True)
    study_hours: Mapped[float | None] = mapped_column(Float, nullable=True)
    physical_activity_hours: Mapped[float | None] = mapped_column(Float, nullable=True)
    sleep_hours_per_night: Mapped[float | None] = mapped_column(Float, nullable=True)

    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    user: Mapped[User] = relationship(back_populates="profile")


class Submission(Base):
    """One prediction request. `features` is JSON so the input schema can evolve;
    move to typed columns before you start training on this table."""

    __tablename__ = "submissions"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    features: Mapped[dict] = mapped_column(JSON)
    prediction: Mapped[float] = mapped_column(Float)
    model_version: Mapped[str] = mapped_column(String(32))

    user: Mapped[User] = relationship(back_populates="submissions")
