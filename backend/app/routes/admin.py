"""Admin aggregate summary, audit logs, and user management routes.

Note: Admin intentionally has NO default access to private medical PDFs or
sensitive medical reason strings.
"""

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.auth import hash_password, require_roles
from app.database import get_db
from app.models import (
    Application,
    ApplicationStatus,
    ApplicationType,
    AuditLog,
    Event,
    EventStatus,
    Notification,
    Registration,
    User,
    UserRole,
)
from app.schemas import (
    AdminAuditLogOut,
    AdminCreateUserRequest,
    AdminSummaryOut,
    AdminUpdateUserRequest,
    AdminUserOut,
)
from app.services import as_utc

router = APIRouter(prefix="/admin", tags=["admin"])


def _serialize_admin_user(user: User) -> AdminUserOut:
    return AdminUserOut(
        id=user.id,
        name=user.name,
        roll_or_emp_id=user.roll_or_emp_id,
        email=user.email,
        role=user.role,
        department=user.department,
        advisor_id=user.advisor_id,
        advisor_name=user.advisor.name if user.advisor else None,
        phone=user.phone,
        organization=user.organization,
        designation=user.designation,
        semester_or_year=user.semester_or_year,
        section=user.section,
        bio=user.bio,
    )


def _validate_advisor_assignment(
    db: Session,
    role: UserRole,
    advisor_id: int | None,
) -> User | None:
    if advisor_id is None:
        return None
    if role != UserRole.STUDENT:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only student accounts can be assigned a faculty advisor.",
        )
    advisor = db.query(User).filter(User.id == advisor_id).first()
    if advisor is None or advisor.role != UserRole.FACULTY:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Selected faculty advisor was not found.",
        )
    return advisor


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
    role: UserRole | None = Query(default=None),
    db: Session = Depends(get_db),
    _admin: User = Depends(require_roles(UserRole.ADMIN)),
) -> list[AdminUserOut]:
    """Return user directory without password hashes (Admin only)."""
    query = db.query(User).options(joinedload(User.advisor))
    if role is not None:
        query = query.filter(User.role == role)
    users = query.order_by(User.id.asc()).all()
    return [_serialize_admin_user(u) for u in users]


@router.post("/users", response_model=AdminUserOut, status_code=status.HTTP_201_CREATED)
def create_admin_user(
    payload: AdminCreateUserRequest,
    db: Session = Depends(get_db),
    admin: User = Depends(require_roles(UserRole.ADMIN)),
) -> AdminUserOut:
    """Create a new student, faculty, or organizer account (Admin only)."""
    existing_email = (
        db.query(User.id).filter(func.lower(User.email) == payload.email.lower()).first()
    )
    if existing_email is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    existing_roll = (
        db.query(User.id)
        .filter(func.lower(User.roll_or_emp_id) == payload.roll_or_emp_id.lower())
        .first()
    )
    if existing_roll is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this roll or employee ID already exists.",
        )

    advisor = _validate_advisor_assignment(db, payload.role, payload.advisor_id)

    new_user = User(
        name=payload.name,
        roll_or_emp_id=payload.roll_or_emp_id,
        email=payload.email,
        password_hash=hash_password(payload.password),
        role=payload.role,
        department=payload.department,
        advisor_id=advisor.id if advisor else None,
        phone=payload.phone,
        organization=payload.organization,
        designation=payload.designation,
        semester_or_year=payload.semester_or_year,
        section=payload.section,
        bio=payload.bio,
    )
    try:
        db.add(new_user)
        db.flush()
        db.add(
            AuditLog(
                actor_id=admin.id,
                action="USER_CREATED",
                target_type="USER",
                target_id=str(new_user.id),
                details=(
                    f"Created {new_user.role.value} account for "
                    f"{new_user.name} ({new_user.roll_or_emp_id})."
                ),
            )
        )
        db.add(
            Notification(
                user_id=new_user.id,
                message=(
                    f"Welcome to CampusConnect, {new_user.name}. "
                    "Review your account details from the Profile page."
                ),
            )
        )
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with that email or roll/employee ID already exists.",
        ) from exc

    reloaded = (
        db.query(User)
        .options(joinedload(User.advisor))
        .filter(User.id == new_user.id)
        .first()
    )
    return _serialize_admin_user(reloaded)


