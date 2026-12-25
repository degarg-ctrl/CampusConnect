"""Shared domain utilities: UTC datetimes, overlap detection, tokens, and private PDF storage.

Storage automatically uses a private Supabase Storage bucket when ``SUPABASE_URL`` and
``SUPABASE_SERVICE_ROLE_KEY`` are configured, and falls back to local ``backend/uploads/``
for local development and pytest.
"""

import os
import secrets
import uuid
from datetime import date, datetime, timezone
from pathlib import Path
from typing import overload

import httpx
from fastapi import HTTPException, UploadFile, status
from sqlalchemy.orm import Session

from app.database import UPLOADS_DIR
from app.models import Application, ApplicationStatus

MAX_PDF_BYTES = 5 * 1024 * 1024  # 5 MB
PDF_MAGIC_HEADER = b"%PDF-"
_UPLOAD_CHUNK_SIZE = 64 * 1024
_STORAGE_TIMEOUT_SECONDS = 30.0


@overload
def as_utc(value: None) -> None: ...


@overload
def as_utc(value: datetime) -> datetime: ...


def as_utc(value: datetime | None) -> datetime | None:
    """Attach UTC timezone to naive datetimes read back from SQLite."""
    if value is None:
        return None
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def _supabase_storage_config() -> tuple[str, str, str] | None:
    """Return ``(supabase_url, service_role_key, bucket)`` if Supabase Storage is configured."""
    url = os.getenv("SUPABASE_URL", "").strip().rstrip("/")
    key = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    bucket = os.getenv("SUPABASE_STORAGE_BUCKET", "campusconnect-proofs").strip() or "campusconnect-proofs"
    if url and key:
        return url, key, bucket
    return None


def _supabase_headers(service_key: str) -> dict[str, str]:
    return {
        "Authorization": f"Bearer {service_key}",
        "apikey": service_key,
    }


def _validate_safe_pdf_filename(stored_filename: str | None) -> str:
    if not stored_filename:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No PDF proof is attached to this application.",
        )
    safe_name = Path(stored_filename).name
    if safe_name != stored_filename or not safe_name.lower().endswith(".pdf"):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Proof file not found.",
        )
    return safe_name


def store_pdf_bytes(stored_filename: str, data: bytes, *, upsert: bool = False) -> str:
    """Store validated PDF bytes in private Supabase Storage or local UPLOADS_DIR."""
    safe_name = _validate_safe_pdf_filename(stored_filename)
    cfg = _supabase_storage_config()
    if cfg is not None:
        supabase_url, service_key, bucket = cfg
        endpoint = f"{supabase_url}/storage/v1/object/{bucket}/{safe_name}"
        headers = {
            **_supabase_headers(service_key),
            "Content-Type": "application/pdf",
            "x-upsert": "true" if upsert else "false",
        }
        try:
            resp = httpx.post(
                endpoint,
                content=data,
                headers=headers,
                timeout=_STORAGE_TIMEOUT_SECONDS,
            )
        except httpx.HTTPError as exc:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Could not upload PDF proof to private storage.",
            ) from exc

        if resp.status_code not in (200, 201):
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"Private storage rejected upload (status {resp.status_code}).",
            )
        return safe_name

    UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
    uploads_root = UPLOADS_DIR.resolve()
    target_path = (uploads_root / safe_name).resolve()
    if not target_path.is_relative_to(uploads_root):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid storage path for uploaded proof.",
        )
    if upsert or not target_path.is_file():
        target_path.write_bytes(data)
    return safe_name


def generate_verification_token(db: Session, year: int | None = None) -> str:
    """Generate a unique short verification code (e.g., CC-2026-8F3A9C)."""
    token_year = year if year is not None else datetime.now(timezone.utc).year
    for _ in range(20):
        code = secrets.token_hex(3).upper()
        candidate = f"CC-{token_year}-{code}"
        exists = (
            db.query(Application.id)
            .filter(Application.verification_token == candidate)
            .first()
        )
        if exists is None:
            return candidate
    raise HTTPException(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        detail="Could not generate a unique verification token. Please retry.",
    )


