import crypto from "node:crypto";
import type { DatabaseSync } from "node:sqlite";

export type ErrorSeverity = "critical" | "error" | "warning";
export type ErrorSource = "backend" | "frontend" | "ai" | "worker";

export interface ErrorEventInput {
  severity?: ErrorSeverity;
  source?: ErrorSource;
  component?: string;
  message: string;
  stack?: string;
  route?: string;
  method?: string;
  statusCode?: number | null;
  requestId?: string;
}

export interface ErrorEventRecord {
  id: number;
  fingerprint: string;
  severity: ErrorSeverity;
  source: ErrorSource;
  component: string;
  message: string;
  stack: string;
  route: string;
  method: string;
  status_code: number | null;
  last_request_id: string;
  occurrence_count: number;
  is_resolved: number;
  first_seen_at: string;
  last_seen_at: string;
  resolved_at: string | null;
}

export interface ErrorMonitoringSummary {
  open_count: number;
  total_events: number;
  recurring_count: number;
  critical_open_count: number;
  last_24h_count: number;
}

function nowUtc(): string {
  return new Date().toISOString().replace("T", " ").slice(0, 19) + " UTC";
}

export function redactSensitiveText(input: unknown, maxLen = 1800): string {
  let text = String(input ?? "");
  if (!text) return "";

  text = text
    // Embedded credentials in URLs
    .replace(/([a-zA-Z][a-zA-Z0-9+.-]*:\/\/)[^:@\s/]+:[^@\s/]+@/g, "$1[REDACTED]@")
    // Bearer / Basic authorization headers or token values
    .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9\-._~+/]+=*/gi, "$1 [REDACTED]")
    // Google API keys
    .replace(/\bAIza[0-9A-Za-z_-]{16,}\b/g, "[REDACTED_KEY]")
    // OpenAI / Anthropic / Stripe secret tokens
    .replace(/\bsk-(?:live|test|proj|ant)?[A-Za-z0-9_-]{14,}\b/g, "[REDACTED_KEY]")
    // GitHub tokens
    .replace(/\bgh[pousr]_[A-Za-z0-9_]{16,}\b/g, "[REDACTED_TOKEN]")
    // JWTs
    .replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{6,}\b/g, "[REDACTED_JWT]")
    // Key-value secrets in JSON, headers, or logs
    .replace(
      /("?(?:password|passwd|secret|api[_-]?key|access[_-]?token|refresh[_-]?token|id[_-]?token|admin[_-]?token|session[_-]?token|authorization|cookie|set-cookie|client_secret|private_key)"?\s*[:=]\s*"?)([^"\s,&;\n\r}]+)/gi,
      "$1[REDACTED]"
    )
    // Query string sensitive params
    .replace(
      /([?&](?:key|token|secret|password|passwd|code|access_token|refresh_token|id_token|state)=)([^&\s#]+)/gi,
      "$1[REDACTED]"
    );

  if (text.length > maxLen) {
    text = `${text.slice(0, maxLen)}…[truncated]`;
  }
  return text;
}

export function computeErrorFingerprint(
  component: string,
  message: string,
  route?: string | null,
  source = "backend"
): string {
  const firstLine = redactSensitiveText(message, 260)
    .split(/\r?\n/)[0]
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, ":uuid")
    .replace(/\b[0-9]{2,}\b/g, ":num")
    .trim()
    .toLowerCase();
  const normalizedRoute = String(route || "")
    .split("?")[0]
    .replace(/\/\d+\b/g, "/:id")
    .trim()
    .toLowerCase();
  const raw = `${source}|${component.trim().toLowerCase()}|${normalizedRoute}|${firstLine}`;
  return crypto.createHash("sha256").update(raw).digest("hex").slice(0, 16);
}

