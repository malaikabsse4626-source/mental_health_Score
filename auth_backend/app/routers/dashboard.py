"""Dashboard and reports. Everything is descriptive: possible patterns, never diagnoses."""
from datetime import timedelta

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .. import analytics as A
from ..catalog import ACTIVITY, MENTAL, NOT_DIAGNOSIS
from ..db import get_db
from ..deps import current_user, today_for
from ..models import Notification, OnboardingProfile, User
from ..services import expire_connections

router = APIRouter(tags=["dashboard"])

CHANGE_KEYS = [("overall_score", "Overall score", True), ("mood", "Mood", True), ("stress", "Stress", False),
               ("anxiety", "Anxiety", False), ("sleep_hours", "Sleep (hours)", True), ("screen_minutes", "Screen time (min)", False)]


def _change(table, end, key, label, higher_is_better):
    cur, prev = A.window_mean(table, key, end, 7), A.window_mean(table, key, end, 7, offset=7)
    delta = None if cur is None or prev is None else round(cur - prev, 2)
    return {"key": key, "label": label, "current": cur, "previous": prev, "delta": delta,
            "direction": None if not delta else ("up" if delta > 0 else "down"),
            "better": None if not delta else (delta > 0) == higher_is_better}


@router.get("/dashboard")
def dashboard(user: User = Depends(current_user), db: Session = Depends(get_db)):
    expire_connections(db, user.id)
    today = today_for(db, user)
    table = A.daily_table(db, user.id, today - timedelta(days=200), today)
    row = table.get(today, {})
    prof = db.get(OnboardingProfile, user.id)
    last_day = max((d for d, v in table.items() if "overall_score" in v), default=None)
    sleep7 = A.column(table, "sleep_hours", today - timedelta(days=6), today)
    goal = prof.sleep_goal_hours if prof else 8
    activity7 = {k: A.window_mean(table, k, today, 7) for k in ACTIVITY}
    unread = db.scalar(select(func.count()).select_from(Notification).where(
        Notification.user_id == user.id, Notification.read_at.is_(None)))
    db.commit()
    return {
        "name": prof.display_name if prof else None, "today": today.isoformat(),
        "checked_in_today": "overall_score" in row,
        "today_values": {k: v for k, v in row.items() if k in MENTAL or k in ACTIVITY},
        "current_score": {"value": table[last_day]["overall_score"], "date": last_day.isoformat()} if last_day else None,
        "mood_stress": {k: A.window_mean(table, k, today, 7) for k in ("mood", "stress", "anxiety", "energy")},
        "sleep": {"avg_hours_7d": A.avg(sleep7), "avg_quality_7d": A.window_mean(table, "sleep_quality", today, 7),
                  "goal_hours": goal, "nights_met_goal": sum(1 for h in sleep7 if h >= goal), "nights_logged": len(sleep7)},
        "activity": {"avg_7d": activity7, "today": {k: row.get(k) for k in ACTIVITY}},
        "apps": A.app_usage(db, user.id, today, 7),
        "recent_changes": [_change(table, today, *c) for c in CHANGE_KEYS],
        "missing_days": A.missing_days(table, today, 14), "streak": A.streak(table, today),
        "trend_daily": [{"date": (today - timedelta(days=i)).isoformat(),
                         "value": table.get(today - timedelta(days=i), {}).get("overall_score")} for i in range(29, -1, -1)],
        "trend_weekly": A.weekly_averages(table, "overall_score", today, 12),
        "trend_monthly": A.monthly_averages(table, "overall_score", today, 6),
        "guidance": A.guidance(table, today), "unread_notifications": unread, "notice": NOT_DIAGNOSIS,
    }


@router.get("/reports")
def reports(days: int = Query(default=90, ge=14, le=365), user: User = Depends(current_user), db: Session = Depends(get_db)):
    today = today_for(db, user)
    start = today - timedelta(days=days - 1)
    table = A.daily_table(db, user.id, today - timedelta(days=400), today)
    keys = ["overall_score", "mood", "stress", "anxiety", "energy", "sleep_hours", "screen_minutes", "work_pressure"]
    return {
        "start": start.isoformat(), "end": today.isoformat(), "days": days,
        "days_with_checkin": len(A.column(table, "overall_score", start, today)),
        "daily": [{"date": d.isoformat(), **{k: v.get(k) for k in keys}}
                  for d, v in sorted(table.items()) if start <= d <= today],
        "weekly": {k: A.weekly_averages(table, k, today, max(4, min(52, days // 7 + 1)))
                   for k in ("overall_score", "mood", "stress", "sleep_hours", "screen_minutes")},
        "monthly": {k: A.monthly_averages(table, k, today, max(3, min(12, days // 30 + 1)))
                    for k in ("overall_score", "mood", "stress", "sleep_hours", "screen_minutes")},
        "relationships": A.relationships(table, start, today),
        "baseline": A.baseline_change(table, today),
        "guidance": A.guidance(table, today), "notice": NOT_DIAGNOSIS,
    }
