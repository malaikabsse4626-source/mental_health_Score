import hashlib
import logging
import os

import joblib
from fastapi import HTTPException

from .features import FEATURE_COLUMNS

log = logging.getLogger("app")

_model = None
model_version = "unloaded"


def load_model(path: str) -> None:
    """Load once at startup. A missing file does not stop the auth parts of the API."""
    global _model, model_version
    if not os.path.exists(path):
        log.error("Model file not found at %s; /predict will return 503.", path)
        return
    with open(path, "rb") as f:
        digest = hashlib.sha256(f.read()).hexdigest()[:10]
    # Only unpickle files you produced yourself: pickle can execute arbitrary code.
    model = joblib.load(path)
    expected = list(getattr(model, "feature_names_in_", []))
    if expected and set(expected) != set(FEATURE_COLUMNS):
        raise RuntimeError(f"Model expects columns {expected}, but the API sends {FEATURE_COLUMNS}.")
    _model, model_version = model, f"rf-{digest}"
    log.info("Loaded model %s from %s", model_version, path)


def get_model():
    if _model is None:
        raise HTTPException(status_code=503, detail="The prediction model is not available right now.")
    return _model
