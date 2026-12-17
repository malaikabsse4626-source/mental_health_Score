"""Optional reminders. There is no background scheduler on this host, so due reminders are created when
the app asks for them. They show in the app; a browser alert is shown only while a tab is open."""
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import analytics as A
from ..audit import log
from ..db import get_db
from ..deps import current_user, today_for, user_tz
from ..models import ConnectedApp, Notification, NotificationPreference, User, aware, utcnow
from ..schemas import NotificationPrefIn
from ..services import expire_connections

router = APIRouter(prefix="/notifications", tags=["notifications"])


def _prefs(db: Session, user: User) -> NotificationPreference:
    p = db.get(NotificationPreference, user.id)
    if p is None:
        p = NotificationPreference(user_id=user.id)
        db.add(p)
        db.flush()
    return p


def _add(db, user, kind, title, body, key):
    if db.scalar(select(Notification.id).where(Notification.user_id == user.id, Notification.dedupe_key == key)):
        return
    db.add(Notification(user_id=user.id, kind=kind, title=title, body=body, dedupe_key=key))


def generate_due(db: Session, user: User) -> None:
    p = _prefs(db, user)
    tz = user_tz(db, user)
    now_local = datetime.now(timezone.utc).astimezone(tz)
    today = today_for(db, user)
    table = A.daily_table(db, user.id, today - timedelta(days=30), today)
    done_today = "overall_score" in table.get(today, {})
    if p.daily_reminder and not done_today and now_local.strftime("%H:%M") >= p.reminder_time:
        _add(db, user, "daily", "Time for your check-in", "It takes under a minute. How are you today?", f"daily:{today}")
    if p.missing_entries:
        gone = [d for d in A.missing_days(table, today, 3)]
        if len(gone) >= 2:
            _add(db, user, "missing", "A few days are empty",
                 f"You have no check-in for {len(gone)} of the last 3 days. You can still fill them in.", f"missing:{today}")
    if p.weekly_summary:
        monday = today - timedelta(days=today.weekday())
        last_week = A.column(table, "overall_score", monday - timedelta(days=7), monday - timedelta(days=1))
        if last_week:
            iso = (monday - timedelta(days=7)).isocalendar()
            _add(db, user, "weekly", "Your weekly summary",
                 f"Last week you checked in {len(last_week)} times and your average score was {A.avg(last_week)} out of 10. "
                 "Open Reports to see the patterns.", f"weekly:{iso[0]}-{iso[1]}")
    if p.expiry_alerts:
        expire_connections(db, user.id)
        now = utcnow()
        for c in db.scalars(select(ConnectedApp).where(ConnectedApp.user_id == user.id, ConnectedApp.status != "disconnected")):
            left = aware(c.expires_at) - now
            if c.status == "expired":
                _add(db, user, "expiry", f"{c.provider.title()} access ended",
                     "The permission you gave has expired, so no new data can be imported. Renew it on the Connections page.",
                     f"expired:{c.id}:{c.expires_at.date()}")
            elif left <= timedelta(days=7):
                _add(db, user, "expiry", f"{c.provider.title()} access ends soon",
                     f"Your permission ends in {max(left.days, 0)} days. Renew it if you want to keep importing.",
                     f"expiry:{c.id}:{c.expires_at.date()}")


@router.get("")
def list_notifications(user: User = Depends(current_user), db: Session = Depends(get_db)):
    generate_due(db, user)
    db.commit()
    rows = db.scalars(select(Notification).where(Notification.user_id == user.id).order_by(Notification.id.desc()).limit(40)).all()
    return {"items": [{"id": n.id, "kind": n.kind, "title": n.title, "body": n.body, "created_at": n.created_at.isoformat(),
                       "read": n.read_at is not None} for n in rows],
            "unread": sum(1 for n in rows if n.read_at is None)}


@router.post("/read-all")
def read_all(user: User = Depends(current_user), db: Session = Depends(get_db)):
    for n in db.scalars(select(Notification).where(Notification.user_id == user.id, Notification.read_at.is_(None))):
        n.read_at = utcnow()
    db.commit()
    return {"ok": True}


@router.post("/{nid}/read")
def read_one(nid: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    n = db.get(Notification, nid)
    if n is None or n.user_id != user.id:
        raise HTTPException(404, "Not found.")
    n.read_at = n.read_at or utcnow()
    db.commit()
    return {"ok": True}


def _pref_out(p):
    return {"daily_reminder": p.daily_reminder, "reminder_time": p.reminder_time, "missing_entries": p.missing_entries,
            "weekly_summary": p.weekly_summary, "expiry_alerts": p.expiry_alerts, "browser_alerts": p.browser_alerts}


@router.get("/preferences")
def get_prefs(user: User = Depends(current_user), db: Session = Depends(get_db)):
    p = _prefs(db, user)
    db.commit()
    return _pref_out(p)


@router.put("/preferences")
def put_prefs(data: NotificationPrefIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    p = _prefs(db, user)
    for k, v in data.model_dump().items():
        setattr(p, k, v)
    log(db, user.id, "notification_prefs_updated", "notification_preference", user.id, role=user.role)
    db.commit()
    return _pref_out(p)
