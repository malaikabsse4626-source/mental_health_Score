"""The signed-in person: who they are, onboarding, consent, export and deletion."""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import config
from ..audit import log
from ..catalog import NOT_DIAGNOSIS
from ..db import get_db
from ..deps import current_user
from ..models import (ActivityRecord, AuditLog, ConnectedApp, ImportedAppData, MentalRecord,
                      NotificationPreference, OnboardingProfile, User, utcnow)
from ..schemas import ConsentIn, DeleteAccountIn, OnboardingIn
from ..security import verify_password
from ..services import current_consents, delete_user_data, evaluate_eligibility, needs_privacy_acceptance, set_consent

router = APIRouter(tags=["account"])


def onboarding_dict(p: OnboardingProfile | None) -> dict | None:
    if p is None:
        return None
    return {"display_name": p.display_name, "occupation": p.occupation, "academic_level": p.academic_level,
            "gender": p.gender, "sleep_goal_hours": p.sleep_goal_hours, "timezone": p.timezone,
            "completed_at": p.completed_at.isoformat()}


@router.get("/me")
def me(user: User = Depends(current_user), db: Session = Depends(get_db)):
    consents = current_consents(db, user.id)
    prof = db.get(OnboardingProfile, user.id)
    return {
        "id": user.id, "email": user.email, "role": user.role,
        "onboarding_complete": prof is not None,
        "needs_privacy_acceptance": needs_privacy_acceptance(consents),
        "consent_version": config.CONSENT_VERSION,
        "consents": consents,
        "onboarding": onboarding_dict(prof),
        "notice": NOT_DIAGNOSIS,
    }


@router.get("/onboarding")
def get_onboarding(user: User = Depends(current_user), db: Session = Depends(get_db)):
    return onboarding_dict(db.get(OnboardingProfile, user.id))


@router.put("/onboarding")
def put_onboarding(data: OnboardingIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    """Creates the profile the first time and updates it afterwards. Asked once, editable any time."""
    prof = db.get(OnboardingProfile, user.id)
    values = data.model_dump()
    if data.occupation not in ("student", "both"):
        values["academic_level"] = None
    action = "onboarding_updated"
    if prof is None:
        prof = OnboardingProfile(user_id=user.id, **values)
        db.add(prof)
        action = "onboarding_completed"
    else:
        for k, v in values.items():
            setattr(prof, k, v)
    log(db, user.id, action, "onboarding", user.id, role=user.role)
    db.commit()
    return onboarding_dict(prof)


@router.get("/consent")
def get_consent(user: User = Depends(current_user), db: Session = Depends(get_db)):
    c = current_consents(db, user.id)
    return {"version": config.CONSENT_VERSION, "consents": c, "needs_privacy_acceptance": needs_privacy_acceptance(c)}


@router.post("/consent")
def post_consent(data: ConsentIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    if data.consent_type == "privacy_policy" and not data.granted:
        raise HTTPException(400, "The privacy policy is required to use the app. You can delete your account instead.")
    try:
        set_consent(db, user, data.consent_type, data.granted)
    except ValueError as e:
        raise HTTPException(400, str(e))
    db.commit()
    c = current_consents(db, user.id)
    return {"version": config.CONSENT_VERSION, "consents": c, "needs_privacy_acceptance": needs_privacy_acceptance(c)}


@router.get("/me/audit")
def my_audit(user: User = Depends(current_user), db: Session = Depends(get_db)):
    """The person's own activity trail, for transparency."""
    rows = db.scalars(select(AuditLog).where(AuditLog.user_id == user.id).order_by(AuditLog.id.desc()).limit(40)).all()
    return [{"action": r.action, "entity": r.entity, "at": r.created_at.isoformat()} for r in rows]


@router.get("/me/export")
def export_everything(user: User = Depends(current_user), db: Session = Depends(get_db)):
    """A full copy of everything stored about the person."""
    def rows(model):
        return [{"date": r.record_date.isoformat(), "category": r.category, "value": r.value, "source": r.source,
                 "notes": r.notes, "recorded_at": r.recorded_at.isoformat(), "created_at": r.created_at.isoformat(),
                 "updated_at": r.updated_at.isoformat()}
                for r in db.scalars(select(model).where(model.user_id == user.id).order_by(model.record_date))]
    prefs = db.get(NotificationPreference, user.id)
    apps = db.scalars(select(ConnectedApp).where(ConnectedApp.user_id == user.id)).all()
    log(db, user.id, "export_all", "account", user.id, role=user.role)
    db.commit()
    return {
        "exported_at": utcnow().isoformat(), "email": user.email, "created_at": user.created_at.isoformat(),
        "onboarding": onboarding_dict(db.get(OnboardingProfile, user.id)),
        "consents": current_consents(db, user.id),
        "mental_records": rows(MentalRecord), "activity_records": rows(ActivityRecord),
        "imported_app_data": rows(ImportedAppData),
        "connected_apps": [{"provider": a.provider, "status": a.status, "scopes": a.scopes,
                            "consented_at": a.consented_at.isoformat(), "expires_at": a.expires_at.isoformat()} for a in apps],
        "notification_preferences": None if prefs is None else {
            "daily_reminder": prefs.daily_reminder, "reminder_time": prefs.reminder_time,
            "missing_entries": prefs.missing_entries, "weekly_summary": prefs.weekly_summary,
            "expiry_alerts": prefs.expiry_alerts, "browser_alerts": prefs.browser_alerts},
    }


@router.delete("/me")
def delete_account(data: DeleteAccountIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    if not verify_password(user.password_hash, data.password):
        raise HTTPException(403, "Password is wrong.")
    uid, role = user.id, user.role
    delete_user_data(db, uid)
    db.delete(user)
    # The trail stays, but no longer points at a person.
    for row in db.scalars(select(AuditLog).where(AuditLog.user_id == uid)):
        row.user_id = None
    log(db, None, "account_deleted", "user", None, role=role)
    db.commit()
    return {"ok": True}


@router.post("/me/reevaluate")
def reevaluate(user: User = Depends(current_user), db: Session = Depends(get_db)):
    s = evaluate_eligibility(db, user.id)
    db.commit()
    return {"eligible": s.eligible, "note": s.eligibility_note, "days_recorded": s.days_recorded}
