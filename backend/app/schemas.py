"""Pydantic schemas for authentication, user profiles, events, and registrations."""

import re
from datetime import date, datetime
from typing import Literal, Union

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.models import ApplicationStatus, ApplicationType, EventStatus, UserRole


class LoginRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=255)
    password: str = Field(..., min_length=1, max_length=255)


_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
_PHONE_RE = re.compile(r"^[0-9+\-\s()]{7,30}$")


def _strip_optional(value: str | None, field_label: str, min_len: int = 0) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    if not cleaned:
        return None
    if min_len and len(cleaned) < min_len:
        raise ValueError(f"{field_label} must be at least {min_len} characters long.")
    return cleaned


def _validate_email(value: str) -> str:
    cleaned = value.strip().lower()
    if not _EMAIL_RE.match(cleaned) or len(cleaned) > 255:
        raise ValueError("Enter a valid email address.")
    return cleaned


def _validate_phone(value: str | None) -> str | None:
    cleaned = _strip_optional(value, "Phone number")
    if cleaned is None:
        return None
    if not _PHONE_RE.match(cleaned):
        raise ValueError("Phone number must be 7 to 30 characters using digits, spaces, +, -, or parentheses.")
    return cleaned


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    roll_or_emp_id: str
    email: str
    role: UserRole
    department: str
    advisor_id: int | None = None
    advisor_name: str | None = None
    phone: str | None = None
    organization: str | None = None
    designation: str | None = None
    semester_or_year: str | None = None
    section: str | None = None
    bio: str | None = None
    editable_fields: list[str] = Field(default_factory=list)
    locked_fields: list[str] = Field(default_factory=list)


