# CampusConnect

**Smart Campus Event, OD, Present OD & Medical Leave Portal**

* **Live App (Vercel):** https://campus-connect-theta-lovat.vercel.app
* **API Health (Render):** https://campusconnect-5l23.onrender.com/health
* **Sample Public QR Pass:** https://campus-connect-theta-lovat.vercel.app/verify/CC-2026-D104D4

CampusConnect unifies campus event registration and attendance-exemption workflows (`STANDARD_OD`, `PRESENT_OD`, `MEDICAL_LEAVE`) behind backend-enforced RBAC, private PDF proof storage, deterministic overlap conflict warnings, and **tamper-proof two-tier Verification QR codes** on printable application slips.

---

## Architecture Summary

* **Backend:** Python, FastAPI, Pydantic v2, SQLAlchemy 2.x, SQLite (`backend/campusconnect.db`), Argon2id password hashing (`argon2-cffi`), JWT auth (`PyJWT`), Pytest + `httpx`.
* **Frontend:** React 19 (Vite 6), React Router 7, Tailwind CSS v4, `lucide-react`, `qrcode.react`, `recharts`, `framer-motion`, `sonner` (Outfit + Plus Jakarta Sans + JetBrains Mono typography, emerald/coral campus palette, local hero photo at `frontend/public/campus-hero.jpg`).
* **6 Core Database Tables** (`backend/app/models.py`, auto-created on startup with `PRAGMA foreign_keys=ON`):
  1. `users` — accounts, role (`STUDENT`, `ORGANIZER`, `FACULTY`, `ADMIN`), department, self-referencing `advisor_id`.
  2. `events` — campus events (`PUBLISHED` / `CANCELLED`), venue, date, capacity, `organizer_id`.
  3. `registrations` — unique `(event_id, student_id)` enrollment records with atomic capacity enforcement.
  4. `applications` — unified `STANDARD_OD`, `PRESENT_OD`, and `MEDICAL_LEAVE` records, optional `event_id`, UUID `proof_pdf_path`, unique `verification_token` (`CC-YYYY-XXXXXX`), `has_conflict_warning`, decision status, and faculty remark.
  5. `audit_logs` — metadata-only immutable audit trail (no medical reason text stored).
  6. `notifications` — per-user in-app alerts with persisted read state.
* **Key Security Guardrails:**
  * **Private PDF Proofs:** Validated strictly for `application/pdf` MIME, `.pdf` extension, non-empty size `<= 5 MB` (`413` if oversized), and `%PDF-` magic bytes. Stored under `backend/uploads/` (not mounted statically) with randomized UUID filenames and served exclusively via authenticated `GET /api/v1/applications/{id}/proof` to the **owning student or assigned faculty** (`403` for everyone else, including admins).
  * **Two-Tier QR Verification (`GET /api/v1/verify/{token}`):**
    * Public / unauthenticated / non-assigned viewers receive **Tier 1** safe fields only (`application_id`, `verification_token`, student name/roll number, request type, date range, live status, reviewer name).
    * Authenticated **assigned faculty** receive **Tier 2** (`can_review: true`, reason, overlap warnings, authenticated `proof_url`, and Approve/Reject controls).
  * **UTC Timestamps:** All SQLite datetimes are serialized with UTC `Z` via `app.services.as_utc()`.

```text
CampusConnect/
├── backend/
│   ├── app/
│   │   ├── main.py          # FastAPI entry point, CORS, router mounting
│   │   ├── database.py      # SQLite engine, FK pragma, session & init_db()
│   │   ├── models.py        # 6 SQLAlchemy ORM models
│   │   ├── schemas.py       # Pydantic request/response models (Tier 1/2 unions)
│   │   ├── auth.py          # Argon2id hashing, JWT, RBAC dependencies
│   │   ├── services.py      # as_utc, overlap detection, tokens, PDF validation
│   │   └── routes/          # auth, events, applications, verify, dashboard, notifications, admin
│   ├── tests/               # Isolated Pytest suite (temp SQLite DB & temp uploads/)
│   ├── uploads/             # Private PDF storage (gitignored)
│   ├── seed.py              # Idempotent demo accounts & sample events seed script
│   ├── pytest.ini
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── api.js           # Fetch client with Bearer header & PDF Blob helper
│   │   ├── context/AuthContext.jsx
│   │   ├── components/      # AppShell, NotificationsPopover, PrintableSlip, PdfPreviewModal, ...
│   │   └── pages/           # LoginPage, DashboardShell, EventsPage, StudentApplicationsPage,
│   │                        # FacultyQueuePage, VerifyPage, AdminDashboardPage
│   └── package.json
├── .env.example             # Placeholder environment variables only
└── README.md
```