@router.patch("/users/{user_id}", response_model=AdminUserOut)
def update_admin_user(
    user_id: int,
    payload: AdminUpdateUserRequest,
    db: Session = Depends(get_db),
    admin: User = Depends(require_roles(UserRole.ADMIN)),
) -> AdminUserOut:
    """Update locked identity fields, advisor assignment, or profile details (Admin only)."""
    target = (
        db.query(User)
        .options(joinedload(User.advisor))
        .filter(User.id == user_id)
        .first()
    )
    if target is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found.",
        )

    updates = payload.model_dump(exclude_unset=True)
    if not updates:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No fields provided to update.",
        )

    for required_field in ("name", "roll_or_emp_id", "email", "department"):
        if required_field in updates and updates[required_field] is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"{required_field.replace('_', ' ').capitalize()} cannot be empty.",
            )

    if "email" in updates and updates["email"].lower() != target.email.lower():
        conflict = (
            db.query(User.id)
            .filter(func.lower(User.email) == updates["email"].lower(), User.id != target.id)
            .first()
        )
        if conflict is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Another account already uses this email address.",
            )

    if (
        "roll_or_emp_id" in updates
        and updates["roll_or_emp_id"].lower() != target.roll_or_emp_id.lower()
    ):
        conflict = (
            db.query(User.id)
            .filter(
                func.lower(User.roll_or_emp_id) == updates["roll_or_emp_id"].lower(),
                User.id != target.id,
            )
            .first()
        )
        if conflict is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Another account already uses this roll or employee ID.",
            )

    previous_advisor_id = target.advisor_id
    if "advisor_id" in updates:
        _validate_advisor_assignment(db, target.role, updates["advisor_id"])

    changed_fields: list[str] = []
    for field_name, field_value in updates.items():
        if getattr(target, field_name) != field_value:
            setattr(target, field_name, field_value)
            changed_fields.append(field_name)

    reassigned_pending_count = 0
    if (
        target.role == UserRole.STUDENT
        and "advisor_id" in changed_fields
        and target.advisor_id is not None
        and target.advisor_id != previous_advisor_id
    ):
        reassigned_pending_count = (
            db.query(Application)
            .filter(
                Application.student_id == target.id,
                Application.status == ApplicationStatus.PENDING,
            )
            .update({"reviewer_id": target.advisor_id}, synchronize_session=False)
        )
        if reassigned_pending_count > 0:
            db.add(
                Notification(
                    user_id=target.advisor_id,
                    message=(
                        f"{reassigned_pending_count} pending "
                        f"{'application' if reassigned_pending_count == 1 else 'applications'} "
                        f"from {target.name} ({target.roll_or_emp_id}) "
                        "transferred to your review queue."
                    ),
                )
            )

    if changed_fields:
        transfer_note = (
            f" Reassigned {reassigned_pending_count} pending application(s) to the new advisor."
            if reassigned_pending_count > 0
            else ""
        )
        db.add(
            AuditLog(
                actor_id=admin.id,
                action="USER_UPDATED",
                target_type="USER",
                target_id=str(target.id),
                details=(
                    f"Updated account fields ({', '.join(sorted(changed_fields))}) "
                    f"for {target.roll_or_emp_id}.{transfer_note}"
                ),
            )
        )
        try:
            db.commit()
        except IntegrityError as exc:
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Another account already uses that email or roll/employee ID.",
            ) from exc

    reloaded = (
        db.query(User)
        .options(joinedload(User.advisor))
        .filter(User.id == target.id)
        .first()
    )
    return _serialize_admin_user(reloaded)
