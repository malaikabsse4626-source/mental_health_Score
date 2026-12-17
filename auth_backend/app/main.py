from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

from . import config
from .db import Base, add_missing_columns, engine
from .routers import account, auth, connections, dashboard, notifications, research, tracking


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(engine)
    add_missing_columns()
    yield


app = FastAPI(title="Daily Mental Health Tracker API", version="2.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware, allow_origins=config.CORS_ORIGINS, allow_credentials=False,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"], allow_headers=["Authorization", "Content-Type"],
    expose_headers=["Content-Disposition"],
)


@app.middleware("http")
async def no_store(request, call_next):
    """Personal data must never be cached by a browser or proxy."""
    resp = await call_next(request)
    resp.headers["Cache-Control"] = "no-store"
    resp.headers["X-Content-Type-Options"] = "nosniff"
    return resp


for r in (auth.router, account.router, tracking.router, connections.router, dashboard.router,
          notifications.router, research.router):
    app.include_router(r)


@app.get("/health")
def health():
    with engine.connect() as c:
        c.execute(text("SELECT 1"))
    return {"status": "ok", "version": app.version}
