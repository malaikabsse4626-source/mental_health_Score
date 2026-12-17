"""Daily check-ins, daily activities, and the history of every stored record."""
import csv
import io
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from ..analytics import daily_table
from ..audit import log
from ..catalog import KINDS
from ..db import get_db
from ..deps import current_user, resolve_date, today_for
from ..models import ActivityRecord, ImportedAppData, MentalRecord, User
from ..schemas import ActivityIn, CheckinIn, RecordPatch
from ..services import evaluate_eligibility, upsert_records

router = APIRouter(tags=["tracking"])
MODELS = {"mental": MentalRecord, "activity": ActivityRecord, "imported": ImportedAppData}


def _day_payload(db: Session, user: User, model, day: date) -> dict:
    rows = db.scalars(select(model).where(model.user_id == user.id, model.record_date == day)).all()
    return {"date": day.isoformat(), "exists": bool(rows), "values": {r.category: r.value for r in rows},
            "notes": {r.category: r.notes for r in rows if r.notes}}


@router.post("/checkins")
def save_checkin(data: CheckinIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    """Saves (or updates) the check-in for a day. Questions left unanswered are simply not stored."""
    day = resolve_date(db, user, data.date)
    values = data.model_dump(exclude={"date", "notes"})
    n = upsert_records(db, MentalRecord, user.id, day, values, notes={"overall_score": data.notes})
    evaluate_eligibility(db, user.id)
    log(db, user.id, "checkin_saved", "mental_record", day.isoformat(), {"answers": n}, role=user.role)
    db.commit()
    return _day_payload(db, user, MentalRecord, day)


@router.get("/checkins")
def get_checkin(date_: date | None = Query(default=None, alias="date"),
                user: User = Depends(current_user), db: Session = Depends(get_db)):
    return _day_payload(db, user, MentalRecord, date_ or today_for(db, user))


@router.post("/activities")
def save_activities(data: ActivityIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    day = resolve_date(db, user, data.date)
    values = data.model_dump(exclude={"date", "other_notes"})
    if all(v is None for v in values.values()):
        raise HTTPException(422, "Enter at least one activity.")
    n = upsert_records(db, ActivityRecord, user.id, day, values, notes={"other_minutes": data.other_notes})
    log(db, user.id, "activities_saved", "activity_record", day.isoformat(), {"answers": n}, role=user.role)
    db.commit()
    return _day_payload(db, user, ActivityRecord, day)


@router.get("/activities")
def get_activities(date_: date | None = Query(default=None, alias="date"),
                   user: User = Depends(current_user), db: Session = Depends(get_db)):
    return _day_payload(db, user, ActivityRecord, date_ or today_for(db, user))


@router.get("/daily")
def daily(start: date, end: date, user: User = Depends(current_user), db: Session = Depends(get_db)):
    """One row per day with every value, for charts that compare score with sleep, activity, screen time."""
    if end < start or (end - start).days > 366:
        raise HTTPException(422, "Choose a range of up to one year.")
    table = daily_table(db, user.id, start, end)
    return [{"date": d.isoformat(), **v} for d, v in sorted(table.items())]


# ---------- history ----------
def _meta(kind: str, category: str) -> tuple[str, str]:
    info = KINDS[kind].get(category)
    if not info:
        return category, ""
    if kind == "mental":
        return info[2], "/10" if category == "overall_score" else "/5"
    return info[2], info[3]


def _row(kind: str, r) -> dict:
    label, unit = _meta(kind, r.category)
    return {"id": r.id, "kind": kind, "date": r.record_date.isoformat(), "category": r.category, "label": label,
            "value": r.value, "unit": unit, "source": r.source, "notes": r.notes,
            "recorded_at": r.recorded_at.isoformat(), "created_at": r.created_at.isoformat(),
            "updated_at": r.updated_at.isoformat()}


def _query(db, user, kind, start, end, category, q, source):
    model = MODELS[kind]
    stmt = select(model).where(model.user_id == user.id)
    if start:
        stmt = stmt.where(model.record_date >= start)
    if end:
        stmt = stmt.where(model.record_date <= end)
    if category:
        stmt = stmt.where(model.category == category)
    if source:
        stmt = stmt.where(model.source == source)
    if q:
        term = q.strip().lower()
        cats = [c for c, info in KINDS[kind].items() if term in c.lower() or term in info[2].lower()]
        like = "%" + term.replace("%", "").replace("_", "") + "%"
        stmt = stmt.where(or_(model.category.in_(cats), model.notes.ilike(like)))
    return stmt.order_by(model.record_date.desc(), model.id.desc())


@router.get("/records")
def list_records(start: date | None = None, end: date | None = None, category: str | None = None,
                 kind: str = Query(default="all", pattern="^(all|mental|activity|imported)$"),
                 q: str | None = Query(default=None, max_length=60), source: str | None = None,
                 limit: int = Query(default=50, ge=1, le=200), offset: int = Query(default=0, ge=0),
                 user: User = Depends(current_user), db: Session = Depends(get_db)):
    kinds = list(MODELS) if kind == "all" else [kind]
    rows = []
    for k in kinds:
        stmt = _query(db, user, k, start, end, category, q, source).limit(offset + limit)
        rows += [_row(k, r) for r in db.scalars(stmt)]
    rows.sort(key=lambda r: (r["date"], r["id"]), reverse=True)
    return {"items": rows[offset: offset + limit], "limit": limit, "offset": offset}


def _find(db: Session, user: User, kind: str, rid: int):
    if kind not in ("mental", "activity"):
        raise HTTPException(400, "Imported app data is managed on the Connections page.")
    row = db.get(MODELS[kind], rid)
    if row is None or row.user_id != user.id:
        raise HTTPException(404, "Record not found.")
    return row


@router.patch("/records/{kind}/{rid}")
def edit_record(kind: str, rid: int, data: RecordPatch, user: User = Depends(current_user), db: Session = Depends(get_db)):
    row = _find(db, user, kind, rid)
    if data.value is not None:
        info = KINDS[kind][row.category]
        if not info[0] <= data.value <= info[1]:
            raise HTTPException(422, f"Value must be between {info[0]} and {info[1]}.")
        row.value = float(data.value)
    if "notes" in data.model_fields_set:
        row.notes = (data.notes or "").strip() or None
    row.source = "edited"
    log(db, user.id, "record_edited", kind + "_record", rid, {"category": row.category}, role=user.role)
    evaluate_eligibility(db, user.id)
    db.commit()
    return _row(kind, row)


@router.delete("/records/{kind}/{rid}")
def delete_record(kind: str, rid: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    row = _find(db, user, kind, rid)
    cat = row.category
    db.delete(row)
    log(db, user.id, "record_deleted", kind + "_record", rid, {"category": cat}, role=user.role)
    evaluate_eligibility(db, user.id)
    db.commit()
    return {"ok": True}


def _safe(cell):
    """Stops spreadsheet programs from running text that starts like a formula."""
    s = "" if cell is None else str(cell)
    return "'" + s if s[:1] in ("=", "+", "-", "@", "\t", "\r") else s


@router.get("/records/export")
def export_records(fmt: str = Query(default="csv", alias="format", pattern="^(csv|json)$"),
                   start: date | None = None, end: date | None = None, category: str | None = None,
                   kind: str = Query(default="all", pattern="^(all|mental|activity|imported)$"),
                   user: User = Depends(current_user), db: Session = Depends(get_db)):
    kinds = list(MODELS) if kind == "all" else [kind]
    rows = []
    for k in kinds:
        rows += [_row(k, r) for r in db.scalars(_query(db, user, k, start, end, category, None, None))]
    rows.sort(key=lambda r: (r["date"], r["kind"], r["category"]))
    log(db, user.id, "records_exported", "records", None, {"rows": len(rows), "format": fmt}, role=user.role)
    db.commit()
    cols = ["date", "kind", "category", "value", "unit", "source", "notes", "recorded_at", "created_at", "updated_at"]
    if fmt == "json":
        import json
        body = json.dumps([{c: r[c] for c in cols} for r in rows], indent=1)
        return Response(body, media_type="application/json",
                        headers={"Content-Disposition": 'attachment; filename="my_records.json"'})
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(cols)
    for r in rows:
        w.writerow([_safe(r[c]) for c in cols])
    return Response(buf.getvalue(), media_type="text/csv",
                    headers={"Content-Disposition": 'attachment; filename="my_records.csv"'})


