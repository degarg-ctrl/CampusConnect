"""Deployment readiness checks: /health, CORS parsing, and AUTO_SEED guards."""

from app.main import DEFAULT_CORS_ORIGINS, _parse_cors_origins, _should_auto_seed


def test_root_health_endpoint(client):
    resp = client.get("/health")
    assert resp.status_code == 200
    assert resp.json() == {"status": "ok"}

    api_resp = client.get("/api/v1/health")
    assert api_resp.status_code == 200
    assert api_resp.json()["status"] == "ok"


def test_parse_cors_origins_trims_spaces_and_slashes():
    assert _parse_cors_origins(None) == DEFAULT_CORS_ORIGINS
    assert _parse_cors_origins("   ") == DEFAULT_CORS_ORIGINS
    assert _parse_cors_origins(
        " https://campusconnect.vercel.app/ , http://localhost:5173/// , "
    ) == ["https://campusconnect.vercel.app", "http://localhost:5173"]


def test_auto_seed_skipped_under_pytest(monkeypatch):
    monkeypatch.setenv("AUTO_SEED", "true")
    monkeypatch.setenv("TESTING", "0")
    assert _should_auto_seed() is False
