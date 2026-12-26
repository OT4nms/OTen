# OTen — Multilingual AI Workspace & OTEX Code

OTen is a full-stack, cross-platform AI workspace built with **React + TypeScript + Tailwind CSS**, an **Express / Node.js + SQLite** backend, optional **Firebase Cloud Sync**, and a native **Electron Desktop** application (Windows `.exe` / `.msi`, macOS `.dmg`, Linux `.AppImage` / `.deb`) alongside an installable **Web / PWA** app.

## Architecture

```text
src/                              React + TypeScript + Tailwind CSS frontend
  api/client.ts                   Typed REST client with AbortController & error handling
  hooks/useDesktop.ts             Electron Desktop bridge & auto-updater state
  utils/
    otexFolderImport.ts           Safe directory picker & client-side project folder import
    slashShortcuts.ts             Chat & OTEX Code slash commands (/clear, etc.)
  components/
    PublicWebsite.tsx             Public landing site, pricing & account portal
    AuthScreen.tsx                Account registration, email verification & OAuth sign-in
    ChatPanel.tsx                 Multilingual chat (Darija, Arabic, English, French, Spanish, Russian),
                                  voice input, Mermaid diagrams, SVG visuals & file analysis
    OtexCodePanel.tsx             OTEX Code AI engineering studio (Low/Medium/High/Ultra modes)
    otex/                         OTEX Code sub-modules:
      CodeMirrorEditor.tsx        Syntax-highlighted multi-language code editor
      DiffViewer.tsx              Line-by-line patch review & snapshot restore
      LivePreviewPane.tsx         Instant web app live preview
      TerminalPane.tsx            Sandboxed project command runner
      ProjectIntelligencePane.tsx Static codebase analysis & vulnerability scanner
      SkillsManagerPane.tsx       AI Agent Skills (SKILL.md) loader, editor & ZIP importer
      DocsAndTemplatesPane.tsx    Starter templates & document generator (PDF/DOCX/XLSX/PPTX)
      OpenFolderModal.tsx         Safe local folder import preview & confirmation workflow
      ExportProjectModal.tsx      Full-project ZIP export with sensitive-file filtering
    PluginsSection.tsx            Gmail, Google Drive, GitHub, Canva & Spotify plugins
    PricingPanel.tsx              Plans & OTEX Code access management
    SettingsPanel.tsx             Themes, language, Desktop settings, privacy & backups
    AdminTerminalModal.tsx        Owner-locked Admin Console
server/                           Modular backend services for OTEX Code
  otexAgentClient.ts              Streaming AI client, backoff retries & request deduplication
  otexIntelligence.ts             Project indexing, retrieval & static security checks
  otexSkills.ts                   Built-in & custom SKILL.md registry & ZIP validation
  otexDocs.ts                     PDF, DOCX, XLSX, PPTX, CSV, Markdown & ZIP document generation
  otexExport.ts                   Safe full-project ZIP bundler & secret exclusion
  otexTemplates.ts                Built-in project starter templates
  otexTerminal.ts                 Sandboxed command execution & system tool detection
electron/                         Sandboxed Electron Desktop shell (main, preload, IPC, tray, updater)
server.ts                         Express + node:sqlite backend API & production SPA server
DESKTOP.md                        Desktop architecture, GitHub Actions CI & installer instructions
```

## Core Features

1. **Multilingual AI Chat**: Understands and responds naturally in **Moroccan Darija**, **Arabic**, **English**, **French**, **Spanish**, and **Russian**, with `/clear` & slash shortcuts, voice input, interactive Mermaid diagrams, vector SVG visuals, and document/image analysis.
2. **OTEX Code Engineering Studio**: Dedicated AI coding environment featuring:
   - **Intelligence Depth Modes**: `Low`, `Medium`, `High`, and `Ultra` with diff review, snapshotting, and static security checks.
   - **Project Workspace**: Multi-file CodeMirror editor, Live Preview pane, sandboxed terminal, and Project Intelligence inspector.
   - **AI Agent Skills (`SKILL.md`)**: Built-in and custom skill loading, validation, and ZIP skill-pack import.
   - **Open Folder & Full Export**: Import local project folders safely (excluding `.env`, secrets, `node_modules`, and `.git`) and export complete standalone projects as ZIP archives.
   - **Security Audits & Docs**: Automated vulnerability scanning and document generation (`PDF`, `DOCX`, `XLSX`, `PPTX`, `CSV`, `Markdown`, `ZIP`).
3. **Plugins & Integrations**: Connect **Gmail**, **Google Drive**, **GitHub**, **Canva**, and **Spotify** accounts directly inside the workspace.
4. **Cross-Platform Desktop & PWA**: Native Windows, macOS, and Linux installers with frameless titlebar, tray, global shortcut (`Ctrl/Cmd+Shift+O`), and GitHub Releases auto-updates (see `DESKTOP.md`), plus installable Web PWA support.
5. **Multi-User Isolation & Security**: Per-user SQLite data isolation, verified email/OAuth login, encrypted desktop token storage (`safeStorage`), optional Firebase Cloud Sync, and an owner-only Admin Console.

## Running Locally

### Web + Backend Server
```bash
npm install
npm run dev
```
Open `http://localhost:3000`.

### Electron Desktop App
See [`DESKTOP.md`](./DESKTOP.md) for local desktop commands and GitHub Actions build instructions.

---

Generated by OTen Studio
