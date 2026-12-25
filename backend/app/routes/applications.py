"""Unified exemption applications routes (Standard OD, Present OD, Medical Leave) and private PDF proof serving."""

from datetime import date, datetime, timezone

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from fastapi.responses import Response
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from app.auth import get_current_user, require_roles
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
from app.schemas import AdviseeOut, ApplicationDecisionRequest, ApplicationOut, OverlapSummaryOut
from app.services import (
    as_utc,
    find_overlapping_applications,
    generate_verification_token,
    read_stored_pdf_bytes,
    remove_stored_pdf,
    validate_and_save_pdf,
)

router = APIRouter(prefix="/applications", tags=["applications"])

_APP_TYPE_LABELS = {
    ApplicationType.STANDARD_OD: "Standard OD",
    ApplicationType.PRESENT_OD: "Present OD",
    ApplicationType.MEDICAL_LEAVE: "Medical Leave",
}


def _parse_optional_event_id(raw_event_id: str | None) -> int | None:
    if raw_event_id is None:
        return None
    cleaned = raw_event_id.strip()
    if not cleaned:
        return None
    try:
        parsed = int(cleaned)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid event_id. Expected an integer.",
        ) from exc
    if parsed <= 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid event_id. Expected a positive integer.",
        )
    return parsed


def _build_conflict_message(overlaps: list[Application]) -> str | None:
    if not overlaps:
        return None
    if len(overlaps) == 1:
        item = overlaps[0]
        label = _APP_TYPE_LABELS.get(item.app_type, item.app_type.value)
        return (
            f"Overlaps with {label} ({item.verification_token}) "
            f"from {item.start_date.isoformat()} to {item.end_date.isoformat()} "
            f"[{item.status.value}]."
        )
    tokens = ", ".join(item.verification_token for item in overlaps)
    return f"Overlaps with {len(overlaps)} existing active applications ({tokens})."


def _serialize_application(app: Application, overlaps: list[Application]) -> ApplicationOut:
    overlap_summaries = [
        OverlapSummaryOut(
            id=item.id,
            app_type=item.app_type,
            start_date=item.start_date,
            end_date=item.end_date,
            status=item.status,
            verification_token=item.verification_token,
        )
        for item in overlaps
    ]
    has_proof = bool(app.proof_pdf_path)
    return ApplicationOut(
        id=app.id,
        student_id=app.student_id,
        student_name=app.student.name if app.student else "Unknown",
        student_roll_no=app.student.roll_or_emp_id if app.student else "",
        student_department=app.student.department if app.student else "",
        reviewer_id=app.reviewer_id,
        reviewer_name=app.reviewer.name if app.reviewer else "Unknown",
        app_type=app.app_type,
        event_id=app.event_id,
        event_title=app.event.title if app.event else None,
        start_date=app.start_date,
        end_date=app.end_date,
        reason=app.reason,
        has_proof=has_proof,
        proof_url=f"/api/v1/applications/{app.id}/proof" if has_proof else None,
        verification_token=app.verification_token,
        status=app.status,
        faculty_remark=app.faculty_remark,
        has_conflict_warning=bool(app.has_conflict_warning or overlap_summaries),
        conflicting_applications=overlap_summaries,
        conflict_warning_message=_build_conflict_message(overlaps),
        created_at=as_utc(app.created_at),
        decided_at=as_utc(app.decided_at),
    )


def _serialize_applications_batch(db: Session, apps: list[Application]) -> list[ApplicationOut]:
    if not apps:
        return []

    student_ids = {app.student_id for app in apps}
    active_by_student: dict[int, list[Application]] = {sid: [] for sid in student_ids}
    active_apps = (
        db.query(Application)
        .filter(
            Application.student_id.in_(student_ids),
            Application.status.in_([ApplicationStatus.PENDING, ApplicationStatus.APPROVED]),
        )
        .order_by(Application.start_date.asc(), Application.id.asc())
        .all()
    )
    for active in active_apps:
        active_by_student[active.student_id].append(active)

    serialized: list[ApplicationOut] = []
    for app in apps:
        overlaps = [
            other
            for other in active_by_student.get(app.student_id, [])
            if other.id != app.id
            and other.start_date <= app.end_date
            and other.end_date >= app.start_date
        ]
        serialized.append(_serialize_application(app, overlaps))
    return serialized


