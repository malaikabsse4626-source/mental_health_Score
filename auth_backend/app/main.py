import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from . import ml
from .config import CORS_ORIGINS, MODEL_PATH
from .db import Base, add_missing_columns, engine
from .routers import auth, predict, profile

logging.basicConfig(level=logging.INFO)


@asynccontextmanager
async def lifespan(app: FastAPI):
    # create_all is fine for a class project. Use Alembic migrations once the schema changes in production.
    Base.metadata.create_all(engine)
    add_missing_columns()
    ml.load_model(MODEL_PATH)
    yield


app = FastAPI(title="Student Mental Health Score API", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_methods=["GET", "POST", "PUT", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)

app.include_router(auth.router)
app.include_router(profile.router)
app.include_router(predict.router)


@app.get("/health")
def health():
    # Deliberately does not touch the database: an uptime pinger hitting a DB query every few
    # minutes would keep a scale-to-zero Postgres awake and burn free compute hours.
    return {"status": "ok", "model_loaded": ml._model is not None, "model_version": ml.model_version}
