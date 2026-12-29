"""Deployment readiness checks: /health, CORS parsing, DATABASE_URL normalization, and AUTO_SEED guards."""

from app.database import normalize_database_url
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


def test_normalize_database_url_handles_supabase_and_sqlite():
    assert normalize_database_url(None).startswith("sqlite:///")
    assert normalize_database_url("   ").startswith("sqlite:///")

    normalized_pooler = normalize_database_url(
        "postgresql://user:pass%40word@aws-0-eu-west-1.pooler.supabase.com:6543/postgres?pgbouncer=true"
    )
    assert normalized_pooler.startswith("postgresql+psycopg://")
    assert "pgbouncer" not in normalized_pooler
    assert "sslmode=require" in normalized_pooler

    normalized_legacy = normalize_database_url(
        "postgres://user:pass@aws-0-eu-west-1.pooler.supabase.com:5432/postgres"
    )
    assert normalized_legacy.startswith("postgresql+psycopg://")
    assert "sslmode=require" in normalized_legacy


def test_supabase_storage_rest_contract(monkeypatch):
    import app.services as services_module

    calls = []

    class FakeResponse:
        def __init__(self, status_code, content=b""):
            self.status_code = status_code
            self.content = content

    def fake_post(url, content, headers, timeout):
        calls.append(("POST", url, headers, content))
        return FakeResponse(200)

    def fake_get(url, headers, timeout):
        calls.append(("GET", url, headers, None))
        return FakeResponse(200, b"%PDF-1.4\n%%EOF\n")

    def fake_delete(url, headers, timeout):
        calls.append(("DELETE", url, headers, None))
        return FakeResponse(200)

    monkeypatch.setenv("SUPABASE_URL", "https://demo.supabase.co/")
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", "test-service-key")
    monkeypatch.setenv("SUPABASE_STORAGE_BUCKET", "campusconnect-proofs")
    monkeypatch.setattr(services_module.httpx, "post", fake_post)
    monkeypatch.setattr(services_module.httpx, "get", fake_get)
    monkeypatch.setattr(services_module.httpx, "delete", fake_delete)

    fname = "11111111111141118111111111111111.pdf"
    assert services_module.store_pdf_bytes(fname, b"%PDF-1.4\n%%EOF\n", upsert=True) == fname
    assert services_module.read_stored_pdf_bytes(fname) == b"%PDF-1.4\n%%EOF\n"
    services_module.remove_stored_pdf(fname)

    assert calls[0][0] == "POST"
    assert calls[0][1] == f"https://demo.supabase.co/storage/v1/object/campusconnect-proofs/{fname}"
    assert calls[0][2]["Authorization"] == "Bearer test-service-key"
    assert calls[0][2]["x-upsert"] == "true"
    assert calls[1][0] == "GET"
    assert calls[1][1] == f"https://demo.supabase.co/storage/v1/object/authenticated/campusconnect-proofs/{fname}"
    assert calls[2][0] == "DELETE"
    assert calls[2][1] == f"https://demo.supabase.co/storage/v1/object/campusconnect-proofs/{fname}"


def test_postgres_rls_and_fk_indexes_helper(monkeypatch):
    import app.database as db_module
    from app.models import Application, User

    # SQLAlchemy metadata includes indexes for both previously unindexed FKs.
    assert any(idx.name == "ix_users_advisor_id" for idx in User.__table__.indexes)
    assert any(idx.name == "ix_applications_event_id" for idx in Application.__table__.indexes)

    executed = []

    class FakeResult:
        def fetchall(self):
            return [("anon",), ("authenticated",)]

    class FakeConn:
        def execute(self, stmt):
            sql = str(stmt)
            executed.append(sql)
            if "FROM pg_roles" in sql:
                return FakeResult()
            return None

    class FakeBeginCtx:
        def __enter__(self):
            return FakeConn()

        def __exit__(self, *_args):
            return False

    class FakeEngine:
        def __init__(self, dialect_name):
            self.dialect = type("Dialect", (), {"name": dialect_name})()

        def begin(self):
            return FakeBeginCtx()

    # No-op on SQLite.
    monkeypatch.setattr(db_module, "engine", FakeEngine("sqlite"))
    db_module._ensure_postgres_security_and_indexes()
    assert executed == []

    # Runs idempotent RLS (without FORCE), revokes PostgREST roles, and adds FK indexes on Postgres.
    monkeypatch.setattr(db_module, "engine", FakeEngine("postgresql"))
    db_module._ensure_postgres_security_and_indexes()

    assert all("FORCE ROW LEVEL SECURITY" not in sql for sql in executed)
    for table in ("users", "events", "registrations", "applications", "audit_logs", "notifications"):
        assert f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY" in executed
    assert any(sql.startswith("REVOKE ALL ON TABLE") and "anon, authenticated" in sql for sql in executed)
    assert "CREATE INDEX IF NOT EXISTS ix_users_advisor_id ON users (advisor_id)" in executed
    assert "CREATE INDEX IF NOT EXISTS ix_applications_event_id ON applications (event_id)" in executed
