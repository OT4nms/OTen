"""Security guards for FastAPI web backend: upload validation and path confinement."""

from __future__ import annotations

import os
import re
from pathlib import Path

from backend.app.config import ALLOWED_UPLOAD_EXTENSIONS, MAX_UPLOAD_BYTES


class SecurityError(PermissionError):
    """Raised when an operation violates backend security policy."""


def sanitize_filename(raw_name: str) -> str:
    base = Path(raw_name or "document.txt").name
    cleaned = re.sub(r"[^A-Za-z0-9._-]", "_", base).strip("._")
    if not cleaned:
        cleaned = "document.txt"
    return cleaned[:120]


def validate_upload(filename: str, size_bytes: int) -> str:
    if size_bytes <= 0:
        raise SecurityError("Uploaded file is empty.")
    if size_bytes > MAX_UPLOAD_BYTES:
        raise SecurityError(f"Uploaded file exceeds maximum allowed size ({MAX_UPLOAD_BYTES // 1024} KB).")

    safe_name = sanitize_filename(filename)
    ext = Path(safe_name).suffix.lower()
    if ext not in ALLOWED_UPLOAD_EXTENSIONS and not safe_name.lower().endswith(".env.example"):
        raise SecurityError(
            f"Unsupported file extension '{ext}'. Only text, data, and source code files are accepted."
        )
    return safe_name


def confine_path(base_dir: Path, relative_or_target: str) -> Path:
    """Strictly confine resolved paths inside base_dir using realpath + os.sep boundary check."""
    base_real = os.path.realpath(str(base_dir))
    candidate_real = os.path.realpath(os.path.join(base_real, relative_or_target))
    if candidate_real != base_real and not candidate_real.startswith(base_real + os.sep):
        raise SecurityError("Path traversal attempt blocked.")
    return Path(candidate_real)
