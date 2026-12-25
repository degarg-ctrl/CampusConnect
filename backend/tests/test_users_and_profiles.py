"""Tests for admin user provisioning, locked identity security, profile editing, and additive DB migration."""

from datetime import date, timedelta

from sqlalchemy import create_engine, inspect, text

import app.database as db_module
from tests.conftest import MINIMAL_PDF


def test_admin_creates_faculty_organizer_and_student_with_audit_logs(client, auth_headers):
    admin_hdrs = auth_headers("admin")

    # Non-admins cannot create or edit users.
    for role_key in ("student1", "organizer1", "faculty1"):
        resp = client.post(
            "/api/v1/admin/users",
            json={
                "name": "Unauthorized User",
                "roll_or_emp_id": "UNAUTH-01",
                "email": "unauth@test.edu",
                "password": "Password@123",
                "role": "STUDENT",
                "department": "CSE",
            },
            headers=auth_headers(role_key),
        )
        assert resp.status_code == 403
        patch_resp = client.patch(
            "/api/v1/admin/users/1",
            json={"department": "Physics"},
            headers=auth_headers(role_key),
        )
        assert patch_resp.status_code == 403

    # Admin cannot create another ADMIN via this endpoint.
    admin_role_resp = client.post(
        "/api/v1/admin/users",
        json={
            "name": "Extra Admin",
            "roll_or_emp_id": "ADM-999",
            "email": "extraadmin@test.edu",
            "password": "Password@123",
            "role": "ADMIN",
            "department": "Admin",
        },
        headers=admin_hdrs,
    )
    assert admin_role_resp.status_code == 422

    # 1. Create Faculty.
    fac_resp = client.post(
        "/api/v1/admin/users",
        json={
            "name": "Dr. Kavita Menon",
            "roll_or_emp_id": "FAC-301",
            "email": "Kavita@Test.edu",
            "password": "FacultyNew@123",
            "role": "FACULTY",
            "department": "Electronics",
            "designation": "Professor",
        },
        headers=admin_hdrs,
    )
    assert fac_resp.status_code == 201, fac_resp.text
    fac_data = fac_resp.json()
    assert fac_data["email"] == "kavita@test.edu"
    assert "password_hash" not in fac_data
    assert fac_data["designation"] == "Professor"

    # 2. Create Event Manager / Organizer.
    org_resp = client.post(
        "/api/v1/admin/users",
        json={
            "name": "Nikhil Joshi",
            "roll_or_emp_id": "ORG-205",
            "email": "nikhil@test.edu",
            "password": "OrganizerNew@123",
            "role": "ORGANIZER",
            "department": "Student Affairs",
            "organization": "Robotics Society",
            "designation": "Event Coordinator",
        },
        headers=admin_hdrs,
    )
    assert org_resp.status_code == 201, org_resp.text
    assert org_resp.json()["organization"] == "Robotics Society"

    # Assigning a faculty advisor to an organizer must fail (400).
    bad_org_advisor = client.post(
        "/api/v1/admin/users",
        json={
            "name": "Bad Org",
            "roll_or_emp_id": "ORG-999",
            "email": "badorg@test.edu",
            "password": "OrganizerNew@123",
            "role": "ORGANIZER",
            "department": "Clubs",
            "advisor_id": fac_data["id"],
        },
        headers=admin_hdrs,
    )
    assert bad_org_advisor.status_code == 400

    # 3. Create Student assigned to new Faculty.
    stu_resp = client.post(
        "/api/v1/admin/users",
        json={
            "name": "Rohan Verma",
            "roll_or_emp_id": "EC2024-088",
            "email": "rohan@test.edu",
            "password": "StudentNew@123",
            "role": "STUDENT",
            "department": "Electronics",
            "advisor_id": fac_data["id"],
            "semester_or_year": "Semester 4",
            "section": "Section B",
        },
        headers=admin_hdrs,
    )
    assert stu_resp.status_code == 201, stu_resp.text
    stu_data = stu_resp.json()
    assert stu_data["advisor_id"] == fac_data["id"]
    assert stu_data["advisor_name"] == "Dr. Kavita Menon"

    # Duplicate email and roll/emp ID (case-insensitive) return 409.
    dup_email = client.post(
        "/api/v1/admin/users",
        json={
            "name": "Dup Email",
            "roll_or_emp_id": "EC2024-099",
            "email": "ROHAN@test.edu",
            "password": "StudentNew@123",
            "role": "STUDENT",
            "department": "Electronics",
        },
        headers=admin_hdrs,
    )
    assert dup_email.status_code == 409

    dup_roll = client.post(
        "/api/v1/admin/users",
        json={
            "name": "Dup Roll",
            "roll_or_emp_id": "ec2024-088",
            "email": "other@test.edu",
            "password": "StudentNew@123",
            "role": "STUDENT",
            "department": "Electronics",
        },
        headers=admin_hdrs,
    )
    assert dup_roll.status_code == 409

    # Assigning a non-faculty user as advisor fails (400).
    bad_advisor = client.post(
        "/api/v1/admin/users",
        json={
            "name": "Bad Advisor Student",
            "roll_or_emp_id": "EC2024-111",
            "email": "badadv@test.edu",
            "password": "StudentNew@123",
            "role": "STUDENT",
            "department": "Electronics",
            "advisor_id": org_resp.json()["id"],
        },
        headers=admin_hdrs,
    )
    assert bad_advisor.status_code == 400

    # New student can log in and receives welcome notification.
    login_resp = client.post(
        "/api/v1/auth/login",
        json={"email": "rohan@test.edu", "password": "StudentNew@123"},
    )
    assert login_resp.status_code == 200
    stu_hdrs = {"Authorization": f"Bearer {login_resp.json()['access_token']}"}
    notifs = client.get("/api/v1/notifications", headers=stu_hdrs).json()
    assert notifs["unread_count"] == 1

    # Audit logs record USER_CREATED without leaking passwords.
    logs_resp = client.get("/api/v1/admin/audit-logs?action=USER_CREATED", headers=admin_hdrs)
    assert logs_resp.status_code == 200
    assert len(logs_resp.json()) == 3
    assert "StudentNew@123" not in logs_resp.text
    assert "FacultyNew@123" not in logs_resp.text

    # Admin updates locked identity fields and advisor assignment cleanly.
    edit_resp = client.patch(
        f"/api/v1/admin/users/{stu_data['id']}",
        json={"name": "Rohan K. Verma", "department": "Robotics"},
        headers=admin_hdrs,
    )
    assert edit_resp.status_code == 200
    assert edit_resp.json()["name"] == "Rohan K. Verma"
    assert edit_resp.json()["department"] == "Robotics"

    # Admin cannot clear required name with null.
    null_name = client.patch(
        f"/api/v1/admin/users/{stu_data['id']}",
        json={"name": None},
        headers=admin_hdrs,
    )
    assert null_name.status_code == 400

    # Role filter on admin user directory works.
    fac_list = client.get("/api/v1/admin/users?role=FACULTY", headers=admin_hdrs).json()
    assert all(u["role"] == "FACULTY" for u in fac_list)
    assert any(u["email"] == "kavita@test.edu" for u in fac_list)


