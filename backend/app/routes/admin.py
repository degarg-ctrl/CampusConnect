"""Admin aggregate summary, audit logs, and read-only user directory routes.

Note: Admin intentionally has NO default access to private medical PDFs or
sensitive medical reason strings.
"""

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from app.auth import require_roles
from app.database import get_db
from app.models import (
    Application,
    ApplicationStatus,
    ApplicationType,
    AuditLog,
    Event,
    EventStatus,
    Registration,
    User,
    UserRole,
)
from app.schemas import AdminAuditLogOut, AdminSummaryOut, AdminUserOut
from app.services import as_utc

router = APIRouter(prefix="/admin", tags=["admin"])


@router.get("/summary", response_model=AdminSummaryOut)
def get_admin_summary(
    db: Session = Depends(get_db),
    _admin: User = Depends(require_roles(UserRole.ADMIN)),
) -> AdminSummaryOut:
    """Return system-wide aggregate metrics (Admin only)."""
    role_rows = db.query(User.role, func.count(User.id)).group_by(User.role).all()
    users_by_role = {role.value: 0 for role in UserRole}
    for role, count in role_rows:
        users_by_role[role.value] = count

    published_events = (
        db.query(func.count(Event.id))
        .filter(Event.status == EventStatus.PUBLISHED)
        .scalar()
        or 0
    )
    cancelled_events = (
        db.query(func.count(Event.id))
        .filter(Event.status == EventStatus.CANCELLED)
        .scalar()
        or 0
    )
    total_registrations = db.query(func.count(Registration.id)).scalar() or 0

    status_rows = (
        db.query(Application.status, func.count(Application.id))
        .group_by(Application.status)
        .all()
    )
    applications_by_status = {st.value: 0 for st in ApplicationStatus}
    for st, count in status_rows:
        applications_by_status[st.value] = count

    type_rows = (
        db.query(Application.app_type, func.count(Application.id))
        .group_by(Application.app_type)
        .all()
    )
    applications_by_type = {t.value: 0 for t in ApplicationType}
    for app_type, count in type_rows:
        applications_by_type[app_type.value] = count

    conflict_flagged = (
        db.query(func.count(Application.id))
        .filter(Application.has_conflict_warning.is_(True))
        .scalar()
        or 0
    )
    total_audit_logs = db.query(func.count(AuditLog.id)).scalar() or 0

    return AdminSummaryOut(
        total_users=sum(users_by_role.values()),
        users_by_role=users_by_role,
        total_events=published_events + cancelled_events,
        published_events=published_events,
        cancelled_events=cancelled_events,
        total_registrations=total_registrations,
        total_applications=sum(applications_by_status.values()),
        applications_by_status=applications_by_status,
        applications_by_type=applications_by_type,
        conflict_flagged_applications=conflict_flagged,
        total_audit_logs=total_audit_logs,
    )


@router.get("/audit-logs", response_model=list[AdminAuditLogOut])
def get_admin_audit_logs(
    action: str | None = Query(default=None, max_length=100),
    target_type: str | None = Query(default=None, max_length=80),
    limit: int = Query(default=100, ge=1, le=200),
    db: Session = Depends(get_db),
    _admin: User = Depends(require_roles(UserRole.ADMIN)),
) -> list[AdminAuditLogOut]:
    """Return audit trail entries ordered newest first (Admin only)."""
    query = db.query(AuditLog).options(joinedload(AuditLog.actor))

    if action and action.strip():
        query = query.filter(func.upper(AuditLog.action) == action.strip().upper())
    if target_type and target_type.strip():
        query = query.filter(
            func.upper(AuditLog.target_type) == target_type.strip().upper()
        )

    entries = (
        query.order_by(AuditLog.created_at.desc(), AuditLog.id.desc())
        .limit(limit)
        .all()
    )
    return [
        AdminAuditLogOut(
            id=entry.id,
            actor_id=entry.actor_id,
            actor_name=entry.actor.name if entry.actor else "Unknown",
            actor_email=entry.actor.email if entry.actor else "",
            actor_role=entry.actor.role if entry.actor else UserRole.STUDENT,
            action=entry.action,
            target_type=entry.target_type,
            target_id=entry.target_id,
            details=entry.details,
            created_at=as_utc(entry.created_at),
        )
        for entry in entries
    ]


@router.get("/users", response_model=list[AdminUserOut])
def list_admin_users(
    db: Session = Depends(get_db),
    _admin: User = Depends(require_roles(UserRole.ADMIN)),
) -> list[AdminUserOut]:
    """Return user directory without password hashes (Admin only)."""
    users = (
        db.query(User)
        .options(joinedload(User.advisor))
        .order_by(User.id.asc())
        .all()
    )
    return [
        AdminUserOut(
            id=u.id,
            name=u.name,
            roll_or_emp_id=u.roll_or_emp_id,
            email=u.email,
            role=u.role,
            department=u.department,
            advisor_name=u.advisor.name if u.advisor else None,
        )
        for u in users
    ]
