"""Backend AI tools: document inspection, static security scanner, task planning, and Game Studio."""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any, Dict, List

from backend.app.config import BackendPaths
from backend.app.database import DatabaseManager
from backend.app.security import SecurityError, confine_path

TOOL_SCHEMAS: List[Dict[str, Any]] = [
    {
        "name": "list_uploaded_documents",
        "description": "List all documents uploaded by the user to JARVIS for reading or analysis.",
        "parameters": {"type": "OBJECT", "properties": {}},
    },
    {
        "name": "read_uploaded_document",
        "description": "Read the full text content of an uploaded document by its document ID.",
        "parameters": {
            "type": "OBJECT",
            "properties": {
                "doc_id": {"type": "INTEGER", "description": "Numeric ID of the uploaded document."},
            },
            "required": ["doc_id"],
        },
    },
    {
        "name": "security_static_scan",
        "description": "Run a deterministic static cybersecurity scan on an uploaded code or configuration file to flag common risks (hardcoded keys, SQL interpolation, shell=True, eval/exec, unsafe HTML).",
        "parameters": {
            "type": "OBJECT",
            "properties": {
                "doc_id": {"type": "INTEGER", "description": "Numeric ID of the uploaded document to scan."},
            },
            "required": ["doc_id"],
        },
    },
    {
        "name": "create_task_plan",
        "description": "Record a structured multi-step task plan for complex programming, cybersecurity, or operational goals.",
        "parameters": {
            "type": "OBJECT",
            "properties": {
                "goal": {"type": "STRING", "description": "Overall task objective."},
                "steps": {
                    "type": "ARRAY",
                    "items": {"type": "STRING"},
                    "description": "Ordered list of actionable steps.",
                },
            },
            "required": ["goal", "steps"],
        },
    },
    {
        "name": "create_playable_game",
        "description": "Create and save a complete, self-contained HTML5 playable game (3D Three.js or 2D Canvas) into JARVIS Game Studio so the user can play it immediately in the browser and download it as HTML.",
        "parameters": {
            "type": "OBJECT",
            "properties": {
                "title": {"type": "STRING", "description": "Short game title."},
                "genre": {"type": "STRING", "description": "Game genre (e.g., 3D Racing, 3D FPS, 3D Space Combat, 3D Adventure, Arcade)."},
                "description": {"type": "STRING", "description": "Short summary of the game world, waves/missions, and objective."},
                "controls": {"type": "STRING", "description": "Keyboard/mouse controls shown to the player."},
                "html_code": {
                    "type": "STRING",
                    "description": "Complete standalone HTML5 document (<!DOCTYPE html>...) with embedded CSS, Three.js importmap (for 3D) or Canvas engine, HUD, audio SFX, and restart flow.",
                },
            },
            "required": ["title", "genre", "description", "controls", "html_code"],
        },
    },
    {
        "name": "list_playable_games",
        "description": "List games currently saved in JARVIS Game Studio.",
        "parameters": {"type": "OBJECT", "properties": {}},
    },
    {
        "name": "upgrade_playable_game",
        "description": "Update/expand an existing saved game in JARVIS Game Studio with new 3D levels, bosses, mechanics, or fixes.",
        "parameters": {
            "type": "OBJECT",
            "properties": {
                "game_id": {"type": "INTEGER", "description": "ID of the existing game to upgrade."},
                "title": {"type": "STRING", "description": "Updated game title."},
                "genre": {"type": "STRING", "description": "Updated genre."},
                "description": {"type": "STRING", "description": "Updated summary."},
                "controls": {"type": "STRING", "description": "Updated controls."},
                "html_code": {"type": "STRING", "description": "Complete upgraded HTML5 document."},
            },
            "required": ["game_id", "html_code"],
        },
    },
]