def test_role_scoped_profile_updates_block_locked_identity_fields(
    client, auth_headers, sample_event
):
    stu_hdrs = auth_headers("student1")
    org_hdrs = auth_headers("organizer1")
    fac_hdrs = auth_headers("faculty1")
    adm_hdrs = auth_headers("admin")

    # Verify /auth/me returns server-driven editable/locked field lists.
    stu_me = client.get("/api/v1/auth/me", headers=stu_hdrs).json()
    assert "phone" in stu_me["editable_fields"]
    assert "name" in stu_me["locked_fields"]
    assert "department" in stu_me["locked_fields"]

    # Student can edit allowed basic details.
    stu_ok = client.patch(
        "/api/v1/auth/me",
        json={
            "phone": "+91 90000 12345",
            "semester_or_year": "Semester 7",
            "section": "Section C",
            "bio": "Interested in embedded systems.",
        },
        headers=stu_hdrs,
    )
    assert stu_ok.status_code == 200, stu_ok.text
    assert stu_ok.json()["phone"] == "+91 90000 12345"
    assert stu_ok.json()["semester_or_year"] == "Semester 7"

    # Student CANNOT modify locked identity or other roles' fields.
    for payload in (
        {"name": "Impostor Name"},
        {"roll_or_emp_id": "FAKE-999"},
        {"email": "hacker@test.edu"},
        {"role": "ADMIN"},
        {"advisor_id": 2},
        {"department": "Mechanical"},
        {"organization": "Fake Council"},
        {"designation": "Dean"},
    ):
        resp = client.patch("/api/v1/auth/me", json=payload, headers=stu_hdrs)
        assert resp.status_code == 403, f"Expected 403 for student payload {payload}, got {resp.status_code}"

    # Invalid phone rejected.
    bad_phone = client.patch("/api/v1/auth/me", json={"phone": "abc"}, headers=stu_hdrs)
    assert bad_phone.status_code == 422

    # Unknown field rejected with 400.
    unknown = client.patch("/api/v1/auth/me", json={"nickname": "Ace"}, headers=stu_hdrs)
    assert unknown.status_code == 400

    # Organizer can update organization & designation; reflected on /events!
    org_ok = client.patch(
        "/api/v1/auth/me",
        json={"organization": "Innovation & Tech Club", "designation": "President"},
        headers=org_hdrs,
    )
    assert org_ok.status_code == 200, org_ok.text
    assert org_ok.json()["organization"] == "Innovation & Tech Club"

    ev_resp = client.get(f"/api/v1/events/{sample_event.id}", headers=stu_hdrs)
    assert ev_resp.status_code == 200
    assert ev_resp.json()["organizer_organization"] == "Innovation & Tech Club"

    # Organizer cannot modify name or department.
    assert client.patch("/api/v1/auth/me", json={"department": "Civil"}, headers=org_hdrs).status_code == 403
    assert client.patch("/api/v1/auth/me", json={"name": "Fake Org"}, headers=org_hdrs).status_code == 403

    # Faculty can update department & designation, but NOT name/email/role/section.
    fac_ok = client.patch(
        "/api/v1/auth/me",
        json={"department": "Computer Science & AI", "designation": "Head of Department"},
        headers=fac_hdrs,
    )
    assert fac_ok.status_code == 200, fac_ok.text
    assert fac_ok.json()["department"] == "Computer Science & AI"
    assert client.patch("/api/v1/auth/me", json={"name": "Dr. Fake"}, headers=fac_hdrs).status_code == 403
    assert client.patch("/api/v1/auth/me", json={"section": "A"}, headers=fac_hdrs).status_code == 403
    assert client.patch("/api/v1/auth/me", json={"department": ""}, headers=fac_hdrs).status_code == 422

    # Admin can update own organization/department, but locked identity fields remain protected.
    adm_ok = client.patch(
        "/api/v1/auth/me",
        json={"organization": "Registrar Office"},
        headers=adm_hdrs,
    )
    assert adm_ok.status_code == 200
    assert client.patch("/api/v1/auth/me", json={"name": "Renamed Admin"}, headers=adm_hdrs).status_code == 403

    # Profile edits appear in audit trail.
    logs = client.get("/api/v1/admin/audit-logs?action=PROFILE_UPDATED", headers=adm_hdrs).json()
    assert len(logs) == 4


