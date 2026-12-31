import test from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";

async function findFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      if (!addr || typeof addr === "string") {
        srv.close();
        reject(new Error("Could not acquire ephemeral port"));
        return;
      }
      const port = addr.port;
      srv.close(() => resolve(port));
    });
  });
}

async function waitForHealth(baseUrl: string, timeoutMs = 15_000): Promise<Response> {
  const deadline = Date.now() + timeoutMs;
  let lastErr: unknown = null;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseUrl}/api/health`);
      if (res.ok) return res;
    } catch (err) {
      lastErr = err;
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for server at ${baseUrl}: ${String(lastErr)}`);
}

test("Backend API security, CORS, request IDs, error monitoring, and auth gating smoke test", async (t) => {
  const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "oten-smoke-data-"));
  const port = await findFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const tsxBin = path.resolve("node_modules/.bin/tsx");
  const child: ChildProcess = spawn(tsxBin, ["server.ts"], {
    env: {
      ...process.env,
      PORT: String(port),
      NODE_ENV: "production",
      OTEN_DATA_DIR: tmpDataDir,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });

  t.after(() => {
    try {
      child.kill("SIGTERM");
    } catch {}
    fs.rmSync(tmpDataDir, { recursive: true, force: true });
  });

  const healthRes = await waitForHealth(baseUrl);
  assert.equal(healthRes.status, 200);
  assert.ok(healthRes.headers.get("x-request-id"), "X-Request-Id header should be present");
  assert.equal(healthRes.headers.get("x-content-type-options"), "nosniff");
  assert.match(healthRes.headers.get("cache-control") || "", /no-store/);
  const healthJson = (await healthRes.json()) as Record<string, unknown>;
  assert.equal(healthJson.status, "ok");
  assert.equal(healthJson.persistence, undefined);
  assert.equal(healthJson.uptime_seconds, undefined);

  // Unknown API route must return JSON 404 (not SPA HTML)
  const notFoundRes = await fetch(`${baseUrl}/api/definitely-missing-endpoint`);
  assert.equal(notFoundRes.status, 404);
  const notFoundJson = (await notFoundRes.json()) as { error?: string };
  assert.match(String(notFoundJson.error || ""), /not found/i);

  // Electron Desktop plugin CORS preflight must allow X-Google-Access-Token & X-Request-Id
  const preflight = await fetch(`${baseUrl}/api/plugins/gmail/send`, {
    method: "OPTIONS",
    headers: {
      Origin: "app://oten",
      "Access-Control-Request-Method": "POST",
      "Access-Control-Request-Headers": "Content-Type,X-Google-Access-Token,X-Request-Id",
    },
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("access-control-allow-origin"), "app://oten");
  const allowHeaders = (preflight.headers.get("access-control-allow-headers") || "").toLowerCase();
  assert.ok(allowHeaders.includes("x-google-access-token"));
  assert.ok(allowHeaders.includes("x-request-id"));

  // Admin & OTEX endpoints require authentication
  const adminUnauth = await fetch(`${baseUrl}/api/admin-console/health-dashboard`);
  assert.ok(adminUnauth.status === 401 || adminUnauth.status === 403);

  const adminCliUnauth = await fetch(`${baseUrl}/admin-cli/oten-admin.ps1`);
  assert.ok(adminCliUnauth.status === 401 || adminCliUnauth.status === 403);

  const otexUnauth = await fetch(`${baseUrl}/api/otex/projects`);
  assert.equal(otexUnauth.status, 401);

  // Client error reporting endpoint accepts valid redacted payload
  const monitorRes = await fetch(`${baseUrl}/api/monitoring/client-error`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Requested-With": "XMLHttpRequest",
    },
    body: JSON.stringify({
      severity: "error",
      component: "smoke_test",
      message: "Test error with Bearer secret_token_12345",
      route: "/smoke",
    }),
  });
  assert.equal(monitorRes.status, 202);
  const monitorBody = (await monitorRes.json()) as { ok: boolean; id: number };
  assert.equal(monitorBody.ok, true);
  assert.ok(monitorBody.id > 0);
});
