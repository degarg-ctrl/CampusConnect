"""Pydantic schemas for authentication, user profiles, events, and registrations."""

from datetime import date, datetime
from typing import Literal, Union

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.models import ApplicationStatus, ApplicationType, EventStatus, UserRole


class LoginRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=255)
    password: str = Field(..., min_length=1, max_length=255)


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
    registered_at: datetime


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
    advisor_name: str | None = None