def _load_application_with_relations(db: Session, app_id: int) -> Application | None:
    return (
        db.query(Application)
        .options(
            joinedload(Application.student),
            joinedload(Application.reviewer),
            joinedload(Application.event),
        )
        .filter(Application.id == app_id)
        .first()
    )


@router.post("", response_model=ApplicationOut, status_code=status.HTTP_201_CREATED)
async def submit_application(
    app_type: ApplicationType = Form(...),
    start_date: date = Form(...),
    end_date: date = Form(...),
    reason: str = Form(...),
    event_id: str | None = Form(default=None),
    proof_pdf: UploadFile | None = File(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.STUDENT)),
) -> ApplicationOut:
    """Submit a Standard OD, Present OD, or Medical Leave application (Student only)."""
    if current_user.advisor_id is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No faculty advisor is assigned to your account. Please contact an administrator.",
        )

    advisor = db.query(User).filter(User.id == current_user.advisor_id).first()
    if advisor is None or advisor.role != UserRole.FACULTY:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Your assigned faculty reviewer is invalid. Please contact an administrator.",
        )

    if start_date > end_date:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Start date cannot be after end date.",
        )

    cleaned_reason = reason.strip()
    if len(cleaned_reason) < 5:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Reason must be at least 5 characters long.",
        )
    if len(cleaned_reason) > 1500:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Reason cannot exceed 1500 characters.",
        )

    parsed_event_id = _parse_optional_event_id(event_id)
    linked_event: Event | None = None
    if parsed_event_id is not None:
        if app_type == ApplicationType.MEDICAL_LEAVE:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Medical Leave applications cannot be linked to a campus event.",
            )
        linked_event = db.query(Event).filter(Event.id == parsed_event_id).first()
        if linked_event is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Selected campus event was not found.",
            )
        if linked_event.status != EventStatus.PUBLISHED:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot link an application to a cancelled event.",
            )
        if app_type == ApplicationType.STANDARD_OD:
            registration = (
                db.query(Registration.id)
                .filter(
                    Registration.event_id == linked_event.id,
                    Registration.student_id == current_user.id,
                )
                .first()
            )
            if registration is None:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="You must register for this campus event before linking a Standard OD application to it.",
                )

    has_uploaded_file = proof_pdf is not None and bool((proof_pdf.filename or "").strip())
    if app_type == ApplicationType.MEDICAL_LEAVE and not has_uploaded_file:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="A medical certificate PDF is required for Medical Leave applications.",
        )
    if app_type == ApplicationType.STANDARD_OD and linked_event is None and not has_uploaded_file:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Upload a PDF proof when submitting a Standard OD without a registered campus event.",
        )

    stored_pdf_filename: str | None = None
    if has_uploaded_file and proof_pdf is not None:
        stored_pdf_filename = await validate_and_save_pdf(proof_pdf)

    try:
        overlaps = find_overlapping_applications(
            db=db,
            student_id=current_user.id,
            start_date=start_date,
            end_date=end_date,
        )
        verification_token = generate_verification_token(db)

        application = Application(
            student_id=current_user.id,
            reviewer_id=advisor.id,
            app_type=app_type,
            event_id=linked_event.id if linked_event else None,
            start_date=start_date,
            end_date=end_date,
            reason=cleaned_reason,
            proof_pdf_path=stored_pdf_filename,
            verification_token=verification_token,
            status=ApplicationStatus.PENDING,
            has_conflict_warning=bool(overlaps),
        )
        db.add(application)
        db.flush()

        type_label = _APP_TYPE_LABELS[app_type]
        # Never store sensitive medical reason text inside audit_logs or notifications.
        db.add(
            AuditLog(
                actor_id=current_user.id,
                action="APPLICATION_SUBMITTED",
                target_type="APPLICATION",
                target_id=str(application.id),
                details=(
                    f"{type_label} ({verification_token}) submitted for "
                    f"{start_date.isoformat()} to {end_date.isoformat()}"
                    f"{' [CONFLICT WARNING]' if overlaps else ''}."
                ),
            )
        )
        db.add(
            Notification(
                user_id=advisor.id,
                message=(
                    f"New {type_label} application ({verification_token}) from "
                    f"{current_user.name} ({current_user.roll_or_emp_id}) awaits review"
                    f"{' — overlap warning flagged' if overlaps else ''}."
                ),
            )
        )

        db.commit()
    except Exception:
        db.rollback()
        remove_stored_pdf(stored_pdf_filename)
        raise

    reloaded = _load_application_with_relations(db, application.id)
    return _serialize_application(reloaded, overlaps)


