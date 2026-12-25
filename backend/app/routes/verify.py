"""Two-tier verification QR endpoint (/api/v1/verify/{token}).

Tier 1 (Public / unauthenticated / non-assigned viewers):
    Returns ONLY safe verification metadata: application ID, token, student name,
    roll number, request type, date range, live status, and reviewer name.
    Never exposes medical reason, proof URL/PDF, overlap warnings, or remarks.

Tier 2 (Authenticated assigned Faculty reviewer only):
    Unlocks student department, linked event, reason, overlap warnings,
    authenticated proof_url, remark/decision metadata, and can_review=true.
"""

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session, joinedload

from app.auth import get_optional_current_user
from app.database import get_db
from app.models import Application, ApplicationType, User, UserRole
from app.schemas import FacultyVerificationOut, OverlapSummaryOut, PublicVerificationOut, VerificationResponse
from app.services import as_utc, find_overlapping_applications

router = APIRouter(prefix="/verify", tags=["verify"])

_APP_TYPE_LABELS = {
    ApplicationType.STANDARD_OD: "Standard OD",
    ApplicationType.PRESENT_OD: "Present OD",
    ApplicationType.MEDICAL_LEAVE: "Medical Leave",
}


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


@router.get("/{token}", response_model=VerificationResponse)
def verify_application_token(
    token: str,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_optional_current_user),
) -> VerificationResponse:
    """Resolve an application verification QR token with strict two-tier privacy."""
    normalized_token = token.strip().upper()
    if not normalized_token:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Verification token not found.",
        )

    application = (
        db.query(Application)
        .options(
            joinedload(Application.student),
            joinedload(Application.reviewer),
            joinedload(Application.event),
        )
        .filter(Application.verification_token == normalized_token)
        .first()
    )
    if application is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Verification token not found.",
        )

    is_assigned_faculty = (
        current_user is not None
        and current_user.role == UserRole.FACULTY
        and current_user.id == application.reviewer_id
    )

    if not is_assigned_faculty:
        return PublicVerificationOut(
            application_id=application.id,
            verification_token=application.verification_token,
            student_name=application.student.name if application.student else "Unknown",
            student_roll_no=application.student.roll_or_emp_id if application.student else "",
            app_type=application.app_type,
            start_date=application.start_date,
            end_date=application.end_date,
            status=application.status,
            reviewer_name=application.reviewer.name if application.reviewer else "Unknown",
        )

    overlaps = find_overlapping_applications(
        db=db,
        student_id=application.student_id,
        start_date=application.start_date,
        end_date=application.end_date,
        exclude_application_id=application.id,
    )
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
    has_proof = bool(application.proof_pdf_path)

    return FacultyVerificationOut(
        application_id=application.id,
        verification_token=application.verification_token,
        student_name=application.student.name if application.student else "Unknown",
        student_roll_no=application.student.roll_or_emp_id if application.student else "",
        student_department=application.student.department if application.student else "",
        app_type=application.app_type,
        event_id=application.event_id,
        event_title=application.event.title if application.event else None,
        start_date=application.start_date,
        end_date=application.end_date,
        status=application.status,
        reviewer_name=application.reviewer.name if application.reviewer else "Unknown",
        reason=application.reason,
        has_proof=has_proof,
        proof_url=f"/api/v1/applications/{application.id}/proof" if has_proof else None,
        has_conflict_warning=bool(application.has_conflict_warning or overlap_summaries),
        conflicting_applications=overlap_summaries,
        conflict_warning_message=_build_conflict_message(overlaps),
        faculty_remark=application.faculty_remark,
        created_at=as_utc(application.created_at),
        decided_at=as_utc(application.decided_at),
    )
