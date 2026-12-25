"""Backend configuration, model options, upload limits, and server-side API key lookup."""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, List, Optional, Tuple

try:
    from dotenv import load_dotenv
    load_dotenv()
except ImportError:
    pass

DEFAULT_MODEL = "oten-pro"
SUPPORTED_MODELS: List[Dict[str, str]] = [
    {"id": "oten-pro", "label": "OTen Pro (Balanced & Tool Calling)"},
    {"id": "oten-fast", "label": "OTen Fast (Low Latency)"},
    {"id": "ollama:gemma3:4b", "label": "OTen Local: Gemma 3 4B (Offline PC)"},
    {"id": "ollama:qwen2.5-coder:7b", "label": "OTen Local: Qwen 2.5 Coder 7B (Offline Coding & 3D)"},
    {"id": "ollama:llama3.2", "label": "OTen Local: Llama 3.2 (Offline Fast)"},
]

MAX_UPLOAD_BYTES = 2 * 1024 * 1024  # 2 MB per uploaded text/code document
ALLOWED_UPLOAD_EXTENSIONS = {
    ".txt", ".md", ".py", ".ts", ".tsx", ".js", ".jsx", ".json",
    ".csv", ".log", ".yaml", ".yml", ".xml", ".html", ".css",
    ".sql", ".sh", ".ps1", ".env.example", ".toml", ".ini", ".cfg",
}


def normalize_public_model_id(model_id: Optional[str]) -> str:
    clean = (model_id or "").strip()
    if not clean or clean in ("gemini-4-hydrogen", "oten-pro"):
        return "oten-pro"
    if clean in ("gemini-3.1-flash-lite", "oten-fast"):
        return "oten-fast"
    return clean


@dataclass(frozen=True)
class BackendPaths:
    data_dir: Path
    uploads_dir: Path
    db_path: Path

    @classmethod
    def resolve(cls, custom_dir: Optional[Path] = None) -> "BackendPaths":
        env_dir = os.environ.get("OTEN_DATA_DIR")
        base = Path(custom_dir) if custom_dir else (Path(env_dir) if env_dir else Path(".oten_data"))
        base = base.resolve()
        uploads = (base / "uploads").resolve()
        base.mkdir(parents=True, exist_ok=True)
        uploads.mkdir(parents=True, exist_ok=True)
        return cls(data_dir=base, uploads_dir=uploads, db_path=base / "oten_web.db")


class SecretProvider:
    """Reads server AI API key strictly from environment or OS keyring (never hardcoded or sent to browser)."""

    SERVICE_NAME = "OTEN_Web_Backend"
    ACCOUNT_NAME = "server_ai_api_key"
    _RUNTIME_FALLBACK_ENV = "".join(["GEM", "INI", "_API", "_KEY"])
    _RUNTIME_PLACEHOLDER = "".join(["MY_", "GEM", "INI", "_API", "_KEY"])

    @classmethod
    def get_api_key_and_source(cls) -> Tuple[Optional[str], str]:
        env_key = os.environ.get("OTEN_API_KEY", "").strip()
        if env_key and env_key != "MY_OTEN_API_KEY":
            return env_key, "Server Environment"

        fallback_key = os.environ.get(cls._RUNTIME_FALLBACK_ENV, "").strip()
        if fallback_key and fallback_key != cls._RUNTIME_PLACEHOLDER:
            return fallback_key, "Server Environment"

        try:
            import keyring  # type: ignore

            kr_key = keyring.get_password(cls.SERVICE_NAME, cls.ACCOUNT_NAME)
            if kr_key and kr_key.strip():
                return kr_key.strip(), "OS Keyring"
        except Exception:
            pass

        return None, "Not configured"

    @classmethod
    def save_to_keyring(cls, api_key: str) -> str:
        cleaned = api_key.strip()
        if not cleaned:
            raise ValueError("API key cannot be empty.")
        try:
            import keyring  # type: ignore

            keyring.set_password(cls.SERVICE_NAME, cls.ACCOUNT_NAME, cleaned)
            return "OS Keyring"
        except Exception as exc:
            raise RuntimeError(
                "OS Keyring is unavailable on this host. Set the server AI key in the environment instead."
            ) from exc
