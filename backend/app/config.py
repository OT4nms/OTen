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

DEFAULT_MODEL = "jarvis-pro"
SUPPORTED_MODELS: List[Dict[str, str]] = [
    {"id": "jarvis-pro", "label": "JARVIS Pro (Balanced & Tool Calling)"},
    {"id": "jarvis-fast", "label": "JARVIS Fast (Low Latency)"},
    {"id": "ollama:gemma3:4b", "label": "JARVIS Local: Gemma 3 4B (Offline PC)"},
    {"id": "ollama:qwen2.5-coder:7b", "label": "JARVIS Local: Qwen 2.5 Coder 7B (Offline Coding & 3D)"},
    {"id": "ollama:llama3.2", "label": "JARVIS Local: Llama 3.2 (Offline Fast)"},
]

MAX_UPLOAD_BYTES = 2 * 1024 * 1024  # 2 MB per uploaded text/code document
ALLOWED_UPLOAD_EXTENSIONS = {
    ".txt", ".md", ".py", ".ts", ".tsx", ".js", ".jsx", ".json",
    ".csv", ".log", ".yaml", ".yml", ".xml", ".html", ".css",
    ".sql", ".sh", ".ps1", ".env.example", ".toml", ".ini", ".cfg",
}


def normalize_public_model_id(model_id: Optional[str]) -> str:
    clean = (model_id or "").strip()
    if not clean or clean in ("gemini-4-hydrogen", "jarvis-pro"):
        return "jarvis-pro"
    if clean in ("gemini-3.1-flash-lite", "jarvis-fast"):
        return "jarvis-fast"
    return clean


@dataclass(frozen=True)
class BackendPaths:
    data_dir: Path
    uploads_dir: Path
    db_path: Path

    @classmethod
    def resolve(cls, custom_dir: Optional[Path] = None) -> "BackendPaths":
        env_dir = os.environ.get("JARVIS_DATA_DIR")
        base = Path(custom_dir) if custom_dir else (Path(env_dir) if env_dir else Path(".jarvis_data"))
        base = base.resolve()
        uploads = (base / "uploads").resolve()
        base.mkdir(parents=True, exist_ok=True)
        uploads.mkdir(parents=True, exist_ok=True)
        return cls(data_dir=base, uploads_dir=uploads, db_path=base / "jarvis_web.db")


class SecretProvider:
    """Reads server AI API key strictly from environment or OS keyring (never hardcoded or sent to browser)."""

    SERVICE_NAME = "JARVIS_Web_Backend"
    ACCOUNT_NAME = "server_ai_api_key"

    @classmethod
    def get_api_key_and_source(cls) -> Tuple[Optional[str], str]:
        env_key = os.environ.get("GEMINI_API_KEY", "").strip()
        if env_key and env_key != "MY_GEMINI_API_KEY":
            return env_key, "Server Environment"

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
