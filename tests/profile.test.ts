import test from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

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

test("Profile API enforces auth, ownership isolation, protected fields, zero token leaks, and safe disconnect", async (t) => {
  const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "oten-profile-test-"));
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

  // 1. Unauthenticated requests must be rejected with 401
  const unauthGet = await fetch(`${baseUrl}/api/profile`);
  assert.equal(unauthGet.status, 401);

  const unauthPatch = await fetch(`${baseUrl}/api/profile`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", "X-Requested-With": "XMLHttpRequest" },
    body: JSON.stringify({ username: "Hacker" }),
  });
  assert.equal(unauthPatch.status, 401);

  // 2. Register two independent users: Alice and Bob
  const registerUser = async (name: string, email: string) => {
    const res = await fetch(`${baseUrl}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Requested-With": "XMLHttpRequest" },
      body: JSON.stringify({ name, email, password: "StrongPassword123!" }),
    });
    assert.equal(res.status, 200);
    return (await res.json()) as {
      token: string;
      user: { id: number; name: string; email: string; role: string; plan: string; created_at: string };
    };
  };

  const alice = await registerUser("Alice Example", "alice_profile@example.com");
  const bob = await registerUser("Bob Example", "bob_profile@example.com");
  assert.notEqual(alice.user.id, bob.user.id);

  const aliceHeaders = {
    Authorization: `Bearer ${alice.token}`,
    "Content-Type": "application/json",
    "X-Requested-With": "XMLHttpRequest",
  };
  const bobHeaders = {
    Authorization: `Bearer ${bob.token}`,
    "Content-Type": "application/json",
    "X-Requested-With": "XMLHttpRequest",
  };

  // 3. Seed real user_plugin_connections rows directly in temp SQLite DB
  const dbPath = path.join(tmpDataDir, "oten_web.db");
  const db = new DatabaseSync(dbPath);
  const nowIso = new Date().toISOString();
  const aliceSecret = "gho_secret_alice_token_999";
  const bobGithubSecret = "gho_secret_bob_token_888";
  const bobSpotifySecret = "sp_secret_bob_token_777";
  db.prepare(
    `INSERT INTO user_plugin_connections (user_id, provider, access_token, refresh_token, account_label, scope, expires_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(alice.user.id, "github", aliceSecret, "", "alice-gh", "read:user", "", nowIso);
  db.prepare(
    `INSERT INTO user_plugin_connections (user_id, provider, access_token, refresh_token, account_label, scope, expires_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(bob.user.id, "github", bobGithubSecret, "", "bob-gh", "read:user", "", nowIso);
  db.prepare(
    `INSERT INTO user_plugin_connections (user_id, provider, access_token, refresh_token, account_label, scope, expires_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(bob.user.id, "spotify", bobSpotifySecret, "sp_refresh_bob", "bob-sp", "user-read-email", "", nowIso);
  db.close();

  // 4. Alice fetches her own profile — sees real info, only her own apps, zero secrets leaked
  const aliceProfileRes = await fetch(`${baseUrl}/api/profile`, { headers: aliceHeaders });
  assert.equal(aliceProfileRes.status, 200);
  const aliceRaw = await aliceProfileRes.text();
  assert.equal(aliceRaw.includes(aliceSecret), false, "Alice token must never appear in /api/profile");
  assert.equal(aliceRaw.includes(bobGithubSecret), false, "Bob token must never appear in Alice /api/profile");
  assert.equal(aliceRaw.includes(bobSpotifySecret), false, "Bob Spotify token must never appear");
  assert.equal(aliceRaw.includes("access_token"), false, "Field access_token must never be exposed");
  assert.equal(aliceRaw.includes("refresh_token"), false, "Field refresh_token must never be exposed");
  assert.equal(aliceRaw.includes("password_hash"), false, "Field password_hash must never be exposed");

  const aliceBody = JSON.parse(aliceRaw) as {
    profile: {
      id: number;
      username: string;
      email: string;
      role: string;
      plan: string;
      created_at: string;
    };
    connected_apps: Array<{
      provider: string;
      connected: boolean;
      account_label: string | null;
      revocation_supported: boolean;
    }>;
  };
  assert.equal(aliceBody.profile.id, alice.user.id);
  assert.equal(aliceBody.profile.username, "Alice Example");
  assert.equal(aliceBody.profile.email, "alice_profile@example.com");
  assert.equal(aliceBody.profile.role, "user");
  assert.equal(aliceBody.profile.plan, "pro");
  assert.ok(Date.parse(aliceBody.profile.created_at) > 0);

  const aliceGithub = aliceBody.connected_apps.find((a) => a.provider === "github");
  const aliceSpotify = aliceBody.connected_apps.find((a) => a.provider === "spotify");
  assert.equal(aliceGithub?.connected, true);
  assert.equal(aliceGithub?.account_label, "alice-gh");
  assert.equal(aliceGithub?.revocation_supported, true);
  assert.equal(aliceSpotify?.connected, false);
  assert.equal(aliceSpotify?.account_label, null);
  assert.equal(aliceSpotify?.revocation_supported, false);

  // 5. Cross-user access attempts must return 403
  const crossQuery = await fetch(`${baseUrl}/api/profile?user_id=${bob.user.id}`, { headers: aliceHeaders });
  assert.equal(crossQuery.status, 403);

  const crossParam = await fetch(`${baseUrl}/api/users/${bob.user.id}/profile`, { headers: aliceHeaders });
  assert.equal(crossParam.status, 403);

  const crossPatch = await fetch(`${baseUrl}/api/profile`, {
    method: "PATCH",
    headers: aliceHeaders,
    body: JSON.stringify({ user_id: bob.user.id, username: "Hijacked" }),
  });
  assert.equal(crossPatch.status, 403);

  // 6. CSRF origin/header guard rejects mutation without Origin or X-Requested-With
  const csrfPatch = await fetch(`${baseUrl}/api/profile`, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${alice.token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ username: "NoOrigin" }),
  });
  assert.equal(csrfPatch.status, 403);

  // 7. Username validation & protected fields remain immutable
  const invalidNameRes = await fetch(`${baseUrl}/api/profile`, {
    method: "PATCH",
    headers: aliceHeaders,
    body: JSON.stringify({ username: "A" }),
  });
  assert.equal(invalidNameRes.status, 400);

  const updateRes = await fetch(`${baseUrl}/api/profile`, {
    method: "PATCH",
    headers: aliceHeaders,
    body: JSON.stringify({
      username: "Alice Updated",
      email: "evil@attacker.com",
      role: "admin",
      plan: "free",
      created_at: "1999-01-01T00:00:00.000Z",
    }),
  });
  assert.equal(updateRes.status, 200);
  const updateBody = (await updateRes.json()) as {
    ok: boolean;
    profile: { username: string; email: string; role: string; plan: string; created_at: string };
  };
  assert.equal(updateBody.ok, true);
  assert.equal(updateBody.profile.username, "Alice Updated");
  assert.equal(updateBody.profile.email, "alice_profile@example.com");
  assert.equal(updateBody.profile.role, "user");
  assert.equal(updateBody.profile.plan, "pro");
  assert.equal(updateBody.profile.created_at, aliceBody.profile.created_at);

  // 8. Disconnecting Bob's GitHub leaves Alice's GitHub intact
  const bobDisconnectRes = await fetch(`${baseUrl}/api/plugins/github/disconnect`, {
    method: "POST",
    headers: bobHeaders,
  });
  assert.equal(bobDisconnectRes.status, 200);
  const bobDisconnectBody = (await bobDisconnectRes.json()) as {
    ok: boolean;
    provider: string;
    disconnected: boolean;
  };
  assert.equal(bobDisconnectBody.ok, true);
  assert.equal(bobDisconnectBody.provider, "github");
  assert.equal(bobDisconnectBody.disconnected, true);

  // Confirm Alice still connected
  const aliceAfterBob = (await (await fetch(`${baseUrl}/api/profile`, { headers: aliceHeaders })).json()) as {
    connected_apps: Array<{ provider: string; connected: boolean }>;
  };
  assert.equal(aliceAfterBob.connected_apps.find((a) => a.provider === "github")?.connected, true);

  // Confirm Bob's GitHub is now disconnected while Bob's Spotify stays connected
  const bobAfter = (await (await fetch(`${baseUrl}/api/profile`, { headers: bobHeaders })).json()) as {
    connected_apps: Array<{ provider: string; connected: boolean }>;
  };
  assert.equal(bobAfter.connected_apps.find((a) => a.provider === "github")?.connected, false);
  assert.equal(bobAfter.connected_apps.find((a) => a.provider === "spotify")?.connected, true);

  // 9. Alice disconnects her own GitHub cleanly
  const aliceDisconnectRes = await fetch(`${baseUrl}/api/plugins/github/disconnect`, {
    method: "POST",
    headers: aliceHeaders,
  });
  assert.equal(aliceDisconnectRes.status, 200);
  const aliceAfterSelf = (await (await fetch(`${baseUrl}/api/profile`, { headers: aliceHeaders })).json()) as {
    connected_apps: Array<{ provider: string; connected: boolean }>;
  };
  assert.equal(aliceAfterSelf.connected_apps.find((a) => a.provider === "github")?.connected, false);
});