---

## Pre-Seeded Demo Accounts

Run `seed.py` once (safe to re-run; idempotent) to create the 4 demo accounts, 4 upcoming sample events (including `Robotics Club Demo Day` with capacity `2`), 2 student event registrations, and 5 realistic student exemption applications (including 2 sample PDF proofs, 1 overlapping conflict pair, audit trail entries, and notifications) so every dashboard chart and review flow works out of the box:

| Role | Email | Password | Capabilities |
| :--- | :--- | :--- | :--- |
| **Student** | `student@campus.edu` | `Student@123` | Browse/register for events, submit Standard OD / Present OD / Medical Leave, print Verification QR slips, track remarks |
| **Organizer** | `organizer@campus.edu` | `Organizer@123` | Create/edit/cancel events, view participant rosters (cannot approve/reject OD/ML) |
| **Faculty** | `faculty@campus.edu` | `Faculty@123` | Review assigned queues, preview private PDFs, inspect overlap warnings, approve/reject from queue or `/verify/{token}` |
| **Admin** | `admin@campus.edu` | `Admin@123` | Aggregate portal summary, charts, user directory, and audit logs (no default access to private medical PDFs) |

---

## Local Setup & Run (Zero Docker / Postgres Required)

### 1. Backend (FastAPI + SQLite)

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\pip.exe install -r requirements.txt
.\.venv\Scripts\python.exe seed.py
.\.venv\Scripts\uvicorn.exe app.main:app --host 127.0.0.1 --port 8000
```

* API Base: `http://127.0.0.1:8000/api/v1`
* OpenAPI Docs: `http://127.0.0.1:8000/docs`

### 2. Frontend (React + Vite)

In a second terminal:

```powershell
cd frontend
npm install
npm run dev -- --host 127.0.0.1 --port 5173
```

* App URL: `http://127.0.0.1:5173` (Vite proxies `/api` requests to `http://127.0.0.1:8000`.)
* Sample public QR verification pass: `http://127.0.0.1:5173/verify/CC-2026-D104D4` (hides medical reason & PDF when logged out; unlocks full review controls when signed in as `faculty@campus.edu`).

### Environment Variables (Optional)

Copy placeholders from `.env.example` only if overriding defaults:

* `CAMPUSCONNECT_SECRET_KEY` — JWT signing secret (override default local dev key before any shared deployment).
* `CORS_ORIGINS` — comma-separated allowed frontend origins (defaults to `http://localhost:5173,http://127.0.0.1:5173`).
* `AUTO_SEED` — automatically creates tables and seeds demo data on startup (defaults to `true`; skipped when `TESTING=1` or under `pytest`).
* `VITE_API_URL` — backend origin URL for the frontend (defaults to `http://localhost:8000` locally; set to your Render URL on Vercel).

---

## Running Automated Tests & Production Build

### Backend Pytest Suite

Tests run against an **isolated temporary SQLite database and temporary `uploads/` directory** (`tmp_path`), never touching `backend/campusconnect.db` or `backend/uploads/`:

```powershell
cd backend
.\.venv\Scripts\pytest.exe
```

### Frontend Production Build

```powershell
cd frontend
npm run build
```

---

## CI/CD Pipeline

Every push and pull request to `main` runs [.github/workflows/ci.yml](.github/workflows/ci.yml):

1. **Backend Tests (Python 3.12):** installs `backend/requirements.txt` and runs `pytest` against an isolated temporary SQLite database and uploads directory.
2. **Frontend Build (Node 22):** runs `npm ci` and `npm run build`.
3. **Gated Render Deploy (optional):** on `push` to `main`, triggers `secrets.RENDER_DEPLOY_HOOK_URL` only after both checks pass. (If the secret is not set, Render and Vercel auto-deploy directly on push to `main`.)

---

## Explicitly Deferred (Future Improvements)

* ML/LLM features (event recommendations, anomaly detection, chatbot)
* Browser camera QR scanning at event venues
* Email verification, password reset flows, and transactional email delivery
* PostgreSQL/Alembic/Docker production ops, CI/CD pipelines, Sentry, and cloud object storage
