"""Idempotent database seed script for CampusConnect.

Creates the 6 SQLite tables (if missing), seeds the 4 demo accounts, 4 upcoming
sample events, 2 student event registrations, and 5 realistic student exemption
applications (with valid sample PDF proofs, one active overlap warning pair,
audit trail entries, and notifications) so every dashboard chart and review flow
displays real persisted data immediately.

Demo credentials:
- Student   : student@campus.edu   / Student@123
- Organizer : organizer@campus.edu / Organizer@123
- Faculty   : faculty@campus.edu   / Faculty@123
- Admin     : admin@campus.edu     / Admin@123
"""

from datetime import date, datetime, timedelta, timezone

from app.auth import hash_password
from app.database import SessionLocal, init_db
from app.services import store_pdf_bytes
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

DEMO_USERS = [
    {
        "name": "Dr. Priya Nair",
        "roll_or_emp_id": "FAC-204",
        "email": "faculty@campus.edu",
        "password": "Faculty@123",
        "role": UserRole.FACULTY,
        "department": "Computer Science",
        "designation": "Associate Professor",
        "phone": "+91 98450 11204",
        "bio": "Faculty advisor for Computer Science cohorts.",
    },
    {
        "name": "Aarav Sharma",
        "roll_or_emp_id": "CS2024-042",
        "email": "student@campus.edu",
        "password": "Student@123",
        "role": UserRole.STUDENT,
        "department": "Computer Science",
        "advisor_email": "faculty@campus.edu",
        "semester_or_year": "Semester 6",
        "section": "Section A",
        "phone": "+91 98450 22042",
        "bio": "B.Tech Computer Science student.",
    },
    {
        "name": "Meera Iyer",
        "roll_or_emp_id": "ORG-108",
        "email": "organizer@campus.edu",
        "password": "Organizer@123",
        "role": UserRole.ORGANIZER,
        "department": "Student Affairs",
        "organization": "Campus Student Council",
        "designation": "Student Affairs Lead",
        "phone": "+91 98450 33108",
        "bio": "Coordinates campus hackathons, workshops, and cultural auditions.",
    },
    {
        "name": "Vikram Rao",
        "roll_or_emp_id": "ADM-001",
        "email": "admin@campus.edu",
        "password": "Admin@123",
        "role": UserRole.ADMIN,
        "department": "Administration",
        "organization": "Office of Administration",
        "designation": "Portal Administrator",
        "phone": "+91 98450 44001",
        "bio": "Manages campus accounts and audit oversight.",
    },
]

_APP_TYPE_LABELS = {
    ApplicationType.STANDARD_OD: "Standard OD",
    ApplicationType.PRESENT_OD: "Present OD",
    ApplicationType.MEDICAL_LEAVE: "Medical Leave",
}


def _pdf_escape(text: str) -> str:
    return text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


def _build_sample_pdf(heading: str, lines: list[str]) -> bytes:
    """Build a valid single-page PDF-1.4 document with accurate xref byte offsets."""
    commands = [
        "BT",
        "/F1 18 Tf",
        "50 740 Td",
        f"({_pdf_escape('CampusConnect - Supporting Document')}) Tj",
        "/F1 13 Tf",
        "0 -34 Td",
        f"({_pdf_escape(heading)}) Tj",
        "/F1 11 Tf",
        "0 -20 Td",
    ]
    for line in lines:
        commands.append(f"({_pdf_escape(line)}) Tj")
        commands.append("0 -18 Td")
    commands.append("ET")
    stream_bytes = "\n".join(commands).encode("latin-1")

    objects = [
        b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
        b"2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
        (
            b"3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
            b"/Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n"
        ),
        b"4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
        (
            f"5 0 obj\n<< /Length {len(stream_bytes)} >>\nstream\n".encode("ascii")
            + stream_bytes
            + b"\nendstream\nendobj\n"
        ),
    ]

    buf = bytearray(b"%PDF-1.4\n")
    offsets = [0]
    for obj in objects:
        offsets.append(len(buf))
        buf.extend(obj)

    xref_pos = len(buf)
    buf.extend(f"xref\n0 {len(objects) + 1}\n".encode("ascii"))
    buf.extend(b"0000000000 65535 f \n")
    for off in offsets[1:]:
        buf.extend(f"{off:010d} 00000 n \n".encode("ascii"))

    buf.extend(
        (
            f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\n"
            f"startxref\n{xref_pos}\n%%EOF\n"
        ).encode("ascii")
    )
    return bytes(buf)


