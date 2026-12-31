import fs from "node:fs";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { getErrorMonitoringSummary, type ErrorMonitoringSummary } from "./errorMonitor.ts";
import { getModelCooldown, toPublicOtenModelId } from "./otexAgentClient.ts";

export type HealthComponentStatus = "healthy" | "degraded" | "unhealthy" | "unconfigured" | "unreachable";

export interface ApiMetricSample {
  method: string;
  path: string;
  statusCode: number;
  durationMs: number;
  timestamp: number;
}

const MAX_API_SAMPLES = 500;
const apiSamples: ApiMetricSample[] = [];
let totalApiRequestsSinceBoot = 0;
let totalApi5xxSinceBoot = 0;
let lastApi5xxAt: string | null = null;

export function recordApiMetric(sample: ApiMetricSample): void {
  totalApiRequestsSinceBoot += 1;
  if (sample.statusCode >= 500) {
    totalApi5xxSinceBoot += 1;
    lastApi5xxAt = new Date(sample.timestamp).toISOString().replace("T", " ").slice(0, 19) + " UTC";
  }
  apiSamples.push(sample);
  if (apiSamples.length > MAX_API_SAMPLES) {
    apiSamples.splice(0, apiSamples.length - MAX_API_SAMPLES);
  }
}

export function resetApiMetricsForTest(): void {
  apiSamples.length = 0;
  totalApiRequestsSinceBoot = 0;
  totalApi5xxSinceBoot = 0;
  lastApi5xxAt = null;
}

export function getApiTelemetrySnapshot() {
  const durations = apiSamples.map((s) => s.durationMs).sort((a, b) => a - b);
  const count = durations.length;
  const avgMs = count > 0 ? Math.round(durations.reduce((a, b) => a + b, 0) / count) : 0;
  const p95Idx = count > 0 ? Math.min(count - 1, Math.floor(count * 0.95)) : 0;
  const p95Ms = count > 0 ? Math.round(durations[p95Idx]) : 0;
  const windowErrors5xx = apiSamples.filter((s) => s.statusCode >= 500).length;
  const windowErrors4xx = apiSamples.filter((s) => s.statusCode >= 400 && s.statusCode < 500).length;

  return {
    total_requests_since_boot: totalApiRequestsSinceBoot,
    total_5xx_since_boot: totalApi5xxSinceBoot,
    window_sample_size: count,
    window_errors_5xx: windowErrors5xx,
    window_errors_4xx: windowErrors4xx,
    avg_latency_ms: avgMs,
    p95_latency_ms: p95Ms,
    last_5xx_at: lastApi5xxAt,
  };
}