class ProfileUpdateRequest(BaseModel):
    """Self-service profile updates. Locked identity fields are rejected with 403 by the handler."""

    model_config = ConfigDict(extra="allow")

    department: str | None = Field(default=None, max_length=120)
    phone: str | None = Field(default=None, max_length=30)
    organization: str | None = Field(default=None, max_length=140)
    designation: str | None = Field(default=None, max_length=120)
    semester_or_year: str | None = Field(default=None, max_length=60)
    section: str | None = Field(default=None, max_length=40)
    bio: str | None = Field(default=None, max_length=500)

    @field_validator("department")
    @classmethod
    def validate_department(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return _strip_required(value, "Department", 2)

    @field_validator("phone")
    @classmethod
    def validate_phone(cls, value: str | None) -> str | None:
        return _validate_phone(value)

    @field_validator("organization")
    @classmethod
    def validate_organization(cls, value: str | None) -> str | None:
        return _strip_optional(value, "Organization", 2)

    @field_validator("designation")
    @classmethod
    def validate_designation(cls, value: str | None) -> str | None:
        return _strip_optional(value, "Designation", 2)

    @field_validator("semester_or_year")
    @classmethod
    def validate_semester_or_year(cls, value: str | None) -> str | None:
        return _strip_optional(value, "Semester or year", 2)

    @field_validator("section")
    @classmethod
    def validate_section(cls, value: str | None) -> str | None:
        return _strip_optional(value, "Section", 1)

    @field_validator("bio")
    @classmethod
    def validate_bio(cls, value: str | None) -> str | None:
        return _strip_optional(value, "Bio")


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


def _strip_required(value: str, field_label: str, min_len: int) -> str:
    cleaned = value.strip()
    if len(cleaned) < min_len:
        raise ValueError(f"{field_label} must be at least {min_len} characters long.")
    return cleaned


class EventCreateRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    description: str = Field(default="", max_length=2000)
    category: str = Field(..., min_length=1, max_length=80)
    venue: str = Field(..., min_length=1, max_length=160)
    event_date: date
    capacity: int = Field(..., ge=1, le=5000)

    @field_validator("title")
    @classmethod
    def validate_title(cls, value: str) -> str:
        return _strip_required(value, "Title", 3)

    @field_validator("description")
    @classmethod
    def validate_description(cls, value: str) -> str:
        return value.strip()

    @field_validator("category")
    @classmethod
    def validate_category(cls, value: str) -> str:
        return _strip_required(value, "Category", 2)

    @field_validator("venue")
    @classmethod
    def validate_venue(cls, value: str) -> str:
        return _strip_required(value, "Venue", 2)


class EventUpdateRequest(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=2000)
    category: str | None = Field(default=None, min_length=1, max_length=80)
    venue: str | None = Field(default=None, min_length=1, max_length=160)
    event_date: date | None = None
    capacity: int | None = Field(default=None, ge=1, le=5000)
    status: EventStatus | None = None

    @field_validator("title")
    @classmethod
    def validate_title(cls, value: str | None) -> str | None:
        return None if value is None else _strip_required(value, "Title", 3)

    @field_validator("description")
    @classmethod
    def validate_description(cls, value: str | None) -> str | None:
        return None if value is None else value.strip()

    @field_validator("category")
    @classmethod
    def validate_category(cls, value: str | None) -> str | None:
        return None if value is None else _strip_required(value, "Category", 2)

    @field_validator("venue")
    @classmethod
    def validate_venue(cls, value: str | None) -> str | None:
        return None if value is None else _strip_required(value, "Venue", 2)


class EventOut(BaseModel):
    id: int
    title: str
    description: str
    category: str
    venue: str
    event_date: date
    capacity: int
    organizer_id: int
    organizer_name: str
    organizer_organization: str | None = None
    status: EventStatus
    created_at: datetime
    registered_count: int
    spots_remaining: int
    is_full: bool
    is_past: bool
    is_registered: bool
    is_owner: bool


class RegistrationOut(BaseModel):
    id: int
    event_id: int
    event_title: str
    student_id: int
    created_at: datetime
    registered_count: int
    spots_remaining: int
    message: str


class ParticipantOut(BaseModel):
    registration_id: int
    student_id: int
    name: str
    roll_or_emp_id: str
    email: str
    department: str
    semester_or_year: str | None = None
    advisor_name: str | None = None
    registered_at: datetime


class AdviseeOut(BaseModel):
    """Student profile summary visible strictly to their assigned faculty advisor."""

    id: int
    name: str
    roll_or_emp_id: str
    email: str
    department: str
    phone: str | None = None
    semester_or_year: str | None = None
    section: str | None = None
    bio: str | None = None
    pending_count: int = 0
    approved_count: int = 0
    rejected_count: int = 0


class EventParticipantsOut(BaseModel):
    event_id: int
    event_title: str
    event_date: date
    venue: str
    capacity: int
    registered_count: int
    status: EventStatus
    participants: list[ParticipantOut]


class OverlapSummaryOut(BaseModel):
    """Safe overlap metadata (never exposes sensitive medical reason text)."""

    id: int
    app_type: ApplicationType
    start_date: date
    end_date: date
    status: ApplicationStatus
    verification_token: str


class ApplicationDecisionRequest(BaseModel):
    decision: Literal[ApplicationStatus.APPROVED, ApplicationStatus.REJECTED]
    remark: str = Field(default="", max_length=1000)

    @field_validator("remark")
    @classmethod
    def strip_remark(cls, value: str) -> str:
        return value.strip()


class ApplicationOut(BaseModel):
    id: int
    student_id: int
    student_name: str
    student_roll_no: str
    student_department: str
    reviewer_id: int
    reviewer_name: str
    app_type: ApplicationType
    event_id: int | None = None
    event_title: str | None = None
    start_date: date
    end_date: date
    reason: str
    has_proof: bool
    proof_url: str | None = None
    verification_token: str
    status: ApplicationStatus
    faculty_remark: str | None = None
    has_conflict_warning: bool
    conflicting_applications: list[OverlapSummaryOut] = Field(default_factory=list)
    conflict_warning_message: str | None = None
    created_at: datetime
    decided_at: datetime | None = None


class PublicVerificationOut(BaseModel):
    """Tier 1 public QR verification response.

    Never includes reason, proof_url, proof_pdf_path, overlap data, or remarks.
    """

    access_tier: Literal["PUBLIC"] = "PUBLIC"
    can_review: Literal[False] = False
    application_id: int
    verification_token: str
    student_name: str
    student_roll_no: str
    app_type: ApplicationType
    start_date: date
    end_date: date
    status: ApplicationStatus
    reviewer_name: str


class FacultyVerificationOut(BaseModel):
    """Tier 2 verification response unlocked strictly for the assigned faculty reviewer."""

    access_tier: Literal["FACULTY"] = "FACULTY"
    can_review: Literal[True] = True
    application_id: int
    verification_token: str
    student_name: str
    student_roll_no: str
    student_department: str
    app_type: ApplicationType
    event_id: int | None = None
    event_title: str | None = None
    start_date: date
    end_date: date
    status: ApplicationStatus
    reviewer_name: str
    reason: str
    has_proof: bool
    proof_url: str | None = None
    has_conflict_warning: bool
    conflicting_applications: list[OverlapSummaryOut] = Field(default_factory=list)
    conflict_warning_message: str | None = None
    faculty_remark: str | None = None
    created_at: datetime
    decided_at: datetime | None = None


VerificationResponse = Union[FacultyVerificationOut, PublicVerificationOut]


class DashboardStatOut(BaseModel):
    label: str
    value: int
    tone: Literal["slate", "amber", "emerald", "red", "blue"] = "slate"


class NotificationSummaryOut(BaseModel):
    id: int
    message: str
    is_read: bool
    created_at: datetime


class AuditSummaryOut(BaseModel):
    id: int
    action: str
    target_type: str
    target_id: str
    details: str
    created_at: datetime


class DashboardOverviewOut(BaseModel):
    role: UserRole
    stats: list[DashboardStatOut]
    unread_notifications_count: int
    recent_notifications: list[NotificationSummaryOut]
    recent_activity: list[AuditSummaryOut]


class AdminSummaryOut(BaseModel):
    total_users: int
    users_by_role: dict[str, int]
    total_events: int
    published_events: int
    cancelled_events: int
    total_registrations: int
    total_applications: int
    applications_by_status: dict[str, int]
    applications_by_type: dict[str, int]
    conflict_flagged_applications: int
    total_audit_logs: int


class AdminAuditLogOut(BaseModel):
    id: int
    actor_id: int
    actor_name: str
    actor_email: str
    actor_role: UserRole
    action: str
    target_type: str
    target_id: str
    details: str
    created_at: datetime


class AdminUserOut(BaseModel):
    id: int
    name: str
    roll_or_emp_id: str
    email: str
    role: UserRole
    department: str
    advisor_id: int | None = None
    advisor_name: str | None = None
    phone: str | None = None
    organization: str | None = None
    designation: str | None = None
    semester_or_year: str | None = None
    section: str | None = None
    bio: str | None = None


class AdminCreateUserRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(..., min_length=1, max_length=120)
    roll_or_emp_id: str = Field(..., min_length=1, max_length=40)
    email: str = Field(..., min_length=3, max_length=255)
    password: str = Field(..., min_length=8, max_length=128)
    role: Literal[UserRole.STUDENT, UserRole.FACULTY, UserRole.ORGANIZER]
    department: str = Field(..., min_length=1, max_length=120)
    advisor_id: int | None = Field(default=None, ge=1)
    phone: str | None = Field(default=None, max_length=30)
    organization: str | None = Field(default=None, max_length=140)
    designation: str | None = Field(default=None, max_length=120)
    semester_or_year: str | None = Field(default=None, max_length=60)
    section: str | None = Field(default=None, max_length=40)
    bio: str | None = Field(default=None, max_length=500)

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        return _strip_required(value, "Full name", 2)

    @field_validator("roll_or_emp_id")
    @classmethod
    def validate_roll_or_emp_id(cls, value: str) -> str:
        return _strip_required(value, "Roll or employee ID", 2)

    @field_validator("email")
    @classmethod
    def validate_email(cls, value: str) -> str:
        return _validate_email(value)

    @field_validator("password")
    @classmethod
    def validate_password(cls, value: str) -> str:
        if len(value.strip()) < 8:
            raise ValueError("Password must be at least 8 characters long.")
        return value

    @field_validator("department")
    @classmethod
    def validate_department(cls, value: str) -> str:
        return _strip_required(value, "Department", 2)

    @field_validator("phone")
    @classmethod
    def validate_phone(cls, value: str | None) -> str | None:
        return _validate_phone(value)

    @field_validator("organization")
    @classmethod
    def validate_organization(cls, value: str | None) -> str | None:
        return _strip_optional(value, "Organization", 2)

    @field_validator("designation")
    @classmethod
    def validate_designation(cls, value: str | None) -> str | None:
        return _strip_optional(value, "Designation", 2)

    @field_validator("semester_or_year")
    @classmethod
    def validate_semester_or_year(cls, value: str | None) -> str | None:
        return _strip_optional(value, "Semester or year", 2)

    @field_validator("section")
    @classmethod
    def validate_section(cls, value: str | None) -> str | None:
        return _strip_optional(value, "Section", 1)

    @field_validator("bio")
    @classmethod
    def validate_bio(cls, value: str | None) -> str | None:
        return _strip_optional(value, "Bio")


class AdminUpdateUserRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, max_length=120)
    roll_or_emp_id: str | None = Field(default=None, max_length=40)
    email: str | None = Field(default=None, max_length=255)
    department: str | None = Field(default=None, max_length=120)
    advisor_id: int | None = Field(default=None, ge=1)
    phone: str | None = Field(default=None, max_length=30)
    organization: str | None = Field(default=None, max_length=140)
    designation: str | None = Field(default=None, max_length=120)
    semester_or_year: str | None = Field(default=None, max_length=60)
    section: str | None = Field(default=None, max_length=40)
    bio: str | None = Field(default=None, max_length=500)

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str | None) -> str | None:
        return None if value is None else _strip_required(value, "Full name", 2)

    @field_validator("roll_or_emp_id")
    @classmethod
    def validate_roll_or_emp_id(cls, value: str | None) -> str | None:
        return None if value is None else _strip_required(value, "Roll or employee ID", 2)

    @field_validator("email")
    @classmethod
    def validate_email(cls, value: str | None) -> str | None:
        return None if value is None else _validate_email(value)

    @field_validator("department")
    @classmethod
    def validate_department(cls, value: str | None) -> str | None:
        return None if value is None else _strip_required(value, "Department", 2)

    @field_validator("phone")
    @classmethod
    def validate_phone(cls, value: str | None) -> str | None:
        return _validate_phone(value)

    @field_validator("organization")
    @classmethod
    def validate_organization(cls, value: str | None) -> str | None:
        return _strip_optional(value, "Organization", 2)

    @field_validator("designation")
    @classmethod
    def validate_designation(cls, value: str | None) -> str | None:
        return _strip_optional(value, "Designation", 2)

    @field_validator("semester_or_year")
    @classmethod
    def validate_semester_or_year(cls, value: str | None) -> str | None:
        return _strip_optional(value, "Semester or year", 2)

    @field_validator("section")
    @classmethod
    def validate_section(cls, value: str | None) -> str | None:
        return _strip_optional(value, "Section", 1)

    @field_validator("bio")
    @classmethod
    def validate_bio(cls, value: str | None) -> str | None:
        return _strip_optional(value, "Bio")
