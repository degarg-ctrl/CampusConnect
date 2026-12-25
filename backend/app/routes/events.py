"""Event listing, creation, updates, registration, and participant roster routes."""

from datetime import date, datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import and_, func, insert, literal, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.auth import get_current_user, require_roles
from app.database import get_db
from app.models import Event, EventStatus, Registration, User, UserRole
from app.services import as_utc
from app.schemas import (
    EventCreateRequest,
    EventOut,
    EventParticipantsOut,
    EventUpdateRequest,
    ParticipantOut,
    RegistrationOut,
)

router = APIRouter(prefix="/events", tags=["events"])


def _escape_like(value: str) -> str:
    """Escape SQL LIKE wildcard characters so searches treat them literally."""
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def _serialize_event(
    event: Event,
    registered_count: int,
    is_registered: bool,
    current_user: User,
) -> EventOut:
    spots_remaining = max(0, event.capacity - registered_count)
    return EventOut(
        id=event.id,
        title=event.title,
        description=event.description,
        category=event.category,
        venue=event.venue,
        event_date=event.event_date,
        capacity=event.capacity,
        organizer_id=event.organizer_id,
        organizer_name=event.organizer.name if event.organizer else "Unknown",
        organizer_organization=(
            event.organizer.organization if event.organizer else None
        ),
        status=event.status,
        created_at=as_utc(event.created_at),
        registered_count=registered_count,
        spots_remaining=spots_remaining,
        is_full=registered_count >= event.capacity,
        is_past=event.event_date < date.today(),
        is_registered=is_registered,
        is_owner=event.organizer_id == current_user.id,
    )


def _load_event_metrics(
    db: Session,
    event_ids: list[int],
    student_id: int | None,
) -> tuple[dict[int, int], set[int]]:
    if not event_ids:
        return {}, set()

    counts_rows = (
        db.query(Registration.event_id, func.count(Registration.id))
        .filter(Registration.event_id.in_(event_ids))
        .group_by(Registration.event_id)
        .all()
    )
    counts = {event_id: count for event_id, count in counts_rows}

    registered_ids: set[int] = set()
    if student_id is not None:
        reg_rows = (
            db.query(Registration.event_id)
            .filter(
                Registration.event_id.in_(event_ids),
                Registration.student_id == student_id,
            )
            .all()
        )
        registered_ids = {row[0] for row in reg_rows}

    return counts, registered_ids


def _get_owned_event_or_error(db: Session, event_id: int, organizer: User) -> Event:
    event = (
        db.query(Event)
        .options(joinedload(Event.organizer))
        .filter(Event.id == event_id)
        .first()
    )
    if event is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Event not found.",
        )
    if event.organizer_id != organizer.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied. You can only manage events you created.",
        )
    return event


@router.get("", response_model=list[EventOut])
def list_events(
    search: str | None = Query(default=None, max_length=200),
    category: str | None = Query(default=None, max_length=80),
    include_cancelled: bool = Query(default=False),
    mine_only: bool = Query(default=False),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[EventOut]:
    """List published events with optional search/category filters.

    Organizers may pass ``include_cancelled=true`` to view their own cancelled
    events alongside published events, or ``mine_only=true`` to restrict to
    events they created.
    """
    query = db.query(Event).options(joinedload(Event.organizer))

    if mine_only and current_user.role == UserRole.ORGANIZER:
        query = query.filter(Event.organizer_id == current_user.id)
        if not include_cancelled:
            query = query.filter(Event.status == EventStatus.PUBLISHED)
    elif include_cancelled and current_user.role == UserRole.ORGANIZER:
        query = query.filter(
            or_(
                Event.status == EventStatus.PUBLISHED,
                and_(
                    Event.status == EventStatus.CANCELLED,
                    Event.organizer_id == current_user.id,
                ),
            )
        )
    else:
        query = query.filter(Event.status == EventStatus.PUBLISHED)

    if search and search.strip():
        pattern = f"%{_escape_like(search.strip())}%"
        query = query.filter(
            or_(
                Event.title.ilike(pattern, escape="\\"),
                Event.description.ilike(pattern, escape="\\"),
                Event.venue.ilike(pattern, escape="\\"),
            )
        )

    if category and category.strip():
        query = query.filter(func.lower(Event.category) == category.strip().lower())

    events = query.order_by(Event.event_date.asc(), Event.id.asc()).all()
    student_id = current_user.id if current_user.role == UserRole.STUDENT else None
    counts, registered_ids = _load_event_metrics(db, [e.id for e in events], student_id)

    return [
        _serialize_event(
            event=event,
            registered_count=counts.get(event.id, 0),
            is_registered=event.id in registered_ids,
            current_user=current_user,
        )
        for event in events
    ]


@router.get("/{event_id}", response_model=EventOut)
def get_event(
    event_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> EventOut:
    """Return details for a single event."""
    event = (
        db.query(Event)
        .options(joinedload(Event.organizer))
        .filter(Event.id == event_id)
        .first()
    )
    if event is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Event not found.",
        )

    is_owner = event.organizer_id == current_user.id
    if event.status == EventStatus.CANCELLED and not is_owner:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Event not found.",
        )

    student_id = current_user.id if current_user.role == UserRole.STUDENT else None
    counts, registered_ids = _load_event_metrics(db, [event.id], student_id)
    return _serialize_event(
        event=event,
        registered_count=counts.get(event.id, 0),
        is_registered=event.id in registered_ids,
        current_user=current_user,
    )