def _write_sample_pdf_if_missing(filename: str, heading: str, lines: list[str]) -> str:
    pdf_bytes = _build_sample_pdf(heading, lines)
    return store_pdf_bytes(filename, pdf_bytes, upsert=True)


def _build_demo_events() -> list[dict]:
    today = date.today()
    return [
        {
            "title": "Intra-College Hackathon 2026",
            "description": (
                "24-hour team sprint building campus productivity and sustainability "
                "prototypes. Mentors from industry and faculty will evaluate demos."
            ),
            "category": "Technical",
            "venue": "Innovation Lab, Block C",
            "event_date": today + timedelta(days=6),
            "capacity": 40,
        },
        {
            "title": "Hands-On FastAPI & Security Workshop",
            "description": (
                "Practical lab covering REST validation, RBAC enforcement, secure file "
                "uploads, and automated API testing."
            ),
            "category": "Workshop",
            "venue": "CS Seminar Hall 2",
            "event_date": today + timedelta(days=10),
            "capacity": 25,
        },
        {
            "title": "Annual Cultural Fest Auditions",
            "description": (
                "Preliminary auditions for music, theatre, and choreography teams "
                "representing departments at the inter-college fest."
            ),
            "category": "Cultural",
            "venue": "Main Auditorium",
            "event_date": today + timedelta(days=14),
            "capacity": 60,
        },
        {
            "title": "Robotics Club Demo Day",
            "description": (
                "Small-group showcase of autonomous line followers and robotic arms "
                "with limited bench seating for live Q&A."
            ),
            "category": "Technical",
            "venue": "Mechatronics Bay 1",
            "event_date": today + timedelta(days=18),
            "capacity": 2,
        },
    ]


def _build_demo_applications(events_by_title: dict[str, Event]) -> list[dict]:
    today = date.today()
    now = datetime.now(timezone.utc)
    hackathon = events_by_title["Intra-College Hackathon 2026"]

    return [
        {
            "verification_token": "CC-2026-D101A1",
            "app_type": ApplicationType.STANDARD_OD,
            "event_id": hackathon.id,
            "start_date": hackathon.event_date,
            "end_date": hackathon.event_date,
            "reason": "Registered participant representing Computer Science team at Intra-College Hackathon 2026.",
            "pdf_spec": None,
            "status": ApplicationStatus.APPROVED,
            "faculty_remark": "Verified registered participant roster for the hackathon.",
            "has_conflict_warning": False,
            "created_at": now - timedelta(days=4, hours=3),
            "decided_at": now - timedelta(days=3, hours=1),
        },
        {
            "verification_token": "CC-2026-D102B2",
            "app_type": ApplicationType.STANDARD_OD,
            "event_id": None,
            "start_date": today + timedelta(days=12),
            "end_date": today + timedelta(days=13),
            "reason": "Attending the National Cloud Systems Summit hosted externally as a student speaker.",
            "pdf_spec": (
                "a1111111111141118111111111111102.pdf",
                "External Event Proof - National Cloud Systems Summit",
                [
                    "Student: Aarav Sharma (CS2024-042)",
                    "Department: Computer Science",
                    f"Event Dates: {(today + timedelta(days=12)).isoformat()} to {(today + timedelta(days=13)).isoformat()}",
                    "Role: Invited Student Lightning Speaker",
                    "Status: Registration confirmed by summit committee.",
                    "Note: Sample PDF proof included for local portal review.",
                ],
            ),
            "status": ApplicationStatus.PENDING,
            "faculty_remark": None,
            "has_conflict_warning": False,
            "created_at": now - timedelta(days=2, hours=5),
            "decided_at": None,
        },
        {
            "verification_token": "CC-2026-D103C3",
            "app_type": ApplicationType.PRESENT_OD,
            "event_id": None,
            "start_date": today + timedelta(days=2),
            "end_date": today + timedelta(days=3),
            "reason": "Official university placement cell coordination and recruiter hospitality duty.",
            "pdf_spec": None,
            "status": ApplicationStatus.PENDING,
            "faculty_remark": None,
            "has_conflict_warning": True,
            "created_at": now - timedelta(days=1, hours=6),
            "decided_at": None,
        },
        {
            "verification_token": "CC-2026-D104D4",
            "app_type": ApplicationType.MEDICAL_LEAVE,
            "event_id": None,
            "start_date": today + timedelta(days=3),
            "end_date": today + timedelta(days=4),
            "reason": "Prescribed rest following acute viral fever consultation at the campus health centre.",
            "pdf_spec": (
                "b2222222222242228222222222222204.pdf",
                "Campus Health Centre - Sample Medical Certificate",
                [
                    "Patient: Aarav Sharma (CS2024-042)",
                    "Department: Computer Science",
                    f"Recommended Rest: {(today + timedelta(days=3)).isoformat()} to {(today + timedelta(days=4)).isoformat()}",
                    "Restricted Document: Visible only to student and assigned faculty.",
                    "Note: Synthetic sample certificate for local portal review.",
                ],
            ),
            "status": ApplicationStatus.PENDING,
            "faculty_remark": None,
            "has_conflict_warning": True,
            "created_at": now - timedelta(hours=18),
            "decided_at": None,
        },
        {
            "verification_token": "CC-2026-D105E5",
            "app_type": ApplicationType.PRESENT_OD,
            "event_id": None,
            "start_date": today - timedelta(days=5),
            "end_date": today - timedelta(days=5),
            "reason": "Late request for inter-department quiz club logistics duty.",
            "pdf_spec": None,
            "status": ApplicationStatus.REJECTED,
            "faculty_remark": "Submitted after attendance lock window; attach HoD endorsement if reapplying.",
            "has_conflict_warning": False,
            "created_at": now - timedelta(days=6, hours=2),
            "decided_at": now - timedelta(days=5, hours=4),
        },
    ]


