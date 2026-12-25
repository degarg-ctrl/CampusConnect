"""Authentication (401), RBAC/IDOR (403), notification, and admin security tests."""

from datetime import date, timedelta

from tests.conftest import MINIMAL_PDF


def _submit_medical_leave(client, headers, reason="Confidential medical certificate note"):
    start = (date.today() + timedelta(days=3)).isoformat()
    end = (date.today() + timedelta(days=4)).isoformat()
    resp = client.post(
        "/api/v1/applications",
        data={
            "app_type": "MEDICAL_LEAVE",
            "start_date": start,
            "end_date": end,
            "reason": reason,
        },
        files={"proof_pdf": ("doctor_note.pdf", MINIMAL_PDF, "application/pdf")},
        headers=headers,
    )
    assert resp.status_code == 201, resp.text
    return resp.json()


def test_login_success_and_me_for_all_roles(client, test_users):
    expected_roles = {
        "student1": "STUDENT",
        "organizer1": "ORGANIZER",
        "faculty1": "FACULTY",
        "admin": "ADMIN",
    }
    for key, expected_role in expected_roles.items():
        creds = test_users[key]
        resp = client.post(
            "/api/v1/auth/login",
            json={"email": creds["email"], "password": creds["password"]},
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["token_type"] == "bearer"
        assert "password_hash" not in body["user"]
        assert body["user"]["role"] == expected_role

        me_resp = client.get(
            "/api/v1/auth/me",
            headers={"Authorization": f"Bearer {body['access_token']}"},
        )
        assert me_resp.status_code == 200
        assert me_resp.json()["email"] == creds["email"]
        assert me_resp.json()["role"] == expected_role


def test_login_and_auth_failures_return_401(client, test_users):
    wrong_pw = client.post(
        "/api/v1/auth/login",
        json={"email": test_users["student1"]["email"], "password": "WrongPassword!"},
    )
    assert wrong_pw.status_code == 401

    unknown_email = client.post(
        "/api/v1/auth/login",
        json={"email": "nobody@test.edu", "password": "AnyPassword!"},
    )
    assert unknown_email.status_code == 401

    missing_token = client.get("/api/v1/auth/me")
    assert missing_token.status_code == 401

    bad_token = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": "Bearer not.a.valid.jwt"},
    )
    assert bad_token.status_code == 401

    unauth_pdf = client.get("/api/v1/applications/1/proof")
    assert unauth_pdf.status_code == 401


def test_rbac_idor_enforcement_on_applications_and_pdfs(client, auth_headers):
    med_app = _submit_medical_leave(client, auth_headers("student1"))
    app_id = med_app["id"]

    # Owning student and assigned faculty CAN access the private medical PDF.
    for allowed_key in ("student1", "faculty1"):
        pdf_resp = client.get(
            f"/api/v1/applications/{app_id}/proof",
            headers=auth_headers(allowed_key),
        )
        assert pdf_resp.status_code == 200
        assert pdf_resp.headers["content-type"].startswith("application/pdf")
        assert pdf_resp.headers["x-content-type-options"] == "nosniff"
        assert "private" in pdf_resp.headers["cache-control"]
        assert pdf_resp.content == MINIMAL_PDF

    # Other student, unassigned faculty, organizer, and admin MUST receive 403.
    for forbidden_key in ("student2", "faculty2", "organizer1", "admin"):
        app_resp = client.get(
            f"/api/v1/applications/{app_id}",
            headers=auth_headers(forbidden_key),
        )
        assert app_resp.status_code == 403, f"{forbidden_key} should not view app"

        pdf_resp = client.get(
            f"/api/v1/applications/{app_id}/proof",
            headers=auth_headers(forbidden_key),
        )
        assert pdf_resp.status_code == 403, f"{forbidden_key} should not view PDF"

    # Organizer, student, admin, and unassigned faculty cannot approve/reject.
    for forbidden_reviewer in ("student1", "organizer1", "admin", "faculty2"):
        dec_resp = client.post(
            f"/api/v1/applications/{app_id}/decision",
            json={"decision": "APPROVED", "remark": "Unauthorized attempt"},
            headers=auth_headers(forbidden_reviewer),
        )
        assert dec_resp.status_code == 403

    # Non-students cannot submit applications or read /applications/me.
    future = (date.today() + timedelta(days=5)).isoformat()
    for role_key in ("organizer1", "faculty1", "admin"):
        submit_resp = client.post(
            "/api/v1/applications",
            data={
                "app_type": "PRESENT_OD",
                "start_date": future,
                "end_date": future,
                "reason": "Non-student submission attempt",
            },
            headers=auth_headers(role_key),
        )
        assert submit_resp.status_code == 403
        assert (
            client.get("/api/v1/applications/me", headers=auth_headers(role_key)).status_code
            == 403
        )

    # Unassigned faculty queue does not leak student1's request.
    fac2_queue = client.get(
        "/api/v1/applications/faculty-queue",
        headers=auth_headers("faculty2"),
    )
    assert fac2_queue.status_code == 200
    assert fac2_queue.json() == []


def test_admin_endpoints_rbac_and_notifications_isolation(client, auth_headers):
    med_app = _submit_medical_leave(
        client,
        auth_headers("student1"),
        reason="Top secret medical diagnosis phrase",
    )

    # Non-admins receive 403 on all /admin routes.
    for role_key in ("student1", "organizer1", "faculty1"):
        assert (
            client.get("/api/v1/admin/summary", headers=auth_headers(role_key)).status_code
            == 403
        )
        assert (
            client.get("/api/v1/admin/audit-logs", headers=auth_headers(role_key)).status_code
            == 403
        )
        assert (
            client.get("/api/v1/admin/users", headers=auth_headers(role_key)).status_code
            == 403
        )

    # Admin receives aggregate summary & metadata-only audit logs with UTC Z timestamps.
    summary = client.get("/api/v1/admin/summary", headers=auth_headers("admin"))
    assert summary.status_code == 200
    assert summary.json()["total_applications"] == 1
    assert summary.json()["applications_by_type"]["MEDICAL_LEAVE"] == 1

    logs = client.get("/api/v1/admin/audit-logs", headers=auth_headers("admin"))
    assert logs.status_code == 200
    log_items = logs.json()
    assert len(log_items) == 1
    assert log_items[0]["action"] == "APPLICATION_SUBMITTED"
    assert log_items[0]["created_at"].endswith(("Z", "+00:00"))
    assert "Top secret medical diagnosis phrase" not in logs.text

    # Faculty1 has 1 unread notification; student1 & admin cannot mark it read (403).
    fac_notifs = client.get("/api/v1/notifications", headers=auth_headers("faculty1")).json()
    assert fac_notifs["unread_count"] == 1
    nid = fac_notifs["items"][0]["id"]
    assert (
        client.post(f"/api/v1/notifications/{nid}/read", headers=auth_headers("student1")).status_code
        == 403
    )
    assert (
        client.post(f"/api/v1/notifications/{nid}/read", headers=auth_headers("admin")).status_code
        == 403
    )

    # Faculty1 marks it read successfully -> persists unread_count == 0.
    mark_resp = client.post(
        f"/api/v1/notifications/{nid}/read",
        headers=auth_headers("faculty1"),
    )
    assert mark_resp.status_code == 200
    assert mark_resp.json()["is_read"] is True
    assert (
        client.get("/api/v1/notifications", headers=auth_headers("faculty1")).json()["unread_count"]
        == 0
    )

    # Sanity check: student1 still owns the medical application created above.
    assert med_app["status"] == "PENDING"
