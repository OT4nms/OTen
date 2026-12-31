# Security Summary

## Hardened Controls & Fixes Applied
1. **Electron & API CORS Allowlist (`server.ts`)**
   - Preserved explicit allowlisting of `app://oten`, `http://localhost:3000`, and `http://127.0.0.1:3000` with `Vary: Origin`.
   - Added `X-Google-Access-Token` and `X-Request-Id` to `Access-Control-Allow-Headers` so Electron Desktop Workspace plugin calls (`Gmail`, `Drive`) succeed without browser preflight rejections while never exposing wildcards (`*`).

2. **Rate Limiting Across Auth, Session & Telemetry Endpoints (`server.ts`)**
   - Expanded strict auth rate-limiting (`25 requests / 10 min`) across `/api/auth/verify-code`, `/api/auth/resend-code`, `/api/auth/firebase-session`, `/api/auth/desktop/*`, and `/api/admin-console/auth/*`.
   - Added dedicated rate limiting (`30 requests / min`) and input size validation on `POST /api/monitoring/client-error` to prevent telemetry flooding.

3. **Credential Hygiene & Zero-Secret Error Monitoring (`server.ts`, `server/errorMonitor.ts`, `src/api/client.ts`)**
   - Removed unnecessary `password_hash` echo from `POST /api/admin-console/auth/login`.
   - Built deterministic error fingerprinting and SQLite-backed error storage with automatic secret/PII redaction (`Bearer`, `Basic`, Google `AIza*`, `sk-*`, GitHub `gh*`, JWTs, query string tokens, JSON/header secret keys, URL basic-auth credentials).
   - Added global Express 4-argument error middleware and `/api/*` JSON 404 fallback so stack traces are never returned to unprivileged clients.

4. **Spreadsheet Parser Hardening (`server/otexDocs.ts`)**
   - Enforced a strict `5 MB` file inspection limit, capped rows parsed per sheet (`sheetRows: 500`), disabled spreadsheet formula evaluation, HTML rendering, number formatting, and cell style parsing, and stripped prototype-pollution keys (`__proto__`, `constructor`, `prototype`) using `Object.create(null)` before shallow serialization.

5. **Sandbox Isolation & Path Safety (`server/otexTerminal.ts`, `server/otexExport.ts`)**
   - Preserved `sanitizedPath` traversal guards and added stale deleted/renamed file pruning (along with empty subfolder cleanup) inside `materializeProjectSandbox`, while keeping dependency caches (`node_modules`, `.venv`, `__pycache__`) isolated per user project sandbox.
   - Blocked `.env*`, credential/private-key files, and `node_modules`/`.git` during ZIP project exports while scanning source files for accidental credential leaks.

6. **Firestore Security Rules (`firestore.rules`)**
   - Updated `isValidUpgradeRequest` to explicitly accept `'otex_code'` alongside `'pro'` and `'game_studio'` under owner/user access enforcement, verified with ESLint Firestore rules validation.

7. **Repository, Config & Public Asset Protection (`.gitignore`, `.dockerignore`, `Dockerfile`, `src/firebase.ts`, `firebase-applet-config.example.json`)**
   - Excluded `firebase-applet-config.json`, `.env*`, local SQLite files (`*.db*`, `*.sqlite*`), certificates/private keys (`*.pem`, `*.key`, `*.p12`, `*.pfx`, `service-account*.json`), Electron build outputs, and `public/assets/aistudio/` from version control and Docker build contexts.
   - Removed the unblurred screenshot from `public/assets/aistudio/` so Vite/Express cannot serve personal email/name details publicly, while retaining the blurred `./docs/oten-studio-preview.png` used in `README.md`.
   - Added `firebase-applet-config.example.json` plus `VITE_FIREBASE_*` / `FIREBASE_*` runtime fallbacks in `src/firebase.ts`, `server.ts`, and `server/systemHealth.ts` so clean clones compile without committing real credentials.

