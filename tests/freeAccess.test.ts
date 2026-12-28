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

async function waitForHealth(baseUrl: string, timeoutMs = 15_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let lastErr: unknown = null;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseUrl}/api/health`);
      if (res.ok) return;
    } catch (err) {
      lastErr = err;
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for server at ${baseUrl}: ${String(lastErr)}`);
}

test("Standard non-admin users have full free access to OTen Pro and OTEX Code without admin privileges", async (t) => {
  const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "oten-free-access-"));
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

  await waitForHealth(baseUrl);

  // 1. Register a standard non-admin user
  const regRes = await fetch(`${baseUrl}/api/auth/register`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Requested-With": "XMLHttpRequest",
    },
    body: JSON.stringify({
      name: "Test User",
      email: "standard_user@example.com",
      password: "Password123!",
    }),
  });
  assert.equal(regRes.status, 200);
  const regBody = (await regRes.json()) as {
    token: string;
    plan: string;
    otex_code_unlocked: boolean;
    user: { role: string; plan: string; otex_code_unlocked: boolean };
  };
  assert.ok(regBody.token);
  assert.equal(regBody.user.role, "user");
  assert.equal(regBody.plan, "pro");
  assert.equal(regBody.otex_code_unlocked, true);
  assert.equal(regBody.user.plan, "pro");
  assert.equal(regBody.user.otex_code_unlocked, true);

  const authHeaders = {
    Authorization: `Bearer ${regBody.token}`,
    "Content-Type": "application/json",
    "X-Requested-With": "XMLHttpRequest",
  };

  // 2. Settings default to oten-pro and allow switching fast <-> pro
  const settingsRes = await fetch(`${baseUrl}/api/settings`, { headers: authHeaders });
  assert.equal(settingsRes.status, 200);
  const settingsBody = (await settingsRes.json()) as { settings: { ai_model: string } };
  assert.equal(settingsBody.settings.ai_model, "oten-pro");

  const fastRes = await fetch(`${baseUrl}/api/settings`, {
    method: "PUT",
    headers: authHeaders,
    body: JSON.stringify({ ai_model: "oten-fast" }),
  });
  assert.equal(fastRes.status, 200);
  assert.equal(((await fastRes.json()) as { settings: { ai_model: string } }).settings.ai_model, "oten-fast");

  const proRes = await fetch(`${baseUrl}/api/settings`, {
    method: "PUT",
    headers: authHeaders,
    body: JSON.stringify({ ai_model: "oten-pro" }),
  });
  assert.equal(proRes.status, 200);
  assert.equal(((await proRes.json()) as { settings: { ai_model: string } }).settings.ai_model, "oten-pro");

  // 3. OTEX Code status and projects are unlocked for standard user (still non-admin)
  const otexStatusRes = await fetch(`${baseUrl}/api/otex/status`, { headers: authHeaders });
  assert.equal(otexStatusRes.status, 200);
  const otexStatus = (await otexStatusRes.json()) as { unlocked: boolean; is_admin: boolean; plan: string };
  assert.equal(otexStatus.unlocked, true);
  assert.equal(otexStatus.is_admin, false);
  assert.equal(otexStatus.plan, "pro");

  const otexProjectsRes = await fetch(`${baseUrl}/api/otex/projects`, { headers: authHeaders });
  assert.equal(otexProjectsRes.status, 200);

  const otexModelsRes = await fetch(`${baseUrl}/api/otex/models`, { headers: authHeaders });
  assert.equal(otexModelsRes.status, 200);
  const otexModelsRaw = await otexModelsRes.text();
  assert.equal(/gemini/i.test(otexModelsRaw), false, `Expected no Gemini references in /api/otex/models: ${otexModelsRaw}`);
  const otexModelsBody = JSON.parse(otexModelsRaw) as {
    models: Array<{ id: string; label: string }>;
    modes: Array<{ mode: string; preferredModel: string }>;
  };
  assert.deepEqual(
    otexModelsBody.models.map((m) => m.id),
    ["auto", "oten-pro", "oten-fast", "oten-code", "oten-ultra"]
  );
  assert.ok(otexModelsBody.modes.every((m) => m.preferredModel.startsWith("oten-")));

  // 4. Long-term memories (Pro feature) work for standard user
  const memCreateRes = await fetch(`${baseUrl}/api/memories`, {
    method: "POST",
    headers: authHeaders,
    body: JSON.stringify({ content: "Prefers TypeScript strict mode", category: "preference" }),
  });
  assert.equal(memCreateRes.status, 200);
  const memCreateBody = (await memCreateRes.json()) as { success: boolean; memory: { id: number } };
  assert.equal(memCreateBody.success, true);

  const memListRes = await fetch(`${baseUrl}/api/memories`, { headers: authHeaders });
  assert.equal(memListRes.status, 200);
  const memListBody = (await memListRes.json()) as { memories: Array<{ id: number; content: string }> };
  assert.equal(memListBody.memories.length, 1);

  const memDelRes = await fetch(`${baseUrl}/api/memories/${memCreateBody.memory.id}`, {
    method: "DELETE",
    headers: authHeaders,
  });
  assert.equal(memDelRes.status, 200);

  // 5. Public pricing is $0
  const pricingRes = await fetch(`${baseUrl}/api/pricing`);
  assert.equal(pricingRes.status, 200);
  const pricingBody = (await pricingRes.json()) as { pricing: { price_monthly: number; price_yearly: number } };
  assert.equal(pricingBody.pricing.price_monthly, 0);
  assert.equal(pricingBody.pricing.price_yearly, 0);

  // 6. Admin Console remains strictly locked for standard users
  const adminRes = await fetch(`${baseUrl}/api/admin-console/overview`, { headers: authHeaders });
  assert.ok(adminRes.status === 401 || adminRes.status === 403);
});
