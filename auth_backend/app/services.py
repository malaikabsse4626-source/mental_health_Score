"""Shared helpers: consent state, research enrolment and eligibility, record upserts."""
import secrets
from datetime import date

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from . import config
from .audit import log
from .catalog import MENTAL
from .models import ActivityRecord, ConsentRecord, MentalRecord, ResearchSubject, User, aware, utcnow

CONSENT_TYPES = ("privacy_policy", "research_data", "model_training")


def current_consents(db: Session, user_id: int) -> dict:
    """Newest row per type -> {type: {granted, version, at}}."""
    rows = db.scalars(
        select(ConsentRecord).where(ConsentRecord.user_id == user_id).order_by(ConsentRecord.id)
    ).all()
    out = {t: {"granted": False, "version": None, "at": None} for t in CONSENT_TYPES}
    for r in rows:
        out[r.consent_type] = {"granted": r.granted, "version": r.version, "at": r.created_at.isoformat()}
    return out


def needs_privacy_acceptance(consents: dict) -> bool:
    p = consents["privacy_policy"]
    return not (p["granted"] and p["version"] == config.CONSENT_VERSION)


def get_subject(db: Session, user_id: int) -> ResearchSubject:
    s = db.get(ResearchSubject, user_id)
    if s is None:
        s = ResearchSubject(user_id=user_id, pseudonym="P" + secrets.token_hex(6).upper())
        db.add(s)
        db.flush()
    return s


def set_consent(db: Session, user: User, consent_type: str, granted: bool) -> None:
    """Appends a consent row and keeps the research flags in step. Withdrawing research also
    withdraws training. Withdrawal stops future use; data already exported cannot be recalled."""
    if consent_type == "model_training" and granted:
        if not current_consents(db, user.id)["research_data"]["granted"]:
            raise ValueError("Turn on research use first; model training builds on it.")
    db.add(ConsentRecord(user_id=user.id, consent_type=consent_type, version=config.CONSENT_VERSION, granted=granted))
    subject = get_subject(db, user.id)
    if consent_type == "research_data":
        subject.research_consent = granted
        if not granted:
            subject.training_consent = False
            subject.withdrawn_at = utcnow()
            db.add(ConsentRecord(user_id=user.id, consent_type="model_training",
                                 version=config.CONSENT_VERSION, granted=False))
        else:
            subject.withdrawn_at = None
    elif consent_type == "model_training":
        subject.training_consent = granted
    log(db, user.id, "consent_" + ("granted" if granted else "withdrawn"), "consent", consent_type, role=user.role)
    db.flush()
    evaluate_eligibility(db, user.id)


def evaluate_eligibility(db: Session, user_id: int) -> ResearchSubject:
    """Model-training eligibility: consented, enough days, enough complete days."""
    s = get_subject(db, user_id)
    days = db.scalar(select(func.count(func.distinct(MentalRecord.record_date))).where(
        MentalRecord.user_id == user_id, MentalRecord.category == "overall_score"))
    # Completeness: share of the 9 check-in answers that were filled in, over the days recorded.
    filled = db.scalar(select(func.count()).select_from(MentalRecord).where(MentalRecord.user_id == user_id)) or 0
    s.days_recorded = days or 0
    s.completeness = round(filled / (days * len(MENTAL)), 3) if days else 0.0
    note = "Eligible."
    ok = True
    if not s.research_consent:
        ok, note = False, "No research consent."
    elif not s.training_consent:
        ok, note = False, "No model-training consent."
    elif s.days_recorded < config.MIN_DAYS_FOR_TRAINING:
        ok, note = False, f"Needs {config.MIN_DAYS_FOR_TRAINING} recorded days (has {s.days_recorded})."
    elif s.completeness < config.MIN_COMPLETENESS:
        ok, note = False, f"Needs at least {int(config.MIN_COMPLETENESS * 100)}% of answers filled in."
    s.eligible, s.eligibility_note, s.evaluated_at = ok, note, utcnow()
    return s


def upsert_records(db: Session, model, user_id: int, day: date, values: dict, source: str = "manual",
                   notes: dict | None = None) -> int:
    """Writes one row per category for the day; existing rows are updated, so a check-in can be re-saved."""
    now = utcnow()
    n = 0
    for cat, val in values.items():
        if val is None:
            continue
        row = db.scalar(select(model).where(
            model.user_id == user_id, model.record_date == day, model.category == cat))
        note = (notes or {}).get(cat)
        if row is None:
            db.add(model(user_id=user_id, record_date=day, category=cat, value=float(val),
                         source=source, notes=note, recorded_at=now))
        else:
            row.value, row.recorded_at, row.source = float(val), now, source
            if notes is not None and cat in notes:
                row.notes = note
        n += 1
    return n


def delete_user_data(db: Session, user_id: int) -> None:
    """Removes everything tied to the user (explicit, so it also works on databases without FK cascades)."""
    from .models import (ConnectedApp, ImportedAppData, Notification, NotificationPreference,
                         OnboardingProfile, PasswordResetToken)
    for model in (ImportedAppData, ConnectedApp, MentalRecord, ActivityRecord, Notification,
                  ConsentRecord, PasswordResetToken):
        db.execute(delete(model).where(model.user_id == user_id))
    for model in (NotificationPreference, OnboardingProfile, ResearchSubject):
        db.execute(delete(model).where(model.user_id == user_id))


def expire_connections(db: Session, user_id: int) -> None:
    from .models import ConnectedApp
    now = utcnow()
    for c in db.scalars(select(ConnectedApp).where(ConnectedApp.user_id == user_id, ConnectedApp.status == "connected")):
        if aware(c.expires_at) < now:
            c.status = "expired"