@router.post("", response_model=EventOut, status_code=status.HTTP_201_CREATED)
def create_event(
    payload: EventCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.ORGANIZER)),
) -> EventOut:
    """Create and publish a new campus event (Organizer only)."""
    if payload.event_date < date.today():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Event date cannot be in the past.",
        )

    event = Event(
        title=payload.title,
        description=payload.description,
        category=payload.category,
        venue=payload.venue,
        event_date=payload.event_date,
        capacity=payload.capacity,
        organizer_id=current_user.id,
        status=EventStatus.PUBLISHED,
    )
    db.add(event)
    db.commit()
    db.refresh(event)
    # Attach loaded organizer relation for serialization without an extra query failure.
    event.organizer = current_user

    return _serialize_event(
        event=event,
        registered_count=0,
        is_registered=False,
        current_user=current_user,
    )


@router.patch("/{event_id}", response_model=EventOut)
def update_event(
    event_id: int,
    payload: EventUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.ORGANIZER)),
) -> EventOut:
    """Update or cancel/republish an event owned by the current organizer."""
    event = _get_owned_event_or_error(db, event_id, current_user)
    updates = payload.model_dump(exclude_unset=True)
    if not updates:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No fields provided to update.",
        )

    if "event_date" in updates and updates["event_date"] is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Event date cannot be empty.",
        )
    if "capacity" in updates and updates["capacity"] is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Capacity cannot be empty.",
        )
    if "status" in updates and updates["status"] is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Status cannot be empty.",
        )

    if "event_date" in updates and updates["event_date"] != event.event_date:
        if updates["event_date"] < date.today():
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Event date cannot be moved into the past.",
            )

    current_count = (
        db.query(func.count(Registration.id))
        .filter(Registration.event_id == event.id)
        .scalar()
        or 0
    )
    if "capacity" in updates and updates["capacity"] < current_count:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"Capacity cannot be less than current registered count "
                f"({current_count})."
            ),
        )

    for field_name, field_value in updates.items():
        setattr(event, field_name, field_value)

    db.commit()
    db.refresh(event)
    event.organizer = current_user

    return _serialize_event(
        event=event,
        registered_count=current_count,
        is_registered=False,
        current_user=current_user,
    )


