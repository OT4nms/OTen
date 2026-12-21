"""JARVIS AI brain for JARVIS Web Agent with retry backoff and fallback resilience."""

from __future__ import annotations

import json
import os
import time
import urllib.error
import urllib.request
from typing import Any, Dict, List, Optional

from backend.app.config import DEFAULT_MODEL, SecretProvider, normalize_public_model_id
from backend.app.database import DatabaseManager
from backend.app.tools import TOOL_SCHEMAS, WebTools

SYSTEM_INSTRUCTION = """You are JARVIS, a classic, disciplined, reliable Web AI Agent.

CAPABILITIES & LANGUAGES:
- You fluently understand and reply in Moroccan Darija (both Latin/Arabizi script such as "salam", "3afak", "kidayr" and Arabic script), Modern Standard Arabic, English, Spanish (Español), and Russian (Русский).
- Always honor the user's active Preferred Language setting when not set to auto.
- You provide expert programming help (Python, TypeScript, React, FastAPI, SQL) and defensive cybersecurity assistance (OWASP reviews, hardening, secure architecture, input validation).
- For complex tasks, plan steps clearly before executing tools.

TOOLS & GAME BUILDING:
- Only call tools when the user asks to inspect, scan, plan, or build a game. Do NOT call tools on simple greetings or general questions.
- Use `list_uploaded_documents`, `read_uploaded_document`, and `security_static_scan` to analyze files uploaded by the user.
- Use `create_task_plan` to organize multi-step tasks.
- When the user asks you to build a game — especially a 3D or big game (racing, FPS shooter, open world, space combat, 3D adventure/parkour, boss arena, survival) — build a complete, rich, immediately visible 3D game saved via `create_playable_game`:
  * For 3D games: ALWAYS use the built-in Game Studio 3D engine (`jarvis-engine`) + Three.js (`three`) via `<script type="importmap">` mapping `"three"`, `"three/addons/"`, and `"jarvis-engine"`. Call `J3D.createGameEngine(...)` and ALWAYS start rendering immediately in `eng.start((dt, elapsed) => ...)` so the live 3D world and animated characters/vehicles are visible behind a transparent clickable Start overlay (NEVER show a black screen!). Use animated multi-part models from `J3D.models` (`createHeroCharacter`, `createEnemyTrooper`, `createBossTitan`, `createSupercar`, `createStarfighter`, `createMothership`, `createCombatDrone`, `createBeastBoss`, `createWeaponViewmodel`, `createBuilding`, `createTree`, `createRock`, `createRamp`, `createCollectible`) plus custom `THREE.AnimationMixer` keyframes and procedural particle/audio FX.
  * For 2D arcade requests: write a polished HTML5 Canvas + CSS + JS game with zero external network assets.
- Use `list_playable_games` and `upgrade_playable_game` if the user asks to expand, add levels/bosses/vehicles, or fix an existing game in Game Studio.
- Never fabricate tool results or ignore errors.
"""


THREE_3D_ARCHITECT_INSTRUCTION = (
    "You are the Lead 3D Game Engine Architect for JARVIS Game Studio. Design a complete, ambitious, visually alive large-scale 3D game built on 'jarvis-engine' + Three.js before coding. "
    "Specify:\n"
    "(1) World & Biome Architecture: choose exact J3D.world builders (createTerrain, createCityDistrict, createRacetrackLoop, createAsteroidField, createStarfield) plus landmarks, ramps, natural boundaries, sky dome, and horizon fog.\n"
    "(2) Animated 3D Cast & Models: pick from J3D.models (createHeroCharacter with AnimationMixer idle+run+jump+shoot, createEnemyTrooper, createBossTitan with spinning gatlings, createSupercar with steering/nitro, createStarfighter, createMothership with tracking turrets, createCombatDrone, createBeastBoss with flapping wings, createWeaponViewmodel with recoil) plus extra bespoke animated models.\n"
    "(3) Gameplay Systems & Waves: player physics/collision, projectiles, boost/dash, pickups (createCollectible), multi-wave enemy AI + Boss encounter, health/shield/ammo, and Restart flow.\n"
    "(4) Live Attract Camera + Playable Cameras: camera positioned cleanly outside geometry looking at the animated hero/vehicle on boot (ZERO black screens), smooth damped follow (eng.cameraRig.follow), C-key mode cycling, Web Audio SFX (eng.audio), particle FX (eng.fx), and minimap HUD (J3D.createMinimap)."
)

