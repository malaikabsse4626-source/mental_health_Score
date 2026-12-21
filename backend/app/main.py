from contextlib import asynccontextmanager
from collections.abc import AsyncIterator

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from . import models
from .config import CORS_ORIGINS
from .db import Base, engine
from .routes.auth import router as auth_router
from .routes.profile import router as profile_router
from .routes.tracker import router as tracker_router
from .routes.predictions import router as predictions_router
from .routes.research import router as research_router
from .routes.support import router as support_router


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    Base.metadata.create_all(bind=engine)
    yield


app = FastAPI(
    title="Student Mental Health API",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "Accept"],
)
app.include_router(auth_router)
app.include_router(profile_router)
app.include_router(tracker_router)
app.include_router(predictions_router)
app.include_router(research_router)
app.include_router(support_router)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/")
def root() -> dict[str, str]:
    return {"service": "Student Mental Health API", "docs": "/docs"}
