# JARVIS — Web AI Agent

JARVIS is a full-stack, classic minimalist web-based AI agent built with **React + TypeScript + Tailwind CSS**, an **Express/Node + SQLite** server (plus an optional **Python FastAPI** backend), and **JARVIS AI** cloud + local models.

## Architecture

```
src/                        React + TypeScript + Tailwind CSS web frontend
  api/client.ts             Typed REST client
  components/
    AuthScreen.tsx          Account registration & sign-in
    ChatPanel.tsx           Multilingual chat (Darija, Arabic, English, Spanish, Russian), voice input/TTS, history
    FilesPanel.tsx          Document upload, viewer, static security scan, AI analysis
    GameStudioPanel.tsx     3D & 2D playable game builder and studio
    WorkflowsPanel.tsx      Multi-step automation workflow builder & runner
    SettingsPanel.tsx       Model/language/voice preferences, server status, accounts, audit logs
backend/                    Optional Python FastAPI + SQLite backend
  app/
    main.py                 FastAPI REST endpoints & production SPA static hosting
    ai_brain.py             JARVIS AI brain with tool calling & task planning
    database.py             Parameterized SQLite persistence
    security.py             Upload validation & path confinement
    tools.py                Document tools, static cybersecurity scanner, task planner, Game Studio
    workflows.py            Workflow runner
    config.py               Server environment & OS keyring secret provider
  requirements.txt
server.ts                   Node/Express + node:sqlite runtime server
tests/test_web_backend.py   Automated Python backend unit & security tests
```

## Features

1. **Multilingual AI Chat**: Understands and responds in **Moroccan Darija** (Latin/Arabizi and Arabic script), **Modern Standard Arabic**, **English**, **Spanish**, and **Russian**.
2. **Voice Input & Spoken Replies**: Push-to-talk Web Speech API input with instant text fallback and SpeechSynthesis spoken responses.
3. **Programming & Cybersecurity Assistance**: Built-in static code/config security scanner plus AI-powered OWASP reviews, debugging, and task planning.
4. **AI Tool Calling & Planning**: Structured tool calls for inspecting uploaded documents, creating task plans, scanning code, and building games.
5. **File Upload & Document Analysis**: Upload `.txt`, `.md`, `.py`, `.ts`, `.js`, `.json`, `.csv`, `.sql`, `.yaml`, and log files for inspection and AI analysis.
6. **Automation Workflows**: Create and execute reusable multi-step workflows.
7. **Installable Web App (PWA)**: Install JARVIS directly on Windows/macOS desktop or Android/iOS mobile.
8. **Multi-User Accounts & Audit Logs**: Per-user isolated history, settings, games, and audit logs persisted in SQLite (`jarvis_web.db`).

## Installation & Running

### Option A: Node / Express + Vite Server

```bash
npm install
npm run dev
```
Open `http://localhost:3000`.

### Option B: Python FastAPI Backend + React Frontend

1. **Configure Environment**:
   Copy `.env.example` to `.env` and set your server `GEMINI_API_KEY`:
   ```env
   GEMINI_API_KEY=your_api_key_here
   JARVIS_ALLOWED_ORIGINS=http://localhost:3000,http://127.0.0.1:3000
   ```
   *(Never place `GEMINI_API_KEY` in client-side code or `VITE_` variables.)*

2. **Build the React Frontend**:
   ```bash
   npm install
   npm run build
   ```

3. **Install & Run the Python FastAPI Server**:
   ```bash
   python -m venv .venv
   # Windows: .venv\Scripts\activate
   # Linux/macOS: source .venv/bin/activate
   pip install -r backend/requirements.txt
   uvicorn backend.app.main:app --host 0.0.0.0 --port 8000
   ```
   Open `http://localhost:8000` in your browser. FastAPI serves both `/api/*` endpoints and the compiled `dist/` React application.

## Running Backend Tests

```bash
python -m unittest discover -s tests -v
```