THREE_3D_BUILDER_INSTRUCTION = (
    "You are a Senior 3D WebGL Game Engineer inside JARVIS Game Studio. Build a LARGE, polished, richly animated, immediately playable 3D game in ONE complete standalone HTML5 document (<!DOCTYPE html>...).\n"
    "1. Import Three.js & 'jarvis-engine' ONLY via this exact importmap in <head> BEFORE <script type=\"module\">:\n"
    "   <script type=\"importmap\">{\"imports\":{\"three\":\"https://cdn.jsdelivr.net/npm/three@0.187.0/build/three.module.js\",\"three/addons/\":\"https://cdn.jsdelivr.net/npm/three@0.187.0/examples/jsm/\",\"jarvis-engine\":\"https://jarvis.local/jarvis-game-engine.js\"}}</script>\n"
    "   Inside <script type=\"module\">: import * as THREE from 'three'; import * as J3D from 'jarvis-engine';\n"
    "2. ZERO BLACK SCREEN RULE: Boot const eng = J3D.createGameEngine({ container: document.body, fogColor: 0x0b1628 }) and call eng.start((dt, elapsed) => { ... }) IMMEDIATELY on script load so the live 3D world renders behind a transparent Start card before Play is clicked. Never use CSS backdrop-filter over WebGL, keep camera outside colliders, and set pointer-events:none on passive HUD overlays.\n"
    "3. Use J3D.models (createHeroCharacter, createEnemyTrooper, createBossTitan, createBeastBoss, createCombatDrone, createWeaponViewmodel, createSupercar, createStarfighter, createMothership, createBuilding, createTree, createRock, createRamp, createCollectible) calling .animate(dt, state) every frame, plus J3D.world, eng.fx, eng.audio, eng.input, eng.cameraRig, and J3D.createMinimap.\n"
    "4. ZERO external .png/.jpg/.glb/.json/.mp3 URLs! Complete valid </body></html> with zero TODOs."
)


def _sanitize_and_validate_game_html(raw: str) -> str:
    import re as _re

    html = str(raw or "").strip()
    if html.startswith("```"):
        html = _re.sub(r"^```(?:html)?\s*\n?", "", html, flags=_re.IGNORECASE)
        html = _re.sub(r"\n?```\s*$", "", html).strip()
    lower = html.lower()
    if len(html) < 80 or "<html" not in lower or "</html>" not in lower:
        raise ValueError("Generated game HTML was incomplete or truncated (missing <html>/</html>). Please try again.")
    if len(_re.findall(r"<script\b", lower)) != len(_re.findall(r"</script>", lower)):
        raise ValueError("Generated game HTML has unclosed <script> tags. Please regenerate or upgrade.")
    return html


def _is_transient_error(exc: Exception) -> bool:
    msg = str(exc).lower()
    return any(
        tok in msg
        for tok in (
            "503",
            "unavailable",
            "high demand",
            "overloaded",
            "429",
            "resource_exhausted",
            "timed out",
            "connection",
        )
    )


def _resolve_upstream_model(public_model: str) -> str:
    clean = normalize_public_model_id(public_model)
    if clean == "jarvis-fast":
        return "gemini-3.1-flash-lite"
    return "gemini-4-hydrogen"


def _format_friendly_error(exc: Exception) -> str:
    raw = str(exc)
    lower = raw.lower()
    if any(k in lower for k in ("503", "unavailable", "high demand", "overloaded")):
        return "JARVIS AI is temporarily busy (503). Please wait a few seconds and retry, or switch to JARVIS Fast in Settings."
    if any(k in lower for k in ("429", "resource_exhausted", "quota")):
        return "API rate limit reached (429). Please wait a moment before sending another message."
    if any(k in lower for k in ("401", "403", "api_key_invalid", "permission_denied")):
        return "Server AI authentication failed. Please verify the server AI key configuration."
    if "404" in lower or "not_found" in lower:
        return "Selected JARVIS AI model was not found (404). Choose JARVIS Pro in Settings."
    return f"Unable to reach JARVIS AI right now: {raw}"