export function initSystemHealthTable(sqlite: DatabaseSync): void {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS service_health_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      checked_at TEXT NOT NULL,
      overall_status TEXT NOT NULL,
      api_p95_ms INTEGER NOT NULL DEFAULT 0,
      db_latency_ms INTEGER NOT NULL DEFAULT 0,
      ai_status TEXT NOT NULL DEFAULT 'unconfigured',
      db_status TEXT NOT NULL DEFAULT 'healthy',
      firebase_status TEXT NOT NULL DEFAULT 'unconfigured',
      open_errors INTEGER NOT NULL DEFAULT 0,
      details_json TEXT NOT NULL DEFAULT '{}'
    );
    CREATE INDEX IF NOT EXISTS idx_service_health_checked_at ON service_health_history(checked_at DESC);
  `);
}

function nowUtc(): string {
  return new Date().toISOString().replace("T", " ").slice(0, 19) + " UTC";
}

function safeTableCount(sqlite: DatabaseSync, tableName: string): number {
  try {
    const row = sqlite.prepare(`SELECT COUNT(*) AS cnt FROM ${tableName}`).get() as { cnt: number } | undefined;
    return Number(row?.cnt || 0);
  } catch {
    return 0;
  }
}

export interface SystemHealthCheckOptions {
  sqlite: DatabaseSync;
  dataDir: string;
  projectRoot: string;
  apiKeyConfigured: boolean;
  keySource: string;
  defaultAiModel: string;
  ollamaBaseUrl: string;
  probeAi?: boolean;
  probeAiFn?: () => Promise<{ ok: boolean; latencyMs: number; model: string; error?: string }>;
  firebaseCheckFn?: (config: { projectId: string; apiKey: string; databaseId: string }) => Promise<{
    status: HealthComponentStatus;
    latencyMs: number;
    detail: string;
  }>;
  ollamaCheckFn?: (baseUrl: string) => Promise<{ reachable: boolean; modelsCount: number; latencyMs: number; error?: string }>;
  workers?: {
    activeTerminalProcesses: number;
    sandboxFiles: number;
    sandboxBytes: number;
    inflightOtexRequests: number;
    cachedOtexResponses: number;
    activeBuildRuns: number;
    failedResumableBuilds: number;
    backgroundTimersActive: number;
  };
  pluginsConfigured?: {
    github: boolean;
    canva: boolean;
    spotify: boolean;
    smtp: boolean;
    stripe: boolean;
    paypal: boolean;
  };
  persistSnapshot?: boolean;
}

export interface SystemHealthReport {
  checked_at: string;
  overall_status: "healthy" | "degraded" | "unhealthy";
  backend: {
    status: HealthComponentStatus;
    uptime_seconds: number;
    node_version: string;
    memory_rss_mb: number;
    heap_used_mb: number;
    heap_total_mb: number;
    api_metrics: ReturnType<typeof getApiTelemetrySnapshot>;
  };
  database: {
    status: HealthComponentStatus;
    latency_ms: number;
    journal_mode: string;
    db_size_mb: number;
    counts: {
      users: number;
      conversations: number;
      messages: number;
      otex_projects: number;
      otex_files: number;
      otex_build_runs: number;
      error_events: number;
    };
  };
  firebase: {
    status: HealthComponentStatus;
    configured: boolean;
    project_id: string | null;
    database_id: string | null;
    latency_ms: number | null;
    detail: string;
  };
  ai: {
    status: HealthComponentStatus;
    key_configured: boolean;
    key_source: string;
    default_model: string;
    models: Array<{
      id: string;
      status: "ready" | "cooldown" | "unconfigured";
      cooldown_remaining_sec: number;
      cooldown_reason: string | null;
    }>;
    live_probe: {
      executed: boolean;
      ok: boolean | null;
      latency_ms: number | null;
      model: string | null;
      error: string | null;
    };
    ollama: {
      base_url: string;
      reachable: boolean;
      models_count: number;
      latency_ms: number | null;
      detail: string;
    };
  };
  plugins: {
    providers: Array<{
      id: string;
      label: string;
      configured: boolean;
      connected_users: number;
      status: "configured" | "active" | "unconfigured";
    }>;
  };
  workers: {
    status: HealthComponentStatus;
    active_terminal_processes: number;
    sandbox_files: number;
    sandbox_mb: number;
    inflight_otex_requests: number;
    cached_otex_responses: number;
    active_build_runs: number;
    failed_resumable_builds: number;
    background_timers_active: number;
  };
  errors: ErrorMonitoringSummary;
  history: Array<{
    id: number;
    checked_at: string;
    overall_status: string;
    api_p95_ms: number;
    db_latency_ms: number;
    ai_status: string;
    db_status: string;
    firebase_status: string;
    open_errors: number;
  }>;
}

async function defaultFirebaseCheck(cfg: { projectId: string; apiKey: string; databaseId: string }): Promise<{
  status: HealthComponentStatus;
  latencyMs: number;
  detail: string;
}> {
  const started = Date.now();
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/${encodeURIComponent(cfg.databaseId || "(default)")}/documents/_oten_health?key=${encodeURIComponent(cfg.apiKey)}`;
  try {
    const resp = await fetch(url, {
      method: "GET",
      signal: AbortSignal.timeout(2500),
    });
    const latencyMs = Date.now() - started;
    // 200, 401, 403, 404 all confirm Firestore REST endpoint is reachable & responding
    if (resp.status < 500) {
      return { status: "healthy", latencyMs, detail: `Firestore API reachable (HTTP ${resp.status})` };
    }
    return { status: "degraded", latencyMs, detail: `Firestore returned HTTP ${resp.status}` };
  } catch (err) {
    return {
      status: "unreachable",
      latencyMs: Date.now() - started,
      detail: err instanceof Error ? err.message : "Failed to reach Firestore API",
    };
  }
}

