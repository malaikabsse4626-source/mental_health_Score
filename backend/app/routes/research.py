from collections import defaultdict
from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import ADMIN_EMAILS
from ..db import get_db
from ..dependencies import get_current_user
from ..models import (
    ActivityEntry,
    AuditLog,
    Consent,
    DailyCheckin,
    Profile,
    ResearchId,
    User,
)
from ..schemas import ResearchDatasetRow, ResearchDailyOut, ResearchOverviewOut

router = APIRouter(prefix="/research", tags=["research"])
_ACTIVITY_CATEGORIES = (
    "study",
    "work",
    "exercise",
    "sleep",
    "screen_time",
    "social",
    "entertainment",
    "breaks",
    "other",
)


def _require_admin(user: User = Depends(get_current_user)) -> User:
    if not user.is_admin and user.email not in ADMIN_EMAILS:
        raise HTTPException(status_code=403, detail="Research access is restricted.")
    return user


def _current_consents(db: Session) -> dict[tuple[str, str], bool]:
    latest: dict[tuple[str, str], bool] = {}
    rows = db.scalars(select(Consent).order_by(Consent.created_at.desc())).all()
    for row in rows:
        latest.setdefault((row.user_id, row.kind), row.granted)
    return latest


@router.get("/overview", response_model=ResearchOverviewOut)
def research_overview(
    _admin: User = Depends(_require_admin),
    db: Session = Depends(get_db),
) -> ResearchOverviewOut:
    today = date.today()
    since = today - timedelta(days=30)
    profiles = list(db.scalars(select(Profile)).all())
    onboarded = [profile for profile in profiles if profile.onboarded_at is not None]
    current = _current_consents(db)
    research_users = {
        user_id
        for (user_id, kind), granted in current.items()
        if kind == "research" and granted
    }
    training_users = {
        user_id
        for (user_id, kind), granted in current.items()
        if kind == "model_training" and granted
    }
    checkins = (
        list(
            db.scalars(
                select(DailyCheckin).where(DailyCheckin.user_id.in_(research_users))
            ).all()
        )
        if research_users
        else []
    )
    activity_days = (
        set(
            db.execute(
                select(ActivityEntry.user_id, ActivityEntry.entry_date)
                .where(ActivityEntry.user_id.in_(research_users))
                .distinct()
            ).all()
        )
        if research_users
        else set()
    )
    checkin_counts: dict[str, int] = defaultdict(int)
    daily_scores: dict[date, list[int]] = defaultdict(list)
    for row in checkins:
        checkin_counts[row.user_id] += 1
        if row.user_id in research_users and row.entry_date >= since:
            daily_scores[row.entry_date].append(row.overall_score)

    expected = 0
    for profile in onboarded:
        if profile.user_id not in research_users:
            continue
        start = profile.onboarded_at.date()
        expected += min(30, max(0, (today - start).days + 1))

    return ResearchOverviewOut(
        participants=sum(1 for profile in onboarded if profile.user_id in research_users),
        research_consented=len(research_users),
        training_eligible=len(research_users & training_users),
        checkins_30d=sum(1 for row in checkins if row.entry_date >= since),
        expected_30d=expected,
        checkins_total=len(checkins),
        checkins_without_notes=sum(1 for row in checkins if row.notes is None),
        checkins_without_activity=sum(
            1 for row in checkins if (row.user_id, row.entry_date) not in activity_days
        ),
        people_under_7_checkins=sum(
            1 for profile in onboarded if checkin_counts[profile.user_id] < 7
        ),
        daily=[
            ResearchDailyOut(
                date=day,
                avg_score=round(sum(scores) / len(scores), 2),
                entries=len(scores),
            )
            for day, scores in sorted(daily_scores.items())
        ],
    )


@router.get("/dataset", response_model=list[ResearchDatasetRow])
def research_dataset(
    admin: User = Depends(_require_admin),
    db: Session = Depends(get_db),
) -> list[ResearchDatasetRow]:
    current = _current_consents(db)
    research_users = {
        user_id
        for (user_id, kind), granted in current.items()
        if kind == "research" and granted
    }
    if not research_users:
        return []

    rows = list(
        db.scalars(
            select(DailyCheckin)
            .where(DailyCheckin.user_id.in_(research_users))
            .order_by(DailyCheckin.entry_date.desc())
            .limit(1000)
        ).all()
    )
    for user_id in research_users:
        if db.get(ResearchId, user_id) is None:
            db.add(ResearchId(user_id=user_id))
    db.flush()
    research_ids = {
        row.user_id: row.research_id
        for row in db.scalars(select(ResearchId).where(ResearchId.user_id.in_(research_users))).all()
    }

    activities = list(
        db.scalars(
            select(ActivityEntry)
            .where(
                ActivityEntry.user_id.in_(research_users),
                ActivityEntry.entry_date >= min(row.entry_date for row in rows),
                ActivityEntry.entry_date <= max(row.entry_date for row in rows),
            )
            .limit(50000)
        ).all()
    ) if rows else []
    minutes_by_day: dict[tuple[str, date], dict[str, int]] = defaultdict(
        lambda: defaultdict(int)
    )
    for activity in activities:
        minutes_by_day[(activity.user_id, activity.entry_date)][activity.category] += activity.minutes

    training = {
        user_id: current.get((user_id, "model_training"), False)
        for user_id in research_users
    }
    result = [
        ResearchDatasetRow(
            research_id=research_ids[row.user_id],
            entry_date=row.entry_date,
            overall_score=row.overall_score,
            mood=row.mood,
            stress=row.stress,
            anxiety=row.anxiety,
            energy=row.energy,
            sleep_quality=row.sleep_quality,
            pressure=row.pressure,
            social=row.social,
            physical_activity=row.physical_activity,
            **{
                f"{category}_minutes": minutes_by_day[(row.user_id, row.entry_date)].get(
                    category, 0
                )
                for category in _ACTIVITY_CATEGORIES
            },
            model_training_allowed=training[row.user_id],
        )
        for row in rows
    ]
    db.add(
        AuditLog(
            user_id=admin.id,
            action="export",
            entity="research_dataset",
            entity_id=None,
        )
    )
    db.commit()
    return result