def seed() -> None:
    init_db()
    db = SessionLocal()
    try:
        users_by_email: dict[str, User] = {}
        users_created = 0

        # 1. Seed accounts (first pass ensures FK targets exist).
        profile_keys = ("phone", "organization", "designation", "semester_or_year", "section", "bio")
        for data in DEMO_USERS:
            email = data["email"].lower()
            existing = db.query(User).filter(User.email == email).first()
            if existing is None:
                user = User(
                    name=data["name"],
                    roll_or_emp_id=data["roll_or_emp_id"],
                    email=email,
                    password_hash=hash_password(data["password"]),
                    role=data["role"],
                    department=data["department"],
                    phone=data.get("phone"),
                    organization=data.get("organization"),
                    designation=data.get("designation"),
                    semester_or_year=data.get("semester_or_year"),
                    section=data.get("section"),
                    bio=data.get("bio"),
                )
                db.add(user)
                db.flush()
                users_by_email[email] = user
                users_created += 1
            else:
                for key in profile_keys:
                    if data.get(key) is not None and getattr(existing, key) is None:
                        setattr(existing, key, data[key])
                users_by_email[email] = existing

        # 2. Link student to assigned faculty advisor.
        for data in DEMO_USERS:
            advisor_email = data.get("advisor_email")
            if advisor_email:
                user = users_by_email[data["email"].lower()]
                advisor = users_by_email.get(advisor_email.lower())
                if advisor and user.advisor_id != advisor.id:
                    user.advisor_id = advisor.id

        student = users_by_email["student@campus.edu"]
        faculty = users_by_email["faculty@campus.edu"]
        organizer = users_by_email["organizer@campus.edu"]

        # 3. Seed sample upcoming campus events.
        demo_events = _build_demo_events()
        events_by_title: dict[str, Event] = {}
        events_created = 0
        for event_data in demo_events:
            existing_event = (
                db.query(Event)
                .filter(
                    Event.title == event_data["title"],
                    Event.organizer_id == organizer.id,
                )
                .first()
            )
            if existing_event is None:
                existing_event = Event(
                    title=event_data["title"],
                    description=event_data["description"],
                    category=event_data["category"],
                    venue=event_data["venue"],
                    event_date=event_data["event_date"],
                    capacity=event_data["capacity"],
                    organizer_id=organizer.id,
                    status=EventStatus.PUBLISHED,
                )
                db.add(existing_event)
                db.flush()
                events_created += 1
            events_by_title[event_data["title"]] = existing_event

        # 4. Register student for 2 events so Organizer/Student analytics show live data.
        regs_created = 0
        for title in [
            "Intra-College Hackathon 2026",
            "Hands-On FastAPI & Security Workshop",
        ]:
            ev = events_by_title[title]
            exists_reg = (
                db.query(Registration.id)
                .filter(Registration.event_id == ev.id, Registration.student_id == student.id)
                .first()
            )
            if exists_reg is None:
                db.add(Registration(event_id=ev.id, student_id=student.id))
                regs_created += 1

        # 5. Seed active/historical applications, PDF proofs, audit logs & notifications.
        demo_apps = _build_demo_applications(events_by_title)
        apps_created = 0
        for spec in demo_apps:
            token = spec["verification_token"]
            existing_app = (
                db.query(Application)
                .filter(Application.verification_token == token)
                .first()
            )
            if existing_app is not None:
                if spec["pdf_spec"] is not None:
                    filename, heading, lines = spec["pdf_spec"]
                    _write_sample_pdf_if_missing(filename, heading, lines)
                continue

            stored_pdf = None
            if spec["pdf_spec"] is not None:
                filename, heading, lines = spec["pdf_spec"]
                stored_pdf = _write_sample_pdf_if_missing(filename, heading, lines)

            app_row = Application(
                student_id=student.id,
                reviewer_id=faculty.id,
                app_type=spec["app_type"],
                event_id=spec["event_id"],
                start_date=spec["start_date"],
                end_date=spec["end_date"],
                reason=spec["reason"],
                proof_pdf_path=stored_pdf,
                verification_token=token,
                status=spec["status"],
                faculty_remark=spec["faculty_remark"],
                has_conflict_warning=spec["has_conflict_warning"],
                created_at=spec["created_at"],
                decided_at=spec["decided_at"],
            )
            db.add(app_row)
            db.flush()
            apps_created += 1

            type_label = _APP_TYPE_LABELS[spec["app_type"]]
            conflict_tag = " [CONFLICT WARNING]" if spec["has_conflict_warning"] else ""
            # Never store sensitive medical reason text inside audit_logs or notifications.
            db.add(
                AuditLog(
                    actor_id=student.id,
                    action="APPLICATION_SUBMITTED",
                    target_type="APPLICATION",
                    target_id=str(app_row.id),
                    details=(
                        f"{type_label} ({token}) submitted for "
                        f"{spec['start_date'].isoformat()} to {spec['end_date'].isoformat()}"
                        f"{conflict_tag}."
                    ),
                    created_at=spec["created_at"],
                )
            )

            if spec["status"] == ApplicationStatus.PENDING:
                db.add(
                    Notification(
                        user_id=faculty.id,
                        message=(
                            f"New {type_label} application ({token}) from "
                            f"{student.name} ({student.roll_or_emp_id}) awaits review"
                            f"{' — overlap warning flagged' if spec['has_conflict_warning'] else ''}."
                        ),
                        is_read=False,
                        created_at=spec["created_at"],
                    )
                )
            else:
                remark_suffix = (
                    f" Remark: {spec['faculty_remark']}" if spec["faculty_remark"] else ""
                )
                db.add(
                    AuditLog(
                        actor_id=faculty.id,
                        action=f"APPLICATION_{spec['status'].value}",
                        target_type="APPLICATION",
                        target_id=str(app_row.id),
                        details=(
                            f"{type_label} ({token}) marked {spec['status'].value} "
                            f"by {faculty.name}.{remark_suffix}"
                        ),
                        created_at=spec["decided_at"],
                    )
                )
                db.add(
                    Notification(
                        user_id=student.id,
                        message=(
                            f"Your {type_label} application ({token}) was "
                            f"{spec['status'].value.lower()} by {faculty.name}.{remark_suffix}"
                        ),
                        is_read=spec["status"] == ApplicationStatus.APPROVED,
                        created_at=spec["decided_at"],
                    )
                )

        db.commit()
        print(
            f"Users: {users_created} created, {len(DEMO_USERS) - users_created} existed."
        )
        print(
            f"Events: {events_created} created, {len(demo_events) - events_created} existed."
        )
        print(f"Registrations: {regs_created} created.")
        print(
            f"Applications: {apps_created} created, {len(demo_apps) - apps_created} existed."
        )
        for data in DEMO_USERS:
            print(f"  - {data['role'].value:<9} | {data['email']:<22} | {data['password']}")
    finally:
        db.close()


if __name__ == "__main__":
    seed()
