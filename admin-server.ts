import crypto from "crypto";
import dotenv from "dotenv";
import express from "express";
import fs from "fs";
import http from "http";
import { DatabaseSync } from "node:sqlite";
import path from "path";

dotenv.config();

const PROJECT_ROOT = path.resolve(process.cwd());
const DATA_DIR = path.resolve(PROJECT_ROOT, process.env.JARVIS_DATA_DIR || ".jarvis_data");
fs.mkdirSync(DATA_DIR, { recursive: true });

const DB_PATH = path.resolve(DATA_DIR, "jarvis_web.db");
const sqlite = new DatabaseSync(DB_PATH);
sqlite.exec("PRAGMA foreign_keys = ON;");
sqlite.exec("PRAGMA journal_mode = WAL;");
sqlite.exec("PRAGMA busy_timeout = 5000;");

sqlite.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user',
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );
  CREATE TABLE IF NOT EXISTS conversations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    user_id INTEGER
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
  CREATE TABLE IF NOT EXISTS audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    timestamp TEXT NOT NULL,
    actor TEXT NOT NULL,
    action TEXT NOT NULL,
    target TEXT NOT NULL,
    status TEXT NOT NULL,
    details TEXT NOT NULL DEFAULT '',
    user_id INTEGER
  );
  CREATE TABLE IF NOT EXISTS usage_daily (
    user_id INTEGER NOT NULL,
    day TEXT NOT NULL,
    count INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, day),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );
  CREATE TABLE IF NOT EXISTS games (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    genre TEXT NOT NULL,
    description TEXT NOT NULL,
    controls TEXT NOT NULL,
    html_code TEXT NOT NULL,
    created_at TEXT NOT NULL,
    user_id INTEGER
  );
  CREATE TABLE IF NOT EXISTS admin_portal_auth (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
`);

const userCols = sqlite.prepare("PRAGMA table_info(users)").all() as Array<{ name: string }>;
if (!userCols.some((c) => c.name === "email_verified")) {
  sqlite.exec("ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 0;");
}
if (!userCols.some((c) => c.name === "is_banned")) {
  sqlite.exec("ALTER TABLE users ADD COLUMN is_banned INTEGER NOT NULL DEFAULT 0;");
}
if (!userCols.some((c) => c.name === "banned_reason")) {
  sqlite.exec("ALTER TABLE users ADD COLUMN banned_reason TEXT NOT NULL DEFAULT '';");
}
if (!userCols.some((c) => c.name === "banned_at")) {
  sqlite.exec("ALTER TABLE users ADD COLUMN banned_at TEXT;");
}
if (!userCols.some((c) => c.name === "last_active_at")) {
  sqlite.exec("ALTER TABLE users ADD COLUMN last_active_at TEXT;");
}
if (!userCols.some((c) => c.name === "plan")) {
  sqlite.exec("ALTER TABLE users ADD COLUMN plan TEXT NOT NULL DEFAULT 'free';");
  sqlite.exec("UPDATE users SET plan = 'pro' WHERE role = 'admin';");
}
if (!userCols.some((c) => c.name === "game_studio_unlocked")) {
  sqlite.exec("ALTER TABLE users ADD COLUMN game_studio_unlocked INTEGER NOT NULL DEFAULT 0;");
}

const usageCols = sqlite.prepare("PRAGMA table_info(usage_daily)").all() as Array<{ name: string }>;
if (!usageCols.some((c) => c.name === "tokens_used")) {
  sqlite.exec("ALTER TABLE usage_daily ADD COLUMN tokens_used INTEGER NOT NULL DEFAULT 0;");
}
if (!usageCols.some((c) => c.name === "images_used")) {
  sqlite.exec("ALTER TABLE usage_daily ADD COLUMN images_used INTEGER NOT NULL DEFAULT 0;");
}

const DAILY_FREE_LIMIT = Math.max(1, Number(process.env.JARVIS_FREE_MSG_LIMIT || process.env.JARVIS_DAILY_LIMIT || 200) || 200);
const ADMIN_HOST = (process.env.ADMIN_HOST || "127.0.0.1").trim() || "127.0.0.1";
const ADMIN_PORT = Math.max(1024, Math.min(65535, Number(process.env.ADMIN_PORT || 4100) || 4100));

function utcNow(): string {
  return new Date().toISOString().replace("T", " ").slice(0, 19) + " UTC";
}

function utcDay(): string {
  return new Date().toISOString().slice(0, 10);
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  const expectedBuf = Buffer.from(expectedHex, "hex");
  const actualBuf = crypto.scryptSync(password, salt, 64);
  if (expectedBuf.length !== actualBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

function timingSafeTextEqual(a: string, b: string): boolean {
  const ha = crypto.createHash("sha256").update(a).digest();
  const hb = crypto.createHash("sha256").update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function getEnvAdminCreds(): { name: string; password: string } | null {
  const name = (process.env.ADMIN_NAME || "").trim();
  const password = process.env.ADMIN_PASSWORD || "";
  if (name && password) {
    return { name, password };
  }
  return null;
}

function getStoredAdminAuth(): { name: string; password_hash: string; created_at: string } | null {
  const row = sqlite
    .prepare("SELECT name, password_hash, created_at FROM admin_portal_auth WHERE id = 1")
    .get() as { name: string; password_hash: string; created_at: string } | undefined;
  return row ?? null;
}

const ADMIN_SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const adminSessions = new Map<string, { name: string; expiresAt: number }>();

function hashSessionToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function createAdminSession(name: string): string {
  const now = Date.now();
  for (const [key, val] of adminSessions.entries()) {
    if (val.expiresAt <= now) adminSessions.delete(key);
  }
  const token = crypto.randomBytes(32).toString("hex");
  adminSessions.set(hashSessionToken(token), {
    name,
    expiresAt: now + ADMIN_SESSION_TTL_MS,
  });
  return token;
}

function getAdminFromRequest(req: express.Request): { name: string; tokenHash: string } | null {
  const auth = String(req.headers.authorization || "");
  if (!auth.startsWith("Bearer ")) return null;
  const rawToken = auth.slice("Bearer ".length).trim();
  if (!rawToken) return null;
  const tokenHash = hashSessionToken(rawToken);
  const sess = adminSessions.get(tokenHash);
  if (!sess) return null;
  if (sess.expiresAt <= Date.now()) {
    adminSessions.delete(tokenHash);
    return null;
  }
  return { name: sess.name, tokenHash };
}

const loginAttempts = new Map<string, { count: number; resetAt: number }>();

function checkLoginRateLimit(ip: string): { allowed: boolean; retrySeconds: number } {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || entry.resetAt <= now) {
    return { allowed: true, retrySeconds: 0 };
  }
  if (entry.count >= 12) {
    return { allowed: false, retrySeconds: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)) };
  }
  return { allowed: true, retrySeconds: 0 };
}

function recordFailedLoginAttempt(ip: string) {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || entry.resetAt <= now) {
    loginAttempts.set(ip, { count: 1, resetAt: now + 5 * 60 * 1000 });
    return;
  }
  entry.count += 1;
}

function clearFailedLoginAttempts(ip: string) {
  loginAttempts.delete(ip);
}

function escapeSqlLike(input: string): string {
  return input.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

const ADMIN_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>OTen Host Admin Dashboard</title>
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link
      href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600&family=Outfit:wght@500;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap"
      rel="stylesheet"
    />
    <link rel="stylesheet" href="/admin-assets/app.css" />
  </head>
  <body>
    <div id="app"></div>
    <script type="module" src="/admin-assets/app.js"></script>
  </body>
</html>
`;

const ADMIN_CSS = `:root {
  --j-bg: #08090c;
  --j-bg-sub: #0d1017;
  --j-surface: #121620;
  --j-surface-hover: #191f2d;
  --j-surface-active: #202738;
  --j-border: rgba(226, 232, 240, 0.1);
  --j-border-strong: rgba(226, 232, 240, 0.22);
  --j-text: #f3f5f8;
  --j-text-dim: #9ba5b7;
  --j-text-faint: #687387;
  --j-accent: #eef2f7;
  --j-accent-hover: #ffffff;
  --j-accent-soft: rgba(238, 242, 247, 0.08);
  --j-accent-fg: #08090c;
  --j-danger: #fca5a5;
  --j-danger-bg: rgba(127, 29, 29, 0.45);
  --j-danger-border: rgba(239, 68, 68, 0.35);
  --j-ok: #6ee7b7;
  --j-ok-bg: rgba(6, 78, 59, 0.45);
  --j-ok-border: rgba(16, 185, 129, 0.35);
}

* {
  box-sizing: border-box;
}

html, body {
  margin: 0;
  padding: 0;
  min-height: 100%;
  background: var(--j-bg);
  color: var(--j-text);
  font-family: "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  color-scheme: dark;
}

.mono {
  font-family: "IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-variant-numeric: tabular-nums;
}

button {
  font-family: inherit;
  cursor: pointer;
  border: 1px solid transparent;
  transition: transform 200ms cubic-bezier(0.22, 1, 0.36, 1),
    box-shadow 220ms cubic-bezier(0.22, 1, 0.36, 1),
    background-color 160ms ease,
    border-color 160ms ease,
    color 160ms ease,
    opacity 160ms ease;
}

button:not(:disabled):hover {
  transform: translateY(-1px);
}

button:not(:disabled):active {
  transform: translateY(0) scale(0.965);
  transition-duration: 90ms;
}

button:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

button:focus-visible,
input:focus-visible,
select:focus-visible {
  outline: none;
  box-shadow: 0 0 0 2px var(--j-bg), 0 0 0 4px rgba(154, 52, 18, 0.35);
}

.j-cta {
  position: relative;
  overflow: hidden;
  background: var(--j-accent);
  color: var(--j-accent-fg);
  font-weight: 600;
  box-shadow: 0 2px 8px rgba(154, 52, 18, 0.16);
}

.j-cta:not(:disabled):hover {
  background: var(--j-accent-hover);
  box-shadow: 0 6px 18px rgba(154, 52, 18, 0.25);
}

.j-cta::after {
  content: "";
  position: absolute;
  inset: 0;
  background: linear-gradient(110deg, transparent 25%, rgba(255, 253, 248, 0.28) 50%, transparent 75%);
  transform: translateX(-120%);
  transition: transform 520ms cubic-bezier(0.22, 1, 0.36, 1);
  pointer-events: none;
}

.j-cta:not(:disabled):hover::after {
  transform: translateX(120%);
}

.btn-secondary {
  background: var(--j-surface);
  color: var(--j-text);
  border-color: var(--j-border);
}

.btn-secondary:not(:disabled):hover {
  background: var(--j-surface-hover);
  border-color: var(--j-border-strong);
}

.btn-danger {
  background: var(--j-danger-bg);
  color: var(--j-danger);
  border-color: var(--j-danger-border);
}

.btn-danger:not(:disabled):hover {
  background: #fee2e2;
}

.btn-ok {
  background: var(--j-ok-bg);
  color: var(--j-ok);
  border-color: var(--j-ok-border);
}

.btn-ok:not(:disabled):hover {
  background: #dcfce7;
}

/* Auth Gate */
.auth-shell {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
}

.topbar {
  height: 58px;
  background: var(--j-bg-sub);
  border-bottom: 1px solid var(--j-border);
  padding: 0 24px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.brand {
  display: flex;
  align-items: center;
  gap: 12px;
}

.brand-mark {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  background: var(--j-accent-soft);
  border: 1px solid rgba(154, 52, 18, 0.3);
  color: var(--j-accent);
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: 700;
  font-size: 14px;
}

.brand-title {
  font-size: 14px;
  font-weight: 700;
  letter-spacing: -0.01em;
}

.brand-sub {
  font-size: 11px;
  color: var(--j-text-faint);
}

.badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  border-radius: 9999px;
  font-size: 11px;
  font-weight: 600;
  border: 1px solid var(--j-border-strong);
  background: var(--j-surface);
  color: var(--j-text-dim);
}

.badge-ok {
  background: var(--j-ok-bg);
  color: var(--j-ok);
  border-color: var(--j-ok-border);
}

.badge-danger {
  background: var(--j-danger-bg);
  color: var(--j-danger);
  border-color: var(--j-danger-border);
}

.auth-center {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
}

.auth-card {
  width: 100%;
  max-width: 420px;
  background: var(--j-surface);
  border: 1px solid var(--j-border-strong);
  border-radius: 18px;
  padding: 28px;
  box-shadow: 0 22px 48px rgba(33, 27, 21, 0.12);
}

.auth-card h1 {
  margin: 0 0 6px;
  font-size: 19px;
  font-weight: 700;
  letter-spacing: -0.01em;
}

.auth-card p {
  margin: 0 0 20px;
  font-size: 12.5px;
  line-height: 1.55;
  color: var(--j-text-dim);
}

.field {
  margin-bottom: 14px;
}

.field label {
  display: block;
  font-size: 12px;
  font-weight: 600;
  color: var(--j-text-dim);
  margin-bottom: 6px;
}

.input {
  width: 100%;
  height: 42px;
  padding: 0 12px;
  border-radius: 12px;
  border: 1px solid var(--j-border);
  background: var(--j-bg);
  color: var(--j-text);
  font-size: 13.5px;
  font-family: inherit;
}

.input:focus {
  border-color: var(--j-accent);
  outline: none;
}

.alert {
  padding: 10px 12px;
  border-radius: 12px;
  font-size: 12.5px;
  margin-bottom: 14px;
  line-height: 1.45;
}

.alert-error {
  background: var(--j-danger-bg);
  color: #7f1d1d;
  border: 1px solid var(--j-danger-border);
}

.alert-info {
  background: #fffbeb;
  color: #78350f;
  border: 1px solid rgba(180, 83, 9, 0.28);
}

/* Dashboard Layout */
.dash-main {
  max-width: 1360px;
  margin: 0 auto;
  padding: 22px 24px 40px;
}

.topbar-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.btn-sm {
  height: 34px;
  padding: 0 12px;
  border-radius: 10px;
  font-size: 12px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.btn-lg {
  width: 100%;
  height: 44px;
  border-radius: 12px;
  font-size: 14px;
}

.kpi-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(175px, 1fr));
  gap: 12px;
  margin-bottom: 20px;
}

.kpi-card {
  background: var(--j-surface);
  border: 1px solid var(--j-border);
  border-radius: 14px;
  padding: 14px 16px;
}

.kpi-label {
  font-size: 11.5px;
  color: var(--j-text-dim);
  font-weight: 500;
}

.kpi-value {
  margin-top: 6px;
  font-size: 24px;
  font-weight: 700;
  color: var(--j-text);
  letter-spacing: -0.02em;
}

.tabs-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  margin-bottom: 16px;
}

.tabs {
  display: inline-flex;
  background: var(--j-bg-sub);
  border: 1px solid var(--j-border);
  border-radius: 12px;
  padding: 4px;
  gap: 4px;
}

.tab-btn {
  height: 34px;
  padding: 0 14px;
  border-radius: 9px;
  background: transparent;
  color: var(--j-text-dim);
  font-size: 12.5px;
  font-weight: 600;
}

.tab-btn.active {
  background: var(--j-surface);
  color: var(--j-text);
  border-color: var(--j-border-strong);
  box-shadow: 0 1px 3px rgba(33, 27, 21, 0.08);
}

.filters {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.search-input {
  width: 240px;
  height: 36px;
  padding: 0 12px;
  border-radius: 10px;
  border: 1px solid var(--j-border);
  background: var(--j-surface);
  color: var(--j-text);
  font-size: 12.5px;
}

.select-input {
  height: 36px;
  padding: 0 10px;
  border-radius: 10px;
  border: 1px solid var(--j-border);
  background: var(--j-surface);
  color: var(--j-text);
  font-size: 12.5px;
}

.panel {
  background: var(--j-surface);
  border: 1px solid var(--j-border);
  border-radius: 16px;
  overflow: hidden;
}

.table-wrap {
  width: 100%;
  overflow-x: auto;
}

table {
  width: 100%;
  border-collapse: collapse;
  text-align: left;
  font-size: 12.5px;
}

thead tr {
  background: var(--j-bg-sub);
  border-bottom: 1px solid var(--j-border);
  color: var(--j-text-dim);
}

th {
  padding: 11px 14px;
  font-weight: 600;
  white-space: nowrap;
}

td {
  padding: 12px 14px;
  border-bottom: 1px solid var(--j-border);
  vertical-align: middle;
}

tbody tr:hover {
  background: rgba(243, 236, 224, 0.65);
}

.user-name {
  font-weight: 600;
  color: var(--j-text);
}

.user-email {
  font-size: 12px;
  color: var(--j-text-dim);
}

.ban-note {
  font-size: 11px;
  color: var(--j-danger);
  margin-top: 3px;
}

.row-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.empty-state {
  padding: 36px 16px;
  text-align: center;
  color: var(--j-text-faint);
  font-size: 13px;
}

/* Split Drawer for User Details */
.drawer-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(33, 27, 21, 0.42);
  backdrop-filter: blur(2px);
  display: flex;
  justify-content: flex-end;
  z-index: 50;
}

.drawer {
  width: 100%;
  max-width: 780px;
  height: 100%;
  background: var(--j-bg);
  border-left: 1px solid var(--j-border-strong);
  display: flex;
  flex-direction: column;
  box-shadow: -12px 0 40px rgba(33, 27, 21, 0.2);
}

.drawer-header {
  padding: 16px 20px;
  background: var(--j-surface);
  border-bottom: 1px solid var(--j-border);
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.drawer-body {
  flex: 1;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  padding: 16px 20px;
  gap: 14px;
}

.chat-split {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: 240px 1fr;
  gap: 12px;
}

@media (max-width: 720px) {
  .chat-split {
    grid-template-columns: 1fr;
    grid-template-rows: 170px 1fr;
  }
}

.conv-list,
.msg-list,
.activity-list {
  background: var(--j-surface);
  border: 1px solid var(--j-border);
  border-radius: 14px;
  overflow-y: auto;
  padding: 10px;
}

.activity-list {
  flex: 1;
}

.conv-item {
  width: 100%;
  text-align: left;
  padding: 10px 11px;
  border-radius: 10px;
  background: transparent;
  color: var(--j-text);
  margin-bottom: 4px;
  border: 1px solid transparent;
}

.conv-item:hover {
  background: var(--j-surface-hover);
}

.conv-item.active {
  background: var(--j-surface-active);
  border-color: var(--j-border-strong);
}

.conv-title {
  font-size: 12.5px;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.conv-meta {
  font-size: 11px;
  color: var(--j-text-faint);
  margin-top: 3px;
}

.msg-bubble {
  padding: 10px 12px;
  border-radius: 12px;
  margin-bottom: 10px;
  border: 1px solid var(--j-border);
  background: var(--j-bg);
}

.msg-bubble.user {
  background: var(--j-accent-soft);
  border-color: rgba(154, 52, 18, 0.24);
}

.msg-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 11px;
  color: var(--j-text-dim);
  margin-bottom: 5px;
}

.msg-role {
  font-weight: 700;
  text-transform: uppercase;
}

.msg-content {
  font-size: 12.5px;
  line-height: 1.55;
  white-space: pre-wrap;
  word-break: break-word;
}

/* Modal */
.modal-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(33, 27, 21, 0.45);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  z-index: 60;
}

.modal {
  width: 100%;
  max-width: 420px;
  background: var(--j-surface);
  border: 1px solid var(--j-border-strong);
  border-radius: 16px;
  padding: 22px;
  box-shadow: 0 20px 50px rgba(33, 27, 21, 0.25);
}

.modal h3 {
  margin: 0 0 8px;
  font-size: 16px;
}

.modal p {
  margin: 0 0 14px;
  font-size: 12.5px;
  color: var(--j-text-dim);
  line-height: 1.5;
}

.modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 16px;
}
`;

const ADMIN_CLIENT_JS = `let adminToken = null;

const state = {
  authStatus: null,
  overview: null,
  users: [],
  activity: [],
  activeTab: "users",
  search: "",
  statusFilter: "all",
  autoRefresh: false,
  selectedUserId: null,
  selectedUserDetails: null,
  selectedDrawerTab: "chats",
  selectedConvId: null,
  selectedMessages: [],
  banModalUser: null,
  error: null,
  loading: false,
};

let refreshTimer = null;

function el(tag, attrs, children) {
  const node = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null) continue;
      if (k === "className") node.className = v;
      else if (k === "textContent") node.textContent = v;
      else if (k.startsWith("on") && typeof v === "function") {
        node.addEventListener(k.slice(2).toLowerCase(), v);
      } else {
        node.setAttribute(k, String(v));
      }
    }
  }
  if (Array.isArray(children)) {
    for (const child of children) {
      if (child === null || child === undefined || child === false) continue;
      if (typeof child === "string" || typeof child === "number") {
        node.appendChild(document.createTextNode(String(child)));
      } else {
        node.appendChild(child);
      }
    }
  }
  return node;
}

async function apiFetch(url, options = {}) {
  const headers = {
    "Content-Type": "application/json",
    ...(adminToken ? { Authorization: "Bearer " + adminToken } : {}),
    ...(options.headers || {}),
  };
  const res = await fetch(url, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && adminToken) {
    adminToken = null;
    state.authStatus = { ...(state.authStatus || {}), authenticated: false, admin_name: null };
    render();
    throw new Error(data.error || "Session expired. Please sign in again.");
  }
  if (!res.ok) {
    throw new Error(data.error || "Request failed (" + res.status + ")");
  }
  return data;
}

async function loadAuthStatus() {
  state.authStatus = await apiFetch("/admin-api/auth/status");
  if (state.authStatus.authenticated) {
    await refreshDashboardData();
  }
  render();
}

async function refreshDashboardData() {
  if (!adminToken) return;
  const params = new URLSearchParams();
  if (state.search.trim()) params.set("q", state.search.trim());
  if (state.statusFilter !== "all") params.set("status", state.statusFilter);

  const [overview, usersRes, activityRes] = await Promise.all([
    apiFetch("/admin-api/overview"),
    apiFetch("/admin-api/users?" + params.toString()),
    apiFetch("/admin-api/activity"),
  ]);
  state.overview = overview;
  state.users = usersRes.users || [];
  state.activity = activityRes.logs || [];

  if (state.selectedUserId) {
    try {
      const details = await apiFetch("/admin-api/users/" + state.selectedUserId + "/details");
      state.selectedUserDetails = details;
      if (state.selectedConvId) {
        const msgRes = await apiFetch("/admin-api/conversations/" + state.selectedConvId + "/messages");
        state.selectedMessages = msgRes.messages || [];
      }
    } catch {
      state.selectedUserId = null;
      state.selectedUserDetails = null;
    }
  }
  render();
}

async function openUserInspector(userId) {
  state.selectedUserId = userId;
  state.selectedDrawerTab = "chats";
  state.selectedConvId = null;
  state.selectedMessages = [];
  state.selectedUserDetails = null;
  render();
  const details = await apiFetch("/admin-api/users/" + userId + "/details");
  state.selectedUserDetails = details;
  if (details.conversations && details.conversations.length > 0) {
    await selectConversation(details.conversations[0].id);
  } else {
    render();
  }
}

async function selectConversation(convId) {
  state.selectedConvId = convId;
  state.selectedMessages = [];
  render();
  const res = await apiFetch("/admin-api/conversations/" + convId + "/messages");
  state.selectedMessages = res.messages || [];
  render();
}

async function toggleBanUser(user, shouldBan, reason) {
  await apiFetch("/admin-api/users/" + user.id + "/ban", {
    method: "POST",
    body: JSON.stringify({ banned: shouldBan, reason: reason || "" }),
  });
  state.banModalUser = null;
  await refreshDashboardData();
}

async function revokeUserSessions(user) {
  await apiFetch("/admin-api/users/" + user.id + "/revoke-sessions", { method: "POST" });
  await refreshDashboardData();
}

async function toggleUserPlan(user) {
  const nextPlan = user.plan === "pro" ? "free" : "pro";
  await apiFetch("/admin-api/users/" + user.id + "/plan", {
    method: "POST",
    body: JSON.stringify({ plan: nextPlan }),
  });
  await refreshDashboardData();
}

function setAutoRefresh(enabled) {
  state.autoRefresh = enabled;
  if (refreshTimer) {
    clearInterval(refreshTimer);
    refreshTimer = null;
  }
  if (enabled && adminToken) {
    refreshTimer = setInterval(() => {
      refreshDashboardData().catch(() => {});
    }, 8000);
  }
  render();
}

function renderAuthGate() {
  const status = state.authStatus;
  const needsSetup = status && !status.configured && !status.env_managed;

  let nameInput;
  let passInput;
  let errorBox = state.error ? el("div", { className: "alert alert-error", textContent: state.error }) : null;

  const form = el(
    "form",
    {
      onSubmit: async (e) => {
        e.preventDefault();
        state.error = null;
        state.loading = true;
        render();
        try {
          const endpoint = needsSetup ? "/admin-api/auth/setup" : "/admin-api/auth/login";
          const res = await apiFetch(endpoint, {
            method: "POST",
            body: JSON.stringify({
              name: nameInput.value.trim(),
              password: passInput.value,
            }),
          });
          adminToken = res.token;
          state.authStatus = {
            configured: true,
            env_managed: Boolean(status && status.env_managed),
            authenticated: true,
            admin_name: res.admin_name,
          };
          state.error = null;
          await refreshDashboardData();
        } catch (err) {
          state.error = err.message || "Authentication failed.";
        } finally {
          state.loading = false;
          render();
        }
      },
    },
    [
      el("div", { className: "field" }, [
        el("label", { for: "admin-name", textContent: "Admin Name" }),
        (nameInput = el("input", {
          id: "admin-name",
          type: "text",
          className: "input",
          required: "true",
          minLength: "2",
          maxLength: "60",
          autocomplete: "username",
          placeholder: needsSetup ? "Choose admin name (e.g. Admin)" : "Enter admin name",
        })),
      ]),
      el("div", { className: "field" }, [
        el("label", { for: "admin-pass", textContent: "Admin Password" }),
        (passInput = el("input", {
          id: "admin-pass",
          type: "password",
          className: "input",
          required: "true",
          minLength: needsSetup ? "8" : "1",
          autocomplete: needsSetup ? "new-password" : "current-password",
          placeholder: needsSetup ? "At least 8 characters" : "Enter admin password",
        })),
      ]),
      el("button", {
        type: "submit",
        className: "j-cta btn-lg",
        disabled: state.loading ? "true" : null,
        textContent: state.loading
          ? "Please wait..."
          : needsSetup
            ? "Create Admin Credentials & Enter"
            : "Unlock Admin Dashboard",
      }),
    ]
  );

  return el("div", { className: "auth-shell" }, [
    el("header", { className: "topbar" }, [
      el("div", { className: "brand" }, [
        el("div", { className: "brand-mark", textContent: "O" }),
        el("div", null, [
          el("div", { className: "brand-title", textContent: "OTen Host Admin" }),
          el("div", { className: "brand-sub", textContent: "Terminal-Only Localhost Console" }),
        ]),
      ]),
      el("span", { className: "badge mono", textContent: "127.0.0.1 Only" }),
    ]),
    el("div", { className: "auth-center" }, [
      el("div", { className: "auth-card" }, [
        el("h1", {
          textContent: needsSetup ? "First-Run Admin Setup" : "Admin Sign In",
        }),
        el("p", {
          textContent: needsSetup
            ? "Set your Admin Name and Password once to lock this terminal host dashboard. You can also override these anytime via ADMIN_NAME and ADMIN_PASSWORD in your environment."
            : "Enter your Admin Name and Password to monitor users, chats, and account bans.",
        }),
        needsSetup
          ? el("div", {
              className: "alert alert-info",
              textContent:
                "Once saved, this setup form locks permanently and hashes your password with scrypt on the server.",
            })
          : null,
        errorBox,
        form,
      ]),
    ]),
  ]);
}

function renderUsersTable() {
  if (state.users.length === 0) {
    return el("div", { className: "panel" }, [
      el("div", { className: "empty-state", textContent: "No matching users found." }),
    ]);
  }

  const rows = state.users.map((u) => {
    const banned = Number(u.is_banned) === 1;
    const statusBadge = banned
      ? el("span", { className: "badge badge-danger", textContent: "Banned" })
      : el("span", { className: "badge badge-ok", textContent: "Active" });

    return el("tr", null, [
      el("td", { className: "mono", textContent: "#" + u.id }),
      el("td", null, [
        el("div", { className: "user-name", textContent: u.name }),
        el("div", { className: "user-email", textContent: u.email }),
        banned && u.banned_reason
          ? el("div", { className: "ban-note", textContent: "Reason: " + u.banned_reason })
          : null,
      ]),
      el("td", null, [
        el("span", {
          className: "badge " + (u.plan === "pro" ? "badge-ok" : ""),
          textContent: u.plan === "pro" ? "PRO" : "FREE",
        }),
      ]),
      el("td", null, [statusBadge]),
      el("td", { className: "mono", textContent: u.conversations_count + " chats / " + u.messages_count + " msgs" }),
      el("td", {
        className: "mono",
        textContent:
          u.today_used +
          "m · " +
          Math.round((u.today_tokens || 0) / 1000) +
          "k tok · " +
          (u.today_images || 0) +
          " vis",
      }),
      el("td", {
        className: "mono",
        textContent: u.last_active_at || u.created_at || "-",
      }),
      el("td", null, [
        el("div", { className: "row-actions" }, [
          el("button", {
            type: "button",
            className: "btn-sm btn-secondary",
            textContent: u.plan === "pro" ? "Set Free" : "Make Pro",
            onClick: () => {
              toggleUserPlan(u).catch((err) => {
                state.error = err.message;
                render();
              });
            },
          }),
          el("button", {
            type: "button",
            className: "btn-sm btn-secondary",
            textContent: "Chats & Activity",
            onClick: () => {
              openUserInspector(u.id).catch((err) => {
                state.error = err.message;
                render();
              });
            },
          }),
          banned
            ? el("button", {
                type: "button",
                className: "btn-sm btn-ok",
                textContent: "Unban",
                onClick: () => {
                  toggleBanUser(u, false, "").catch((err) => {
                    state.error = err.message;
                    render();
                  });
                },
              })
            : el("button", {
                type: "button",
                className: "btn-sm btn-danger",
                textContent: "Ban",
                onClick: () => {
                  state.banModalUser = u;
                  render();
                },
              }),
          el("button", {
            type: "button",
            className: "btn-sm btn-secondary",
            textContent: "Kick",
            title: "Sign out active sessions for this user",
            onClick: () => {
              revokeUserSessions(u).catch((err) => {
                state.error = err.message;
                render();
              });
            },
          }),
        ]),
      ]),
    ]);
  });

  return el("div", { className: "panel" }, [
    el("div", { className: "table-wrap" }, [
      el("table", null, [
        el("thead", null, [
          el("tr", null, [
            el("th", { textContent: "ID" }),
            el("th", { textContent: "User & Email" }),
            el("th", { textContent: "Plan" }),
            el("th", { textContent: "Status" }),
            el("th", { textContent: "Chat Volume" }),
            el("th", { textContent: "Today Usage" }),
            el("th", { textContent: "Last Active" }),
            el("th", { textContent: "Moderation" }),
          ]),
        ]),
        el("tbody", null, rows),
      ]),
    ]),
  ]);
}

function renderActivityTable() {
  if (state.activity.length === 0) {
    return el("div", { className: "panel" }, [
      el("div", { className: "empty-state", textContent: "No activity recorded yet." }),
    ]);
  }

  const rows = state.activity.map((log) =>
    el("tr", null, [
      el("td", { className: "mono", textContent: log.timestamp }),
      el("td", null, [
        el("div", { className: "user-name", textContent: log.user_name || log.actor || "system" }),
        log.user_email ? el("div", { className: "user-email", textContent: log.user_email }) : null,
      ]),
      el("td", { className: "mono", textContent: log.action }),
      el("td", null, [
        el("span", {
          className: "badge " + (log.status === "BANNED" || log.status === "FAILED" ? "badge-danger" : "badge-ok"),
          textContent: log.status,
        }),
      ]),
      el("td", { className: "mono", textContent: log.target || "-" }),
      el("td", { textContent: log.details || "-" }),
    ])
  );

  return el("div", { className: "panel" }, [
    el("div", { className: "table-wrap" }, [
      el("table", null, [
        el("thead", null, [
          el("tr", null, [
            el("th", { textContent: "Timestamp" }),
            el("th", { textContent: "User" }),
            el("th", { textContent: "Action" }),
            el("th", { textContent: "Status" }),
            el("th", { textContent: "Target" }),
            el("th", { textContent: "Details" }),
          ]),
        ]),
        el("tbody", null, rows),
      ]),
    ]),
  ]);
}

function renderUserDrawer() {
  if (!state.selectedUserId) return null;
  const details = state.selectedUserDetails;
  const user = details ? details.user : null;
  const banned = user && Number(user.is_banned) === 1;

  let bodyNode;
  if (!details) {
    bodyNode = el("div", { className: "empty-state", textContent: "Loading user chats and activity..." });
  } else if (state.selectedDrawerTab === "chats") {
    const convItems =
      details.conversations.length === 0
        ? [el("div", { className: "empty-state", textContent: "No conversations yet." })]
        : details.conversations.map((c) =>
            el(
              "button",
              {
                type: "button",
                className: "conv-item " + (state.selectedConvId === c.id ? "active" : ""),
                onClick: () => {
                  selectConversation(c.id).catch(() => {});
                },
              },
              [
                el("div", { className: "conv-title", textContent: c.title || "Untitled Chat" }),
                el("div", {
                  className: "conv-meta mono",
                  textContent: c.message_count + " msgs · " + (c.updated_at || c.created_at),
                }),
              ]
            )
          );

    const msgNodes =
      state.selectedMessages.length === 0
        ? [el("div", { className: "empty-state", textContent: "No messages in this conversation." })]
        : state.selectedMessages.map((m) =>
            el("div", { className: "msg-bubble " + (m.role === "user" ? "user" : "assistant") }, [
              el("div", { className: "msg-head" }, [
                el("span", { className: "msg-role", textContent: m.role === "user" ? user.name : "OTen" }),
                el("span", { className: "mono", textContent: m.timestamp }),
              ]),
              el("div", { className: "msg-content", textContent: m.content }),
            ])
          );

    bodyNode = el("div", { className: "chat-split" }, [
      el("div", { className: "conv-list" }, convItems),
      el("div", { className: "msg-list" }, msgNodes),
    ]);
  } else {
    const activityNodes =
      details.activity_logs.length === 0
        ? [el("div", { className: "empty-state", textContent: "No activity logs for this user." })]
        : [
            el("table", null, [
              el("thead", null, [
                el("tr", null, [
                  el("th", { textContent: "Timestamp" }),
                  el("th", { textContent: "Action" }),
                  el("th", { textContent: "Status" }),
                  el("th", { textContent: "Target" }),
                  el("th", { textContent: "Details" }),
                ]),
              ]),
              el(
                "tbody",
                null,
                details.activity_logs.map((log) =>
                  el("tr", null, [
                    el("td", { className: "mono", textContent: log.timestamp }),
                    el("td", { className: "mono", textContent: log.action }),
                    el("td", { className: "mono", textContent: log.status }),
                    el("td", { className: "mono", textContent: log.target || "-" }),
                    el("td", { textContent: log.details || "-" }),
                  ])
                )
              ),
            ]),
          ];
    bodyNode = el("div", { className: "activity-list" }, activityNodes);
  }

  return el(
    "div",
    {
      className: "drawer-backdrop",
      onClick: (e) => {
        if (e.target === e.currentTarget) {
          state.selectedUserId = null;
          state.selectedUserDetails = null;
          render();
        }
      },
    },
    [
      el("div", { className: "drawer" }, [
        el("div", { className: "drawer-header" }, [
          el("div", null, [
            el("div", {
              className: "brand-title",
              textContent: user ? user.name + " (" + user.email + ")" : "User Inspector",
            }),
            user
              ? el("div", {
                  className: "brand-sub mono",
                  textContent:
                    "Joined: " +
                    user.created_at +
                    " · Last Active: " +
                    (user.last_active_at || "-") +
                    (banned ? " · BANNED" : " · ACTIVE"),
                })
              : null,
          ]),
          el("div", { className: "row-actions" }, [
            user
              ? banned
                ? el("button", {
                    type: "button",
                    className: "btn-sm btn-ok",
                    textContent: "Unban User",
                    onClick: () => toggleBanUser(user, false, "").catch(() => {}),
                  })
                : el("button", {
                    type: "button",
                    className: "btn-sm btn-danger",
                    textContent: "Ban User",
                    onClick: () => {
                      state.banModalUser = user;
                      render();
                    },
                  })
              : null,
            el("button", {
              type: "button",
              className: "btn-sm btn-secondary",
              textContent: "Close",
              onClick: () => {
                state.selectedUserId = null;
                state.selectedUserDetails = null;
                render();
              },
            }),
          ]),
        ]),
        el("div", { className: "drawer-body" }, [
          el("div", { className: "tabs" }, [
            el("button", {
              type: "button",
              className: "tab-btn " + (state.selectedDrawerTab === "chats" ? "active" : ""),
              textContent: "Conversations & Chats",
              onClick: () => {
                state.selectedDrawerTab = "chats";
                render();
              },
            }),
            el("button", {
              type: "button",
              className: "tab-btn " + (state.selectedDrawerTab === "activity" ? "active" : ""),
              textContent: "Activity Log",
              onClick: () => {
                state.selectedDrawerTab = "activity";
                render();
              },
            }),
          ]),
          bodyNode,
        ]),
      ]),
    ]
  );
}

function renderBanModal() {
  const user = state.banModalUser;
  if (!user) return null;

  let reasonInput;

  return el(
    "div",
    {
      className: "modal-backdrop",
      onClick: (e) => {
        if (e.target === e.currentTarget) {
          state.banModalUser = null;
          render();
        }
      },
    },
    [
      el("div", { className: "modal" }, [
        el("h3", { textContent: "Ban & Block User" }),
        el("p", {
          textContent:
            "This will immediately terminate all active sessions for " +
            user.name +
            " (" +
            user.email +
            ") and block them from signing in or registering again.",
        }),
        el("div", { className: "field" }, [
          el("label", { for: "ban-reason", textContent: "Ban Reason (optional)" }),
          (reasonInput = el("input", {
            id: "ban-reason",
            type: "text",
            className: "input",
            maxLength: "200",
            placeholder: "e.g. Spam, abuse, policy violation",
          })),
        ]),
        el("div", { className: "modal-actions" }, [
          el("button", {
            type: "button",
            className: "btn-sm btn-secondary",
            textContent: "Cancel",
            onClick: () => {
              state.banModalUser = null;
              render();
            },
          }),
          el("button", {
            type: "button",
            className: "btn-sm btn-danger",
            textContent: "Confirm Ban",
            onClick: () => {
              toggleBanUser(user, true, reasonInput.value.trim()).catch((err) => {
                state.error = err.message;
                render();
              });
            },
          }),
        ]),
      ]),
    ]
  );
}

function renderDashboard() {
  const ov = state.overview || {
    total_users: 0,
    active_users: 0,
    banned_users: 0,
    total_conversations: 0,
    total_messages: 0,
    today_requests: 0,
  };

  let searchInput;

  return el("div", null, [
    el("header", { className: "topbar" }, [
      el("div", { className: "brand" }, [
        el("div", { className: "brand-mark", textContent: "O" }),
        el("div", null, [
          el("div", { className: "brand-title", textContent: "OTen Host Admin Dashboard" }),
          el("div", {
            className: "brand-sub",
            textContent:
              "Signed in as " + ((state.authStatus && state.authStatus.admin_name) || "Admin") + " · Terminal Host Only",
          }),
        ]),
      ]),
      el("div", { className: "topbar-actions" }, [
        el("button", {
          type: "button",
          className: "btn-sm " + (state.autoRefresh ? "btn-ok" : "btn-secondary"),
          textContent: state.autoRefresh ? "Live Auto-Refresh: ON" : "Auto-Refresh: OFF",
          onClick: () => setAutoRefresh(!state.autoRefresh),
        }),
        el("button", {
          type: "button",
          className: "btn-sm btn-secondary",
          textContent: "Refresh Now",
          onClick: () => {
            refreshDashboardData().catch((err) => {
              state.error = err.message;
              render();
            });
          },
        }),
        el("button", {
          type: "button",
          className: "btn-sm btn-danger",
          textContent: "Sign Out",
          onClick: async () => {
            await apiFetch("/admin-api/auth/logout", { method: "POST" }).catch(() => {});
            adminToken = null;
            setAutoRefresh(false);
            state.selectedUserId = null;
            state.selectedUserDetails = null;
            state.authStatus = { ...(state.authStatus || {}), authenticated: false, admin_name: null };
            render();
          },
        }),
      ]),
    ]),

    el("main", { className: "dash-main" }, [
      state.error ? el("div", { className: "alert alert-error", textContent: state.error }) : null,

      el("div", { className: "kpi-grid" }, [
        el("div", { className: "kpi-card" }, [
          el("div", { className: "kpi-label", textContent: "Total Users" }),
          el("div", { className: "kpi-value mono", textContent: String(ov.total_users) }),
        ]),
        el("div", { className: "kpi-card" }, [
          el("div", { className: "kpi-label", textContent: "Active Accounts" }),
          el("div", { className: "kpi-value mono", textContent: String(ov.active_users) }),
        ]),
        el("div", { className: "kpi-card" }, [
          el("div", { className: "kpi-label", textContent: "Banned / Blocked" }),
          el("div", { className: "kpi-value mono", textContent: String(ov.banned_users) }),
        ]),
        el("div", { className: "kpi-card" }, [
          el("div", { className: "kpi-label", textContent: "Total Chats" }),
          el("div", { className: "kpi-value mono", textContent: String(ov.total_conversations) }),
        ]),
        el("div", { className: "kpi-card" }, [
          el("div", { className: "kpi-label", textContent: "Total Messages" }),
          el("div", { className: "kpi-value mono", textContent: String(ov.total_messages) }),
        ]),
        el("div", { className: "kpi-card" }, [
          el("div", { className: "kpi-label", textContent: "AI Requests Today" }),
          el("div", { className: "kpi-value mono", textContent: String(ov.today_requests) }),
        ]),
      ]),

      el("div", { className: "tabs-bar" }, [
        el("div", { className: "tabs" }, [
          el("button", {
            type: "button",
            className: "tab-btn " + (state.activeTab === "users" ? "active" : ""),
            textContent: "Users & Bans",
            onClick: () => {
              state.activeTab = "users";
              render();
            },
          }),
          el("button", {
            type: "button",
            className: "tab-btn " + (state.activeTab === "activity" ? "active" : ""),
            textContent: "Global Activity Feed",
            onClick: () => {
              state.activeTab = "activity";
              render();
            },
          }),
        ]),
        state.activeTab === "users"
          ? el("div", { className: "filters" }, [
              (searchInput = el("input", {
                type: "search",
                className: "search-input",
                value: state.search,
                placeholder: "Search name or email...",
                onInput: (e) => {
                  state.search = e.target.value;
                },
                onKeydown: (e) => {
                  if (e.key === "Enter") {
                    refreshDashboardData().catch(() => {});
                  }
                },
              })),
              el(
                "select",
                {
                  className: "select-input",
                  onChange: (e) => {
                    state.statusFilter = e.target.value;
                    refreshDashboardData().catch(() => {});
                  },
                },
                [
                  el("option", { value: "all", selected: state.statusFilter === "all" ? "true" : null, textContent: "All Statuses" }),
                  el("option", { value: "active", selected: state.statusFilter === "active" ? "true" : null, textContent: "Active Only" }),
                  el("option", { value: "banned", selected: state.statusFilter === "banned" ? "true" : null, textContent: "Banned Only" }),
                ]
              ),
              el("button", {
                type: "button",
                className: "btn-sm j-cta",
                textContent: "Search",
                onClick: () => {
                  if (searchInput) state.search = searchInput.value;
                  refreshDashboardData().catch(() => {});
                },
              }),
            ])
          : null,
      ]),

      state.activeTab === "users" ? renderUsersTable() : renderActivityTable(),
    ]),

    renderUserDrawer(),
    renderBanModal(),
  ]);
}

function render() {
  const root = document.getElementById("app");
  if (!root) return;
  root.replaceChildren(adminToken ? renderDashboard() : renderAuthGate());
}

loadAuthStatus().catch((err) => {
  state.error = err.message || "Failed to initialize admin dashboard.";
  render();
});
`;

async function startAdminServer() {
  const app = express();
  app.use(express.json({ limit: "1mb" }));

  app.use((_req, res, next) => {
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self';"
    );
    res.setHeader("Cache-Control", "no-store");
    next();
  });

  app.get("/", (_req, res) => {
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.send(ADMIN_HTML);
  });

  app.get("/admin-assets/app.css", (_req, res) => {
    res.setHeader("Content-Type", "text/css; charset=utf-8");
    res.send(ADMIN_CSS);
  });

  app.get("/admin-assets/app.js", (_req, res) => {
    res.setHeader("Content-Type", "application/javascript; charset=utf-8");
    res.send(ADMIN_CLIENT_JS);
  });

  app.get("/admin-api/auth/status", (req, res) => {
    const envCreds = getEnvAdminCreds();
    const stored = getStoredAdminAuth();
    const admin = getAdminFromRequest(req);
    res.json({
      configured: Boolean(envCreds || stored),
      env_managed: Boolean(envCreds),
      authenticated: Boolean(admin),
      admin_name: admin?.name ?? null,
    });
  });

  app.post("/admin-api/auth/setup", (req, res) => {
    const envCreds = getEnvAdminCreds();
    if (envCreds) {
      res.status(403).json({ error: "Admin credentials are managed by environment variables." });
      return;
    }
    if (getStoredAdminAuth()) {
      res.status(403).json({ error: "Admin credentials have already been claimed. Please sign in." });
      return;
    }

    const name = String(req.body?.name || "").trim().slice(0, 60);
    const password = String(req.body?.password || "");
    if (name.length < 2) {
      res.status(400).json({ error: "Admin name must be at least 2 characters." });
      return;
    }
    if (password.length < 8 || password.length > 128) {
      res.status(400).json({ error: "Admin password must be between 8 and 128 characters." });
      return;
    }

    try {
      sqlite
        .prepare("INSERT INTO admin_portal_auth (id, name, password_hash, created_at) VALUES (1, ?, ?, ?)")
        .run(name, hashPassword(password), utcNow());
    } catch {
      res.status(403).json({ error: "Admin credentials have already been claimed. Please sign in." });
      return;
    }

    const token = createAdminSession(name);
    res.json({ token, admin_name: name });
  });

  app.post("/admin-api/auth/login", (req, res) => {
    const ip = req.ip || "127.0.0.1";
    const limit = checkLoginRateLimit(ip);
    if (!limit.allowed) {
      res.status(429).json({
        error: `Too many failed attempts. Try again in ${limit.retrySeconds}s.`,
      });
      return;
    }

    const name = String(req.body?.name || "").trim();
    const password = String(req.body?.password || "");
    if (!name || !password) {
      res.status(400).json({ error: "Admin name and password are required." });
      return;
    }

    const envCreds = getEnvAdminCreds();
    if (envCreds) {
      const ok = timingSafeTextEqual(name, envCreds.name) && timingSafeTextEqual(password, envCreds.password);
      if (!ok) {
        recordFailedLoginAttempt(ip);
        res.status(401).json({ error: "Invalid admin name or password." });
        return;
      }
      clearFailedLoginAttempts(ip);
      const token = createAdminSession(envCreds.name);
      res.json({ token, admin_name: envCreds.name });
      return;
    }

    const stored = getStoredAdminAuth();
    if (!stored) {
      res.status(400).json({ error: "Admin credentials have not been set up yet." });
      return;
    }

    const nameOk = timingSafeTextEqual(name, stored.name);
    const passOk = verifyPassword(password, stored.password_hash);
    if (!nameOk || !passOk) {
      recordFailedLoginAttempt(ip);
      res.status(401).json({ error: "Invalid admin name or password." });
      return;
    }

    clearFailedLoginAttempts(ip);
    const token = createAdminSession(stored.name);
    res.json({ token, admin_name: stored.name });
  });

  app.post("/admin-api/auth/logout", (req, res) => {
    const admin = getAdminFromRequest(req);
    if (admin) {
      adminSessions.delete(admin.tokenHash);
    }
    res.json({ ok: true });
  });

  function requireAdmin(req: express.Request, res: express.Response): { name: string; tokenHash: string } | null {
    const admin = getAdminFromRequest(req);
    if (!admin) {
      res.status(401).json({ error: "Admin authentication required." });
      return null;
    }
    return admin;
  }

  app.get("/admin-api/overview", (req, res) => {
    if (!requireAdmin(req, res)) return;
    const today = utcDay();
    const totalUsers = (sqlite.prepare("SELECT COUNT(*) AS cnt FROM users").get() as { cnt: number }).cnt;
    const bannedUsers = (
      sqlite.prepare("SELECT COUNT(*) AS cnt FROM users WHERE COALESCE(is_banned, 0) = 1").get() as { cnt: number }
    ).cnt;
    const totalConversations = (sqlite.prepare("SELECT COUNT(*) AS cnt FROM conversations").get() as { cnt: number })
      .cnt;
    const totalMessages = (sqlite.prepare("SELECT COUNT(*) AS cnt FROM messages").get() as { cnt: number }).cnt;
    const todayRequests = (
      sqlite.prepare("SELECT COALESCE(SUM(count), 0) AS total FROM usage_daily WHERE day = ?").get(today) as {
        total: number;
      }
    ).total;
    const totalGames = (sqlite.prepare("SELECT COUNT(*) AS cnt FROM games").get() as { cnt: number }).cnt;

    res.json({
      total_users: totalUsers,
      active_users: Math.max(0, totalUsers - bannedUsers),
      banned_users: bannedUsers,
      total_conversations: totalConversations,
      total_messages: totalMessages,
      today_requests: todayRequests,
      total_games: totalGames,
      daily_limit: DAILY_FREE_LIMIT,
    });
  });

  app.get("/admin-api/users", (req, res) => {
    if (!requireAdmin(req, res)) return;
    const q = String(req.query.q || "").trim().slice(0, 100);
    const status = String(req.query.status || "all").trim();
    const today = utcDay();

    const conditions: string[] = [];
    const params: Array<string | number> = [today];

    if (q) {
      const pattern = `%${escapeSqlLike(q)}%`;
      conditions.push("(u.name LIKE ? ESCAPE '\\' OR u.email LIKE ? ESCAPE '\\')");
      params.push(pattern, pattern);
    }
    if (status === "active") {
      conditions.push("COALESCE(u.is_banned, 0) = 0");
    } else if (status === "banned") {
      conditions.push("COALESCE(u.is_banned, 0) = 1");
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const rows = sqlite
      .prepare(
        `SELECT u.id, u.name, u.email, u.role, COALESCE(u.plan, 'free') AS plan,
                COALESCE(u.game_studio_unlocked, 0) AS game_studio_unlocked,
                COALESCE(u.email_verified, 0) AS email_verified,
                COALESCE(u.is_banned, 0) AS is_banned,
                COALESCE(u.banned_reason, '') AS banned_reason,
                u.banned_at,
                u.last_active_at,
                u.created_at,
                COALESCE(d.count, 0) AS today_used,
                COALESCE(d.tokens_used, 0) AS today_tokens,
                COALESCE(d.images_used, 0) AS today_images,
                (SELECT COUNT(*) FROM conversations c WHERE c.user_id = u.id) AS conversations_count,
                (SELECT COUNT(*) FROM messages m JOIN conversations c ON c.id = m.conversation_id WHERE c.user_id = u.id) AS messages_count,
                (SELECT COUNT(*) FROM games g WHERE g.user_id = u.id) AS games_count
         FROM users u
         LEFT JOIN usage_daily d ON d.user_id = u.id AND d.day = ?
         ${whereClause}
         ORDER BY u.id ASC`
      )
      .all(...params);

    res.json({ users: rows });
  });

  app.get("/admin-api/users/:id/details", (req, res) => {
    if (!requireAdmin(req, res)) return;
    const userId = Number(req.params.id);
    if (!Number.isInteger(userId) || userId <= 0) {
      res.status(400).json({ error: "Invalid user ID." });
      return;
    }

    const user = sqlite
      .prepare(
        `SELECT id, name, email, role,
                COALESCE(email_verified, 0) AS email_verified,
                COALESCE(is_banned, 0) AS is_banned,
                COALESCE(banned_reason, '') AS banned_reason,
                banned_at, last_active_at, created_at
         FROM users WHERE id = ?`
      )
      .get(userId);
    if (!user) {
      res.status(404).json({ error: "User not found." });
      return;
    }

    const conversations = sqlite
      .prepare(
        `SELECT c.id, c.title, c.created_at, c.updated_at,
                (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id) AS message_count
         FROM conversations c
         WHERE c.user_id = ?
         ORDER BY c.id DESC`
      )
      .all(userId);

    const activity_logs = sqlite
      .prepare(
        `SELECT id, timestamp, actor, action, target, status, details
         FROM audit_logs
         WHERE user_id = ?
         ORDER BY id DESC
         LIMIT 120`
      )
      .all(userId);

    const daily_usage = sqlite
      .prepare("SELECT day, count FROM usage_daily WHERE user_id = ? ORDER BY day DESC LIMIT 14")
      .all(userId);

    res.json({ user, conversations, activity_logs, daily_usage });
  });

  app.get("/admin-api/conversations/:id/messages", (req, res) => {
    if (!requireAdmin(req, res)) return;
    const convId = Number(req.params.id);
    if (!Number.isInteger(convId) || convId <= 0) {
      res.status(400).json({ error: "Invalid conversation ID." });
      return;
    }

    const conversation = sqlite
      .prepare("SELECT id, title, user_id, created_at, updated_at FROM conversations WHERE id = ?")
      .get(convId);
    if (!conversation) {
      res.status(404).json({ error: "Conversation not found." });
      return;
    }

    const rows = sqlite
      .prepare("SELECT id, conversation_id, role, content, language, timestamp FROM messages WHERE conversation_id = ? ORDER BY id ASC LIMIT 300")
      .all(convId);

    res.json({ conversation, messages: rows });
  });

  app.post("/admin-api/users/:id/ban", (req, res) => {
    const admin = requireAdmin(req, res);
    if (!admin) return;
    const userId = Number(req.params.id);
    if (!Number.isInteger(userId) || userId <= 0) {
      res.status(400).json({ error: "Invalid user ID." });
      return;
    }

    const target = sqlite.prepare("SELECT id, email FROM users WHERE id = ?").get(userId) as
      | { id: number; email: string }
      | undefined;
    if (!target) {
      res.status(404).json({ error: "User not found." });
      return;
    }

    const banned = Boolean(req.body?.banned);
    const reason = String(req.body?.reason || "").trim().slice(0, 200);
    const now = utcNow();

    if (banned) {
      sqlite
        .prepare("UPDATE users SET is_banned = 1, banned_reason = ?, banned_at = ? WHERE id = ?")
        .run(reason, now, userId);
      sqlite.prepare("DELETE FROM sessions WHERE user_id = ?").run(userId);
      sqlite
        .prepare(
          "INSERT INTO audit_logs (user_id, timestamp, actor, action, target, status, details) VALUES (?, ?, ?, ?, ?, ?, ?)"
        )
        .run(userId, now, `admin:${admin.name}`, "admin_ban_user", target.email, "BANNED", reason || "Banned by host admin");
    } else {
      sqlite
        .prepare("UPDATE users SET is_banned = 0, banned_reason = '', banned_at = NULL WHERE id = ?")
        .run(userId);
      sqlite
        .prepare(
          "INSERT INTO audit_logs (user_id, timestamp, actor, action, target, status, details) VALUES (?, ?, ?, ?, ?, ?, ?)"
        )
        .run(userId, now, `admin:${admin.name}`, "admin_unban_user", target.email, "OK", "Ban lifted by host admin");
    }

    res.json({ ok: true, user_id: userId, is_banned: banned ? 1 : 0 });
  });

  app.post("/admin-api/users/:id/revoke-sessions", (req, res) => {
    const admin = requireAdmin(req, res);
    if (!admin) return;
    const userId = Number(req.params.id);
    if (!Number.isInteger(userId) || userId <= 0) {
      res.status(400).json({ error: "Invalid user ID." });
      return;
    }
    const target = sqlite.prepare("SELECT id, email FROM users WHERE id = ?").get(userId) as
      | { id: number; email: string }
      | undefined;
    if (!target) {
      res.status(404).json({ error: "User not found." });
      return;
    }

    sqlite.prepare("DELETE FROM sessions WHERE user_id = ?").run(userId);
    sqlite
      .prepare(
        "INSERT INTO audit_logs (user_id, timestamp, actor, action, target, status, details) VALUES (?, ?, ?, ?, ?, ?, ?)"
      )
      .run(userId, utcNow(), `admin:${admin.name}`, "admin_revoke_sessions", target.email, "OK", "Active sessions terminated");

    res.json({ ok: true });
  });

  app.post("/admin-api/users/:id/plan", (req, res) => {
    const admin = requireAdmin(req, res);
    if (!admin) return;
    const userId = Number(req.params.id);
    if (!Number.isInteger(userId) || userId <= 0) {
      res.status(400).json({ error: "Invalid user ID." });
      return;
    }
    const nextPlan = String(req.body?.plan || "").trim().toLowerCase();
    if (nextPlan !== "free" && nextPlan !== "pro") {
      res.status(400).json({ error: "Plan must be 'free' or 'pro'." });
      return;
    }
    const target = sqlite.prepare("SELECT id, email FROM users WHERE id = ?").get(userId) as
      | { id: number; email: string }
      | undefined;
    if (!target) {
      res.status(404).json({ error: "User not found." });
      return;
    }
    sqlite.prepare("UPDATE users SET plan = ? WHERE id = ?").run(nextPlan, userId);
    sqlite
      .prepare(
        "INSERT INTO audit_logs (user_id, timestamp, actor, action, target, status, details) VALUES (?, ?, ?, ?, ?, ?, ?)"
      )
      .run(userId, utcNow(), `admin:${admin.name}`, "admin_set_plan", target.email, "OK", `plan=${nextPlan}`);

    res.json({ ok: true, user_id: userId, plan: nextPlan });
  });

  app.post("/admin-api/users/:id/game-studio", (req, res) => {
    const admin = requireAdmin(req, res);
    if (!admin) return;
    const userId = Number(req.params.id);
    if (!Number.isInteger(userId) || userId <= 0) {
      res.status(400).json({ error: "Invalid user ID." });
      return;
    }
    const unlocked = Boolean(req.body?.unlocked);
    const target = sqlite.prepare("SELECT id, email FROM users WHERE id = ?").get(userId) as
      | { id: number; email: string }
      | undefined;
    if (!target) {
      res.status(404).json({ error: "User not found." });
      return;
    }
    sqlite.prepare("UPDATE users SET game_studio_unlocked = ? WHERE id = ?").run(unlocked ? 1 : 0, userId);
    sqlite
      .prepare(
        "INSERT INTO audit_logs (user_id, timestamp, actor, action, target, status, details) VALUES (?, ?, ?, ?, ?, ?, ?)"
      )
      .run(
        userId,
        utcNow(),
        `admin:${admin.name}`,
        unlocked ? "admin_unlock_game_studio" : "admin_lock_game_studio",
        target.email,
        "OK",
        `game_studio_unlocked=${unlocked}`
      );
    res.json({ ok: true, user_id: userId, game_studio_unlocked: unlocked });
  });

  app.get("/admin-api/activity", (req, res) => {
    if (!requireAdmin(req, res)) return;
    const logs = sqlite
      .prepare(
        `SELECT a.id, a.timestamp, a.actor, a.action, a.target, a.status, a.details,
                u.name AS user_name, u.email AS user_email
         FROM audit_logs a
         LEFT JOIN users u ON u.id = a.user_id
         ORDER BY a.id DESC
         LIMIT 150`
      )
      .all();
    res.json({ logs });
  });

  const httpServer = http.createServer(app);
  httpServer.listen(ADMIN_PORT, ADMIN_HOST, () => {
    console.log("");
    console.log("=========================================================");
    console.log("  OTen Host Admin Dashboard (Terminal-Only Localhost)");
    console.log(`  URL: http://${ADMIN_HOST}:${ADMIN_PORT}`);
    console.log(`  DB : ${DB_PATH}`);
    console.log("=========================================================");
    console.log("");
  });
}

startAdminServer();