async function defaultOllamaCheck(baseUrl: string): Promise<{
  reachable: boolean;
  modelsCount: number;
  latencyMs: number;
  error?: string;
}> {
  const started = Date.now();
  try {
    const resp = await fetch(`${baseUrl.replace(/\/+$/, "")}/api/tags`, {
      signal: AbortSignal.timeout(1000),
    });
    const latencyMs = Date.now() - started;
    if (!resp.ok) {
      return { reachable: false, modelsCount: 0, latencyMs, error: `HTTP ${resp.status}` };
    }
    const data = (await resp.json().catch(() => ({}))) as { models?: unknown[] };
    return {
      reachable: true,
      modelsCount: Array.isArray(data.models) ? data.models.length : 0,
      latencyMs,
    };
  } catch (err) {
    return {
      reachable: false,
      modelsCount: 0,
      latencyMs: Date.now() - started,
      error: err instanceof Error ? err.message : "Not running",
    };
  }
}

export async function collectSystemHealthReport(opts: SystemHealthCheckOptions): Promise<SystemHealthReport> {
  const checkedAt = nowUtc();

  // 1. Database real check
  let dbStatus: HealthComponentStatus = "healthy";
  let dbLatencyMs = 0;
  let journalMode = "unknown";
  let dbSizeBytes = 0;
  const dbPath = path.resolve(opts.dataDir, "oten_web.db");
  try {
    const t0 = performance.now();
    opts.sqlite.prepare("SELECT 1 AS ok").get();
    dbLatencyMs = Math.max(0, Math.round((performance.now() - t0) * 100) / 100);
    const jm = opts.sqlite.prepare("PRAGMA journal_mode").get() as { journal_mode?: string } | undefined;
    journalMode = String(jm?.journal_mode || "unknown");
    for (const suffix of ["", "-wal", "-shm"]) {
      const p = `${dbPath}${suffix}`;
      if (fs.existsSync(p)) {
        dbSizeBytes += fs.statSync(p).size;
      }
    }
  } catch {
    dbStatus = "unhealthy";
  }

  const dbCounts = {
    users: safeTableCount(opts.sqlite, "users"),
    conversations: safeTableCount(opts.sqlite, "conversations"),
    messages: safeTableCount(opts.sqlite, "messages"),
    otex_projects: safeTableCount(opts.sqlite, "otex_projects"),
    otex_files: safeTableCount(opts.sqlite, "otex_project_files"),
    otex_build_runs: safeTableCount(opts.sqlite, "otex_build_runs"),
    error_events: safeTableCount(opts.sqlite, "error_events"),
  };

  // 2. Backend & API telemetry
  const mem = process.memoryUsage();
  const apiMetrics = getApiTelemetrySnapshot();
  const backendStatus: HealthComponentStatus =
    apiMetrics.window_errors_5xx >= 5 ? "degraded" : "healthy";

  // 3. Firebase config & real connectivity probe
  let firebaseReport: SystemHealthReport["firebase"] = {
    status: "unconfigured",
    configured: false,
    project_id: null,
    database_id: null,
    latency_ms: null,
    detail: "firebase-applet-config.json not found or incomplete.",
  };
  const fbConfigPath = path.resolve(opts.projectRoot, "firebase-applet-config.json");
  let fbCfg: { projectId?: string; apiKey?: string; firestoreDatabaseId?: string } = {};
  let fbJsonError = false;
  if (fs.existsSync(fbConfigPath)) {
    try {
      fbCfg = JSON.parse(fs.readFileSync(fbConfigPath, "utf-8")) as typeof fbCfg;
    } catch {
      fbJsonError = true;
    }
  }
  const resolvedFbProjectId = String(
    process.env.VITE_FIREBASE_PROJECT_ID || process.env.FIREBASE_PROJECT_ID || fbCfg.projectId || ""
  ).trim();
  const resolvedFbApiKey = String(
    process.env.VITE_FIREBASE_API_KEY || process.env.FIREBASE_API_KEY || fbCfg.apiKey || ""
  ).trim();
  const resolvedFbDatabaseId = String(
    process.env.VITE_FIREBASE_DATABASE_ID || process.env.FIREBASE_DATABASE_ID || fbCfg.firestoreDatabaseId || "(default)"
  ).trim() || "(default)";

  if (fbJsonError && !resolvedFbProjectId) {
    firebaseReport = {
      status: "degraded",
      configured: false,
      project_id: null,
      database_id: null,
      latency_ms: null,
      detail: "Invalid firebase-applet-config.json.",
    };
  } else if (resolvedFbProjectId && resolvedFbApiKey && !resolvedFbProjectId.startsWith("YOUR_")) {
    const probe = await (opts.firebaseCheckFn ?? defaultFirebaseCheck)({
      projectId: resolvedFbProjectId,
      apiKey: resolvedFbApiKey,
      databaseId: resolvedFbDatabaseId,
    });
    firebaseReport = {
      status: probe.status,
      configured: true,
      project_id: resolvedFbProjectId,
      database_id: resolvedFbDatabaseId,
      latency_ms: probe.latencyMs,
      detail: probe.detail,
    };
  }

  // 4. AI engine, model cooldowns & optional live ping
  const trackedModels = ["oten-fast", "oten-code", "oten-ultra"];
  const modelStates = trackedModels.map((id) => {
    if (!opts.apiKeyConfigured) {
      return { id, status: "unconfigured" as const, cooldown_remaining_sec: 0, cooldown_reason: null };
    }
    const cd = getModelCooldown(id);
    if (cd) {
      return {
        id,
        status: "cooldown" as const,
        cooldown_remaining_sec: Math.max(1, Math.ceil((cd.until - Date.now()) / 1000)),
        cooldown_reason: cd.reason,
      };
    }
    return { id, status: "ready" as const, cooldown_remaining_sec: 0, cooldown_reason: null };
  });

  let liveProbe: SystemHealthReport["ai"]["live_probe"] = {
    executed: false,
    ok: null,
    latency_ms: null,
    model: null,
    error: null,
  };
  if (opts.probeAi && opts.apiKeyConfigured && opts.probeAiFn) {
    const p = await opts.probeAiFn();
    liveProbe = {
      executed: true,
      ok: p.ok,
      latency_ms: p.latencyMs,
      model: p.model ? toPublicOtenModelId(p.model) : null,
      error: p.error || null,
    };
  }

  const ollamaRes = await (opts.ollamaCheckFn ?? defaultOllamaCheck)(opts.ollamaBaseUrl);

  let aiStatus: HealthComponentStatus = opts.apiKeyConfigured ? "healthy" : "unconfigured";
  if (opts.apiKeyConfigured) {
    if (liveProbe.executed && liveProbe.ok === false) {
      aiStatus = "unreachable";
    } else if (modelStates.every((m) => m.status === "cooldown")) {
      aiStatus = "degraded";
    } else if (modelStates.some((m) => m.status === "cooldown")) {
      aiStatus = "degraded";
    }
  }

  // 5. Plugins & OAuth real database connection counts
  const pluginCounts = new Map<string, number>();
  try {
    const rows = opts.sqlite
      .prepare("SELECT provider, COUNT(*) AS cnt FROM user_plugin_connections GROUP BY provider")
      .all() as Array<{ provider: string; cnt: number }>;
    for (const r of rows) pluginCounts.set(String(r.provider), Number(r.cnt || 0));
  } catch {
    // Table optional in isolated unit tests
  }
  const pCfg = opts.pluginsConfigured || {
    github: false,
    canva: false,
    spotify: false,
    smtp: false,
    stripe: false,
    paypal: false,
  };
  const providers: SystemHealthReport["plugins"]["providers"] = [
    {
      id: "github",
      label: "GitHub OAuth",
      configured: pCfg.github,
      connected_users: pluginCounts.get("github") || 0,
      status: !pCfg.github ? "unconfigured" : (pluginCounts.get("github") || 0) > 0 ? "active" : "configured",
    },
    {
      id: "canva",
      label: "Canva OAuth",
      configured: pCfg.canva,
      connected_users: pluginCounts.get("canva") || 0,
      status: !pCfg.canva ? "unconfigured" : (pluginCounts.get("canva") || 0) > 0 ? "active" : "configured",
    },
    {
      id: "spotify",
      label: "Spotify OAuth",
      configured: pCfg.spotify,
      connected_users: pluginCounts.get("spotify") || 0,
      status: !pCfg.spotify ? "unconfigured" : (pluginCounts.get("spotify") || 0) > 0 ? "active" : "configured",
    },
    {
      id: "smtp",
      label: "SMTP Email Verification",
      configured: pCfg.smtp,
      connected_users: 0,
      status: pCfg.smtp ? "configured" : "unconfigured",
    },
    {
      id: "stripe",
      label: "Stripe Billing",
      configured: pCfg.stripe,
      connected_users: 0,
      status: pCfg.stripe ? "configured" : "unconfigured",
    },
    {
      id: "paypal",
      label: "PayPal Billing",
      configured: pCfg.paypal,
      connected_users: 0,
      status: pCfg.paypal ? "configured" : "unconfigured",
    },
  ];

  // 6. Workers & queues
  const w = opts.workers || {
    activeTerminalProcesses: 0,
    sandboxFiles: 0,
    sandboxBytes: 0,
    inflightOtexRequests: 0,
    cachedOtexResponses: 0,
    activeBuildRuns: 0,
    failedResumableBuilds: 0,
    backgroundTimersActive: 0,
  };

  // 7. Error monitoring summary
  const errorSummary = getErrorMonitoringSummary(opts.sqlite);

  // 8. Honest overall rollup (never fake healthy)
  let overallStatus: SystemHealthReport["overall_status"] = "healthy";
  if (dbStatus === "unhealthy" || !opts.apiKeyConfigured || aiStatus === "unreachable") {
    overallStatus = "unhealthy";
  } else if (
    backendStatus === "degraded" ||
    aiStatus === "degraded" ||
    firebaseReport.status === "unreachable" ||
    firebaseReport.status === "degraded" ||
    errorSummary.critical_open_count > 0 ||
    apiMetrics.window_errors_5xx > 0
  ) {
    overallStatus = "degraded";
  }

  // 9. Persist snapshot & return ring-buffered history
  if (opts.persistSnapshot !== false) {
    try {
      opts.sqlite
        .prepare(
          `INSERT INTO service_health_history (
            checked_at, overall_status, api_p95_ms, db_latency_ms, ai_status, db_status, firebase_status, open_errors, details_json
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          checkedAt,
          overallStatus,
          apiMetrics.p95_latency_ms,
          Math.round(dbLatencyMs),
          aiStatus,
          dbStatus,
          firebaseReport.status,
          errorSummary.open_count,
          JSON.stringify({
            inflight: w.inflightOtexRequests,
            active_builds: w.activeBuildRuns,
            terminal_procs: w.activeTerminalProcesses,
          })
        );
      opts.sqlite.exec(
        `DELETE FROM service_health_history
         WHERE id NOT IN (SELECT id FROM service_health_history ORDER BY id DESC LIMIT 200)`
      );
    } catch {
      // Non-fatal history write error
    }
  }

  let history: SystemHealthReport["history"] = [];
  try {
    history = opts.sqlite
      .prepare(
        `SELECT id, checked_at, overall_status, api_p95_ms, db_latency_ms, ai_status, db_status, firebase_status, open_errors
         FROM service_health_history
         ORDER BY id DESC
         LIMIT 25`
      )
      .all() as unknown as SystemHealthReport["history"];
  } catch {
    history = [];
  }

  return {
    checked_at: checkedAt,
    overall_status: overallStatus,
    backend: {
      status: backendStatus,
      uptime_seconds: Math.round(process.uptime()),
      node_version: process.version,
      memory_rss_mb: Math.round((mem.rss / (1024 * 1024)) * 10) / 10,
      heap_used_mb: Math.round((mem.heapUsed / (1024 * 1024)) * 10) / 10,
      heap_total_mb: Math.round((mem.heapTotal / (1024 * 1024)) * 10) / 10,
      api_metrics: apiMetrics,
    },
    database: {
      status: dbStatus,
      latency_ms: dbLatencyMs,
      journal_mode: journalMode,
      db_size_mb: Math.round((dbSizeBytes / (1024 * 1024)) * 100) / 100,
      counts: dbCounts,
    },
    firebase: firebaseReport,
    ai: {
      status: aiStatus,
      key_configured: opts.apiKeyConfigured,
      key_source: opts.keySource,
      default_model: toPublicOtenModelId(opts.defaultAiModel),
      models: modelStates,
      live_probe: liveProbe,
      ollama: {
        base_url: opts.ollamaBaseUrl,
        reachable: ollamaRes.reachable,
        models_count: ollamaRes.modelsCount,
        latency_ms: ollamaRes.latencyMs,
        detail: ollamaRes.reachable
          ? `${ollamaRes.modelsCount} local model(s) loaded`
          : ollamaRes.error || "Not running",
      },
    },
    plugins: { providers },
    workers: {
      status: w.failedResumableBuilds > 0 ? "degraded" : "healthy",
      active_terminal_processes: w.activeTerminalProcesses,
      sandbox_files: w.sandboxFiles,
      sandbox_mb: Math.round((w.sandboxBytes / (1024 * 1024)) * 100) / 100,
      inflight_otex_requests: w.inflightOtexRequests,
      cached_otex_responses: w.cachedOtexResponses,
      active_build_runs: w.activeBuildRuns,
      failed_resumable_builds: w.failedResumableBuilds,
      background_timers_active: w.backgroundTimersActive,
    },
    errors: errorSummary,
    history,
  };
}
