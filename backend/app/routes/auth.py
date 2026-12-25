"""Authentication routes: login, current-user profile, and role-scoped profile updates."""

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session, joinedload

from app.auth import create_access_token, get_current_user, verify_password
from app.database import get_db
from app.models import AuditLog, User, UserRole
from app.schemas import LoginRequest, ProfileUpdateRequest, TokenResponse, UserOut

router = APIRouter(prefix="/auth", tags=["auth"])

LOCKED_IDENTITY_FIELDS = ("name", "roll_or_emp_id", "email", "role", "advisor_id")
ALL_PROFILE_FIELDS = (
    "name",
    "roll_or_emp_id",
    "email",
    "role",
    "department",
    "advisor_id",
    "organization",
    "designation",
    "semester_or_year",
    "section",
    "phone",
    "bio",
)
EDITABLE_FIELDS_BY_ROLE: dict[UserRole, tuple[str, ...]] = {
    UserRole.STUDENT: ("phone", "semester_or_year", "section", "bio"),
    UserRole.ORGANIZER: ("organization", "designation", "phone", "bio"),
    UserRole.FACULTY: ("department", "designation", "phone", "bio"),
    UserRole.ADMIN: ("department", "organization", "designation", "phone", "bio"),
}
FIELD_LABELS = {
    "name": "Full name",
    "roll_or_emp_id": "Roll or employee ID",
    "email": "Email address",
    "role": "Account role",
    "department": "Department",
    "advisor_id": "Faculty advisor",
    "organization": "Organization",
    "designation": "Designation",
    "semester_or_year": "Semester or year",
    "section": "Section",
    "phone": "Phone number",
    "bio": "Bio",
}


def _serialize_user(user: User) -> UserOut:
    editable = list(EDITABLE_FIELDS_BY_ROLE.get(user.role, ()))
    locked = [field for field in ALL_PROFILE_FIELDS if field not in editable]
    return UserOut(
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
        editable_fields=editable,
        locked_fields=locked,
    )


@router.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)) -> TokenResponse:
    """Authenticate a user by email and password and return a JWT token."""
    normalized_email = payload.email.strip().lower()
    user = (
        db.query(User)
        .options(joinedload(User.advisor))
        .filter(User.email == normalized_email)
        .first()
    )
    if user is None or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    token = create_access_token(user)
    return TokenResponse(access_token=token, user=_serialize_user(user))


@router.get("/me", response_model=UserOut)
def get_me(current_user: User = Depends(get_current_user)) -> UserOut:
    """Return the authenticated user's profile and role."""
    return _serialize_user(current_user)


@router.patch("/me", response_model=UserOut)
def update_me(
    payload: ProfileUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> UserOut:
    """Update only the profile fields permitted for the authenticated user's role."""
    extra_keys = sorted((payload.model_extra or {}).keys())
    if extra_keys:
        locked_attempts = [k for k in extra_keys if k in LOCKED_IDENTITY_FIELDS]
        if locked_attempts:
            labels = ", ".join(FIELD_LABELS.get(k, k) for k in locked_attempts)
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=(
                    f"Locked identity fields cannot be changed directly ({labels}). "
                    "Contact an administrator."
                ),
            )
        unknown_keys = ", ".join(extra_keys)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported profile field(s): {unknown_keys}.",
        )

    updates = payload.model_dump(exclude_unset=True)
    if not updates:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No profile fields provided to update.",
        )

    allowed_fields = set(EDITABLE_FIELDS_BY_ROLE.get(current_user.role, ()))
    forbidden_fields = sorted(k for k in updates if k not in allowed_fields)
    if forbidden_fields:
        labels = ", ".join(FIELD_LABELS.get(k, k) for k in forbidden_fields)
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=(
                f"Your role ({current_user.role.value}) cannot edit: {labels}. "
                "Contact an administrator if these details need to change."
            ),
        )

    if "department" in updates and updates["department"] is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Department cannot be empty.",
        )

    changed_fields: list[str] = []
    for field_name, field_value in updates.items():
        if getattr(current_user, field_name) != field_value:
            setattr(current_user, field_name, field_value)
            changed_fields.append(field_name)

    if changed_fields:
        db.add(
            AuditLog(
                actor_id=current_user.id,
                action="PROFILE_UPDATED",
                target_type="USER",
                target_id=str(current_user.id),
                details=f"Updated profile fields ({', '.join(sorted(changed_fields))}).",
            )
        )
        db.commit()

    refreshed = (
        db.query(User)
        .options(joinedload(User.advisor))
        .filter(User.id == current_user.id)
        .first()
    )
    return _serialize_user(refreshed)