8. **Server & Client Surface Hardening (`server.ts`, `server/otexTemplates.ts`, `src/components/otex/LivePreviewPane.tsx`, `backend/app/main.py`)**
   - Applied `Cache-Control: no-store, no-cache, must-revalidate, private` and `Pragma: no-cache` on all `/api/*` responses.
   - Restricted unauthenticated `GET /api/health` output by omitting internal `persistence` and `uptime_seconds` telemetry unless requested by an authenticated admin.
   - Gated `GET /admin-cli/oten-admin.ps1` behind admin authentication (`requireAdminPortalUser`).
   - Replaced `innerHTML` row rendering in `server/otexTemplates.ts` with safe `textContent` DOM nodes and enforced `e.source` + origin verification in `LivePreviewPane.tsx`'s `postMessage` listener.
   - Added security response headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Cache-Control: no-store`), optional `OTEN_BACKEND_API_TOKEN` bearer authentication, and production OpenAPI doc suppression in `backend/app/main.py`.

## Verification Status
All unit, integration, security, and live API smoke tests execute against isolated temporary directories (`os.tmpdir()`), leaving production data untouched.

---

## PoC Verification

### PoC 1: Error Monitoring Secret Redaction & Recurring Signature Grouping
- **Test file**: `tests/securityAndMonitoring.test.ts`
- **Steps**:
  1. Pass synthetic error strings containing `Bearer` JWTs, Google API keys (`AIza*`), OpenAI/Stripe secret keys (`sk-live*`), GitHub PATs (`ghp_*`), and embedded URL passwords to `redactSensitiveText()`.
  2. Assert all sensitive substrings are stripped and replaced with `[REDACTED]`.
  3. Record two error events differing only by numeric request/route IDs via `recordErrorEvent()`, mark the first resolved, then record the recurrence.
  4. Verify `occurrence_count === 2`, `is_resolved` resets to `0` on recurrence, and `getErrorMonitoringSummary()` counts `recurring_count === 1`.

### PoC 2: Spreadsheet Prototype-Pollution & Oversized Buffer Defense
- **Test file**: `tests/securityAndMonitoring.test.ts`
- **Steps**:
  1. Generate an in-memory `.xlsx` workbook containing `__proto__` and `constructor` columns alongside normal data (`name`, `role`).
  2. Parse via `parseSpreadsheetBuffer(buf)` and confirm `columns` strictly equal `["name", "role"]` and `Object.prototype.hasOwnProperty` returns `false` for `__proto__` and `constructor`.
  3. Pass a `5 MB + 10 bytes` buffer and verify rejection with an explicit size-limit error.

### PoC 3: Sandbox Materialization Pruning & Export Secret Filtering
- **Test file**: `tests/otexExportAndSandbox.test.ts`
- **Steps**:
  1. Materialize a temporary sandbox with `src/old.ts` and `nested/dead/file.ts`, plus a cached `node_modules/foo/index.js`.
  2. Re-materialize with only `src/new.ts` and verify stale files and empty directories (`nested/`) are pruned while `node_modules/foo/index.js` remains intact.
  3. Pass `.env`, `.env.local`, `secrets.json`, `../../etc/passwd`, and valid application files into `prepareOtexProjectExport()` and confirm traversal paths are rejected, secrets are excluded, and `README.md` + `.gitignore` are included for standalone portability.

### PoC 4: Isolated Express Security, Telemetry Redaction & Auth Gating Smoke Check
- **Test file**: `tests/apiSmoke.test.ts`, `tests/securityAndMonitoring.test.ts`
- **Steps**:
  1. Spawn `server.ts` against an ephemeral localhost port and isolated `os.tmpdir()` data directory.
  2. Verify `GET /api/health` includes `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, and omits `persistence` and `uptime_seconds` for unauthenticated callers.
  3. Send `OPTIONS /api/plugins/gmail/send` with `Origin: app://oten` and `Access-Control-Request-Headers: Content-Type,X-Google-Access-Token,X-Request-Id` -> assert `204` and echoed allow-headers.
  4. Send `GET /api/definitely-missing-endpoint` -> assert `404` JSON `{ error }`.
  5. Send unauthenticated requests to `/api/admin-console/health-dashboard`, `/admin-cli/oten-admin.ps1`, and `/api/otex/projects` -> assert `401`/`403` rejection.
  6. Send `POST /api/monitoring/client-error` with an embedded `Bearer` secret -> assert `202` accepted with safe DB recording.
  7. Verify `.gitignore`, `.dockerignore`, `.env.example`, and `firebase-applet-config.example.json` exclude sensitive configs/keys and confirm the unblurred asset under `public/assets/aistudio/` is removed.

