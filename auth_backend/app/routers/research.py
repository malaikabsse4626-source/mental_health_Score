"""Research and admin area. Only pseudonymised, aggregated data; no names, emails or free-text notes.

Rules enforced here:
- Only people who agreed to research use are included, and anyone who withdraws drops out of the next query.
- Nothing is shown or exported unless at least MIN_GROUP_SIZE people are included.
- Every view and export is written to the audit log."""
import csv
import io
from collections import defaultdict
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .. import config
from ..audit import log
from ..catalog import MENTAL, RESEARCH_FEATURES
from ..db import get_db
from ..deps import require_role
from ..models import (ActivityRecord, AuditLog, ConsentRecord, ImportedAppData, MentalRecord, ResearchSubject, User,
                      utcnow)

router = APIRouter(prefix="/research", tags=["research"])
staff = require_role("researcher", "admin")
admin_only = require_role("admin")


def _group(db: Session, training_only: bool = False) -> dict[int, ResearchSubject]:
    stmt = select(ResearchSubject).where(ResearchSubject.research_consent.is_(True))
    if training_only:
        stmt = stmt.where(ResearchSubject.training_consent.is_(True), ResearchSubject.eligible.is_(True))
    return {s.user_id: s for s in db.scalars(stmt)}


def _need_group(n: int):
    if n < config.MIN_GROUP_SIZE:
        raise HTTPException(409, f"Hidden to protect privacy: fewer than {config.MIN_GROUP_SIZE} people have agreed to research use.")


def _consent_counts(db: Session) -> dict:
    total = db.scalar(select(func.count()).select_from(User)) or 0
    q = lambda *c: db.scalar(select(func.count()).select_from(ResearchSubject).where(*c)) or 0  # noqa: E731
    return {"accounts": total, "research_consent": q(ResearchSubject.research_consent.is_(True)),
            "training_consent": q(ResearchSubject.training_consent.is_(True)),
            "withdrawn": q(ResearchSubject.withdrawn_at.is_not(None)),
            "eligible_for_training": q(ResearchSubject.eligible.is_(True), ResearchSubject.training_consent.is_(True)),
            "min_group_size": config.MIN_GROUP_SIZE}


@router.get("/summary")
def summary(days: int = Query(default=30, ge=7, le=180), user: User = Depends(staff), db: Session = Depends(get_db)):
    consents = _consent_counts(db)
    log(db, user.id, "research_summary_viewed", "research", None, {"days": days}, role=user.role)
    db.commit()
    out = {"consents": consents, "suppressed": False, "days": days, "notice": "Anonymised and aggregated. No names, emails or notes."}
    group = _group(db)
    if len(group) < config.MIN_GROUP_SIZE:
        out |= {"suppressed": True, "message": f"Charts appear once {config.MIN_GROUP_SIZE} people have agreed to research use."}
        return out
    ids = list(group)
    end = utcnow().date()
    start = end - timedelta(days=days - 1)

    # Completion rate per day = people with a check-in that day / people in the research group.
    per_day = dict(db.execute(select(MentalRecord.record_date, func.count(func.distinct(MentalRecord.user_id))).where(
        MentalRecord.user_id.in_(ids), MentalRecord.category == "overall_score",
        MentalRecord.record_date >= start, MentalRecord.record_date <= end).group_by(MentalRecord.record_date)).all())
    completion = [{"date": (start + timedelta(days=i)).isoformat(),
                   "rate": round(per_day.get(start + timedelta(days=i), 0) / len(ids), 3)} for i in range(days)]

    # Average score per ISO week; a week is hidden when fewer than MIN_GROUP_SIZE people contributed.
    weeks = defaultdict(lambda: ([], set()))
    for d, uid, v in db.execute(select(MentalRecord.record_date, MentalRecord.user_id, MentalRecord.value).where(
            MentalRecord.user_id.in_(ids), MentalRecord.category == "overall_score",
            MentalRecord.record_date >= start, MentalRecord.record_date <= end)):
        monday = d - timedelta(days=d.weekday())
        weeks[monday][0].append(v)
        weeks[monday][1].add(uid)
    trend = [{"week_start": m.isoformat(), "avg_score": round(sum(v) / len(v), 2), "people": len(u)}
             for m, (v, u) in sorted(weeks.items()) if len(u) >= config.MIN_GROUP_SIZE]

    # Data quality: of all (person, day) check-ins, how many answered each question.
    user_days = db.scalar(select(func.count()).select_from(
        select(MentalRecord.user_id, MentalRecord.record_date).where(
            MentalRecord.user_id.in_(ids), MentalRecord.record_date >= start, MentalRecord.record_date <= end)
        .group_by(MentalRecord.user_id, MentalRecord.record_date).subquery())) or 0
    counts = dict(db.execute(select(MentalRecord.category, func.count()).where(
        MentalRecord.user_id.in_(ids), MentalRecord.record_date >= start, MentalRecord.record_date <= end)
        .group_by(MentalRecord.category)).all())
    quality = [{"category": c, "label": MENTAL[c][2], "answered": counts.get(c, 0),
                "missing_rate": round(1 - counts.get(c, 0) / user_days, 3) if user_days else None} for c in MENTAL]
    eligibility = defaultdict(int)
    for s in group.values():
        eligibility[s.eligibility_note] += 1
    out |= {
        "people": len(ids), "checkin_days": user_days, "completion": completion,
        "avg_completion": round(sum(x["rate"] for x in completion) / len(completion), 3),
        "score_trend": trend, "quality": quality,
        "eligibility_reasons": [{"note": k, "people": v} for k, v in sorted(eligibility.items(), key=lambda kv: -kv[1])],
    }
    return out


