"""Parameterized SQLite database layer for JARVIS Web AI Agent."""

from __future__ import annotations

import json
import sqlite3
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

from backend.app.config import BackendPaths, DEFAULT_MODEL


def utc_now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")


class DatabaseManager:
    """Thread-safe parameterized SQLite store for conversations, documents, workflows, settings, games, and audit logs."""

    def __init__(self, db_path: Optional[Path] = None) -> None:
        paths = BackendPaths.resolve()
        self.db_path = Path(db_path) if db_path else paths.db_path
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()
        self._init_schema()
        self._seed_defaults()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self.db_path), check_same_thread=False)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON;")
        return conn

    def _init_schema(self) -> None:
        with self._lock, self._connect() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS settings (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS conversations (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    title TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS messages (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    conversation_id INTEGER NOT NULL,
                    role TEXT NOT NULL,
                    content TEXT NOT NULL,
                    language TEXT NOT NULL DEFAULT 'auto',
                    tool_calls_json TEXT NOT NULL DEFAULT '[]',
                    attachments_json TEXT NOT NULL DEFAULT '[]',
                    timestamp TEXT NOT NULL,
                    FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS documents (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    filename TEXT NOT NULL,
                    stored_path TEXT NOT NULL,
                    mime_type TEXT NOT NULL,
                    size_bytes INTEGER NOT NULL,
                    content_preview TEXT NOT NULL,
                    uploaded_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS workflows (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    name TEXT NOT NULL UNIQUE,
                    description TEXT NOT NULL,
                    steps_json TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    last_run_at TEXT
                );

                CREATE TABLE IF NOT EXISTS agent_actions (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    action_type TEXT NOT NULL,
                    target TEXT NOT NULL,
                    params_json TEXT NOT NULL,
                    reason TEXT NOT NULL,
                    risk_level TEXT NOT NULL,
                    status TEXT NOT NULL,
                    result_text TEXT NOT NULL DEFAULT '',
                    created_at TEXT NOT NULL,
                    resolved_at TEXT
                );

                CREATE TABLE IF NOT EXISTS audit_logs (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    timestamp TEXT NOT NULL,
                    actor TEXT NOT NULL,
                    action TEXT NOT NULL,
                    target TEXT NOT NULL,
                    status TEXT NOT NULL,
                    details TEXT NOT NULL DEFAULT ''
                );

                CREATE TABLE IF NOT EXISTS games (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    title TEXT NOT NULL,
                    genre TEXT NOT NULL,
                    description TEXT NOT NULL,
                    controls TEXT NOT NULL,
                    html_code TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );
                """
            )

    def _seed_defaults(self) -> None:
        now = utc_now()
        with self._lock, self._connect() as conn:
            conn.executescript(
                """
                UPDATE settings SET key = 'ai_model' WHERE key = 'gemini_model' AND NOT EXISTS (SELECT 1 FROM settings WHERE key = 'ai_model');
                DELETE FROM settings WHERE key IN ('gemini_model', 'local_agent_url');
                UPDATE settings SET value = 'jarvis-pro' WHERE key = 'ai_model' AND value = 'gemini-4-hydrogen';
                UPDATE settings SET value = 'jarvis-fast' WHERE key = 'ai_model' AND value = 'gemini-3.1-flash-lite';
                DELETE FROM workflows WHERE name = 'Local Windows Workstation Check';
                """
            )
            defaults = {
                "ai_model": DEFAULT_MODEL,
                "default_language": "auto",
                "theme": "charcoal",
                "tts_enabled": "false",
            }
            for k, v in defaults.items():
                conn.execute(
                    "INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES (?, ?, ?)",
                    (k, v, now),
                )

            conv_count = conn.execute("SELECT COUNT(*) FROM conversations").fetchone()[0]
            if conv_count == 0:
                conn.execute(
                    "INSERT INTO conversations (title, created_at, updated_at) VALUES (?, ?, ?)",
                    ("General Session", now, now),
                )

            wf_count = conn.execute("SELECT COUNT(*) FROM workflows").fetchone()[0]
            if wf_count == 0:
                seeded_workflows = [
                    (
                        "Cybersecurity Code Audit",
                        "Inspect uploaded code or configuration for injection, auth, secret leaks, and hardening recommendations.",
                        [
                            {"type": "ai_prompt", "params": {"prompt": "Perform a concise OWASP security review of the selected document or latest context. Highlight any injection, secret-handling, or access-control risks with concrete fixes."}},
                        ],
                    ),
                    (
                        "Multilingual Brief (Darija / Arabic / English)",
                        "Summarize key points and produce parallel summaries in English, Moroccan Darija, and Arabic.",
                        [
                            {"type": "ai_prompt", "params": {"prompt": "Summarize our latest discussion or uploaded document clearly in three short sections: English, Moroccan Darija, and Modern Standard Arabic."}},
                        ],
                    ),
                ]
                for name, desc, steps in seeded_workflows:
                    conn.execute(
                        "INSERT OR IGNORE INTO workflows (name, description, steps_json, created_at) VALUES (?, ?, ?, ?)",
                        (name, desc, json.dumps(steps), now),
                    )

    # Settings
    def get_setting(self, key: str, default: Optional[str] = None) -> Optional[str]:
        with self._lock, self._connect() as conn:
            row = conn.execute("SELECT value FROM settings WHERE key = ?", (key,)).fetchone()
            return row["value"] if row else default

    def set_setting(self, key: str, value: str) -> None:
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
                ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
                """,
                (key, value, utc_now()),
            )

    def get_all_settings(self) -> Dict[str, str]:
        with self._lock, self._connect() as conn:
            rows = conn.execute("SELECT key, value FROM settings").fetchall()
            return {r["key"]: r["value"] for r in rows}

    # Conversations & Messages
    def list_conversations(self) -> List[Dict[str, Any]]:
        with self._lock, self._connect() as conn:
            rows = conn.execute(
                "SELECT id, title, created_at, updated_at FROM conversations ORDER BY id DESC"
            ).fetchall()
            return [dict(r) for r in rows]

    def create_conversation(self, title: str = "New Chat") -> Dict[str, Any]:
        now = utc_now()
        clean_title = (title or "New Chat").strip()[:80] or "New Chat"
        with self._lock, self._connect() as conn:
            cur = conn.execute(
                "INSERT INTO conversations (title, created_at, updated_at) VALUES (?, ?, ?)",
                (clean_title, now, now),
            )
            row = conn.execute(
                "SELECT id, title, created_at, updated_at FROM conversations WHERE id = ?",
                (cur.lastrowid,),
            ).fetchone()
            return dict(row)

    def delete_conversation(self, conversation_id: int) -> None:
        with self._lock, self._connect() as conn:
            conn.execute("DELETE FROM conversations WHERE id = ?", (conversation_id,))
            remaining = conn.execute("SELECT COUNT(*) FROM conversations").fetchone()[0]
            if remaining == 0:
                now = utc_now()
                conn.execute(
                    "INSERT INTO conversations (title, created_at, updated_at) VALUES (?, ?, ?)",
                    ("General Session", now, now),
                )

    def add_message(
        self,
        conversation_id: int,
        role: str,
        content: str,
        language: str = "auto",
        tool_calls: Optional[List[Dict[str, Any]]] = None,
        attachments: Optional[List[Dict[str, Any]]] = None,
    ) -> Dict[str, Any]:
        now = utc_now()
        with self._lock, self._connect() as conn:
            cur = conn.execute(
                """
                INSERT INTO messages (conversation_id, role, content, language, tool_calls_json, attachments_json, timestamp)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    conversation_id,
                    role,
                    content,
                    language,
                    json.dumps(tool_calls or []),
                    json.dumps(attachments or []),
                    now,
                ),
            )
            conn.execute("UPDATE conversations SET updated_at = ? WHERE id = ?", (now, conversation_id))
            if role == "user":
                msg_count = conn.execute(
                    "SELECT COUNT(*) FROM messages WHERE conversation_id = ?", (conversation_id,)
                ).fetchone()[0]
                if msg_count == 1:
                    auto_title = content.strip().replace("\n", " ")[:48]
                    if auto_title:
                        conn.execute(
                            "UPDATE conversations SET title = ? WHERE id = ?",
                            (auto_title, conversation_id),
                        )
            row = conn.execute("SELECT * FROM messages WHERE id = ?", (cur.lastrowid,)).fetchone()
            return {
                "id": row["id"],
                "conversation_id": row["conversation_id"],
                "role": row["role"],
                "content": row["content"],
                "language": row["language"],
                "tool_calls": json.loads(row["tool_calls_json"]),
                "attachments": json.loads(row["attachments_json"]),
                "timestamp": row["timestamp"],
            }

    def get_messages(self, conversation_id: int, limit: int = 200) -> List[Dict[str, Any]]:
        with self._lock, self._connect() as conn:
            rows = conn.execute(
                """
                SELECT id, conversation_id, role, content, language, tool_calls_json, attachments_json, timestamp
                FROM messages WHERE conversation_id = ? ORDER BY id ASC LIMIT ?
                """,
                (conversation_id, limit),
            ).fetchall()
            return [
                {
                    "id": r["id"],
                    "conversation_id": r["conversation_id"],
                    "role": r["role"],
                    "content": r["content"],
                    "language": r["language"],
                    "tool_calls": json.loads(r["tool_calls_json"] or "[]"),
                    "attachments": json.loads(r["attachments_json"] or "[]"),
                    "timestamp": r["timestamp"],
                }
                for r in rows
            ]

    def clear_messages(self, conversation_id: int) -> None:
        with self._lock, self._connect() as conn:
            conn.execute("DELETE FROM messages WHERE conversation_id = ?", (conversation_id,))

    # Documents
    def save_document(
        self,
        filename: str,
        stored_path: str,
        mime_type: str,
        size_bytes: int,
        content_preview: str,
    ) -> Dict[str, Any]:
        now = utc_now()
        with self._lock, self._connect() as conn:
            cur = conn.execute(
                """
                INSERT INTO documents (filename, stored_path, mime_type, size_bytes, content_preview, uploaded_at)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (filename, stored_path, mime_type, size_bytes, content_preview, now),
            )
            row = conn.execute("SELECT * FROM documents WHERE id = ?", (cur.lastrowid,)).fetchone()
            return dict(row)

    def list_documents(self) -> List[Dict[str, Any]]:
        with self._lock, self._connect() as conn:
            rows = conn.execute(
                "SELECT id, filename, mime_type, size_bytes, content_preview, uploaded_at FROM documents ORDER BY id DESC"
            ).fetchall()
            return [dict(r) for r in rows]

    def get_document(self, doc_id: int) -> Optional[Dict[str, Any]]:
        with self._lock, self._connect() as conn:
            row = conn.execute("SELECT * FROM documents WHERE id = ?", (doc_id,)).fetchone()
            return dict(row) if row else None

    def delete_document(self, doc_id: int) -> Optional[str]:
        with self._lock, self._connect() as conn:
            row = conn.execute("SELECT stored_path FROM documents WHERE id = ?", (doc_id,)).fetchone()
            if not row:
                return None
            conn.execute("DELETE FROM documents WHERE id = ?", (doc_id,))
            return row["stored_path"]

    # Workflows
    def list_workflows(self) -> List[Dict[str, Any]]:
        with self._lock, self._connect() as conn:
            rows = conn.execute("SELECT * FROM workflows ORDER BY id ASC").fetchall()
            out = []
            for r in rows:
                d = dict(r)
                d["steps"] = json.loads(d.pop("steps_json") or "[]")
                out.append(d)
            return out

    def get_workflow(self, workflow_id: int) -> Optional[Dict[str, Any]]:
        with self._lock, self._connect() as conn:
            row = conn.execute("SELECT * FROM workflows WHERE id = ?", (workflow_id,)).fetchone()
            if not row:
                return None
            d = dict(row)
            d["steps"] = json.loads(d.pop("steps_json") or "[]")
            return d

    def save_workflow(
        self,
        name: str,
        description: str,
        steps: List[Dict[str, Any]],
        workflow_id: Optional[int] = None,
    ) -> Dict[str, Any]:
        now = utc_now()
        with self._lock, self._connect() as conn:
            if workflow_id is not None:
                conn.execute(
                    "UPDATE workflows SET name = ?, description = ?, steps_json = ? WHERE id = ?",
                    (name.strip(), description.strip(), json.dumps(steps), workflow_id),
                )
                return self.get_workflow(workflow_id)  # type: ignore[return-value]
            cur = conn.execute(
                "INSERT INTO workflows (name, description, steps_json, created_at) VALUES (?, ?, ?, ?)",
                (name.strip(), description.strip(), json.dumps(steps), now),
            )
            return self.get_workflow(int(cur.lastrowid))  # type: ignore[return-value]

    def mark_workflow_run(self, workflow_id: int) -> None:
        with self._lock, self._connect() as conn:
            conn.execute("UPDATE workflows SET last_run_at = ? WHERE id = ?", (utc_now(), workflow_id))

    def delete_workflow(self, workflow_id: int) -> None:
        with self._lock, self._connect() as conn:
            conn.execute("DELETE FROM workflows WHERE id = ?", (workflow_id,))

    # Audit Logs
    def log_audit(self, actor: str, action: str, target: str, status: str, details: str = "") -> None:
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                INSERT INTO audit_logs (timestamp, actor, action, target, status, details)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (utc_now(), actor, action, target, status, details),
            )

    def list_audit_logs(self, limit: int = 150) -> List[Dict[str, Any]]:
        with self._lock, self._connect() as conn:
            rows = conn.execute("SELECT * FROM audit_logs ORDER BY id DESC LIMIT ?", (limit,)).fetchall()
            return [dict(r) for r in rows]

    def clear_audit_logs(self) -> None:
        with self._lock, self._connect() as conn:
            conn.execute("DELETE FROM audit_logs")

    # Games
    def save_game(self, title: str, genre: str, description: str, controls: str, html_code: str) -> Dict[str, Any]:
        now = utc_now()
        with self._lock, self._connect() as conn:
            cur = conn.execute(
                """
                INSERT INTO games (title, genre, description, controls, html_code, created_at)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (title.strip()[:80], genre.strip()[:40], description.strip()[:300], controls.strip()[:200], html_code, now),
            )
            row = conn.execute("SELECT * FROM games WHERE id = ?", (cur.lastrowid,)).fetchone()
            return dict(row)

    def update_game(
        self, game_id: int, title: str, genre: str, description: str, controls: str, html_code: str
    ) -> Optional[Dict[str, Any]]:
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                UPDATE games
                SET title = ?, genre = ?, description = ?, controls = ?, html_code = ?
                WHERE id = ?
                """,
                (title.strip()[:80], genre.strip()[:40], description.strip()[:300], controls.strip()[:200], html_code, game_id),
            )
            row = conn.execute("SELECT * FROM games WHERE id = ?", (game_id,)).fetchone()
            return dict(row) if row else None

    def list_games(self) -> List[Dict[str, Any]]:
        with self._lock, self._connect() as conn:
            rows = conn.execute(
                "SELECT id, title, genre, description, controls, created_at FROM games ORDER BY id DESC"
            ).fetchall()
            return [dict(r) for r in rows]

    def get_game(self, game_id: int) -> Optional[Dict[str, Any]]:
        with self._lock, self._connect() as conn:
            row = conn.execute("SELECT * FROM games WHERE id = ?", (game_id,)).fetchone()
            return dict(row) if row else None

    def delete_game(self, game_id: int) -> None:
        with self._lock, self._connect() as conn:
            conn.execute("DELETE FROM games WHERE id = ?", (game_id,))

    # Workspace Export & Restore
    def export_workspace(self) -> Dict[str, Any]:
        with self._lock, self._connect() as conn:
            convs = [dict(r) for r in conn.execute("SELECT id, title, created_at, updated_at FROM conversations ORDER BY id ASC").fetchall()]
            msgs = [
                {
                    "id": r["id"],
                    "conversation_id": r["conversation_id"],
                    "role": r["role"],
                    "content": r["content"],
                    "language": r["language"],
                    "tool_calls": json.loads(r["tool_calls_json"] or "[]"),
                    "attachments": json.loads(r["attachments_json"] or "[]"),
                    "timestamp": r["timestamp"],
                }
                for r in conn.execute("SELECT * FROM messages ORDER BY id ASC").fetchall()
            ]
            wfs = [
                {
                    "id": r["id"],
                    "name": r["name"],
                    "description": r["description"],
                    "steps": json.loads(r["steps_json"] or "[]"),
                    "created_at": r["created_at"],
                    "last_run_at": r["last_run_at"],
                }
                for r in conn.execute("SELECT * FROM workflows ORDER BY id ASC").fetchall()
            ]
            games = [dict(r) for r in conn.execute("SELECT * FROM games ORDER BY id ASC").fetchall()]
            settings_rows = {r["key"]: r["value"] for r in conn.execute("SELECT key, value FROM settings").fetchall()}
            return {
                "conversations": convs,
                "messages": msgs,
                "workflows": wfs,
                "games": games,
                "settings": {
                    "ai_model": settings_rows.get("ai_model", DEFAULT_MODEL),
                    "default_language": settings_rows.get("default_language", "auto"),
                    "theme": settings_rows.get("theme", "charcoal"),
                    "tts_enabled": settings_rows.get("tts_enabled", "false") == "true",
                },
            }

    def restore_workspace(self, snapshot: Dict[str, Any], mode: str = "auto") -> Dict[str, Any]:
        with self._lock, self._connect() as conn:
            conv_cnt = conn.execute("SELECT COUNT(*) FROM conversations").fetchone()[0]
            msg_cnt = conn.execute("SELECT COUNT(*) FROM messages").fetchone()[0]
            game_cnt = conn.execute("SELECT COUNT(*) FROM games").fetchone()[0]

            if mode == "auto" and (msg_cnt > 0 or game_cnt > 0 or conv_cnt > 1):
                return {"restored": False, "reason": "Database already has active data."}

            convs = snapshot.get("conversations") or []
            msgs = snapshot.get("messages") or []
            wfs = snapshot.get("workflows") or []
            games = snapshot.get("games") or []
            settings_in = snapshot.get("settings") or {}

            conv_id_map: Dict[int, int] = {}
            if mode == "auto" and convs:
                conn.execute("DELETE FROM conversations")
            existing_titles = {
                (r["title"], r["created_at"]): r["id"]
                for r in conn.execute("SELECT id, title, created_at FROM conversations").fetchall()
            }

            restored_convs = 0
            for c in convs:
                old_id = int(c.get("id") or 0)
                title = str(c.get("title") or "Restored Chat")[:80]
                created_at = str(c.get("created_at") or utc_now())
                updated_at = str(c.get("updated_at") or created_at)
                key = (title, created_at)
                if key in existing_titles:
                    conv_id_map[old_id] = existing_titles[key]
                    continue
                cur = conn.execute(
                    "INSERT INTO conversations (title, created_at, updated_at) VALUES (?, ?, ?)",
                    (title, created_at, updated_at),
                )
                new_id = int(cur.lastrowid)
                conv_id_map[old_id] = new_id
                existing_titles[key] = new_id
                restored_convs += 1

            if conn.execute("SELECT COUNT(*) FROM conversations").fetchone()[0] == 0:
                now = utc_now()
                cur = conn.execute(
                    "INSERT INTO conversations (title, created_at, updated_at) VALUES (?, ?, ?)",
                    ("General Session", now, now),
                )
                fallback_conv_id = int(cur.lastrowid)
            else:
                fallback_conv_id = int(conn.execute("SELECT id FROM conversations ORDER BY id ASC LIMIT 1").fetchone()[0])

            existing_msgs = {
                (r["conversation_id"], r["role"], r["timestamp"], r["content"][:120])
                for r in conn.execute("SELECT conversation_id, role, timestamp, content FROM messages").fetchall()
            }
            restored_msgs = 0
            for m in msgs:
                old_cid = int(m.get("conversation_id") or 0)
                new_cid = conv_id_map.get(old_cid, fallback_conv_id)
                role = str(m.get("role") or "user")
                content = str(m.get("content") or "")
                ts = str(m.get("timestamp") or utc_now())
                sig = (new_cid, role, ts, content[:120])
                if sig in existing_msgs:
                    continue
                conn.execute(
                    """
                    INSERT INTO messages (conversation_id, role, content, language, tool_calls_json, attachments_json, timestamp)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        new_cid,
                        role,
                        content,
                        str(m.get("language") or "auto"),
                        json.dumps(m.get("tool_calls") or []),
                        json.dumps(m.get("attachments") or []),
                        ts,
                    ),
                )
                existing_msgs.add(sig)
                restored_msgs += 1

            restored_wfs = 0
            for wf in wfs:
                name = str(wf.get("name") or "").strip()[:100]
                steps = wf.get("steps") or []
                if not name or not steps:
                    continue
                cur = conn.execute(
                    "INSERT OR IGNORE INTO workflows (name, description, steps_json, created_at, last_run_at) VALUES (?, ?, ?, ?, ?)",
                    (
                        name,
                        str(wf.get("description") or "")[:400],
                        json.dumps(steps),
                        str(wf.get("created_at") or utc_now()),
                        wf.get("last_run_at"),
                    ),
                )
                if cur.rowcount:
                    restored_wfs += 1

            existing_games = {
                (r["title"], r["created_at"])
                for r in conn.execute("SELECT title, created_at FROM games").fetchall()
            }
            restored_games = 0
            for g in games:
                title = str(g.get("title") or "Restored Game")[:80]
                created_at = str(g.get("created_at") or utc_now())
                html_code = str(g.get("html_code") or "")
                if not html_code or (title, created_at) in existing_games:
                    continue
                conn.execute(
                    "INSERT INTO games (title, genre, description, controls, html_code, created_at) VALUES (?, ?, ?, ?, ?, ?)",
                    (
                        title,
                        str(g.get("genre") or "Arcade")[:40],
                        str(g.get("description") or "")[:300],
                        str(g.get("controls") or "Arrow keys / Mouse")[:200],
                        html_code,
                        created_at,
                    ),
                )
                existing_games.add((title, created_at))
                restored_games += 1

            now = utc_now()
            restored_model = settings_in.get("ai_model") or settings_in.get("gemini_model")
            if restored_model:
                conn.execute(
                    "INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at",
                    ("ai_model", str(restored_model).strip(), now),
                )
            for key in ("default_language", "theme"):
                if settings_in.get(key):
                    conn.execute(
                        "INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at",
                        (key, str(settings_in[key]).strip(), now),
                    )
            if isinstance(settings_in.get("tts_enabled"), bool):
                conn.execute(
                    "INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at",
                    ("tts_enabled", "true" if settings_in["tts_enabled"] else "false", now),
                )

            return {
                "restored": True,
                "conversations_count": restored_convs,
                "messages_count": restored_msgs,
                "workflows_count": restored_wfs,
                "games_count": restored_games,
            }