@router.get("/me", response_model=list[ApplicationOut])
def list_my_applications(
    app_type: ApplicationType | None = Query(default=None),
    app_status: ApplicationStatus | None = Query(default=None, alias="status"),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.STUDENT)),
) -> list[ApplicationOut]:
    """List applications owned strictly by the authenticated student."""
    query = (
        db.query(Application)
        .options(
            joinedload(Application.student),
            joinedload(Application.reviewer),
            joinedload(Application.event),
        )
        .filter(Application.student_id == current_user.id)
    )
    if app_type is not None:
        query = query.filter(Application.app_type == app_type)
    if app_status is not None:
        query = query.filter(Application.status == app_status)

    apps = query.order_by(Application.created_at.desc(), Application.id.desc()).all()
    return _serialize_applications_batch(db, apps)


@router.get("/faculty-queue", response_model=list[ApplicationOut])
def list_faculty_queue(
    app_type: ApplicationType | None = Query(default=None),
    app_status: ApplicationStatus | None = Query(default=None, alias="status"),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.FACULTY)),
) -> list[ApplicationOut]:
    """List applications assigned strictly to the authenticated faculty reviewer."""
    query = (
        db.query(Application)
        .options(
            joinedload(Application.student),
            joinedload(Application.reviewer),
            joinedload(Application.event),
        )
        .filter(Application.reviewer_id == current_user.id)
    )
    if app_type is not None:
        query = query.filter(Application.app_type == app_type)
    if app_status is not None:
        query = query.filter(Application.status == app_status)

    apps = query.order_by(Application.created_at.desc(), Application.id.desc()).all()
    return _serialize_applications_batch(db, apps)


@router.get("/advisees", response_model=list[AdviseeOut])
def list_assigned_advisees(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.FACULTY)),
) -> list[AdviseeOut]:
    """Return students assigned strictly to the authenticated faculty advisor."""
    students = (
        db.query(User)
        .filter(
            User.role == UserRole.STUDENT,
            User.advisor_id == current_user.id,
        )
        .order_by(User.name.asc(), User.id.asc())
        .all()
    )
    if not students:
        return []

    student_ids = [s.id for s in students]
    count_rows = (
        db.query(Application.student_id, Application.status, func.count(Application.id))
        .filter(
            Application.reviewer_id == current_user.id,
            Application.student_id.in_(student_ids),
        )
        .group_by(Application.student_id, Application.status)
        .all()
    )
    counts: dict[int, dict[ApplicationStatus, int]] = {sid: {} for sid in student_ids}
    for sid, st, total in count_rows:
        counts[sid][st] = total

    return [
        AdviseeOut(
            id=s.id,
            name=s.name,
            roll_or_emp_id=s.roll_or_emp_id,
            email=s.email,
            department=s.department,
            phone=s.phone,
            semester_or_year=s.semester_or_year,
            section=s.section,
            bio=s.bio,
            pending_count=counts[s.id].get(ApplicationStatus.PENDING, 0),
            approved_count=counts[s.id].get(ApplicationStatus.APPROVED, 0),
            rejected_count=counts[s.id].get(ApplicationStatus.REJECTED, 0),
        )
        for s in students
    ]