def test_ensure_user_profile_columns_is_idempotent_on_legacy_schema(tmp_path, monkeypatch):
    legacy_db = tmp_path / "legacy.db"
    legacy_engine = create_engine(f"sqlite:///{legacy_db.as_posix()}")
    with legacy_engine.begin() as conn:
        conn.execute(
            text(
                """
                CREATE TABLE users (
                    id INTEGER PRIMARY KEY,
                    name VARCHAR(120) NOT NULL,
                    roll_or_emp_id VARCHAR(40) NOT NULL UNIQUE,
                    email VARCHAR(255) NOT NULL UNIQUE,
                    password_hash VARCHAR(255) NOT NULL,
                    role VARCHAR(20) NOT NULL,
                    department VARCHAR(120) NOT NULL,
                    advisor_id INTEGER
                )
                """
            )
        )
        conn.execute(
            text(
                """
                INSERT INTO users (id, name, roll_or_emp_id, email, password_hash, role, department)
                VALUES (1, 'Legacy User', 'LEG-001', 'legacy@test.edu', 'hash', 'STUDENT', 'CSE')
                """
            )
        )

    monkeypatch.setattr(db_module, "engine", legacy_engine)
    db_module._ensure_user_profile_columns()
    db_module._ensure_user_profile_columns()  # Second call must be a safe no-op.

    cols = {c["name"] for c in inspect(legacy_engine).get_columns("users")}
    for expected in ("phone", "organization", "designation", "semester_or_year", "section", "bio"):
        assert expected in cols

    with legacy_engine.connect() as conn:
        row = conn.execute(text("SELECT name, department FROM users WHERE id = 1")).one()
        assert row == ("Legacy User", "CSE")

    legacy_engine.dispose()


