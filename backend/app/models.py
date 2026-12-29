"""Core 6-table SQLAlchemy schema for CampusConnect."""

from datetime import date, datetime, timezone
from enum import Enum

from sqlalchemy import (
    Boolean,
    Date,
    DateTime,
    Enum as SAEnum,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class UserRole(str, Enum):
    STUDENT = "STUDENT"
    ORGANIZER = "ORGANIZER"
    FACULTY = "FACULTY"
    ADMIN = "ADMIN"


class EventStatus(str, Enum):
    PUBLISHED = "PUBLISHED"
    CANCELLED = "CANCELLED"


class ApplicationType(str, Enum):
    STANDARD_OD = "STANDARD_OD"
    PRESENT_OD = "PRESENT_OD"
    MEDICAL_LEAVE = "MEDICAL_LEAVE"


class ApplicationStatus(str, Enum):
    PENDING = "PENDING"
    APPROVED = "APPROVED"
    REJECTED = "REJECTED"


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    roll_or_emp_id: Mapped[str] = mapped_column(String(40), unique=True, nullable=False, index=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, nullable=False, index=True)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[UserRole] = mapped_column(
        SAEnum(UserRole, name="user_role", native_enum=False),
        nullable=False,
        index=True,
    )
    department: Mapped[str] = mapped_column(String(120), nullable=False)
    advisor_id: Mapped[int | None] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    phone: Mapped[str | None] = mapped_column(String(30), nullable=True)
    organization: Mapped[str | None] = mapped_column(String(140), nullable=True)
    designation: Mapped[str | None] = mapped_column(String(120), nullable=True)
    semester_or_year: Mapped[str | None] = mapped_column(String(60), nullable=True)
    section: Mapped[str | None] = mapped_column(String(40), nullable=True)
    bio: Mapped[str | None] = mapped_column(String(500), nullable=True)

    advisor: Mapped["User | None"] = relationship(
        "User",
        remote_side=[id],
        back_populates="advisees",
        foreign_keys=[advisor_id],
    )
    advisees: Mapped[list["User"]] = relationship(
        "User",
        back_populates="advisor",
        foreign_keys=[advisor_id],
    )
    organized_events: Mapped[list["Event"]] = relationship(
        "Event",
        back_populates="organizer",
        foreign_keys="Event.organizer_id",
    )
    registrations: Mapped[list["Registration"]] = relationship(
        "Registration",
        back_populates="student",
        cascade="all, delete-orphan",
    )
    submitted_applications: Mapped[list["Application"]] = relationship(
        "Application",
        back_populates="student",
        foreign_keys="Application.student_id",
    )
    assigned_applications: Mapped[list["Application"]] = relationship(
        "Application",
        back_populates="reviewer",
        foreign_keys="Application.reviewer_id",
    )
    audit_logs: Mapped[list["AuditLog"]] = relationship(
        "AuditLog",
        back_populates="actor",
    )
    notifications: Mapped[list["Notification"]] = relationship(
        "Notification",
        back_populates="user",
        cascade="all, delete-orphan",
    )


class Event(Base):
    __tablename__ = "events"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    category: Mapped[str] = mapped_column(String(80), nullable=False, index=True)
    venue: Mapped[str] = mapped_column(String(160), nullable=False)
    event_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    capacity: Mapped[int] = mapped_column(Integer, nullable=False)
    organizer_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    status: Mapped[EventStatus] = mapped_column(
        SAEnum(EventStatus, name="event_status", native_enum=False),
        nullable=False,
        default=EventStatus.PUBLISHED,
        index=True,
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=_utcnow)

    organizer: Mapped["User"] = relationship("User", back_populates="organized_events", foreign_keys=[organizer_id])
    registrations: Mapped[list["Registration"]] = relationship(
        "Registration",
        back_populates="event",
        cascade="all, delete-orphan",
    )
    applications: Mapped[list["Application"]] = relationship("Application", back_populates="event")


class Registration(Base):
    __tablename__ = "registrations"
    __table_args__ = (UniqueConstraint("event_id", "student_id", name="uq_registration_event_student"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    event_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("events.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    student_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=_utcnow)

    event: Mapped["Event"] = relationship("Event", back_populates="registrations")
    student: Mapped["User"] = relationship("User", back_populates="registrations")


class Application(Base):
    __tablename__ = "applications"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    student_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    reviewer_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    app_type: Mapped[ApplicationType] = mapped_column(
        SAEnum(ApplicationType, name="application_type", native_enum=False),
        nullable=False,
        index=True,
    )
    event_id: Mapped[int | None] = mapped_column(
        Integer,
        ForeignKey("events.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    start_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    end_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    proof_pdf_path: Mapped[str | None] = mapped_column(String(255), nullable=True)
    verification_token: Mapped[str] = mapped_column(String(32), unique=True, nullable=False, index=True)
    status: Mapped[ApplicationStatus] = mapped_column(
        SAEnum(ApplicationStatus, name="application_status", native_enum=False),
        nullable=False,
        default=ApplicationStatus.PENDING,
        index=True,
    )
    faculty_remark: Mapped[str | None] = mapped_column(Text, nullable=True)
    has_conflict_warning: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=_utcnow)
    decided_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    student: Mapped["User"] = relationship(
        "User",
        back_populates="submitted_applications",
        foreign_keys=[student_id],
    )
    reviewer: Mapped["User"] = relationship(
        "User",
        back_populates="assigned_applications",
        foreign_keys=[reviewer_id],
    )
    event: Mapped["Event | None"] = relationship("Event", back_populates="applications")


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    actor_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    action: Mapped[str] = mapped_column(String(100), nullable=False, index=True)
    target_type: Mapped[str] = mapped_column(String(80), nullable=False)
    target_id: Mapped[str] = mapped_column(String(64), nullable=False)
    details: Mapped[str] = mapped_column(Text, nullable=False, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=_utcnow)

    actor: Mapped["User"] = relationship("User", back_populates="audit_logs")


class Notification(Base):
    __tablename__ = "notifications"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    message: Mapped[str] = mapped_column(Text, nullable=False)
    is_read: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=_utcnow)

    user: Mapped["User"] = relationship("User", back_populates="notifications")