@router.get("/{app_id}", response_model=ApplicationOut)
def get_application(
    app_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ApplicationOut:
    """Return a single application to its owning student or assigned faculty only."""
    application = _load_application_with_relations(db, app_id)
    if application is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Application not found.",
        )

    is_owner = current_user.role == UserRole.STUDENT and application.student_id == current_user.id
    is_reviewer = current_user.role == UserRole.FACULTY and application.reviewer_id == current_user.id
    if not (is_owner or is_reviewer):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied. You are not authorized to view this application.",
        )

    overlaps = find_overlapping_applications(
        db=db,
        student_id=application.student_id,
        start_date=application.start_date,
        end_date=application.end_date,
        exclude_application_id=application.id,
    )
    return _serialize_application(application, overlaps)


@router.post("/{app_id}/decision", response_model=ApplicationOut)
def decide_application(
    app_id: int,
    payload: ApplicationDecisionRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.FACULTY)),
) -> ApplicationOut:
    """Approve or reject an assigned PENDING application with remark, audit log, and notification."""
    application = _load_application_with_relations(db, app_id)
    if application is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Application not found.",
        )

    if application.reviewer_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied. You can only review applications assigned to you.",
        )

    if application.status != ApplicationStatus.PENDING:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"This application has already been {application.status.value.lower()}.",
        )

    if payload.decision == ApplicationStatus.REJECTED and not payload.remark:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="A remark is required when rejecting an application.",
        )

    application.status = payload.decision
    application.faculty_remark = payload.remark or None
    application.decided_at = datetime.now(timezone.utc)

    type_label = _APP_TYPE_LABELS[application.app_type]
    action_name = f"APPLICATION_{payload.decision.value}"
    remark_suffix = f" Remark: {payload.remark}" if payload.remark else ""

    db.add(
        AuditLog(
            actor_id=current_user.id,
            action=action_name,
            target_type="APPLICATION",
            target_id=str(application.id),
            details=(
                f"{type_label} ({application.verification_token}) marked "
                f"{payload.decision.value} by {current_user.name}.{remark_suffix}"
            ),
        )
    )
    db.add(
        Notification(
            user_id=application.student_id,
            message=(
                f"Your {type_label} application ({application.verification_token}) "
                f"was {payload.decision.value.lower()} by {current_user.name}.{remark_suffix}"
            ),
        )
    )

    db.commit()

    reloaded = _load_application_with_relations(db, application.id)
    overlaps = find_overlapping_applications(
        db=db,
        student_id=reloaded.student_id,
        start_date=reloaded.start_date,
        end_date=reloaded.end_date,
        exclude_application_id=reloaded.id,
    )
    return _serialize_application(reloaded, overlaps)


@router.get("/{app_id}/proof")
def get_application_proof(
    app_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Response:
    """Serve private PDF proof strictly to the owning student or assigned faculty."""
    application = db.query(Application).filter(Application.id == app_id).first()
    if application is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Application not found.",
        )

    is_owner = current_user.role == UserRole.STUDENT and application.student_id == current_user.id
    is_reviewer = current_user.role == UserRole.FACULTY and application.reviewer_id == current_user.id
    if not (is_owner or is_reviewer):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied. Only the owning student or assigned faculty reviewer can access this PDF proof.",
        )

    pdf_bytes = read_stored_pdf_bytes(application.proof_pdf_path)
    safe_download_name = f"proof-{application.verification_token}.pdf"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'inline; filename="{safe_download_name}"',
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "private, no-store",
        },
    )
