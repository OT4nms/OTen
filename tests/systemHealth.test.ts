import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { initErrorMonitoringTable, recordErrorEvent } from "../server/errorMonitor.ts";
import { clearModelCooldowns, markModelCooldown } from "../server/otexAgentClient.ts";
import {
  collectSystemHealthReport,
  initSystemHealthTable,
  recordApiMetric,
  resetApiMetricsForTest,
} from "../server/systemHealth.ts";

test("collectSystemHealthReport returns honest unhealthy/degraded/healthy rollups and persists history", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "oten-health-test-"));
  const sqlite = new DatabaseSync(path.join(tmpDir, "oten_web.db"));
  try {
    initErrorMonitoringTable(sqlite);
    initSystemHealthTable(sqlite);
    resetApiMetricsForTest();
    clearModelCooldowns();

    // 1. Unconfigured AI key MUST report unhealthy honestly (never fake healthy)
    const unconfigured = await collectSystemHealthReport({
      sqlite,
      dataDir: tmpDir,
      projectRoot: tmpDir,
      apiKeyConfigured: false,
      keySource: "Not configured",
      defaultAiModel: "gemini-helium",
      ollamaBaseUrl: "http://127.0.0.1:11434",
      ollamaCheckFn: async () => ({ reachable: false, modelsCount: 0, latencyMs: 5, error: "Not running" }),
    });
    assert.equal(unconfigured.overall_status, "unhealthy");
    assert.equal(unconfigured.ai.status, "unconfigured");
    assert.equal(unconfigured.firebase.status, "unconfigured");
    assert.equal(unconfigured.history.length, 1);

    // 2. Active cooldown + critical open error should roll up to degraded
    markModelCooldown("gemini-4-carbon", 60_000, "quota_zero");
    recordApiMetric({ method: "GET", path: "/api/test", statusCode: 200, durationMs: 42, timestamp: Date.now() });
    recordErrorEvent(sqlite, { severity: "critical", source: "backend", component: "db", message: "Critical test" });

    const degraded = await collectSystemHealthReport({
      sqlite,
      dataDir: tmpDir,
      projectRoot: tmpDir,
      apiKeyConfigured: true,
      keySource: "OTen Cloud Server",
      defaultAiModel: "gemini-helium",
      ollamaBaseUrl: "http://127.0.0.1:11434",
      probeAi: true,
      probeAiFn: async () => ({ ok: true, latencyMs: 118, model: "gemini-helium" }),
      ollamaCheckFn: async () => ({ reachable: false, modelsCount: 0, latencyMs: 4, error: "Offline" }),
    });

    assert.equal(degraded.overall_status, "degraded");
    assert.equal(degraded.ai.status, "degraded");
    assert.equal(degraded.ai.live_probe.executed, true);
    assert.equal(degraded.ai.live_probe.ok, true);
    assert.equal(degraded.backend.api_metrics.p95_latency_ms, 42);
    assert.equal(degraded.history.length, 2);
  } finally {
    clearModelCooldowns();
    resetApiMetricsForTest();
    sqlite.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
