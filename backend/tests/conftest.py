"""Shared pytest fixtures backed by an isolated temporary SQLite DB and uploads folder.

These tests never read from or write to ``backend/campusconnect.db`` or
``backend/uploads/``.
"""

from collections.abc import Generator
from datetime import date, timedelta
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session, sessionmaker

import app.database as db_module
import app.services as services_module
from app.auth import hash_password
from app.database import Base, get_db
from app.main import app
from app.models import Event, EventStatus, User, UserRole

MINIMAL_PDF = (
    b"%PDF-1.4\n"
    b"1 0 obj<< /Type /Catalog /Pages 2 0 R >>endobj\n"
    b"2 0 obj<< /Type /Pages /Kids [] /Count 0 >>endobj\n"
    b"trailer<< /Root 1 0 R >>\n"
    b"%%EOF\n"
)


@pytest.fixture()
def isolated_env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    """Create a per-test SQLite DB and private uploads directory."""
    test_db_path = tmp_path / "test_campusconnect.db"
    test_uploads_dir = tmp_path / "uploads"
    test_uploads_dir.mkdir(parents=True, exist_ok=True)

    test_engine = create_engine(
        f"sqlite:///{test_db_path.as_posix()}",
        connect_args={"check_same_thread": False},
    )

    @event.listens_for(Engine, "connect")
    def _set_fk_pragma(dbapi_connection, _connection_record) -> None:
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    TestSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)

    # Redirect database and PDF storage modules strictly to tmp_path.
    monkeypatch.setenv("TESTING", "1")
    monkeypatch.setattr(db_module, "DB_PATH", test_db_path)
    monkeypatch.setattr(db_module, "UPLOADS_DIR", test_uploads_dir)
    monkeypatch.setattr(db_module, "engine", test_engine)
    monkeypatch.setattr(db_module, "SessionLocal", TestSessionLocal)
    monkeypatch.setattr(services_module, "UPLOADS_DIR", test_uploads_dir)

    Base.metadata.create_all(bind=test_engine)

    def _override_get_db() -> Generator[Session, None, None]:
        db = TestSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = _override_get_db

    try:
        yield {
            "db_path": test_db_path,
            "uploads_dir": test_uploads_dir,
            "engine": test_engine,
            "session_local": TestSessionLocal,
        }
    finally:
        app.dependency_overrides.clear()
        test_engine.dispose()


@pytest.fixture()
def db_session(isolated_env) -> Generator[Session, None, None]:
    session = isolated_env["session_local"]()
    try:
        yield session
    finally:
        session.close()


@pytest.fixture()
def uploads_dir(isolated_env) -> Path:
    return isolated_env["uploads_dir"]


@pytest.fixture()
def client(isolated_env) -> Generator[TestClient, None, None]:
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture()
def test_users(db_session: Session) -> dict[str, dict]:
    """Seed isolated test users across every role plus secondary accounts for IDOR checks."""
    faculty1 = User(
        name="Dr. Assigned Faculty",
        roll_or_emp_id="FAC-T01",
        email="faculty1@test.edu",
        password_hash=hash_password("Faculty1@123"),
        role=UserRole.FACULTY,
        department="Computer Science",
    )
    faculty2 = User(
        name="Dr. Unassigned Faculty",
        roll_or_emp_id="FAC-T02",
        email="faculty2@test.edu",
        password_hash=hash_password("Faculty2@123"),
        role=UserRole.FACULTY,
        department="Mechanical",
    )
    organizer1 = User(
        name="Organizer One",
        roll_or_emp_id="ORG-T01",
        email="organizer1@test.edu",
        password_hash=hash_password("Organizer1@123"),
        role=UserRole.ORGANIZER,
        department="Student Affairs",
    )
    organizer2 = User(
        name="Organizer Two",
        roll_or_emp_id="ORG-T02",
        email="organizer2@test.edu",
        password_hash=hash_password("Organizer2@123"),
        role=UserRole.ORGANIZER,
        department="Clubs",
    )
    admin = User(
        name="Portal Admin",
        roll_or_emp_id="ADM-T01",
        email="admin@test.edu",
        password_hash=hash_password("Admin@123"),
        role=UserRole.ADMIN,
        department="Administration",
    )
    db_session.add_all([faculty1, faculty2, organizer1, organizer2, admin])
    db_session.flush()

    student1 = User(
        name="Student One",
        roll_or_emp_id="CS2024-T01",
        email="student1@test.edu",
        password_hash=hash_password("Student1@123"),
        role=UserRole.STUDENT,
        department="Computer Science",
        advisor_id=faculty1.id,
    )
    student2 = User(
        name="Student Two",
        roll_or_emp_id="CS2024-T02",
        email="student2@test.edu",
        password_hash=hash_password("Student2@123"),
        role=UserRole.STUDENT,
        department="ECE",
        advisor_id=faculty2.id,
    )
    student_no_advisor = User(
        name="Student No Advisor",
        roll_or_emp_id="CS2024-T03",
        email="noadvisor@test.edu",
        password_hash=hash_password("NoAdvisor@123"),
        role=UserRole.STUDENT,
        department="Civil",
        advisor_id=None,
    )
    db_session.add_all([student1, student2, student_no_advisor])
    db_session.commit()

    return {
        "faculty1": {"id": faculty1.id, "email": faculty1.email, "password": "Faculty1@123"},
        "faculty2": {"id": faculty2.id, "email": faculty2.email, "password": "Faculty2@123"},
        "organizer1": {"id": organizer1.id, "email": organizer1.email, "password": "Organizer1@123"},
        "organizer2": {"id": organizer2.id, "email": organizer2.email, "password": "Organizer2@123"},
        "admin": {"id": admin.id, "email": admin.email, "password": "Admin@123"},
        "student1": {"id": student1.id, "email": student1.email, "password": "Student1@123"},
        "student2": {"id": student2.id, "email": student2.email, "password": "Student2@123"},
        "student_no_advisor": {
            "id": student_no_advisor.id,
            "email": student_no_advisor.email,
            "password": "NoAdvisor@123",
        },
    }


@pytest.fixture()
def auth_headers(client: TestClient, test_users: dict[str, dict]):
    """Return a helper that logs in a named test user and returns Bearer headers."""
    cache: dict[str, dict[str, str]] = {}

    def _get_headers(user_key: str) -> dict[str, str]:
        if user_key not in cache:
            creds = test_users[user_key]
            resp = client.post(
                "/api/v1/auth/login",
                json={"email": creds["email"], "password": creds["password"]},
            )
            assert resp.status_code == 200, resp.text
            token = resp.json()["access_token"]
            cache[user_key] = {"Authorization": f"Bearer {token}"}
        return cache[user_key]

    return _get_headers


@pytest.fixture()
def sample_event(db_session: Session, test_users: dict[str, dict]) -> Event:
    event = Event(
        title="Campus Hackathon",
        description="Annual 24-hour coding event.",
        category="Technical",
        venue="Innovation Lab",
        event_date=date.today() + timedelta(days=7),
        capacity=2,
        organizer_id=test_users["organizer1"]["id"],
        status=EventStatus.PUBLISHED,
    )
    db_session.add(event)
    db_session.commit()
    db_session.refresh(event)
    return event
