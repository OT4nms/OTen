"""Automated unit and security tests for JARVIS Web FastAPI backend modules."""

from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

from backend.app.config import BackendPaths, DEFAULT_MODEL, SUPPORTED_MODELS, normalize_public_model_id
from backend.app.database import DatabaseManager
from backend.app.security import SecurityError, confine_path, validate_upload
from backend.app.tools import WebTools


class WebBackendTests(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.paths = BackendPaths.resolve(Path(self.tmp.name))
        self.db = DatabaseManager(self.paths.db_path)
        self.tools = WebTools(self.db, self.paths)

    def tearDown(self) -> None:
        self.tmp.cleanup()

    def test_upload_validation_and_path_confinement(self) -> None:
        safe_name = validate_upload("../../etc/passwd.txt", 128)
        self.assertEqual(safe_name, "passwd.txt")

        with self.assertRaises(SecurityError):
            validate_upload("malware.exe", 512)

        with self.assertRaises(SecurityError):
            confine_path(self.paths.uploads_dir, "../../outside.txt")

        inside = confine_path(self.paths.uploads_dir, "sample.py")
        self.assertTrue(str(inside).startswith(str(self.paths.uploads_dir)))

    def test_document_read_and_static_security_scan(self) -> None:
        sample = self.paths.uploads_dir / "app.py"
        sample.write_text(
            "import subprocess\nsubprocess.run(cmd, shell=True)\neval(user_input)\n",
            encoding="utf-8",
        )
        doc = self.db.save_document("app.py", str(sample), "text/x-python", sample.stat().st_size, "import subprocess")

        read_res = self.tools.execute("read_uploaded_document", {"doc_id": doc["id"]}, actor="test")
        self.assertTrue(read_res["success"])
        self.assertIn("shell=True", read_res["content"])

        scan_res = self.tools.execute("security_static_scan", {"doc_id": doc["id"]}, actor="test")
        self.assertTrue(scan_res["success"])
        self.assertEqual(len(scan_res["findings"]), 2)

    def test_jarvis_branding_models_and_removed_local_agent_tool(self) -> None:
        self.assertEqual(DEFAULT_MODEL, "jarvis-pro")
        for m in SUPPORTED_MODELS:
            self.assertNotIn("gemini", m["id"].lower())
            self.assertNotIn("gemini", m["label"].lower())
            self.assertNotIn("hydrogen", m["id"].lower())
            self.assertNotIn("hydrogen", m["label"].lower())
        self.assertEqual(normalize_public_model_id("jarvis-pro"), "jarvis-pro")
        self.assertEqual(normalize_public_model_id("jarvis-fast"), "jarvis-fast")

        res = self.tools.execute(
            "queue_local_pc_action",
            {"action_type": "open_app", "target": "notepad", "reason": "Test"},
            actor="ai",
        )
        self.assertFalse(res["success"])

    def test_conversations_and_workflows_sqlite(self) -> None:
        conv = self.db.create_conversation("Darija Help")
        self.db.add_message(conv["id"], "user", "Salam, kifach n9ad Python script?", language="darija")
        msgs = self.db.get_messages(conv["id"])
        self.assertEqual(len(msgs), 1)
        self.assertEqual(msgs[0]["language"], "darija")

        wfs = self.db.list_workflows()
        self.assertGreaterEqual(len(wfs), 2)
        self.assertFalse(any(w["name"] == "Local Windows Workstation Check" for w in wfs))

    def test_playable_game_builder(self) -> None:
        html_doc = "<!DOCTYPE html><html><head><title>Snake</title></head><body><canvas id='c'></canvas><script>console.log('ready');</script></body></html>"
        created = self.tools.execute(
            "create_playable_game",
            {
                "title": "Darija Snake",
                "genre": "Arcade",
                "description": "Classic snake game",
                "controls": "Arrow keys",
                "html_code": html_doc,
            },
            actor="ai",
        )
        self.assertTrue(created["success"])
        games = self.db.list_games()
        self.assertEqual(len(games), 1)
        loaded = self.db.get_game(created["game_id"])
        self.assertIsNotNone(loaded)
        assert loaded is not None
        self.assertIn("<canvas", loaded["html_code"])

        self.db.delete_game(created["game_id"])
        self.assertEqual(len(self.db.list_games()), 0)

    def test_workspace_export_and_auto_restore(self) -> None:
        conv = self.db.create_conversation("Saved Session")
        self.db.add_message(conv["id"], "user", "Salam, bghit Snake", language="darija")
        self.db.save_game("Snake", "Arcade", "Classic", "Arrows", "<html><body><canvas></canvas></body></html>")
        self.db.set_setting("theme", "midnight")
        self.db.set_setting("default_language", "spanish")
        exported = self.db.export_workspace()
        self.assertGreaterEqual(len(exported["messages"]), 1)
        self.assertEqual(len(exported["games"]), 1)
        self.assertEqual(exported["settings"]["theme"], "midnight")
        self.assertEqual(exported["settings"]["default_language"], "spanish")
        self.assertEqual(exported["settings"]["ai_model"], "jarvis-pro")

        with tempfile.TemporaryDirectory() as fresh_dir:
            fresh_db = DatabaseManager(Path(fresh_dir) / "fresh.db")
            self.assertEqual(fresh_db.get_setting("theme", "charcoal"), "charcoal")
            res1 = fresh_db.restore_workspace(exported, mode="auto")
            self.assertTrue(res1["restored"])
            self.assertEqual(res1["games_count"], 1)
            self.assertEqual(res1["messages_count"], 1)
            self.assertEqual(fresh_db.get_setting("theme", "charcoal"), "midnight")
            self.assertEqual(fresh_db.get_setting("default_language", "auto"), "spanish")

            # Second auto restore should be a no-op since DB already has data
            res2 = fresh_db.restore_workspace(exported, mode="auto")
            self.assertFalse(res2["restored"])

    def test_list_and_upgrade_playable_game(self) -> None:
        v1 = "<!DOCTYPE html><html><head><title>3D Racer</title></head><body><script type='module'>console.log('v1');</script></body></html>"
        created = self.tools.execute(
            "create_playable_game",
            {
                "title": "Neon 3D Drift",
                "genre": "3D Racing",
                "description": "Night city 3D drift racer",
                "controls": "WASD + Space",
                "html_code": v1,
            },
            actor="ai",
        )
        self.assertTrue(created["success"])

        listed = self.tools.execute("list_playable_games", {}, actor="ai")
        self.assertTrue(listed["success"])
        self.assertEqual(len(listed["games"]), 1)

        v2 = "<!DOCTYPE html><html><head><title>3D Racer v2</title></head><body><script type='module'>console.log('v2 boss + nitro');</script></body></html>"
        upgraded = self.tools.execute(
            "upgrade_playable_game",
            {
                "game_id": created["game_id"],
                "title": "Neon 3D Drift Turbo",
                "html_code": v2,
            },
            actor="ai",
        )
        self.assertTrue(upgraded["success"])
        loaded = self.db.get_game(created["game_id"])
        assert loaded is not None
        self.assertEqual(loaded["title"], "Neon 3D Drift Turbo")
        self.assertIn("v2 boss + nitro", loaded["html_code"])


if __name__ == "__main__":
    unittest.main()