def test_advisor_reassignment_advisees_and_organizer_roster_fields(
    client, auth_headers, test_users, sample_event
):
    admin_hdrs = auth_headers("admin")
    stu1_hdrs = auth_headers("student1")
    fac1_hdrs = auth_headers("faculty1")
    fac2_hdrs = auth_headers("faculty2")
    org1_hdrs = auth_headers("organizer1")
    org2_hdrs = auth_headers("organizer2")

    # Update student1 basic details (phone/bio/semester/section) and register for sample_event.
    client.patch(
        "/api/v1/auth/me",
        json={
            "phone": "+91 91234 56789",
            "semester_or_year": "Semester 5",
            "section": "Section A",
            "bio": "Private student note",
        },
        headers=stu1_hdrs,
    )
    reg = client.post(f"/api/v1/events/{sample_event.id}/register", headers=stu1_hdrs)
    assert reg.status_code == 201

    # Organizer sees advisor_name + semester_or_year for their own event only, never phone/bio/section.
    roster_resp = client.get(f"/api/v1/events/{sample_event.id}/participants", headers=org1_hdrs)
    assert roster_resp.status_code == 200
    participants = roster_resp.json()["participants"]
    assert len(participants) == 1
    row = participants[0]
    assert row["advisor_name"] == "Dr. Assigned Faculty"
    assert row["semester_or_year"] == "Semester 5"
    for forbidden in ("phone", "bio", "section", "reason", "proof_url"):
        assert forbidden not in row

    # Unrelated organizer cannot see that event's roster (403).
    assert (
        client.get(f"/api/v1/events/{sample_event.id}/participants", headers=org2_hdrs).status_code
        == 403
    )

    # Non-faculty roles cannot call /applications/advisees.
    for role_key in ("student1", "organizer1", "admin"):
        assert (
            client.get("/api/v1/applications/advisees", headers=auth_headers(role_key)).status_code
            == 403
        )

    # Submit one APPROVED historical app and one PENDING medical app for student1 under faculty1.
    approved_app = client.post(
        "/api/v1/applications",
        data={
            "app_type": "PRESENT_OD",
            "start_date": (date.today() + timedelta(days=2)).isoformat(),
            "end_date": (date.today() + timedelta(days=2)).isoformat(),
            "reason": "Quiz club duty",
        },
        headers=stu1_hdrs,
    ).json()
    assert (
        client.post(
            f"/api/v1/applications/{approved_app['id']}/decision",
            json={"decision": "APPROVED", "remark": "Verified"},
            headers=fac1_hdrs,
        ).status_code
        == 200
    )

    pending_app = client.post(
        "/api/v1/applications",
        data={
            "app_type": "MEDICAL_LEAVE",
            "start_date": (date.today() + timedelta(days=6)).isoformat(),
            "end_date": (date.today() + timedelta(days=7)).isoformat(),
            "reason": "Sensitive medical reason text",
        },
        files={"proof_pdf": ("med.pdf", MINIMAL_PDF, "application/pdf")},
        headers=stu1_hdrs,
    ).json()

    # Check advisees counts before reassignment.
    fac1_advisees = client.get("/api/v1/applications/advisees", headers=fac1_hdrs).json()
    assert [a["email"] for a in fac1_advisees] == ["student1@test.edu"]
    assert fac1_advisees[0]["pending_count"] == 1
    assert fac1_advisees[0]["approved_count"] == 1

    # Reassign student1 from faculty1 to faculty2.
    reassign = client.patch(
        f"/api/v1/admin/users/{test_users['student1']['id']}",
        json={"advisor_id": test_users["faculty2"]["id"]},
        headers=admin_hdrs,
    )
    assert reassign.status_code == 200
    assert reassign.json()["advisor_id"] == test_users["faculty2"]["id"]

    # Former advisor (faculty1) loses access to the PENDING app and its PDF,
    # while retaining the APPROVED historical record they signed.
    assert client.get(f"/api/v1/applications/{pending_app['id']}", headers=fac1_hdrs).status_code == 403
    assert client.get(f"/api/v1/applications/{pending_app['id']}/proof", headers=fac1_hdrs).status_code == 403
    assert client.get(f"/api/v1/applications/{approved_app['id']}", headers=fac1_hdrs).status_code == 200
    assert client.get("/api/v1/applications/advisees", headers=fac1_hdrs).json() == []

    # New advisor (faculty2) gains access to student1, the PENDING app, PDF, and notification.
    fac2_advisees = client.get("/api/v1/applications/advisees", headers=fac2_hdrs).json()
    assert {a["email"] for a in fac2_advisees} == {"student1@test.edu", "student2@test.edu"}
    assert client.get(f"/api/v1/applications/{pending_app['id']}/proof", headers=fac2_hdrs).status_code == 200
    assert (
        client.post(
            f"/api/v1/applications/{pending_app['id']}/decision",
            json={"decision": "APPROVED", "remark": "Reviewed by new advisor"},
            headers=fac2_hdrs,
        ).status_code
        == 200
    )

    fac2_notifs = client.get("/api/v1/notifications", headers=fac2_hdrs).json()["items"]
    assert any("transferred to your review queue" in n["message"] for n in fac2_notifs)
    assert not any("Sensitive medical reason text" in n["message"] for n in fac2_notifs)

    # Organizer roster immediately reflects the new faculty advisor!
    updated_roster = client.get(
        f"/api/v1/events/{sample_event.id}/participants", headers=org1_hdrs
    ).json()["participants"]
    assert updated_roster[0]["advisor_name"] == "Dr. Unassigned Faculty"
