"""Shared domain utilities: UTC datetimes, overlap detection, tokens, and PDF proof storage."""

import secrets
import uuid
from datetime import date, datetime, timezone
from pathlib import Path
from typing import overload

from fastapi import HTTPException, UploadFile, status
from sqlalchemy.orm import Session

from app.database import UPLOADS_DIR
from app.models import Application, ApplicationStatus

MAX_PDF_BYTES = 5 * 1024 * 1024  # 5 MB
PDF_MAGIC_HEADER = b"%PDF-"
_UPLOAD_CHUNK_SIZE = 64 * 1024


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
    """Strictly validate a PDF upload and save it under UPLOADS_DIR with a UUID filename.

    Checks:
    - Declared MIME type is ``application/pdf``
    - Filename ends with ``.pdf`` (if a filename is supplied)
    - Payload is non-empty and <= 5 MB (read incrementally to cap memory use)
    - File starts with the ``%PDF-`` magic bytes
    """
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

    UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
    stored_filename = f"{uuid.uuid4().hex}.pdf"
    target_path = (UPLOADS_DIR / stored_filename).resolve()
    uploads_root = UPLOADS_DIR.resolve()
    if not target_path.is_relative_to(uploads_root):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid storage path for uploaded proof.",
        )

    target_path.write_bytes(data)
    return stored_filename


def resolve_stored_pdf_path(stored_filename: str | None) -> Path:
    """Resolve a stored UUID PDF filename strictly inside UPLOADS_DIR."""
    if not stored_filename:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No PDF proof is attached to this application.",
        )

    # Prevent any directory traversal even if database content were tampered with.
    safe_name = Path(stored_filename).name
    if safe_name != stored_filename or not safe_name.lower().endswith(".pdf"):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Proof file not found.",
        )

    uploads_root = UPLOADS_DIR.resolve()
    file_path = (uploads_root / safe_name).resolve()
    if not file_path.is_relative_to(uploads_root) or not file_path.is_file():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Proof file not found on server.",
        )
    return file_path


def remove_stored_pdf(stored_filename: str | None) -> None:
    """Best-effort cleanup of an uploaded PDF when a database commit fails."""
    if not stored_filename:
        return
    try:
        safe_name = Path(stored_filename).name
        if safe_name != stored_filename:
            return
        uploads_root = UPLOADS_DIR.resolve()
        file_path = (uploads_root / safe_name).resolve()
        if file_path.is_relative_to(uploads_root) and file_path.is_file():
            file_path.unlink()
    except OSError:
        pass
