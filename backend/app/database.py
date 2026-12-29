"""Database engine, session management, and initialization (SQLite locally, Postgres in production)."""

import os
from collections.abc import Generator
from pathlib import Path
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from sqlalchemy import create_engine, event, inspect, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

BACKEND_DIR = Path(__file__).resolve().parent.parent
DB_PATH = BACKEND_DIR / "campusconnect.db"
UPLOADS_DIR = BACKEND_DIR / "uploads"

_PRISMA_ONLY_PARAMS = {"pgbouncer", "connection_limit", "pool_timeout", "schema"}


def normalize_database_url(raw_url: str | None) -> str:
    """Normalize DATABASE_URL for SQLAlchemy + psycopg, defaulting to local SQLite."""
    if not raw_url or not raw_url.strip():
        return f"sqlite:///{DB_PATH.as_posix()}"

    url = raw_url.strip()
    if url.startswith("postgres://"):
        url = "postgresql+psycopg://" + url[len("postgres://"):]
    elif url.startswith("postgresql://"):
        url = "postgresql+psycopg://" + url[len("postgresql://"):]

    if url.startswith("postgresql+psycopg://"):
        parts = urlsplit(url)
        filtered = [
            (k, v)
            for k, v in parse_qsl(parts.query, keep_blank_values=True)
            if k.lower() not in _PRISMA_ONLY_PARAMS
        ]
        keys = {k.lower() for k, _ in filtered}
        if "sslmode" not in keys and parts.hostname and (
            parts.hostname.endswith(".supabase.com")
            or parts.hostname.endswith(".supabase.co")
        ):
            filtered.append(("sslmode", "require"))
        url = urlunsplit(
            (parts.scheme, parts.netloc, parts.path, urlencode(filtered), parts.fragment)
        )

    return url


DATABASE_URL = normalize_database_url(os.getenv("DATABASE_URL"))
IS_SQLITE = DATABASE_URL.startswith("sqlite")

if IS_SQLITE:
    engine = create_engine(
        DATABASE_URL,
        connect_args={"check_same_thread": False},
    )

    @event.listens_for(Engine, "connect")
    def _enable_sqlite_foreign_keys(dbapi_connection, _connection_record) -> None:
        """Enforce foreign-key constraints on every SQLite connection."""
        if dbapi_connection.__class__.__module__.startswith("sqlite3"):
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.close()
else:
    engine = create_engine(
        DATABASE_URL,
        pool_pre_ping=True,
        pool_size=5,
        max_overflow=5,
    )

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


class Base(DeclarativeBase):
    """Base declarative class for all ORM models."""


def get_db() -> Generator[Session, None, None]:
    """Yield a scoped SQLAlchemy session per request."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


_USER_PROFILE_COLUMNS = (
    ("phone", "VARCHAR(30)"),
    ("organization", "VARCHAR(140)"),
    ("designation", "VARCHAR(120)"),
    ("semester_or_year", "VARCHAR(60)"),
    ("section", "VARCHAR(40)"),
    ("bio", "VARCHAR(500)"),
)


def _ensure_user_profile_columns() -> None:
    """Safely add nullable profile columns to existing SQLite or Postgres users tables."""
    inspector = inspect(engine)
    if not inspector.has_table("users"):
        return
    existing = {col["name"] for col in inspector.get_columns("users")}
    missing = [(name, ddl) for name, ddl in _USER_PROFILE_COLUMNS if name not in existing]
    if not missing:
        return
    with engine.begin() as conn:
        for col_name, col_type in missing:
            conn.execute(text(f"ALTER TABLE users ADD COLUMN {col_name} {col_type}"))


_APP_TABLES = (
    "users",
    "events",
    "registrations",
    "applications",
    "audit_logs",
    "notifications",
)

_FK_INDEXES = (
    ("ix_users_advisor_id", "users", "advisor_id"),
    ("ix_applications_event_id", "applications", "event_id"),
)


def _ensure_postgres_security_and_indexes() -> None:
    """Enable RLS (no FORCE), revoke PostgREST roles, and ensure FK indexes on Postgres."""
    if engine.dialect.name != "postgresql":
        return

    with engine.begin() as conn:
        for table_name in _APP_TABLES:
            conn.execute(text(f"ALTER TABLE {table_name} ENABLE ROW LEVEL SECURITY"))

        role_rows = conn.execute(
            text("SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated')")
        ).fetchall()
        exposed_roles = [row[0] for row in role_rows if row[0] in {"anon", "authenticated"}]
        if exposed_roles:
            tables_csv = ", ".join(_APP_TABLES)
            roles_csv = ", ".join(exposed_roles)
            conn.execute(text(f"REVOKE ALL ON TABLE {tables_csv} FROM {roles_csv}"))

        for index_name, table_name, column_name in _FK_INDEXES:
            conn.execute(
                text(f"CREATE INDEX IF NOT EXISTS {index_name} ON {table_name} ({column_name})")
            )


def init_db() -> None:
    """Create database tables, apply additive column checks, and ensure uploads dir exists."""
    UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
    # Ensure all models are imported before creating metadata tables.
    from app import models  # noqa: F401

    Base.metadata.create_all(bind=engine)
    _ensure_user_profile_columns()
    _ensure_postgres_security_and_indexes()
