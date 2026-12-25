"""CampusConnect FastAPI application entry point."""

import os
import sys
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.database import init_db
from app.routes import admin, applications, auth, dashboard, events, notifications, verify

DEFAULT_CORS_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
]


def _parse_cors_origins(raw: str | None) -> list[str]:
    """Parse a comma-separated CORS_ORIGINS string, trimming spaces and trailing slashes."""
    if not raw or not raw.strip():
        return list(DEFAULT_CORS_ORIGINS)
    origins = [
        origin.strip().rstrip("/")
        for origin in raw.split(",")
        if origin.strip().rstrip("/")
    ]
    return origins or list(DEFAULT_CORS_ORIGINS)


def _should_auto_seed() -> bool:
    """Enable idempotent seeding on startup unless disabled or running tests."""
    if os.getenv("TESTING", "").strip().lower() in {"1", "true", "yes"}:
        return False
    if os.getenv("PYTEST_CURRENT_TEST") or "pytest" in sys.modules:
        return False
    return os.getenv("AUTO_SEED", "true").strip().lower() in {"1", "true", "yes"}


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    if _should_auto_seed():
        from seed import seed

        seed()
    yield


app = FastAPI(
    title="CampusConnect API",
    version="1.0.0",
    description="Smart Campus Event, OD, Present OD & Medical Leave Portal",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=_parse_cors_origins(os.getenv("CORS_ORIGINS")),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Content-Disposition"],
)


@app.get("/health", tags=["health"])
def root_health_check() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/api/v1/health", tags=["health"])
def health_check() -> dict[str, str]:
    return {"status": "ok", "service": "campusconnect-api", "version": "1.0.0"}


app.include_router(auth.router, prefix="/api/v1")
app.include_router(events.router, prefix="/api/v1")
app.include_router(applications.router, prefix="/api/v1")
app.include_router(verify.router, prefix="/api/v1")
app.include_router(dashboard.router, prefix="/api/v1")
app.include_router(notifications.router, prefix="/api/v1")
app.include_router(admin.router, prefix="/api/v1")