export function initErrorMonitoringTable(sqlite: DatabaseSync): void {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS error_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      fingerprint TEXT NOT NULL UNIQUE,
      severity TEXT NOT NULL DEFAULT 'error',
      source TEXT NOT NULL DEFAULT 'backend',
      component TEXT NOT NULL DEFAULT 'server',
      message TEXT NOT NULL,
      stack TEXT NOT NULL DEFAULT '',
      route TEXT NOT NULL DEFAULT '',
      method TEXT NOT NULL DEFAULT '',
      status_code INTEGER,
      last_request_id TEXT NOT NULL DEFAULT '',
      occurrence_count INTEGER NOT NULL DEFAULT 1,
      is_resolved INTEGER NOT NULL DEFAULT 0,
      first_seen_at TEXT NOT NULL,
      last_seen_at TEXT NOT NULL,
      resolved_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_error_events_last_seen ON error_events(last_seen_at DESC);
    CREATE INDEX IF NOT EXISTS idx_error_events_resolved ON error_events(is_resolved, last_seen_at DESC);
  `);
}

function severityRank(s: ErrorSeverity): number {
  if (s === "critical") return 3;
  if (s === "error") return 2;
  return 1;
}

export function recordErrorEvent(
  sqlite: DatabaseSync,
  input: ErrorEventInput
): { id: number; fingerprint: string; occurrence_count: number; is_recurring: boolean } {
  const severity: ErrorSeverity =
    input.severity === "critical" || input.severity === "warning" ? input.severity : "error";
  const source: ErrorSource =
    input.source === "frontend" || input.source === "ai" || input.source === "worker" ? input.source : "backend";
  const component = redactSensitiveText(input.component || "server", 80) || "server";
  const cleanMessage = redactSensitiveText(input.message || "Unexpected error", 800) || "Unexpected error";
  const cleanStack = redactSensitiveText(input.stack || "", 2200);
  const cleanRoute = redactSensitiveText((input.route || "").split("?")[0], 200);
  const cleanMethod = String(input.method || "").toUpperCase().slice(0, 12);
  const cleanReqId = redactSensitiveText(input.requestId || "", 64);
  const statusCode =
    typeof input.statusCode === "number" && Number.isInteger(input.statusCode) ? input.statusCode : null;

  const fingerprint = computeErrorFingerprint(component, cleanMessage, cleanRoute, source);
  const ts = nowUtc();

  const existing = sqlite
    .prepare("SELECT id, severity, occurrence_count, stack FROM error_events WHERE fingerprint = ?")
    .get(fingerprint) as
    | { id: number; severity: ErrorSeverity; occurrence_count: number; stack: string }
    | undefined;

  if (existing) {
    const nextCount = Number(existing.occurrence_count || 1) + 1;
    const nextSeverity =
      severityRank(severity) >= severityRank(existing.severity) ? severity : existing.severity;
    const nextStack = cleanStack || existing.stack || "";
    sqlite
      .prepare(
        `UPDATE error_events
         SET severity = ?,
             message = ?,
             stack = ?,
             route = CASE WHEN ? <> '' THEN ? ELSE route END,
             method = CASE WHEN ? <> '' THEN ? ELSE method END,
             status_code = COALESCE(?, status_code),
             last_request_id = ?,
             occurrence_count = ?,
             is_resolved = 0,
             resolved_at = NULL,
             last_seen_at = ?
         WHERE id = ?`
      )
      .run(
        nextSeverity,
        cleanMessage,
        nextStack,
        cleanRoute,
        cleanRoute,
        cleanMethod,
        cleanMethod,
        statusCode,
        cleanReqId,
        nextCount,
        ts,
        existing.id
      );
    return {
      id: existing.id,
      fingerprint,
      occurrence_count: nextCount,
      is_recurring: nextCount >= 2,
    };
  }

  const ins = sqlite
    .prepare(
      `INSERT INTO error_events (
        fingerprint, severity, source, component, message, stack, route, method,
        status_code, last_request_id, occurrence_count, is_resolved, first_seen_at, last_seen_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0, ?, ?)`
    )
    .run(
      fingerprint,
      severity,
      source,
      component,
      cleanMessage,
      cleanStack,
      cleanRoute,
      cleanMethod,
      statusCode,
      cleanReqId,
      ts,
      ts
    );

  // Keep storage bounded to latest 500 error signatures
  sqlite.exec(
    `DELETE FROM error_events
     WHERE id NOT IN (SELECT id FROM error_events ORDER BY is_resolved ASC, last_seen_at DESC LIMIT 500)`
  );

  return {
    id: Number(ins.lastInsertRowid),
    fingerprint,
    occurrence_count: 1,
    is_recurring: false,
  };
}

export function listErrorEvents(
  sqlite: DatabaseSync,
  filters?: {
    status?: "all" | "open" | "resolved";
    severity?: "all" | ErrorSeverity;
    source?: "all" | ErrorSource;
    q?: string;
    limit?: number;
  }
): ErrorEventRecord[] {
  const status = filters?.status || "all";
  const severity = filters?.severity || "all";
  const source = filters?.source || "all";
  const q = String(filters?.q || "").trim().toLowerCase();
  const limit = Math.min(Math.max(Number(filters?.limit || 100), 1), 250);

  const clauses: string[] = [];
  const params: Array<string | number> = [];
  if (status === "open") {
    clauses.push("is_resolved = 0");
  } else if (status === "resolved") {
    clauses.push("is_resolved = 1");
  }
  if (severity === "critical" || severity === "error" || severity === "warning") {
    clauses.push("severity = ?");
    params.push(severity);
  }
  if (source === "backend" || source === "frontend" || source === "ai" || source === "worker") {
    clauses.push("source = ?");
    params.push(source);
  }
  if (q) {
    clauses.push("(LOWER(message) LIKE ? OR LOWER(component) LIKE ? OR LOWER(route) LIKE ?)");
    const like = `%${q}%`;
    params.push(like, like, like);
  }

  const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
  params.push(limit);

  return sqlite
    .prepare(
      `SELECT id, fingerprint, severity, source, component, message, stack, route, method,
              status_code, last_request_id, occurrence_count, is_resolved, first_seen_at, last_seen_at, resolved_at
       FROM error_events
       ${where}
       ORDER BY is_resolved ASC, last_seen_at DESC, id DESC
       LIMIT ?`
    )
    .all(...params) as unknown as ErrorEventRecord[];
}

export function getErrorMonitoringSummary(sqlite: DatabaseSync): ErrorMonitoringSummary {
  const cutoff24h = new Date(Date.now() - 24 * 3600 * 1000).toISOString().replace("T", " ").slice(0, 19) + " UTC";
  const row = sqlite
    .prepare(
      `SELECT
        COUNT(*) AS total_events,
        COALESCE(SUM(CASE WHEN is_resolved = 0 THEN 1 ELSE 0 END), 0) AS open_count,
        COALESCE(SUM(CASE WHEN is_resolved = 0 AND occurrence_count >= 2 THEN 1 ELSE 0 END), 0) AS recurring_count,
        COALESCE(SUM(CASE WHEN is_resolved = 0 AND severity = 'critical' THEN 1 ELSE 0 END), 0) AS critical_open_count,
        COALESCE(SUM(CASE WHEN last_seen_at >= ? THEN 1 ELSE 0 END), 0) AS last_24h_count
       FROM error_events`
    )
    .get(cutoff24h) as unknown as ErrorMonitoringSummary | undefined;

  return {
    total_events: Number(row?.total_events || 0),
    open_count: Number(row?.open_count || 0),
    recurring_count: Number(row?.recurring_count || 0),
    critical_open_count: Number(row?.critical_open_count || 0),
    last_24h_count: Number(row?.last_24h_count || 0),
  };
}

export function resolveErrorEvent(sqlite: DatabaseSync, id: number, resolved = true): boolean {
  const ts = resolved ? nowUtc() : null;
  const info = sqlite
    .prepare("UPDATE error_events SET is_resolved = ?, resolved_at = ? WHERE id = ?")
    .run(resolved ? 1 : 0, ts, id);
  return Number(info.changes || 0) > 0;
}

export function clearErrorEvents(sqlite: DatabaseSync, mode: "resolved" | "all" = "resolved"): number {
  const info =
    mode === "all"
      ? sqlite.prepare("DELETE FROM error_events").run()
      : sqlite.prepare("DELETE FROM error_events WHERE is_resolved = 1").run();
  return Number(info.changes || 0);
}
