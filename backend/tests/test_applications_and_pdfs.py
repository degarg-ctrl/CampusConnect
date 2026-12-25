"""Unified applications, PDF proof security, date validation, and overlap conflict tests."""

import re
from datetime import date, timedelta

import pytest
from fastapi import HTTPException

from app.services import resolve_stored_pdf_path
from tests.conftest import MINIMAL_PDF


def test_unified_application_types_and_event_linkage(client, auth_headers, sample_event):
    d_event = sample_event.event_date.isoformat()
    d_other = (date.today() + timedelta(days=20)).isoformat()

    # Student without advisor is rejected cleanly.
    no_adv = client.post(
        "/api/v1/applications",
        data={
            "app_type": "PRESENT_OD",
            "start_date": d_other,
            "end_date": d_other,
            "reason": "Official duty without advisor",
        },
        headers=auth_headers("student_no_advisor"),
    )
    assert no_adv.status_code == 400

    # STANDARD_OD linked to an unregistered event is rejected.
    unreg_od = client.post(
        "/api/v1/applications",
        data={
            "app_type": "STANDARD_OD",
            "start_date": d_event,
            "end_date": d_event,
            "reason": "Campus hackathon attendance",
            "event_id": str(sample_event.id),
        },
        headers=auth_headers("student1"),
    )
    assert unreg_od.status_code == 400

    # Register student1, then STANDARD_OD linked to the event succeeds without PDF.
    assert (
        client.post(
            f"/api/v1/events/{sample_event.id}/register",
            headers=auth_headers("student1"),
        ).status_code
        == 201
    )
    sod = client.post(
        "/api/v1/applications",
        data={
            "app_type": "STANDARD_OD",
            "start_date": d_event,
            "end_date": d_event,
            "reason": "Attending registered campus hackathon",
            "event_id": str(sample_event.id),
        },
        headers=auth_headers("student1"),
    )
    assert sod.status_code == 201
    assert sod.json()["event_id"] == sample_event.id
    assert sod.json()["has_proof"] is False
    assert re.fullmatch(r"CC-\d{4}-[0-9A-F]{6}", sod.json()["verification_token"])

    # STANDARD_OD without event AND without PDF is rejected.
    assert (
        client.post(
            "/api/v1/applications",
            data={
                "app_type": "STANDARD_OD",
                "start_date": d_other,
                "end_date": d_other,
                "reason": "External competition attendance",
            },
            headers=auth_headers("student1"),
        ).status_code
        == 400
    )

    # PRESENT_OD succeeds without PDF.
    pod = client.post(
        "/api/v1/applications",
        data={
            "app_type": "PRESENT_OD",
            "start_date": d_other,
            "end_date": d_other,
            "reason": "Placement cell coordination duty",
        },
        headers=auth_headers("student1"),
    )
    assert pod.status_code == 201
    assert pod.json()["has_proof"] is False

    # MEDICAL_LEAVE cannot link to a campus event and requires a PDF.
    assert (
        client.post(
            "/api/v1/applications",
            data={
                "app_type": "MEDICAL_LEAVE",
                "start_date": d_other,
                "end_date": d_other,
                "reason": "Medical rest during event",
                "event_id": str(sample_event.id),
            },
            files={"proof_pdf": ("med.pdf", MINIMAL_PDF, "application/pdf")},
            headers=auth_headers("student1"),
        ).status_code
        == 400
    )
    assert (
        client.post(
            "/api/v1/applications",
            data={
                "app_type": "MEDICAL_LEAVE",
                "start_date": d_other,
                "end_date": d_other,
                "reason": "Medical rest without proof",
            },
            headers=auth_headers("student1"),
        ).status_code
        == 400
    )


def test_date_range_and_reason_validation(client, auth_headers):
    start = (date.today() + timedelta(days=10)).isoformat()
    earlier = (date.today() + timedelta(days=8)).isoformat()

    bad_dates = client.post(
        "/api/v1/applications",
        data={
            "app_type": "PRESENT_OD",
            "start_date": start,
            "end_date": earlier,
            "reason": "Valid length reason",
        },
        headers=auth_headers("student1"),
    )
    assert bad_dates.status_code == 400
    assert "start date" in bad_dates.json()["detail"].lower()

    short_reason = client.post(
        "/api/v1/applications",
        data={
            "app_type": "PRESENT_OD",
            "start_date": earlier,
            "end_date": start,
            "reason": "ok",
        },
        headers=auth_headers("student1"),
    )
    assert short_reason.status_code == 400