@router.get("/subjects")
def subjects(user: User = Depends(staff), db: Session = Depends(get_db)):
    """Pseudonym, consent status and eligibility. No account details."""
    group = _group(db)
    _need_group(len(group))
    rows = sorted(group.values(), key=lambda s: s.pseudonym)
    log(db, user.id, "research_subjects_viewed", "research", None, {"rows": len(rows)}, role=user.role)
    db.commit()
    return [{"pseudonym": s.pseudonym, "research_consent": s.research_consent, "training_consent": s.training_consent,
             "eligible": s.eligible and s.training_consent, "note": s.eligibility_note, "days_recorded": s.days_recorded,
             "completeness": s.completeness} for s in rows]


@router.get("/records")
def sample_records(limit: int = Query(default=50, ge=1, le=200), offset: int = Query(default=0, ge=0),
                   user: User = Depends(staff), db: Session = Depends(get_db)):
    """Pseudonymised rows. The calendar date is replaced by the month and weekday."""
    group = _group(db)
    _need_group(len(group))
    pseud = {uid: s.pseudonym for uid, s in group.items()}
    rows = db.execute(select(MentalRecord.user_id, MentalRecord.record_date, MentalRecord.category, MentalRecord.value,
                             MentalRecord.source).where(MentalRecord.user_id.in_(list(pseud)))
                      .order_by(MentalRecord.id.desc()).limit(limit).offset(offset)).all()
    log(db, user.id, "research_records_viewed", "research", None, {"rows": len(rows)}, role=user.role)
    db.commit()
    return [{"pseudonym": pseud[u], "month": d.strftime("%Y-%m"), "weekday": d.strftime("%a"), "category": c, "value": v, "source": s}
            for u, d, c, v, s in rows]


def build_dataset(db: Session, group: dict[int, ResearchSubject]) -> list[dict]:
    """One row per person and day. Missing answers stay empty (never filled with made-up values) and
    `answered` says how many of the features are present. Dates become `day_index` and `weekday`."""
    ids = list(group)
    table: dict[int, dict] = defaultdict(lambda: defaultdict(dict))
    for model in (MentalRecord, ActivityRecord):
        for u, d, c, v in db.execute(select(model.user_id, model.record_date, model.category, model.value).where(model.user_id.in_(ids))):
            table[u][d][c] = v
    usage = defaultdict(float)
    sessions = defaultdict(float)
    for u, d, c, v in db.execute(select(ImportedAppData.user_id, ImportedAppData.record_date, ImportedAppData.category,
                                        ImportedAppData.value).where(ImportedAppData.user_id.in_(ids))):
        if c == "usage_minutes":
            usage[(u, d)] += v
        elif c == "sessions":
            sessions[(u, d)] += v
    for (u, d), v in usage.items():
        table[u][d]["imported_usage_minutes"] = v
    for (u, d), v in sessions.items():
        table[u][d]["imported_sessions"] = v
    out = []
    for u in sorted(table, key=lambda x: group[x].pseudonym):
        days = sorted(d for d, v in table[u].items() if "overall_score" in v)
        if not days:
            continue
        first = days[0]
        history: list[float] = []
        for d in days:
            row = table[u][d]
            prior = [history[i] for i in range(len(history)) if days[i] >= d - timedelta(days=7)]
            rec = {"pseudonym": group[u].pseudonym, "day_index": (d - first).days, "weekday": d.weekday(),
                   "month": d.strftime("%Y-%m")}
            for k in RESEARCH_FEATURES:
                rec[k] = row.get(k)
            rec["answered"] = sum(1 for k in RESEARCH_FEATURES if rec[k] is not None)
            rec["prev7_avg_score"] = round(sum(prior) / len(prior), 2) if prior else None   # earlier days only, no leakage
            out.append(rec)
            history.append(row["overall_score"])
    return out


@router.get("/export")
def export(scope: str = Query(default="research", pattern="^(research|training)$"),
           user: User = Depends(staff), db: Session = Depends(get_db)):
    group = _group(db, training_only=(scope == "training"))
    _need_group(len(group))
    rows = build_dataset(db, group)
    log(db, user.id, "dataset_exported", "research", scope, {"people": len(group), "rows": len(rows)}, role=user.role)
    db.commit()
    cols = ["pseudonym", "day_index", "weekday", "month", *RESEARCH_FEATURES, "answered", "prev7_avg_score"]
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(cols)
    for r in rows:
        w.writerow(["" if r[c] is None else r[c] for c in cols])
    return Response(buf.getvalue(), media_type="text/csv",
                    headers={"Content-Disposition": f'attachment; filename="dataset_{scope}.csv"'})


@router.get("/admin/overview")
def admin_overview(user: User = Depends(admin_only), db: Session = Depends(get_db)):
    """Operational counts and the audit trail. Entries carry internal ids and actions only, never record values."""
    roles = dict(db.execute(select(User.role, func.count()).group_by(User.role)).all())
    recent = db.scalars(select(AuditLog).order_by(AuditLog.id.desc()).limit(60)).all()
    consent_rows = db.scalar(select(func.count()).select_from(ConsentRecord)) or 0
    log(db, user.id, "admin_overview_viewed", "admin", None, role=user.role)
    db.commit()
    return {"users_by_role": roles, "consent_records": consent_rows, "consents": _consent_counts(db),
            "audit": [{"at": a.created_at.isoformat(), "user_id": a.user_id, "role": a.actor_role, "action": a.action,
                       "entity": a.entity, "entity_id": a.entity_id} for a in recent]}