def find_overlapping_applications(
    db: Session,
    student_id: int,
    start_date: date,
    end_date: date,
    exclude_application_id: int | None = None,
) -> list[Application]:
    """Return active (PENDING/APPROVED) applications for the same student overlapping [start_date, end_date]."""
    query = db.query(Application).filter(
        Application.student_id == student_id,
        Application.status.in_([ApplicationStatus.PENDING, ApplicationStatus.APPROVED]),
        Application.start_date <= end_date,
        Application.end_date >= start_date,
    )
    if exclude_application_id is not None:
        query = query.filter(Application.id != exclude_application_id)
    return query.order_by(Application.start_date.asc(), Application.id.asc()).all()


async def validate_and_save_pdf(upload: UploadFile) -> str:
    """Strictly validate a PDF upload and save it with a randomized UUID filename."""
    raw_content_type = (upload.content_type or "").split(";", 1)[0].strip().lower()
    if raw_content_type != "application/pdf":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only PDF files (application/pdf) are accepted as proof.",
        )

    filename = (upload.filename or "").strip()
    if filename and not filename.lower().endswith(".pdf"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded proof file must have a .pdf extension.",
        )

    chunks: list[bytes] = []
    total_size = 0
    while True:
        chunk = await upload.read(_UPLOAD_CHUNK_SIZE)
        if not chunk:
            break
        total_size += len(chunk)
        if total_size > MAX_PDF_BYTES:
            raise HTTPException(
                status_code=status.HTTP_413_CONTENT_TOO_LARGE,
                detail="PDF proof file exceeds the maximum allowed size of 5 MB.",
            )
        chunks.append(chunk)

    if total_size == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded PDF proof file is empty.",
        )

    data = b"".join(chunks)
    if not data.startswith(PDF_MAGIC_HEADER):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid PDF file: missing %PDF- file signature.",
        )

    stored_filename = f"{uuid.uuid4().hex}.pdf"
    return store_pdf_bytes(stored_filename, data, upsert=False)


def resolve_stored_pdf_path(stored_filename: str | None) -> Path:
    """Resolve a stored UUID PDF filename strictly inside local UPLOADS_DIR."""
    safe_name = _validate_safe_pdf_filename(stored_filename)
    uploads_root = UPLOADS_DIR.resolve()
    file_path = (uploads_root / safe_name).resolve()
    if not file_path.is_relative_to(uploads_root) or not file_path.is_file():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Proof file not found on server.",
        )
    return file_path


def read_stored_pdf_bytes(stored_filename: str | None) -> bytes:
    """Fetch private PDF bytes from Supabase Storage or local UPLOADS_DIR."""
    safe_name = _validate_safe_pdf_filename(stored_filename)
    cfg = _supabase_storage_config()
    if cfg is not None:
        supabase_url, service_key, bucket = cfg
        endpoint = f"{supabase_url}/storage/v1/object/authenticated/{bucket}/{safe_name}"
        try:
            resp = httpx.get(
                endpoint,
                headers=_supabase_headers(service_key),
                timeout=_STORAGE_TIMEOUT_SECONDS,
            )
        except httpx.HTTPError as exc:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Could not fetch PDF proof from private storage.",
            ) from exc

        if resp.status_code in (400, 404):
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Proof file not found on server.",
            )
        if resp.status_code != 200:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"Private storage error (status {resp.status_code}).",
            )
        return resp.content

    return resolve_stored_pdf_path(safe_name).read_bytes()


def remove_stored_pdf(stored_filename: str | None) -> None:
    """Best-effort cleanup of an uploaded PDF when a database commit fails."""
    if not stored_filename:
        return
    safe_name = Path(stored_filename).name
    if safe_name != stored_filename or not safe_name.lower().endswith(".pdf"):
        return

    cfg = _supabase_storage_config()
    if cfg is not None:
        supabase_url, service_key, bucket = cfg
        endpoint = f"{supabase_url}/storage/v1/object/{bucket}/{safe_name}"
        try:
            httpx.delete(
                endpoint,
                headers=_supabase_headers(service_key),
                timeout=_STORAGE_TIMEOUT_SECONDS,
            )
        except httpx.HTTPError:
            pass
        return

    try:
        uploads_root = UPLOADS_DIR.resolve()
        file_path = (uploads_root / safe_name).resolve()
        if file_path.is_relative_to(uploads_root) and file_path.is_file():
            file_path.unlink()
    except OSError:
        pass
