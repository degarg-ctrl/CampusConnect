"""Event creation, filtering, ownership, duplicate registration, and capacity tests."""

from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta


def test_event_creation_rbac_and_validation(client, auth_headers):
    future = (date.today() + timedelta(days=10)).isoformat()
    past = (date.today() - timedelta(days=1)).isoformat()
    payload = {
        "title": "Security Bootcamp",
        "description": "Hands-on FastAPI lab",
        "category": "Workshop",
        "venue": "Seminar Hall",
        "event_date": future,
        "capacity": 15,
    }

    # Unauthenticated -> 401; non-organizers -> 403.
    assert client.post("/api/v1/events", json=payload).status_code == 401
    for role_key in ("student1", "faculty1", "admin"):
        assert (
            client.post("/api/v1/events", json=payload, headers=auth_headers(role_key)).status_code
            == 403
        )

    # Past date -> 400; invalid capacity & blank title -> 422.
    assert (
        client.post(
            "/api/v1/events",
            json={**payload, "event_date": past},
            headers=auth_headers("organizer1"),
        ).status_code
        == 400
    )
    assert (
        client.post(
            "/api/v1/events",
            json={**payload, "capacity": 0},
            headers=auth_headers("organizer1"),
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/v1/events",
            json={**payload, "title": "   "},
            headers=auth_headers("organizer1"),
        ).status_code
        == 422
    )

    # Valid creation succeeds with UTC Z timestamp.
    created = client.post(
        "/api/v1/events",
        json=payload,
        headers=auth_headers("organizer1"),
    )
    assert created.status_code == 201
    body = created.json()
    assert body["registered_count"] == 0
    assert body["spots_remaining"] == 15
    assert body["created_at"].endswith(("Z", "+00:00"))


def test_event_registration_duplicate_and_capacity_enforcement(client, auth_headers):
    future = (date.today() + timedelta(days=6)).isoformat()
    created = client.post(
        "/api/v1/events",
        json={
            "title": "Micro Robotics Lab",
            "description": "Only 1 bench available.",
            "category": "Technical",
            "venue": "Bay 1",
            "event_date": future,
            "capacity": 1,
        },
        headers=auth_headers("organizer1"),
    )
    assert created.status_code == 201
    event_id = created.json()["id"]

    # Non-students cannot register.
    for role_key in ("organizer1", "faculty1", "admin"):
        assert (
            client.post(
                f"/api/v1/events/{event_id}/register",
                headers=auth_headers(role_key),
            ).status_code
            == 403
        )

    # First student registers cleanly.
    reg1 = client.post(
        f"/api/v1/events/{event_id}/register",
        headers=auth_headers("student1"),
    )
    assert reg1.status_code == 201
    assert reg1.json()["registered_count"] == 1
    assert reg1.json()["spots_remaining"] == 0

    # Duplicate registration by same student returns 409.
    dup = client.post(
        f"/api/v1/events/{event_id}/register",
        headers=auth_headers("student1"),
    )
    assert dup.status_code == 409
    assert "already registered" in dup.json()["detail"].lower()

    # Second student hits capacity limit (409).
    full = client.post(
        f"/api/v1/events/{event_id}/register",
        headers=auth_headers("student2"),
    )
    assert full.status_code == 409
    assert "capacity" in full.json()["detail"].lower()

    # Unregister frees the seat so student2 can now enroll.
    unreg = client.delete(
        f"/api/v1/events/{event_id}/register",
        headers=auth_headers("student1"),
    )
    assert unreg.status_code == 200
    assert unreg.json()["spots_remaining"] == 1

    reg2 = client.post(
        f"/api/v1/events/{event_id}/register",
        headers=auth_headers("student2"),
    )
    assert reg2.status_code == 201


def test_concurrent_registration_cannot_oversell_last_seat(client, auth_headers):
    future = (date.today() + timedelta(days=9)).isoformat()
    created = client.post(
        "/api/v1/events",
        json={
            "title": "Single Seat Keynote",
            "description": "Race test",
            "category": "Seminar",
            "venue": "Room 101",
            "event_date": future,
            "capacity": 1,
        },
        headers=auth_headers("organizer1"),
    )
    event_id = created.json()["id"]
    h1 = auth_headers("student1")
    h2 = auth_headers("student2")

    def _register(hdr):
        return client.post(f"/api/v1/events/{event_id}/register", headers=hdr).status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        statuses = sorted(pool.map(_register, [h1, h2]))

    assert statuses == [201, 409]


def test_event_ownership_search_cancel_and_capacity_floor(client, auth_headers, sample_event):
    event_id = sample_event.id

    # Register student1 first.
    assert (
        client.post(f"/api/v1/events/{event_id}/register", headers=auth_headers("student1")).status_code
        == 201
    )

    # Search, category filter, and LIKE wildcard escaping.
    assert len(client.get("/api/v1/events?category=technical", headers=auth_headers("student1")).json()) == 1
    assert len(client.get("/api/v1/events?search=Hackathon", headers=auth_headers("student1")).json()) == 1
    assert client.get("/api/v1/events?search=%25", headers=auth_headers("student1")).json() == []

    # Other organizer / non-organizer blocked from participants & PATCH.
    for role_key in ("organizer2", "student1", "faculty1", "admin"):
        assert (
            client.get(f"/api/v1/events/{event_id}/participants", headers=auth_headers(role_key)).status_code
            == 403
        )
        assert (
            client.patch(
                f"/api/v1/events/{event_id}",
                json={"title": "Hijacked"},
                headers=auth_headers(role_key),
            ).status_code
            == 403
        )

    # Owning organizer sees participant without password_hash.
    roster = client.get(
        f"/api/v1/events/{event_id}/participants",
        headers=auth_headers("organizer1"),
    )
    assert roster.status_code == 200
    assert roster.json()["registered_count"] == 1
    assert "password_hash" not in roster.json()["participants"][0]

    # Register student2 -> cannot reduce capacity below 2.
    assert (
        client.post(f"/api/v1/events/{event_id}/register", headers=auth_headers("student2")).status_code
        == 201
    )
    reduce_cap = client.patch(
        f"/api/v1/events/{event_id}",
        json={"capacity": 1},
        headers=auth_headers("organizer1"),
    )
    assert reduce_cap.status_code == 400

    # Cancelling hides event from students & blocks new registrations.
    cancel = client.patch(
        f"/api/v1/events/{event_id}",
        json={"status": "CANCELLED"},
        headers=auth_headers("organizer1"),
    )
    assert cancel.status_code == 200
    assert client.get("/api/v1/events?include_cancelled=true", headers=auth_headers("student1")).json() == []
    assert client.get(f"/api/v1/events/{event_id}", headers=auth_headers("student1")).status_code == 404
    assert (
        client.post(f"/api/v1/events/{event_id}/register", headers=auth_headers("student_no_advisor")).status_code
        == 409
    )
