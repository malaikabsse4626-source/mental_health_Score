"""Optional app connections.

Official social-media APIs do not hand out per-person usage time, so a connection here means the person
imports a summary they exported themselves (for example from their phone's screen-time report or the
app's own data download). Nothing is read from the app directly, no password or token is ever asked for
or stored, and only the data types the person agreed to are accepted."""
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from .. import config
from ..audit import log
from ..catalog import IMPORTED, PROVIDERS, SCOPES
from ..db import get_db
from ..deps import current_user, today_for
from ..models import ConnectedApp, ImportedAppData, User, aware, utcnow
from ..schemas import ConnectIn, ImportIn
from ..services import expire_connections

router = APIRouter(prefix="/connections", tags=["connections"])

EXPLANATION = {
    "what_we_collect": "Only the summaries you choose below, one value per day: " + "; ".join(SCOPES.values()) + ".",
    "what_we_never_collect": "Passwords, messages, posts, contacts, photos, what you watched or who you talked to, "
                             "and nothing from your screen.",
    "how": "You export a usage summary yourself and import the file here. The app is never accessed directly.",
    "your_control": f"Access lapses after {config.CONNECTION_VALID_DAYS} days unless you renew it. "
                    "You can disconnect at any time and delete everything imported.",
}


def _out(db: Session, c: ConnectedApp) -> dict:
    n, first, last = db.execute(select(func.count(func.distinct(ImportedAppData.record_date)),
                                       func.min(ImportedAppData.record_date), func.max(ImportedAppData.record_date))
                                .where(ImportedAppData.connection_id == c.id)).one()
    return {"id": c.id, "provider": c.provider, "name": PROVIDERS.get(c.provider, c.provider), "status": c.status,
            "method": c.method, "scopes": c.scopes, "consented_at": c.consented_at.isoformat(),
            "expires_at": c.expires_at.isoformat(), "disconnected_at": c.disconnected_at and c.disconnected_at.isoformat(),
            "last_import_at": c.last_import_at and c.last_import_at.isoformat(), "days_imported": n,
            "first_day": first and first.isoformat(), "last_day": last and last.isoformat()}


def _mine(db: Session, user: User, cid: int) -> ConnectedApp:
    c = db.get(ConnectedApp, cid)
    if c is None or c.user_id != user.id:
        raise HTTPException(404, "Connection not found.")
    return c


@router.get("")
def list_connections(user: User = Depends(current_user), db: Session = Depends(get_db)):
    expire_connections(db, user.id)
    db.commit()
    conns = db.scalars(select(ConnectedApp).where(ConnectedApp.user_id == user.id).order_by(ConnectedApp.id)).all()
    return {"providers": PROVIDERS, "scopes": SCOPES, "explanation": EXPLANATION,
            "file_format": {"columns": ["date", *IMPORTED], "example": "date,usage_minutes,sessions,peak_hour\n2026-12-01,95,14,21"},
            "connections": [_out(db, c) for c in conns]}


@router.post("", status_code=201)
def connect(data: ConnectIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    """Needs an explicit consent flag; the page only sends it after the person pressed Agree."""
    now = utcnow()
    c = db.scalar(select(ConnectedApp).where(ConnectedApp.user_id == user.id, ConnectedApp.provider == data.provider))
    if c is None:
        c = ConnectedApp(user_id=user.id, provider=data.provider, scopes=[], expires_at=now)
        db.add(c)
    c.status, c.scopes, c.consented_at = "connected", sorted(set(data.scopes)), now
    c.expires_at, c.disconnected_at, c.method = now + timedelta(days=config.CONNECTION_VALID_DAYS), None, "file_import"
    db.flush()
    log(db, user.id, "app_connected", "connected_app", c.id, {"provider": c.provider, "scopes": c.scopes}, role=user.role)
    db.commit()
    return _out(db, c)


@router.post("/{cid}/import")
def import_rows(cid: int, data: ImportIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    c = _mine(db, user, cid)
    if c.status != "connected" or aware(c.expires_at) < utcnow():
        raise HTTPException(409, "This connection is not active. Renew or reconnect it first.")
    today = today_for(db, user)
    saved = skipped = 0
    now = utcnow()
    for row in data.rows:
        if row.date > today:
            skipped += 1
            continue
        for cat in c.scopes:                 # only what the person agreed to
            val = getattr(row, cat, None)
            if val is None:
                continue
            existing = db.scalar(select(ImportedAppData).where(
                ImportedAppData.connection_id == c.id, ImportedAppData.record_date == row.date,
                ImportedAppData.category == cat))
            if existing:
                existing.value, existing.recorded_at, existing.source = float(val), now, "file_import"
            else:
                db.add(ImportedAppData(user_id=user.id, connection_id=c.id, record_date=row.date, category=cat,
                                       value=float(val), source="file_import", recorded_at=now))
            saved += 1
    if saved == 0:
        raise HTTPException(422, "No usable values found. Check the dates and the data types you agreed to share.")
    c.last_import_at = now
    log(db, user.id, "app_data_imported", "connected_app", c.id, {"values": saved, "skipped_rows": skipped}, role=user.role)
    db.commit()
    return {"saved": saved, "skipped_rows": skipped, "connection": _out(db, c)}


@router.post("/{cid}/renew")
def renew(cid: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    c = _mine(db, user, cid)
    if c.status == "disconnected":
        raise HTTPException(409, "Connect the app again to give new consent.")
    c.status = "connected"
    c.expires_at = utcnow() + timedelta(days=config.CONNECTION_VALID_DAYS)
    log(db, user.id, "app_renewed", "connected_app", c.id, role=user.role)
    db.commit()
    return _out(db, c)


def _wipe(db: Session, c: ConnectedApp) -> int:
    n = db.scalar(select(func.count()).select_from(ImportedAppData).where(ImportedAppData.connection_id == c.id)) or 0
    db.execute(delete(ImportedAppData).where(ImportedAppData.connection_id == c.id))
    return n


@router.post("/{cid}/disconnect")
def disconnect(cid: int, delete_data: bool = False, user: User = Depends(current_user), db: Session = Depends(get_db)):
    c = _mine(db, user, cid)
    c.status, c.disconnected_at = "disconnected", utcnow()
    removed = _wipe(db, c) if delete_data else 0
    log(db, user.id, "app_disconnected", "connected_app", c.id, {"data_deleted": delete_data, "values": removed}, role=user.role)
    db.commit()
    return _out(db, c) | {"values_deleted": removed}


@router.delete("/{cid}/data")
def delete_imported(cid: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    c = _mine(db, user, cid)
    removed = _wipe(db, c)
    log(db, user.id, "app_data_deleted", "connected_app", c.id, {"values": removed}, role=user.role)
    db.commit()
    return {"values_deleted": removed, "connection": _out(db, c)}