class WebTools:
    """Executes AI tool calls safely on the server."""

    def __init__(self, db: DatabaseManager, paths: BackendPaths) -> None:
        self.db = db
        self.paths = paths

    def _read_doc_content(self, doc_id: int) -> Dict[str, Any]:
        doc = self.db.get_document(doc_id)
        if not doc:
            raise FileNotFoundError(f"Document ID {doc_id} not found.")
        safe_path = confine_path(self.paths.uploads_dir, Path(doc["stored_path"]).name)
        if not safe_path.exists():
            raise FileNotFoundError("Document file missing from upload store.")
        text = safe_path.read_text(encoding="utf-8", errors="replace")
        return {"doc": doc, "text": text[:64000]}

    def execute(self, name: str, args: Dict[str, Any], actor: str = "ai") -> Dict[str, Any]:
        try:
            if name == "list_uploaded_documents":
                docs = self.db.list_documents()
                self.db.log_audit(actor, "list_uploaded_documents", "documents", "OK", f"{len(docs)} file(s)")
                return {"success": True, "documents": docs}

            if name == "read_uploaded_document":
                doc_id = int(args["doc_id"])
                loaded = self._read_doc_content(doc_id)
                self.db.log_audit(actor, "read_uploaded_document", loaded["doc"]["filename"], "OK")
                return {
                    "success": True,
                    "filename": loaded["doc"]["filename"],
                    "content": loaded["text"],
                }

            if name == "security_static_scan":
                doc_id = int(args["doc_id"])
                loaded = self._read_doc_content(doc_id)
                findings = self._run_static_scan(loaded["text"])
                self.db.log_audit(
                    actor,
                    "security_static_scan",
                    loaded["doc"]["filename"],
                    "OK",
                    f"{len(findings)} finding(s)",
                )
                return {
                    "success": True,
                    "filename": loaded["doc"]["filename"],
                    "findings": findings,
                }

            if name == "create_task_plan":
                goal = str(args["goal"])
                steps = [str(s) for s in (args.get("steps") or [])]
                self.db.log_audit(actor, "create_task_plan", goal, "OK", f"{len(steps)} step(s)")
                return {"success": True, "goal": goal, "steps": steps}

            if name == "create_playable_game":
                title = str(args.get("title") or "JARVIS Game").strip()
                genre = str(args.get("genre") or "3D Action").strip()
                description = str(args.get("description") or "").strip()
                controls = str(args.get("controls") or "WASD / Mouse / Space").strip()
                html_code = str(args.get("html_code") or "").strip()
                if html_code.startswith("```"):
                    html_code = re.sub(r"^```(?:html)?\s*\n?", "", html_code, flags=re.IGNORECASE)
                    html_code = re.sub(r"\n?```\s*$", "", html_code).strip()
                lower_html = html_code.lower()
                if len(html_code) < 80 or "<html" not in lower_html or "</html>" not in lower_html:
                    raise ValueError("html_code must be a complete standalone HTML5 game document.")
                if len(re.findall(r"<script\b", lower_html)) != len(re.findall(r"</script>", lower_html)):
                    raise ValueError("html_code contains unclosed <script> tags.")
                saved = self.db.save_game(title, genre, description, controls, html_code)
                self.db.log_audit(actor, "create_playable_game", saved["title"], "OK", f"game_id={saved['id']}")
                return {
                    "success": True,
                    "game_id": saved["id"],
                    "title": saved["title"],
                    "genre": saved["genre"],
                    "message": "Playable game saved to JARVIS Game Studio.",
                }

            if name == "list_playable_games":
                games = self.db.list_games()
                self.db.log_audit(actor, "list_playable_games", "games", "OK", f"{len(games)} game(s)")
                return {"success": True, "games": games}

            if name == "upgrade_playable_game":
                game_id = int(args["game_id"])
                existing = self.db.get_game(game_id)
                if not existing:
                    raise FileNotFoundError(f"Game ID {game_id} not found.")
                title = str(args.get("title") or existing["title"]).strip()
                genre = str(args.get("genre") or existing["genre"]).strip()
                description = str(args.get("description") or existing["description"]).strip()
                controls = str(args.get("controls") or existing["controls"]).strip()
                html_code = str(args.get("html_code") or "").strip()
                if html_code.startswith("```"):
                    html_code = re.sub(r"^```(?:html)?\s*\n?", "", html_code, flags=re.IGNORECASE)
                    html_code = re.sub(r"\n?```\s*$", "", html_code).strip()
                lower_html = html_code.lower()
                if len(html_code) < 80 or "<html" not in lower_html or "</html>" not in lower_html:
                    raise ValueError("html_code must be a complete standalone HTML5 game document.")
                if len(re.findall(r"<script\b", lower_html)) != len(re.findall(r"</script>", lower_html)):
                    raise ValueError("html_code contains unclosed <script> tags.")
                updated = self.db.update_game(game_id, title, genre, description, controls, html_code)
                self.db.log_audit(actor, "upgrade_playable_game", title, "OK", f"game_id={game_id}")
                return {
                    "success": True,
                    "game_id": game_id,
                    "title": updated["title"] if updated else title,
                    "genre": updated["genre"] if updated else genre,
                    "message": "Upgraded game saved to JARVIS Game Studio.",
                }

            return {"success": False, "error": f"Unknown tool '{name}'."}
        except (SecurityError, FileNotFoundError, KeyError, ValueError) as exc:
            self.db.log_audit(actor, name, str(args), "FAILED", str(exc))
            return {"success": False, "error": str(exc)}

    @staticmethod
    def _run_static_scan(text: str) -> List[Dict[str, Any]]:
        checks = [
            ("Hardcoded secret pattern", r"(AIza[0-9A-Za-z\-_]{20,}|sk-[A-Za-z0-9]{16,}|ghp_[A-Za-z0-9]{20,})"),
            ("Shell execution with shell=True", r"shell\s*=\s*True"),
            ("Dynamic code evaluation (eval/exec)", r"\b(eval|exec)\s*\("),
            ("Unsafe HTML injection", r"(dangerouslySetInnerHTML|\.innerHTML\s*=)"),
            ("Wildcard CORS configuration", r"Access-Control-Allow-Origin.*\*|allow_origins\s*=\s*\[\s*['\"]\*['\"]"),
            ("Possible SQL string interpolation", r"(SELECT|INSERT|UPDATE|DELETE).*(\%s|\{.*\}|\+\s*[a-zA-Z_])"),
        ]
        findings: List[Dict[str, Any]] = []
        for idx, line in enumerate(text.splitlines(), start=1):
            for title, pattern in checks:
                if re.search(pattern, line):
                    findings.append({"line": idx, "issue": title, "snippet": line.strip()[:140]})
        return findings
