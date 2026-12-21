"""Automation workflow engine for JARVIS Web Backend."""

from __future__ import annotations

import time
from typing import Any, Dict, List, Optional

from backend.app.ai_brain import JarvisBrain
from backend.app.database import DatabaseManager
from backend.app.tools import WebTools


class WorkflowRunner:
    """Executes multi-step workflows combining AI prompts, document scans, and delays."""

    def __init__(self, db: DatabaseManager, brain: JarvisBrain, tools: WebTools) -> None:
        self.db = db
        self.brain = brain
        self.tools = tools

    def run(
        self,
        workflow_id: int,
        conversation_id: Optional[int] = None,
        doc_id: Optional[int] = None,
    ) -> Dict[str, Any]:
        wf = self.db.get_workflow(workflow_id)
        if not wf:
            raise ValueError(f"Workflow {workflow_id} not found.")

        steps: List[Dict[str, Any]] = wf.get("steps", [])
        logs: List[Dict[str, Any]] = []
        cid = conversation_id or self.db.list_conversations()[0]["id"]

        for idx, step in enumerate(steps, start=1):
            st_type = str(step.get("type", "")).strip()
            params = step.get("params", {}) or {}

            if st_type == "ai_prompt":
                prompt = str(params.get("prompt", "")).strip()
                if not prompt:
                    logs.append({"step": idx, "type": st_type, "success": False, "output": "Empty prompt."})
                    break
                res = self.brain.chat(cid, prompt, doc_ids=[doc_id] if doc_id else None)
                ok = bool(res.get("success"))
                logs.append(
                    {
                        "step": idx,
                        "type": st_type,
                        "success": ok,
                        "output": res.get("reply") if ok else res.get("error", "AI failed"),
                    }
                )
                if not ok:
                    break

            elif st_type == "security_scan":
                target_doc = int(params.get("doc_id") or doc_id or 0)
                if not target_doc:
                    logs.append({"step": idx, "type": st_type, "success": False, "output": "No document selected."})
                    break
                res = self.tools.execute("security_static_scan", {"doc_id": target_doc}, actor="workflow")
                logs.append({"step": idx, "type": st_type, "success": bool(res.get("success")), "output": res})
                if not res.get("success"):
                    break

            elif st_type == "delay":
                secs = max(0.0, min(float(params.get("seconds", 1.0)), 10.0))
                time.sleep(secs)
                logs.append({"step": idx, "type": st_type, "success": True, "output": f"Waited {secs:.1f}s"})

            else:
                logs.append({"step": idx, "type": st_type, "success": False, "output": f"Unknown step type '{st_type}'"})
                break

        self.db.mark_workflow_run(workflow_id)
        self.db.log_audit("workflow", "run_workflow", wf["name"], "OK", f"{len(logs)} step(s)")
        return {"workflow": wf, "results": logs}
