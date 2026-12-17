"""Audit trail. Records what happened and to which kind of thing, never the values themselves."""
from sqlalchemy.orm import Session

from .models import AuditLog


def log(db: Session, user_id: int | None, action: str, entity: str | None = None,
        entity_id: str | int | None = None, detail: dict | None = None, role: str = "user") -> None:
    """Adds a row; the caller commits so the log and the change succeed or fail together."""
    db.add(AuditLog(
        user_id=user_id, actor_role=role, action=action, entity=entity,
        entity_id=None if entity_id is None else str(entity_id), detail=detail,
    ))
