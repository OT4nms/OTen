"""FastAPI entry point for OTen Web AI Agent."""

from __future__ import annotations

import hmac
import os
import uuid
from pathlib import Path
from typing import Any, Dict, List, Optional

from fastapi import FastAPI, File, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from backend.app.ai_brain import OTenBrain
from backend.app.config import (
    BackendPaths,
    SUPPORTED_MODELS,
    SecretProvider,
    normalize_public_model_id,
)
from backend.app.database import DatabaseManager
from backend.app.security import SecurityError, confine_path, validate_upload
from backend.app.tools import WebTools
from backend.app.workflows import WorkflowRunner

paths = BackendPaths.resolve()
db = DatabaseManager(paths.db_path)
tools = WebTools(db, paths)
brain = OTenBrain(db, tools)
workflow_runner = WorkflowRunner(db, brain, tools)

_hide_docs = os.environ.get("NODE_ENV") == "production" or os.environ.get("OTEN_HIDE_API_DOCS") == "true"
app = FastAPI(
    title="OTen Web AI Agent",
    version="2.0.0",
    docs_url=None if _hide_docs else "/docs",
    redoc_url=None if _hide_docs else "/redoc",
    openapi_url=None if _hide_docs else "/openapi.json",
)

allowed_origins = [
    o.strip()
    for o in os.environ.get("OTEN_ALLOWED_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000").split(",")
    if o.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=False,
    allow_methods=["GET", "POST", "PUT", "DELETE"],
    allow_headers=["Content-Type", "Authorization"],
)


@app.middleware("http")
async def security_guard_middleware(request: Request, call_next):
    expected_token = os.environ.get("OTEN_BACKEND_API_TOKEN", "").strip()
    if (
        expected_token
        and request.url.path.startswith("/api/")
        and request.url.path != "/api/health"
        and request.method != "OPTIONS"
    ):
        auth_header = request.headers.get("authorization", "")
        provided = auth_header[7:].strip() if auth_header.lower().startswith("bearer ") else ""
        if not provided or not hmac.compare_digest(provided, expected_token):
            return JSONResponse(status_code=401, content={"detail": "Unauthorized"})

    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, private"
    return response


class ConversationCreate(BaseModel):
    title: str = Field(default="New Chat", max_length=80)


class ChatRequest(BaseModel):
    conversation_id: int
    message: str = Field(min_length=1, max_length=12000)
    language: str = Field(default="auto")
    doc_ids: List[int] = Field(default_factory=list)


