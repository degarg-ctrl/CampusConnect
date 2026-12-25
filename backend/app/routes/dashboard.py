"""Role-scoped dashboard overview backed by real SQLite queries."""

from fastapi import APIRouter, Depends
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.auth import get_current_user
from app.database import get_db
from app.models import (
    Application,
    ApplicationStatus,
    AuditLog,
    Event,
    EventStatus,
    Notification,
    Registration,
    User,
    UserRole,
)
from app.schemas import (
    AuditSummaryOut,
    DashboardOverviewOut,
    DashboardStatOut,
    NotificationSummaryOut,
)
from app.services import as_utc

router = APIRouter(prefix="/dashboard", tags=["dashboard"])


def _count_pending_overlaps(db: Session, reviewer_id: int) -> int:
    pending_apps = (
        db.query(Application)
        .filter(
            Application.reviewer_id == reviewer_id,
            Application.status == ApplicationStatus.PENDING,
        )
        .all()
    )
    if not pending_apps:
        return 0

    student_ids = {app.student_id for app in pending_apps}
    active_by_student: dict[int, list[Application]] = {sid: [] for sid in student_ids}
    active_apps = (
        db.query(Application)
        .filter(
            Application.student_id.in_(student_ids),
            Application.status.in_([ApplicationStatus.PENDING, ApplicationStatus.APPROVED]),
        )
        .all()
    )
    for item in active_apps:
        active_by_student[item.student_id].append(item)

    overlap_count = 0
    for app in pending_apps:
        has_live_overlap = any(
            other.id != app.id
            and other.start_date <= app.end_date
            and other.end_date >= app.start_date
            for other in active_by_student.get(app.student_id, [])
        )
        if app.has_conflict_warning or has_live_overlap:
            overlap_count += 1
    return overlap_count


def _build_role_stats(db: Session, user: User) -> list[DashboardStatOut]:
    if user.role == UserRole.STUDENT:
        registered_events = (
            db.query(func.count(Registration.id))
            .filter(Registration.student_id == user.id)
            .scalar()
            or 0
        )
        pending = (
            db.query(func.count(Application.id))
            .filter(
                Application.student_id == user.id,
                Application.status == ApplicationStatus.PENDING,
            )
            .scalar()
            or 0
        )
        approved = (
            db.query(func.count(Application.id))
            .filter(
                Application.student_id == user.id,
                Application.status == ApplicationStatus.APPROVED,
            )
            .scalar()
            or 0
        )
        rejected = (
            db.query(func.count(Application.id))
            .filter(
                Application.student_id == user.id,
                Application.status == ApplicationStatus.REJECTED,
            )
            .scalar()
            or 0
        )
        return [
            DashboardStatOut(label="Registered Events", value=registered_events, tone="blue"),
            DashboardStatOut(label="Pending Applications", value=pending, tone="amber"),
            DashboardStatOut(label="Approved", value=approved, tone="emerald"),
            DashboardStatOut(label="Rejected", value=rejected, tone="red"),
        ]

    if user.role == UserRole.ORGANIZER:
        published = (
            db.query(func.count(Event.id))
            .filter(
                Event.organizer_id == user.id,
                Event.status == EventStatus.PUBLISHED,
            )
            .scalar()
            or 0
        )
        cancelled = (
            db.query(func.count(Event.id))
            .filter(
                Event.organizer_id == user.id,
                Event.status == EventStatus.CANCELLED,
            )
            .scalar()
            or 0
        )
        total_registrations = (
            db.query(func.count(Registration.id))
            .join(Event, Registration.event_id == Event.id)
            .filter(Event.organizer_id == user.id)
            .scalar()
            or 0
        )
        return [
            DashboardStatOut(label="Published Events", value=published, tone="emerald"),
            DashboardStatOut(label="Cancelled Events", value=cancelled, tone="slate"),
            DashboardStatOut(label="Total Registrations", value=total_registrations, tone="blue"),
        ]

    if user.role == UserRole.FACULTY:
        pending = (
            db.query(func.count(Application.id))
            .filter(
                Application.reviewer_id == user.id,
                Application.status == ApplicationStatus.PENDING,
            )
            .scalar()
            or 0
        )
        pending_overlaps = _count_pending_overlaps(db, user.id)
        approved = (
            db.query(func.count(Application.id))
            .filter(
                Application.reviewer_id == user.id,
                Application.status == ApplicationStatus.APPROVED,
            )
            .scalar()
            or 0
        )
        rejected = (
            db.query(func.count(Application.id))
            .filter(
                Application.reviewer_id == user.id,
                Application.status == ApplicationStatus.REJECTED,
            )
            .scalar()
            or 0
        )
        return [
            DashboardStatOut(label="Pending Review", value=pending, tone="amber"),
            DashboardStatOut(label="Pending Overlaps", value=pending_overlaps, tone="red"),
            DashboardStatOut(label="Approved", value=approved, tone="emerald"),
            DashboardStatOut(label="Rejected", value=rejected, tone="slate"),
        ]

    # ADMIN: aggregate counts only (never exposes private medical reasons or PDFs).
    total_users = db.query(func.count(User.id)).scalar() or 0
    published_events = (
        db.query(func.count(Event.id))
        .filter(Event.status == EventStatus.PUBLISHED)
        .scalar()
        or 0
    )
    total_applications = db.query(func.count(Application.id)).scalar() or 0
    pending_applications = (
        db.query(func.count(Application.id))
        .filter(Application.status == ApplicationStatus.PENDING)
        .scalar()
        or 0
    )
    return [
        DashboardStatOut(label="Total Users", value=total_users, tone="slate"),
        DashboardStatOut(label="Published Events", value=published_events, tone="blue"),
        DashboardStatOut(label="Total Applications", value=total_applications, tone="emerald"),
        DashboardStatOut(label="Pending Applications", value=pending_applications, tone="amber"),
    ]


@router.get("/overview", response_model=DashboardOverviewOut)
def get_dashboard_overview(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> DashboardOverviewOut:
    """Return real persisted counts, notifications, and own audit activity scoped to the signed-in role."""
    stats = _build_role_stats(db, current_user)

    unread_count = (
        db.query(func.count(Notification.id))
        .filter(
            Notification.user_id == current_user.id,
            Notification.is_read.is_(False),
        )
        .scalar()
        or 0
    )
    recent_notifications = (
        db.query(Notification)
        .filter(Notification.user_id == current_user.id)
        .order_by(Notification.created_at.desc(), Notification.id.desc())
        .limit(5)
        .all()
    )
    recent_activity = (
        db.query(AuditLog)
        .filter(AuditLog.actor_id == current_user.id)
        .order_by(AuditLog.created_at.desc(), AuditLog.id.desc())
        .limit(5)
        .all()
    )

    return DashboardOverviewOut(
        role=current_user.role,
        stats=stats,
        unread_notifications_count=unread_count,
        recent_notifications=[
            NotificationSummaryOut(
                id=n.id,
                message=n.message,
                is_read=n.is_read,
                created_at=as_utc(n.created_at),
            )
            for n in recent_notifications
        ],
        recent_activity=[
            AuditSummaryOut(
                id=entry.id,
                action=entry.action,
                target_type=entry.target_type,
                target_id=entry.target_id,
                details=entry.details,
                created_at=as_utc(entry.created_at),
            )
            for entry in recent_activity
        ],
    )
