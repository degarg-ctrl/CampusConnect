"""Two-tier verification QR privacy tests for GET /api/v1/verify/{token}."""

from datetime import date, timedelta

from tests.conftest import MINIMAL_PDF

PUBLIC_KEYS = {
    "access_tier",
    "can_review",
    "application_id",
    "verification_token",
    "student_name",
    "student_roll_no",
    "app_type",
    "start_date",
    "end_date",
    "status",
    "reviewer_name",
}


def test_verify_two_tier_privacy_and_live_status(client, auth_headers):
    secret_reason = "Private post-operative rest prescription"
    d1 = (date.today() + timedelta(days=4)).isoformat()
    d2 = (date.today() + timedelta(days=6)).isoformat()

    med = client.post(
        "/api/v1/applications",
        data={
            "app_type": "MEDICAL_LEAVE",
            "start_date": d1,
            "end_date": d2,
            "reason": secret_reason,
        },
        files={"proof_pdf": ("clinic.pdf", MINIMAL_PDF, "application/pdf")},
        headers=auth_headers("student1"),
    )
    assert med.status_code == 201
    med_body = med.json()
    token = med_body["verification_token"]

    # Create an overlapping PRESENT_OD so faculty Tier 2 also verifies overlap warning.
    client.post(
        "/api/v1/applications",
        data={
            "app_type": "PRESENT_OD",
            "start_date": d2,
            "end_date": (date.today() + timedelta(days=8)).isoformat(),
            "reason": "Official symposium duty",
        },
        headers=auth_headers("student1"),
    )

    # Unknown token -> 404.
    assert client.get("/api/v1/verify/CC-9999-UNKNOWN").status_code == 404

    # Tier 1: logged out, invalid token, student owner, organizer, admin, unassigned faculty.
    tier1_header_cases = [
        {},
        {"Authorization": "Bearer invalid.jwt.token"},
        auth_headers("student1"),
        auth_headers("organizer1"),
        auth_headers("admin"),
        auth_headers("faculty2"),
    ]
    for hdrs in tier1_header_cases:
        resp = client.get(f"/api/v1/verify/{token}", headers=hdrs)
        assert resp.status_code == 200
        data = resp.json()
        assert set(data.keys()) == PUBLIC_KEYS
        assert data["access_tier"] == "PUBLIC"
        assert data["can_review"] is False
        assert data["application_id"] == med_body["id"]
        assert data["status"] == "PENDING"
        assert secret_reason not in resp.text
        assert "proof_url" not in data
        assert "reason" not in data

    # Lowercase token resolves identically.
    lower_resp = client.get(f"/api/v1/verify/{token.lower()}")
    assert lower_resp.status_code == 200
    assert lower_resp.json()["verification_token"] == token

    # Tier 2: authenticated assigned faculty unlocks reason, overlap warning, and PDF URL.
    fac_resp = client.get(f"/api/v1/verify/{token}", headers=auth_headers("faculty1"))
    assert fac_resp.status_code == 200
    fac_data = fac_resp.json()
    assert fac_data["access_tier"] == "FACULTY"
    assert fac_data["can_review"] is True
    assert fac_data["reason"] == secret_reason
    assert fac_data["has_proof"] is True
    assert fac_data["proof_url"] == f"/api/v1/applications/{med_body['id']}/proof"
    assert fac_data["has_conflict_warning"] is True
    assert len(fac_data["conflicting_applications"]) == 1
    assert fac_data["created_at"].endswith(("Z", "+00:00"))

    # Faculty can fetch the PDF via the returned proof_url; unauthenticated gets 401.
    assert client.get(fac_data["proof_url"]).status_code == 401
    pdf_resp = client.get(fac_data["proof_url"], headers=auth_headers("faculty1"))
    assert pdf_resp.status_code == 200
    assert pdf_resp.content == MINIMAL_PDF

    # Approve -> public scan reflects live APPROVED status without leaking remark or reason.
    decide = client.post(
        f"/api/v1/applications/{med_body['id']}/decision",
        json={"decision": "APPROVED", "remark": "Doctor signature verified."},
        headers=auth_headers("faculty1"),
    )
    assert decide.status_code == 200

    pub_after = client.get(f"/api/v1/verify/{token}")
    assert pub_after.status_code == 200
    assert pub_after.json()["status"] == "APPROVED"
    assert set(pub_after.json().keys()) == PUBLIC_KEYS
    assert "Doctor signature verified" not in pub_after.text
    assert secret_reason not in pub_after.text