class WorkflowCreate(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    description: str = Field(default="", max_length=400)
    steps: List[Dict[str, Any]] = Field(min_length=1)


class WorkflowRunRequest(BaseModel):
    conversation_id: Optional[int] = None
    doc_id: Optional[int] = None


class SettingsUpdate(BaseModel):
    ai_model: Optional[str] = None
    gemini_model: Optional[str] = None
    default_language: Optional[str] = None
    theme: Optional[str] = None
    tts_enabled: Optional[bool] = None


class GameGenerateRequest(BaseModel):
    prompt: str = Field(min_length=2, max_length=4000)
    language: str = Field(default="auto")
    scale: str = Field(default="3d_big")


class GameUpgradeRequest(BaseModel):
    instruction: str = Field(min_length=2, max_length=4000)
    language: str = Field(default="auto")


class WorkspaceRestoreRequest(BaseModel):
    conversations: List[Dict[str, Any]] = Field(default_factory=list)
    messages: List[Dict[str, Any]] = Field(default_factory=list)
    workflows: List[Dict[str, Any]] = Field(default_factory=list)
    games: List[Dict[str, Any]] = Field(default_factory=list)
    settings: Dict[str, Any] = Field(default_factory=dict)
    mode: str = Field(default="auto")


@app.get("/api/health")
def health() -> Dict[str, Any]:
    key, source = SecretProvider.get_api_key_and_source()
    active_model = normalize_public_model_id(db.get_setting("ai_model"))
    is_ollama = active_model.startswith("ollama:")
    return {
        "status": "ok",
        "ai_online": is_ollama or bool(key),
        "key_source": "OTen Local (No API Key)" if is_ollama else source,
        "model": active_model,
    }


@app.get("/api/conversations")
def list_conversations() -> Dict[str, Any]:
    return {"conversations": db.list_conversations()}


@app.post("/api/conversations")
def create_conversation(payload: ConversationCreate) -> Dict[str, Any]:
    conv = db.create_conversation(payload.title)
    return {"conversation": conv}


@app.delete("/api/conversations/{conversation_id}")
def delete_conversation(conversation_id: int) -> Dict[str, Any]:
    db.delete_conversation(conversation_id)
    return {"deleted": True}


@app.get("/api/conversations/{conversation_id}/messages")
def get_messages(conversation_id: int) -> Dict[str, Any]:
    return {"messages": db.get_messages(conversation_id)}


@app.delete("/api/conversations/{conversation_id}/messages")
def clear_messages(conversation_id: int) -> Dict[str, Any]:
    db.clear_messages(conversation_id)
    return {"cleared": True}


@app.post("/api/chat")
def chat(payload: ChatRequest) -> Dict[str, Any]:
    user_msg = db.add_message(
        conversation_id=payload.conversation_id,
        role="user",
        content=payload.message,
        language=payload.language,
    )
    res = brain.chat(
        conversation_id=payload.conversation_id,
        user_message=payload.message,
        language_hint=payload.language,
        doc_ids=payload.doc_ids,
        exclude_message_id=user_msg["id"],
    )
    if not res.get("success"):
        err_text = res.get("error", "AI request failed.")
        assistant_msg = db.add_message(
            conversation_id=payload.conversation_id,
            role="assistant",
            content=err_text,
            language=payload.language,
            tool_calls=res.get("tool_calls", []),
        )
        return {
            "success": False,
            "error": err_text,
            "user_message": user_msg,
            "assistant_message": assistant_msg,
        }

    assistant_msg = db.add_message(
        conversation_id=payload.conversation_id,
        role="assistant",
        content=res["reply"],
        language=payload.language,
        tool_calls=res.get("tool_calls", []),
        attachments=res.get("attachments", []),
    )
    return {
        "success": True,
        "user_message": user_msg,
        "assistant_message": assistant_msg,
    }


@app.get("/api/files")
def list_files() -> Dict[str, Any]:
    return {"files": db.list_documents()}


class DocumentUploadJson(BaseModel):
    filename: str = Field(min_length=1, max_length=120)
    mime_type: str = Field(default="text/plain")
    content: str = Field(min_length=1)


@app.post("/api/files/upload")
def upload_file_json(payload: DocumentUploadJson) -> Dict[str, Any]:
    raw = payload.content.encode("utf-8", errors="replace")
    try:
        safe_name = validate_upload(payload.filename, len(raw))
    except SecurityError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    stored_filename = f"{uuid.uuid4().hex[:10]}_{safe_name}"
    dest = confine_path(paths.uploads_dir, stored_filename)
    dest.write_bytes(raw)
    doc = db.save_document(
        filename=safe_name,
        stored_path=str(dest),
        mime_type=payload.mime_type or "text/plain",
        size_bytes=len(raw),
        content_preview=payload.content[:1500],
    )
    db.log_audit("user", "upload_file", safe_name, "OK", f"{len(raw)} bytes")
    return {"file": doc}


@app.post("/api/files/upload-multipart")
async def upload_file_multipart(file: UploadFile = File(...)) -> Dict[str, Any]:
    raw = await file.read()
    try:
        safe_name = validate_upload(file.filename or "document.txt", len(raw))
    except SecurityError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    stored_filename = f"{uuid.uuid4().hex[:10]}_{safe_name}"
    dest = confine_path(paths.uploads_dir, stored_filename)
    dest.write_bytes(raw)
    text_preview = raw.decode("utf-8", errors="replace")[:1500]
    doc = db.save_document(
        filename=safe_name,
        stored_path=str(dest),
        mime_type=file.content_type or "text/plain",
        size_bytes=len(raw),
        content_preview=text_preview,
    )
    db.log_audit("user", "upload_file", safe_name, "OK", f"{len(raw)} bytes")
    return {"file": doc}


@app.get("/api/files/{doc_id}")
def get_file_content(doc_id: int) -> Dict[str, Any]:
    res = tools.execute("read_uploaded_document", {"doc_id": doc_id}, actor="user")
    if not res.get("success"):
        raise HTTPException(status_code=404, detail=res.get("error", "File not found"))
    return res


@app.post("/api/files/{doc_id}/scan")
def scan_file(doc_id: int) -> Dict[str, Any]:
    res = tools.execute("security_static_scan", {"doc_id": doc_id}, actor="user")
    if not res.get("success"):
        raise HTTPException(status_code=404, detail=res.get("error", "File not found"))
    return res


@app.delete("/api/files/{doc_id}")
def delete_file(doc_id: int) -> Dict[str, Any]:
    stored = db.delete_document(doc_id)
    if not stored:
        raise HTTPException(status_code=404, detail="Document not found")
    try:
        safe_path = confine_path(paths.uploads_dir, Path(stored).name)
        if safe_path.exists():
            safe_path.unlink()
    except SecurityError:
        pass
    db.log_audit("user", "delete_file", str(doc_id), "OK")
    return {"deleted": True}


@app.get("/api/workflows")
def list_workflows() -> Dict[str, Any]:
    return {"workflows": db.list_workflows()}


@app.post("/api/workflows")
def create_workflow(payload: WorkflowCreate) -> Dict[str, Any]:
    wf = db.save_workflow(payload.name, payload.description, payload.steps)
    return {"workflow": wf}


@app.delete("/api/workflows/{workflow_id}")
def delete_workflow(workflow_id: int) -> Dict[str, Any]:
    db.delete_workflow(workflow_id)
    return {"deleted": True}


@app.post("/api/workflows/{workflow_id}/run")
def run_workflow(workflow_id: int, payload: WorkflowRunRequest) -> Dict[str, Any]:
    try:
        report = workflow_runner.run(workflow_id, payload.conversation_id, payload.doc_id)
        return report
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.get("/api/games")
def list_games() -> Dict[str, Any]:
    return {"games": db.list_games()}


@app.get("/api/games/{game_id}")
def get_game(game_id: int) -> Dict[str, Any]:
    game = db.get_game(game_id)
    if not game:
        raise HTTPException(status_code=404, detail="Game not found")
    return {"game": game}


@app.post("/api/games/generate")
def generate_game(payload: GameGenerateRequest) -> Dict[str, Any]:
    res = brain.generate_game(payload.prompt, payload.language, payload.scale)
    if not res.get("success"):
        raise HTTPException(status_code=400, detail=res.get("error", "Failed to generate game"))
    return {"game": res["game"]}


@app.post("/api/games/{game_id}/upgrade")
def upgrade_game(game_id: int, payload: GameUpgradeRequest) -> Dict[str, Any]:
    res = brain.upgrade_game(game_id, payload.instruction, payload.language)
    if not res.get("success"):
        raise HTTPException(status_code=400, detail=res.get("error", "Failed to upgrade game"))
    return {"game": res["game"]}


@app.delete("/api/games/{game_id}")
def delete_game(game_id: int) -> Dict[str, Any]:
    db.delete_game(game_id)
    db.log_audit("user", "delete_game", str(game_id), "OK")
    return {"deleted": True}


@app.get("/api/workspace/export")
def export_workspace() -> Dict[str, Any]:
    return db.export_workspace()


@app.post("/api/workspace/restore")
def restore_workspace(payload: WorkspaceRestoreRequest) -> Dict[str, Any]:
    res = db.restore_workspace(payload.model_dump(), mode=payload.mode)
    if res.get("restored"):
        db.log_audit(
            "user",
            "restore_workspace",
            "workspace",
            "OK",
            f"convs={res['conversations_count']}, msgs={res['messages_count']}, games={res['games_count']}",
        )
    return res


@app.get("/api/settings")
def get_settings() -> Dict[str, Any]:
    key, source = SecretProvider.get_api_key_and_source()
    all_settings = db.get_all_settings()
    active_model = normalize_public_model_id(all_settings.get("ai_model"))
    is_ollama = active_model.startswith("ollama:")
    return {
        "settings": {
            "ai_model": active_model,
            "default_language": all_settings.get("default_language"),
            "theme": all_settings.get("theme", "charcoal"),
            "tts_enabled": all_settings.get("tts_enabled") == "true",
        },
        "models": SUPPORTED_MODELS,
        "key_configured": is_ollama or bool(key),
        "key_source": "OTen Local (No API Key)" if is_ollama else source,
    }


@app.put("/api/settings")
def update_settings(payload: SettingsUpdate) -> Dict[str, Any]:
    next_model = payload.ai_model or payload.gemini_model
    if next_model:
        db.set_setting("ai_model", normalize_public_model_id(next_model))
    if payload.default_language:
        db.set_setting("default_language", payload.default_language.strip())
    if payload.theme:
        db.set_setting("theme", payload.theme.strip())
    if payload.tts_enabled is not None:
        db.set_setting("tts_enabled", "true" if payload.tts_enabled else "false")
    db.log_audit("user", "update_settings", "settings", "OK")
    return get_settings()


@app.get("/api/audit-logs")
def get_audit_logs() -> Dict[str, Any]:
    return {"logs": db.list_audit_logs()}


@app.delete("/api/audit-logs")
def clear_audit_logs() -> Dict[str, Any]:
    db.clear_audit_logs()
    return {"cleared": True}


# Serve built React frontend when running standalone FastAPI in production
DIST_DIR = Path(__file__).resolve().parent.parent.parent / "dist"
if DIST_DIR.exists():
    assets_dir = DIST_DIR / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

    @app.get("/{full_path:path}")
    def serve_spa(full_path: str):
        if full_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="API endpoint not found")
        index_file = DIST_DIR / "index.html"
        if index_file.exists():
            return FileResponse(str(index_file))
        raise HTTPException(status_code=404, detail="Frontend build not found")