@router.post(
    "/{event_id}/register",
    response_model=RegistrationOut,
    status_code=status.HTTP_201_CREATED,
)
def register_for_event(
    event_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.STUDENT)),
) -> RegistrationOut:
    """Register the authenticated student for a published event.

    Enforces duplicate and capacity checks atomically in SQLite so concurrent
    requests cannot oversell the final seat.
    """
    event = db.query(Event).filter(Event.id == event_id).first()
    if event is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Event not found.",
        )

    if event.status != EventStatus.PUBLISHED:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This event has been cancelled and is not accepting registrations.",
        )

    if event.event_date < date.today():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Registration is closed for past events.",
        )

    existing = (
        db.query(Registration)
        .filter(
            Registration.event_id == event_id,
            Registration.student_id == current_user.id,
        )
        .first()
    )
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You are already registered for this event.",
        )

    now = datetime.now(timezone.utc)
    capacity_subq = (
        select(Event.capacity)
        .where(
            Event.id == event_id,
            Event.status == EventStatus.PUBLISHED,
            Event.event_date >= date.today(),
        )
        .scalar_subquery()
    )
    count_subq = (
        select(func.count(Registration.id))
        .where(Registration.event_id == event_id)
        .scalar_subquery()
    )
    insert_select = (
        select(
            Event.id,
            literal(current_user.id, type_=Registration.student_id.type),
            literal(now, type_=Registration.created_at.type),
        )
        .where(
            Event.id == event_id,
            Event.status == EventStatus.PUBLISHED,
            Event.event_date >= date.today(),
            count_subq < capacity_subq,
        )
    )
    stmt = insert(Registration).from_select(
        ["event_id", "student_id", "created_at"],
        insert_select,
    )

    try:
        result = db.execute(stmt)
        if result.rowcount != 1:
            db.rollback()
            refreshed_event = db.query(Event).filter(Event.id == event_id).first()
            if refreshed_event is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Event not found.",
                )
            if refreshed_event.status != EventStatus.PUBLISHED:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="This event has been cancelled and is not accepting registrations.",
                )
            if refreshed_event.event_date < date.today():
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Registration is closed for past events.",
                )
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This event has reached its maximum capacity.",
            )
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You are already registered for this event.",
        ) from exc

    registration = (
        db.query(Registration)
        .filter(
            Registration.event_id == event_id,
            Registration.student_id == current_user.id,
        )
        .first()
    )
    refreshed_event = db.query(Event).filter(Event.id == event_id).first()
    registered_count = (
        db.query(func.count(Registration.id))
        .filter(Registration.event_id == event_id)
        .scalar()
        or 0
    )

    return RegistrationOut(
        id=registration.id,
        event_id=event_id,
        event_title=refreshed_event.title,
        student_id=current_user.id,
        created_at=as_utc(registration.created_at),
        registered_count=registered_count,
        spots_remaining=max(0, refreshed_event.capacity - registered_count),
        message=f"Successfully registered for {refreshed_event.title}.",
    )


@router.delete("/{event_id}/register", status_code=status.HTTP_200_OK)
def unregister_from_event(
    event_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.STUDENT)),
) -> dict[str, object]:
    """Cancel the authenticated student's own registration for an event."""
    event = db.query(Event).filter(Event.id == event_id).first()
    if event is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Event not found.",
        )

    registration = (
        db.query(Registration)
        .filter(
            Registration.event_id == event_id,
            Registration.student_id == current_user.id,
        )
        .first()
    )
    if registration is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="You are not registered for this event.",
        )

    if event.event_date < date.today():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot cancel registration for a past event.",
        )

    db.delete(registration)
    db.commit()

    registered_count = (
        db.query(func.count(Registration.id))
        .filter(Registration.event_id == event_id)
        .scalar()
        or 0
    )
    return {
        "message": f"Registration cancelled for {event.title}.",
        "event_id": event_id,
        "registered_count": registered_count,
        "spots_remaining": max(0, event.capacity - registered_count),
    }


@router.get("/{event_id}/participants", response_model=EventParticipantsOut)
def get_event_participants(
    event_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.ORGANIZER)),
) -> EventParticipantsOut:
    """Return registered students for an event owned by the current organizer."""
    event = _get_owned_event_or_error(db, event_id, current_user)

    registrations = (
        db.query(Registration)
        .options(joinedload(Registration.student).joinedload(User.advisor))
        .filter(Registration.event_id == event_id)
        .order_by(Registration.created_at.asc(), Registration.id.asc())
        .all()
    )

    participants = [
        ParticipantOut(
            registration_id=reg.id,
            student_id=reg.student.id,
            name=reg.student.name,
            roll_or_emp_id=reg.student.roll_or_emp_id,
            email=reg.student.email,
            department=reg.student.department,
            semester_or_year=reg.student.semester_or_year,
            advisor_name=reg.student.advisor.name if reg.student.advisor else None,
            registered_at=as_utc(reg.created_at),
        )
        for reg in registrations
    ]

    return EventParticipantsOut(
        event_id=event.id,
        event_title=event.title,
        event_date=event.event_date,
        venue=event.venue,
        capacity=event.capacity,
        registered_count=len(participants),
        status=event.status,
        participants=participants,
    )
