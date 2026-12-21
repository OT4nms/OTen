# OTen — Multilingual AI Workspace & Desktop App

OTen is a full-stack, cross-platform AI workspace built with **React + TypeScript + Tailwind CSS**, an **Express/Node + SQLite** backend, **Firebase Cloud Sync**, and a native **Electron Desktop** application (Windows `.exe`/`.msi`, macOS `.dmg`, Linux `.AppImage`/`.deb`) alongside the installable **Web / PWA** app.

## Architecture

```
src/                        React + TypeScript + Tailwind CSS frontend
  api/client.ts             Typed REST + SSE client
  hooks/useDesktop.ts       Electron Desktop bridge & updater state
  components/
    AuthScreen.tsx          Account registration, email verification & OAuth
    ChatPanel.tsx           Multilingual chat (Darija, Arabic, English, French, Spanish, Russian), voice, history
    FilesPanel.tsx          Document upload, viewer, static security scan & AI analysis
    GameStudioPanel.tsx     3D & 2D playable game builder and studio
    WorkflowsPanel.tsx      Multi-step automation workflow builder & runner
    SettingsPanel.tsx       Themes, preferences, Desktop settings, privacy & Admin Console
electron/                   Sandboxed Electron Desktop shell (main, preload, IPC, tray, updater, PKCE OAuth)
server.ts                   Node/Express + node:sqlite backend API & production SPA server
DESKTOP.md                  Desktop architecture, GitHub Actions CI & installer instructions
```

## Features

1. **Multilingual AI Chat**: Understands and responds in **Moroccan Darija**, **Arabic**, **English**, **French**, **Spanish**, and **Russian**.
2. **Cross-Platform Desktop App**: Native Windows, macOS, and Linux installers with frameless titlebar, system tray, notifications, global shortcut (`Ctrl/Cmd+Shift+O`), and GitHub Releases auto-updates (see `DESKTOP.md`).
3. **Installable Web App (PWA)**: Preserves full browser + installable PWA support with automatic Workbox updates.
4. **File Upload & Document Analysis**: Upload photos, PDFs, and source/config files for inspection and AI analysis.
5. **Automation Workflows & Game Studio**: Create reusable multi-step workflows and interactive 3D/2D games.
6. **Multi-User Isolation, Privacy & Admin Console**: Per-user SQLite isolation, optional Firebase Cloud Sync, encrypted desktop token storage, and owner-locked Admin Console.

## Running Locally

### Web + Backend Server
```bash
bun install
bun run dev
```
Open `http://localhost:3000`.

### Electron Desktop App
See [`DESKTOP.md`](./DESKTOP.md) for local desktop commands and GitHub Actions build instructions.
