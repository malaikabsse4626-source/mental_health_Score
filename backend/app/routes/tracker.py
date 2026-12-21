from datetime import date, datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.encoders import jsonable_encoder
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..dependencies import get_current_user
from ..models import (
    ActivityEntry,
    AppConnection,
    AuditLog,
    Consent,
    DailyCheckin,
    NotificationSettings,
    Profile,
    ReferralService,
    Submission,
    User,
)
from ..schemas import (
    ActivityIn,
    ActivityOut,
    CheckinIn,
    CheckinOut,
    ConnectionIn,
    ConnectionOut,
    ConnectionStatusIn,
    ConsentIn,
    ReminderSettingsIn,
    ReminderSettingsOut,
    ReferralServiceOut,
    UsageImportIn,
)

router = APIRouter(tags=["student data"])


def _audit(db: Session, user_id: str, action: str, entity: str, entity_id: str | None) -> None:
    db.add(AuditLog(user_id=user_id, action=action, entity=entity, entity_id=entity_id))


@router.get("/checkins", response_model=list[CheckinOut])
def list_checkins(
    from_date: date | None = Query(default=None, alias="from"),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[DailyCheckin]:
    statement = select(DailyCheckin).where(DailyCheckin.user_id == user.id)
    if from_date:
        statement = statement.where(DailyCheckin.entry_date >= from_date)
    return list(
        db.scalars(statement.order_by(DailyCheckin.entry_date.desc()).limit(1000)).all()
    )


@router.put("/checkins", response_model=CheckinOut)
def save_checkin(
    payload: CheckinIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DailyCheckin:
    row = db.scalar(
        select(DailyCheckin).where(
            DailyCheckin.user_id == user.id,
            DailyCheckin.entry_date == payload.entry_date,
        )
    )
    values = payload.model_dump()
    if row is None:
        row = DailyCheckin(user_id=user.id, **values)
        db.add(row)
        action = "insert"
    else:
        for key, value in values.items():
            setattr(row, key, value)
        action = "update"
    db.flush()
    _audit(db, user.id, action, "daily_checkins", row.id)
    db.commit()
    db.refresh(row)
    return row


@router.delete("/checkins/{checkin_id}")
def remove_checkin(
    checkin_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, bool]:
    row = db.scalar(
        select(DailyCheckin).where(
            DailyCheckin.id == checkin_id,
            DailyCheckin.user_id == user.id,
        )
    )
    if row is None:
        raise HTTPException(status_code=404, detail="Check-in not found.")
    _audit(db, user.id, "delete", "daily_checkins", row.id)
    db.delete(row)
    db.commit()
    return {"ok": True}


@router.get("/activities", response_model=list[ActivityOut])
def list_activities(
    from_date: date | None = Query(default=None, alias="from"),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[ActivityEntry]:
    statement = select(ActivityEntry).where(ActivityEntry.user_id == user.id)
    if from_date:
        statement = statement.where(ActivityEntry.entry_date >= from_date)
    return list(
        db.scalars(
            statement.order_by(ActivityEntry.entry_date.desc(), ActivityEntry.id).limit(20000)
        ).all()
    )


def _save_activity(
    payload: ActivityIn,
    user: User,
    db: Session,
    row: ActivityEntry | None = None,
) -> ActivityEntry:
    values = payload.model_dump()
    if row is None:
        row = ActivityEntry(user_id=user.id, **values)
        db.add(row)
        action = "insert"
    else:
        for key, value in values.items():
            setattr(row, key, value)
        action = "update"
    db.flush()
    _audit(db, user.id, action, "activity_entries", row.id)
    db.commit()
    db.refresh(row)
    return row


@router.post("/activities", response_model=ActivityOut)
def create_activity(
    payload: ActivityIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ActivityEntry:
    return _save_activity(payload, user, db)


@router.put("/activities/{activity_id}", response_model=ActivityOut)
def update_activity(
    activity_id: str,
    payload: ActivityIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ActivityEntry:
    row = db.scalar(
        select(ActivityEntry).where(
            ActivityEntry.id == activity_id,
            ActivityEntry.user_id == user.id,
        )
    )
    if row is None:
        raise HTTPException(status_code=404, detail="Activity not found.")
    return _save_activity(payload, user, db, row)


@router.delete("/activities/{activity_id}")
def remove_activity(
    activity_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, bool]:
    row = db.scalar(
        select(ActivityEntry).where(
            ActivityEntry.id == activity_id,
            ActivityEntry.user_id == user.id,
        )
    )
    if row is None:
        raise HTTPException(status_code=404, detail="Activity not found.")
    _audit(db, user.id, "delete", "activity_entries", row.id)
    db.delete(row)
    db.commit()
    return {"ok": True}


@router.get("/connections", response_model=list[ConnectionOut])
def list_connections(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[AppConnection]:
    return list(
        db.scalars(
            select(AppConnection)
            .where(AppConnection.user_id == user.id)
            .order_by(AppConnection.created_at)
        ).all()
    )


@router.post("/connections", response_model=ConnectionOut)
def add_connection(
    payload: ConnectionIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AppConnection:
    row = AppConnection(user_id=user.id, app_name=payload.app_name, method=payload.method)
    db.add(row)
    db.flush()
    _audit(db, user.id, "insert", "app_connections", row.id)
    db.commit()
    db.refresh(row)
    return row


@router.patch("/connections/{connection_id}")
def set_connection_status(
    connection_id: str,
    payload: ConnectionStatusIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, bool]:
    row = db.scalar(
        select(AppConnection).where(
            AppConnection.id == connection_id,
            AppConnection.user_id == user.id,
        )
    )
    if row is None:
        raise HTTPException(status_code=404, detail="Connection not found.")
    row.status = "connected" if payload.connected else "disconnected"
    row.disconnected_at = None if payload.connected else datetime.now(timezone.utc)
    if payload.connected:
        row.consented_at = datetime.now(timezone.utc)
    _audit(db, user.id, "update", "app_connections", row.id)
    db.commit()
    return {"ok": True}


@router.post("/connections/{connection_id}/usage")
def import_usage(
    connection_id: str,
    payload: UsageImportIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, bool]:
    connection = db.scalar(
        select(AppConnection).where(
            AppConnection.id == connection_id,
            AppConnection.user_id == user.id,
        )
    )
    if connection is None:
        raise HTTPException(status_code=404, detail="Connection not found.")
    for item in payload.rows:
        db.add(
            ActivityEntry(
                user_id=user.id,
                entry_date=item.entry_date,
                category="screen_time",
                minutes=item.minutes,
                sessions=item.sessions,
                label=connection.app_name,
                source=payload.source,
                connection_id=connection.id,
            )
        )
    _audit(db, user.id, "insert", "activity_entries", connection.id)
    db.commit()
    return {"ok": True}


@router.delete("/connections/{connection_id}/activities")
def remove_connection_data(
    connection_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, bool]:
    connection = db.scalar(
        select(AppConnection).where(
            AppConnection.id == connection_id,
            AppConnection.user_id == user.id,
        )
    )
    if connection is None:
        raise HTTPException(status_code=404, detail="Connection not found.")
    db.query(ActivityEntry).filter(
        ActivityEntry.user_id == user.id,
        ActivityEntry.connection_id == connection.id,
    ).delete(synchronize_session=False)
    _audit(db, user.id, "delete", "activity_entries", connection.id)
    db.commit()
    return {"ok": True}


@router.delete("/connections/{connection_id}")
def remove_connection(
    connection_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, bool]:
    row = db.scalar(
        select(AppConnection).where(
            AppConnection.id == connection_id,
            AppConnection.user_id == user.id,
        )
    )
    if row is None:
        raise HTTPException(status_code=404, detail="Connection not found.")
    _audit(db, user.id, "delete", "app_connections", row.id)
    db.delete(row)
    db.commit()
    return {"ok": True}


@router.get("/consents")
def current_consents(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, bool]:
    values = {"privacy_policy": False, "research": False, "model_training": False}
    for kind in values:
        row = db.scalar(
            select(Consent)
            .where(Consent.user_id == user.id, Consent.kind == kind)
            .order_by(Consent.created_at.desc())
            .limit(1)
        )
        if row is not None:
            values[kind] = row.granted
    return values


@router.post("/consents")
def record_consent(
    payload: ConsentIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, bool]:
    db.add(Consent(user_id=user.id, kind=payload.kind, granted=payload.granted))
    db.commit()
    return {"ok": True}


@router.get("/reminders", response_model=ReminderSettingsOut)
def get_reminders(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> NotificationSettings:
    row = db.get(NotificationSettings, user.id)
    if row is None:
        row = NotificationSettings(user_id=user.id)
        db.add(row)
        db.commit()
        db.refresh(row)
    return row


@router.put("/reminders", response_model=ReminderSettingsOut)
def save_reminders(
    payload: ReminderSettingsIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> NotificationSettings:
    row = db.get(NotificationSettings, user.id)
    values = payload.model_dump()
    if row is None:
        row = NotificationSettings(user_id=user.id, **values)
        db.add(row)
    else:
        for key, value in values.items():
            setattr(row, key, value)
    db.commit()
    db.refresh(row)
    return row


@router.get("/referral-services", response_model=list[ReferralServiceOut])
def list_referral_services(
    db: Session = Depends(get_db),
    _user: User = Depends(get_current_user),
) -> list[ReferralService]:
    return list(
        db.scalars(
            select(ReferralService)
            .where(ReferralService.is_active.is_(True))
            .order_by(ReferralService.sort_order)
            .limit(200)
        ).all()
    )


@router.get("/export")
def export_my_data(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    profile = db.get(Profile, user.id)
    reminders = db.get(NotificationSettings, user.id)
    return {
        "exported_at": datetime.now(timezone.utc).isoformat(),
        "profile": {
            "email": user.email,
            "full_name": profile.full_name if profile else user.full_name,
            "created_at": user.created_at,
        },
        "daily_checkins": jsonable_encoder(list(
            db.scalars(
                select(DailyCheckin)
                .where(DailyCheckin.user_id == user.id)
                .order_by(DailyCheckin.entry_date)
                .limit(5000)
            ).all()
        )),
        "activity_entries": jsonable_encoder(list(
            db.scalars(
                select(ActivityEntry)
                .where(ActivityEntry.user_id == user.id)
                .order_by(ActivityEntry.entry_date)
                .limit(20000)
            ).all()
        )),
        "app_connections": jsonable_encoder(list(
            db.scalars(
                select(AppConnection)
                .where(AppConnection.user_id == user.id)
                .order_by(AppConnection.created_at)
            ).all()
        )),
        "consents": jsonable_encoder(list(
            db.scalars(
                select(Consent)
                .where(Consent.user_id == user.id)
                .order_by(Consent.created_at)
            ).all()
        )),
        "reminder_settings": jsonable_encoder([reminders] if reminders else []),
        "activity_log": jsonable_encoder(list(
            db.scalars(
                select(AuditLog)
                .where(AuditLog.user_id == user.id)
                .order_by(AuditLog.created_at)
                .limit(20000)
            ).all()
        )),
        "model_estimates": jsonable_encoder(list(
            db.scalars(
                select(Submission)
                .where(Submission.user_id == user.id)
                .order_by(Submission.created_at)
            ).all()
        )),
    }