@pytest.mark.parametrize(
    "filename,content,content_type,expected_status",
    [
        ("note.txt", b"hello world", "text/plain", 400),
        ("disguised.txt", MINIMAL_PDF, "application/pdf", 400),
        ("fake.pdf", b"NOT_A_REAL_PDF", "application/pdf", 400),
        ("empty.pdf", b"", "application/pdf", 400),
        ("huge.pdf", b"%PDF-1.4\n" + (b"A" * (5 * 1024 * 1024)), "application/pdf", 413),
    ],
)
def test_invalid_pdf_uploads_rejected_with_no_leaked_files(
    client,
    auth_headers,
    uploads_dir,
    filename,
    content,
    content_type,
    expected_status,
):
    day = (date.today() + timedelta(days=5)).isoformat()
    resp = client.post(
        "/api/v1/applications",
        data={
            "app_type": "MEDICAL_LEAVE",
            "start_date": day,
            "end_date": day,
            "reason": "Testing strict PDF validation",
        },
        files={"proof_pdf": (filename, content, content_type)},
        headers=auth_headers("student1"),
    )
    assert resp.status_code == expected_status
    assert list(uploads_dir.glob("*")) == []


def test_uuid_storage_and_traversal_protection(client, auth_headers, uploads_dir):
    day = (date.today() + timedelta(days=5)).isoformat()
    resp = client.post(
        "/api/v1/applications",
        data={
            "app_type": "MEDICAL_LEAVE",
            "start_date": day,
            "end_date": day,
            "reason": "Routine medical recovery note",
        },
        files={"proof_pdf": ("original_private_name.pdf", MINIMAL_PDF, "application/pdf")},
        headers=auth_headers("student1"),
    )
    assert resp.status_code == 201
    body = resp.json()
    assert "proof_pdf_path" not in body

    saved_files = list(uploads_dir.glob("*.pdf"))
    assert len(saved_files) == 1
    assert saved_files[0].name != "original_private_name.pdf"
    assert re.fullmatch(r"[0-9a-f]{32}\.pdf", saved_files[0].name)

    # Static /uploads path is never exposed.
    assert client.get(f"/uploads/{saved_files[0].name}").status_code == 404

    # Path traversal attempts are rejected.
    with pytest.raises(HTTPException) as exc_info:
        resolve_stored_pdf_path("../app/main.py")
    assert exc_info.value.status_code == 404


def test_overlap_flagging_and_clearing_on_rejection(client, auth_headers):
    d1 = (date.today() + timedelta(days=10)).isoformat()
    d2 = (date.today() + timedelta(days=12)).isoformat()
    d3 = (date.today() + timedelta(days=14)).isoformat()

    secret_med_reason = "Highly sensitive clinical recovery note"
    med = client.post(
        "/api/v1/applications",
        data={
            "app_type": "MEDICAL_LEAVE",
            "start_date": d1,
            "end_date": d2,
            "reason": secret_med_reason,
        },
        files={"proof_pdf": ("cert.pdf", MINIMAL_PDF, "application/pdf")},
        headers=auth_headers("student1"),
    )
    assert med.status_code == 201
    med_body = med.json()
    assert med_body["has_conflict_warning"] is False

    # Touching boundary day d2 overlaps inclusive [d1, d2] -> flagged, not rejected!
    pod = client.post(
        "/api/v1/applications",
        data={
            "app_type": "PRESENT_OD",
            "start_date": d2,
            "end_date": d3,
            "reason": "National tech fest representation",
        },
        headers=auth_headers("student1"),
    )
    assert pod.status_code == 201
    pod_body = pod.json()
    assert pod_body["has_conflict_warning"] is True
    assert any(c["id"] == med_body["id"] for c in pod_body["conflicting_applications"])
    assert secret_med_reason not in str(pod_body["conflicting_applications"])

    # Rejecting requires a non-empty remark.
    assert (
        client.post(
            f"/api/v1/applications/{pod_body['id']}/decision",
            json={"decision": "REJECTED", "remark": "   "},
            headers=auth_headers("faculty1"),
        ).status_code
        == 400
    )

    # Reject overlapping PRESENT_OD -> conflict clears automatically on MEDICAL_LEAVE.
    reject = client.post(
        f"/api/v1/applications/{pod_body['id']}/decision",
        json={"decision": "REJECTED", "remark": "Overlaps with approved medical rest."},
        headers=auth_headers("faculty1"),
    )
    assert reject.status_code == 200
    assert reject.json()["status"] == "REJECTED"
    assert reject.json()["decided_at"].endswith(("Z", "+00:00"))

    # Re-deciding an already-decided application returns 409.
    assert (
        client.post(
            f"/api/v1/applications/{pod_body['id']}/decision",
            json={"decision": "APPROVED", "remark": "Second attempt"},
            headers=auth_headers("faculty1"),
        ).status_code
        == 409
    )

    med_refreshed = client.get(
        f"/api/v1/applications/{med_body['id']}",
        headers=auth_headers("faculty1"),
    )
    assert med_refreshed.status_code == 200
    assert med_refreshed.json()["conflicting_applications"] == []
    assert med_refreshed.json()["has_conflict_warning"] is False

    # Student1 received a notification for the decision (without medical reason text).
    notifs = client.get("/api/v1/notifications", headers=auth_headers("student1")).json()
    assert notifs["unread_count"] == 1
    assert pod_body["verification_token"] in notifs["items"][0]["message"]
    assert secret_med_reason not in notifs["items"][0]["message"]