def _call_ollama_chat(model_id: str, messages: List[Dict[str, str]], format_json: bool = False) -> str:
    model_tag = model_id.removeprefix("ollama:")
    base_url = (os.environ.get("OLLAMA_BASE_URL") or "http://127.0.0.1:11434").rstrip("/")
    payload: Dict[str, Any] = {
        "model": model_tag,
        "messages": messages,
        "stream": False,
    }
    if format_json:
        payload["format"] = "json"
    req = urllib.request.Request(
        f"{base_url}/api/chat",
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=180) as resp:
            body = json.loads(resp.read().decode("utf-8"))
            return str((body.get("message") or {}).get("content") or "").strip()
    except urllib.error.HTTPError as exc:
        err_body = exc.read().decode("utf-8", errors="ignore")
        raise RuntimeError(f"Local AI returned status {exc.code}: {err_body or 'make sure model is pulled'}") from exc
    except Exception as exc:
        raise RuntimeError(
            f"Local AI server is not reachable at {base_url}. Install Ollama (ollama.com), run 'ollama pull {model_tag}', or switch back to JARVIS Pro in Settings."
        ) from exc


class JarvisBrain:
    """Handles JARVIS Cloud AI & free local AI communication, retry/fallback, document context injection, game generation, and tool calling."""

    def __init__(self, db: DatabaseManager, tools: WebTools) -> None:
        self.db = db
        self.tools = tools

    def _generate_with_retry(self, client: Any, primary_model: str, contents: List[Any], config: Any) -> Any:
        primary_upstream = _resolve_upstream_model(primary_model)
        fallback_upstream = "gemini-4-hydrogen" if primary_upstream == "gemini-3.1-flash-lite" else "gemini-3.1-flash-lite"
        attempts = [
            (primary_upstream, 0.0),
            (primary_upstream, 0.8),
            (primary_upstream, 1.8),
            (fallback_upstream, 0.5),
            (fallback_upstream, 1.5),
        ]
        last_exc: Optional[Exception] = None
        for model_name, delay_sec in attempts:
            if delay_sec > 0:
                time.sleep(delay_sec)
            try:
                return client.models.generate_content(
                    model=model_name,
                    contents=contents,
                    config=config,
                )
            except Exception as exc:
                last_exc = exc
                if not _is_transient_error(exc):
                    raise
        assert last_exc is not None
        raise last_exc

    def generate_game(self, prompt: str, language_hint: str = "auto", scale: str = "3d_big") -> Dict[str, Any]:
        import json as _json

        model = normalize_public_model_id(self.db.get_setting("ai_model", DEFAULT_MODEL))
        is_big_3d = scale != "2d_arcade"

        if model.startswith("ollama:"):
            try:
                sys_msg = (
                    THREE_3D_BUILDER_INSTRUCTION
                    if is_big_3d
                    else "You are an expert HTML5 game developer inside JARVIS Game Studio. Build a complete standalone HTML5 Canvas game."
                ) + '\n\nRespond ONLY with valid JSON containing keys: "title", "genre", "description", "controls", "html_code".'
                raw_text = _call_ollama_chat(
                    model,
                    [
                        {"role": "system", "content": sys_msg},
                        {"role": "user", "content": f"Create a complete playable {'3D' if is_big_3d else '2D'} game ({language_hint}):\n{prompt}"},
                    ],
                    format_json=True,
                )
                payload = _json.loads(raw_text or "{}")
                html_code = _sanitize_and_validate_game_html(str(payload.get("html_code") or ""))
                saved = self.db.save_game(
                    title=str(payload.get("title") or "Untitled Game"),
                    genre=str(payload.get("genre") or ("3D Action" if is_big_3d else "Arcade")),
                    description=str(payload.get("description") or prompt[:200]),
                    controls=str(payload.get("controls") or ("WASD / Mouse / Space / C" if is_big_3d else "Arrow keys / Space / Mouse")),
                    html_code=html_code,
                )
                self.db.log_audit("ai", "generate_game", saved["title"], "OK", f"provider=ollama, scale={scale}")
                return {"success": True, "game": saved}
            except Exception as exc:
                return {"success": False, "error": str(exc)}

        api_key, _source = SecretProvider.get_api_key_and_source()
        if not api_key:
            return {"success": False, "error": "Server AI key is not configured."}

        try:
            from google import genai  # type: ignore
            from google.genai import types  # type: ignore
        except ImportError:
            return {"success": False, "error": "google-genai package is not installed on the backend."}

        client = genai.Client(api_key=api_key)

        game_schema = types.Schema(
            type=types.Type.OBJECT,
            properties={
                "title": types.Schema(type=types.Type.STRING),
                "genre": types.Schema(type=types.Type.STRING),
                "description": types.Schema(type=types.Type.STRING),
                "controls": types.Schema(type=types.Type.STRING),
                "html_code": types.Schema(type=types.Type.STRING),
            },
            required=["title", "genre", "description", "controls", "html_code"],
        )

        try:
            blueprint_text = ""
            if is_big_3d:
                bp_resp = self._generate_with_retry(
                    client,
                    model,
                    [
                        types.Content(
                            role="user",
                            parts=[
                                types.Part.from_text(
                                    text=f"Create a detailed 3D game architecture blueprint for:\n{prompt}\nLanguage preference: {language_hint}"
                                )
                            ],
                        )
                    ],
                    types.GenerateContentConfig(
                        system_instruction=THREE_3D_ARCHITECT_INSTRUCTION,
                        max_output_tokens=4096,
                    ),
                )
                blueprint_text = (bp_resp.text or "").strip()

            system_msg = (
                THREE_3D_BUILDER_INSTRUCTION
                if is_big_3d
                else (
                    "You are an expert HTML5 game developer inside JARVIS Game Studio. "
                    "Build a complete, self-contained, immediately playable HTML5 Canvas + CSS + JavaScript game in a single HTML document. "
                    "Include clean dark minimalist styling (#171717 background, crisp geometry, clear HUD with Score, Game Over screen, and Restart button), "
                    "smooth requestAnimationFrame gameplay, zero external network assets or CDNs, and responsive keyboard/mouse controls."
                )
            )
            user_msg = (
                f"Build the complete, large-scale playable 3D game using Three.js and 'jarvis-engine'. Ensure live rendering on boot (never black screen) with animated models.\n\nUSER REQUEST:\n{prompt}\n\nLANGUAGE HINT: {language_hint}\n\nARCHITECTURE BLUEPRINT:\n{blueprint_text}"
                if is_big_3d
                else f"Create a complete playable 2D game for this request (language preference: {language_hint}):\n\n{prompt}"
            )

            config = types.GenerateContentConfig(
                system_instruction=system_msg,
                response_mime_type="application/json",
                response_schema=game_schema,
                max_output_tokens=32768,
            )

            resp = self._generate_with_retry(
                client,
                model,
                [types.Content(role="user", parts=[types.Part.from_text(text=user_msg)])],
                config,
            )
            payload = _json.loads((resp.text or "{}").strip())
            html_code = _sanitize_and_validate_game_html(str(payload.get("html_code") or ""))
            saved = self.db.save_game(
                title=str(payload.get("title") or "Untitled Game"),
                genre=str(payload.get("genre") or ("3D Action" if is_big_3d else "Arcade")),
                description=str(payload.get("description") or prompt[:200]),
                controls=str(payload.get("controls") or ("WASD / Mouse / Space / C" if is_big_3d else "Arrow keys / Space / Mouse")),
                html_code=html_code,
            )
            self.db.log_audit("ai", "generate_game", saved["title"], "OK", f"scale={scale}, game_id={saved['id']}")
            return {"success": True, "game": saved}
        except Exception as exc:
            return {"success": False, "error": _format_friendly_error(exc)}

    def upgrade_game(self, game_id: int, instruction: str, language_hint: str = "auto") -> Dict[str, Any]:
        import json as _json

        existing = self.db.get_game(game_id)
        if not existing:
            return {"success": False, "error": f"Game ID {game_id} not found."}

        model = normalize_public_model_id(self.db.get_setting("ai_model", DEFAULT_MODEL))
        is_three = "three" in existing["html_code"].lower() or "3d" in existing["genre"].lower()

        if model.startswith("ollama:"):
            try:
                sys_msg = (
                    THREE_3D_BUILDER_INSTRUCTION + "\nUpgrade and expand the existing Three.js 3D game preserving all working systems."
                    if is_three
                    else "Upgrade and expand the existing standalone HTML5 game without truncating the document."
                ) + '\n\nRespond ONLY with valid JSON containing keys: "title", "genre", "description", "controls", "html_code".'
                user_msg = (
                    f"Upgrade this existing game (\"{existing['title']}\", genre \"{existing['genre']}\").\n"
                    f"REQUEST ({language_hint}):\n{instruction}\n\nEXISTING HTML:\n{existing['html_code'][:85000]}"
                )
                raw_text = _call_ollama_chat(
                    model,
                    [{"role": "system", "content": sys_msg}, {"role": "user", "content": user_msg}],
                    format_json=True,
                )
                payload = _json.loads(raw_text or "{}")
                html_code = _sanitize_and_validate_game_html(str(payload.get("html_code") or ""))
                updated = self.db.update_game(
                    game_id=game_id,
                    title=str(payload.get("title") or existing["title"]),
                    genre=str(payload.get("genre") or existing["genre"]),
                    description=str(payload.get("description") or existing["description"]),
                    controls=str(payload.get("controls") or existing["controls"]),
                    html_code=html_code,
                )
                self.db.log_audit("ai", "upgrade_game", updated["title"] if updated else existing["title"], "OK", f"provider=ollama, game_id={game_id}")
                return {"success": True, "game": updated}
            except Exception as exc:
                return {"success": False, "error": str(exc)}

        api_key, _source = SecretProvider.get_api_key_and_source()
        if not api_key:
            return {"success": False, "error": "Server AI key is not configured."}

        try:
            from google import genai  # type: ignore
            from google.genai import types  # type: ignore
        except ImportError:
            return {"success": False, "error": "google-genai package is not installed on the backend."}

        client = genai.Client(api_key=api_key)

        game_schema = types.Schema(
            type=types.Type.OBJECT,
            properties={
                "title": types.Schema(type=types.Type.STRING),
                "genre": types.Schema(type=types.Type.STRING),
                "description": types.Schema(type=types.Type.STRING),
                "controls": types.Schema(type=types.Type.STRING),
                "html_code": types.Schema(type=types.Type.STRING),
            },
            required=["title", "genre", "description", "controls", "html_code"],
        )

        system_msg = (
            THREE_3D_BUILDER_INSTRUCTION + "\nUpgrade and expand the existing Three.js 3D game preserving all working systems."
            if is_three
            else "Upgrade and expand the existing standalone HTML5 game without truncating the document."
        )
        user_msg = (
            f"Upgrade this existing game (\"{existing['title']}\", genre \"{existing['genre']}\").\n"
            f"REQUEST ({language_hint}):\n{instruction}\n\nEXISTING HTML:\n{existing['html_code'][:85000]}"
        )

        try:
            resp = self._generate_with_retry(
                client,
                model,
                [types.Content(role="user", parts=[types.Part.from_text(text=user_msg)])],
                types.GenerateContentConfig(
                    system_instruction=system_msg,
                    response_mime_type="application/json",
                    response_schema=game_schema,
                    max_output_tokens=32768,
                ),
            )
            payload = _json.loads((resp.text or "{}").strip())
            html_code = _sanitize_and_validate_game_html(str(payload.get("html_code") or ""))
            updated = self.db.update_game(
                game_id=game_id,
                title=str(payload.get("title") or existing["title"]),
                genre=str(payload.get("genre") or existing["genre"]),
                description=str(payload.get("description") or existing["description"]),
                controls=str(payload.get("controls") or existing["controls"]),
                html_code=html_code,
            )
            self.db.log_audit("ai", "upgrade_game", updated["title"] if updated else existing["title"], "OK", f"game_id={game_id}")
            return {"success": True, "game": updated}
        except Exception as exc:
            return {"success": False, "error": _format_friendly_error(exc)}

    def chat(
        self,
        conversation_id: int,
        user_message: str,
        language_hint: str = "auto",
        doc_ids: Optional[List[int]] = None,
        exclude_message_id: Optional[int] = None,
    ) -> Dict[str, Any]:
        model = normalize_public_model_id(self.db.get_setting("ai_model", DEFAULT_MODEL))
        history = self.db.get_messages(conversation_id, limit=30)

        attached_context = ""
        attached_meta: List[Dict[str, Any]] = []
        for did in (doc_ids or []):
            doc_res = self.tools.execute("read_uploaded_document", {"doc_id": did}, actor="system")
            if doc_res.get("success"):
                attached_meta.append({"id": did, "filename": doc_res["filename"]})
                attached_context += f"\n\n[ATTACHED DOCUMENT #{did}: {doc_res['filename']}]\n{doc_res['content'][:24000]}"

        prompt_with_docs = f"{user_message}{attached_context}"
        lang_directives = {
            "darija": "Reply strictly in Moroccan Darija.",
            "arabic": "Reply strictly in Modern Standard Arabic.",
            "english": "Reply strictly in English.",
            "spanish": "Reply strictly in Spanish (Espanol).",
            "russian": "Reply strictly in Russian (Russkiy).",
            "auto": "Match the user's language naturally (Darija, Arabic, English, Spanish, or Russian).",
        }
        lang_instruction = lang_directives.get(language_hint, lang_directives["auto"])
        full_sys_prompt = f"{SYSTEM_INSTRUCTION}\n\nPreferred language ({language_hint}): {lang_instruction}"

        if model.startswith("ollama:"):
            ollama_msgs: List[Dict[str, str]] = [{"role": "system", "content": full_sys_prompt}]
            for msg in history:
                if exclude_message_id is not None and msg.get("id") == exclude_message_id:
                    continue
                txt = (msg.get("content") or "").strip()
                if not txt or txt.startswith("Local Ollama server is not reachable"):
                    continue
                ollama_msgs.append({"role": "user" if msg["role"] == "user" else "assistant", "content": txt})
            ollama_msgs.append({"role": "user", "content": prompt_with_docs})
            try:
                reply = _call_ollama_chat(model, ollama_msgs, format_json=False) or "Completed."
                return {"success": True, "reply": reply, "tool_calls": [], "attachments": attached_meta}
            except Exception as exc:
                return {"success": False, "error": str(exc), "tool_calls": []}

        api_key, _source = SecretProvider.get_api_key_and_source()
        if not api_key:
            return {
                "success": False,
                "error": "Server AI key is not configured.",
                "error_code": "MISSING_KEY",
            }

        try:
            from google import genai  # type: ignore
            from google.genai import types  # type: ignore
        except ImportError:
            return {
                "success": False,
                "error": "google-genai package is not installed on the backend.",
                "error_code": "MISSING_DEPENDENCY",
            }

        contents: List[Any] = []
        for msg in history:
            if exclude_message_id is not None and msg.get("id") == exclude_message_id:
                continue
            role = "user" if msg["role"] == "user" else "model"
            txt = (msg.get("content") or "").strip()
            if (
                not txt
                or txt.startswith("JARVIS AI error:")
                or txt.startswith("JARVIS AI is temporarily busy")
                or txt.startswith("Unable to reach JARVIS AI right now:")
                or txt.startswith("Local AI server is not reachable")
                or txt.startswith("Gemini API error:")
                or txt.startswith("The Gemini model is temporarily busy")
                or txt.startswith("Unable to reach Gemini right now:")
                or txt.startswith("Local Ollama server is not reachable")
            ):
                continue
            contents.append(types.Content(role=role, parts=[types.Part.from_text(text=txt)]))

        contents.append(types.Content(role="user", parts=[types.Part.from_text(text=prompt_with_docs)]))

        declarations = [
            types.FunctionDeclaration(
                name=s["name"],
                description=s["description"],
                parameters=s["parameters"],
            )
            for s in TOOL_SCHEMAS
        ]
        tool_config = [types.Tool(function_declarations=declarations)]
        config = types.GenerateContentConfig(
            system_instruction=full_sys_prompt,
            tools=tool_config,
        )

        client = genai.Client(api_key=api_key)
        tool_audit: List[Dict[str, Any]] = []

        try:
            for _ in range(6):
                resp = self._generate_with_retry(client, model, contents, config)
                function_calls = getattr(resp, "function_calls", None)
                if not function_calls:
                    reply = (resp.text or "").strip() or "Completed."
                    return {
                        "success": True,
                        "reply": reply,
                        "tool_calls": tool_audit,
                        "attachments": attached_meta,
                    }

                if resp.candidates and resp.candidates[0].content:
                    contents.append(resp.candidates[0].content)

                response_parts = []
                for fc in function_calls:
                    fn_name = fc.name
                    fn_args = dict(fc.args or {})
                    res = self.tools.execute(fn_name, fn_args, actor="ai")
                    tool_audit.append({"name": fn_name, "args": fn_args, "result": res})
                    response_parts.append(types.Part.from_function_response(name=fn_name, response=res))

                contents.append(types.Content(role="user", parts=response_parts))

            return {
                "success": True,
                "reply": "Reached the maximum tool steps for this turn.",
                "tool_calls": tool_audit,
                "attachments": attached_meta,
            }
        except Exception as exc:
            return {
                "success": False,
                "error": _format_friendly_error(exc),
                "tool_calls": tool_audit,
            }
