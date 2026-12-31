import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import * as XLSX from "xlsx";
import {
  clearErrorEvents,
  computeErrorFingerprint,
  getErrorMonitoringSummary,
  initErrorMonitoringTable,
  listErrorEvents,
  recordErrorEvent,
  redactSensitiveText,
  resolveErrorEvent,
} from "../server/errorMonitor.ts";
import { parseSpreadsheetBuffer, sanitizeSpreadsheetRow } from "../server/otexDocs.ts";
import { createCheckpoint, listCheckpoints, restoreCheckpoint, verifyCheckpoint } from "../scripts/checkpoint.mjs";
import { getApiBaseUrl, getExpectedBackendOrigin, setApiBaseUrl } from "../src/api/client.ts";
import {
  getActiveProcessCount,
  runSandboxedCommand,
  stopAllSandboxedProcesses,
} from "../server/otexTerminal.ts";

test("redactSensitiveText strips Bearer tokens, Google/OpenAI/GitHub keys, JWTs, and URL passwords", () => {
  const dirty =
    "Auth: Bearer eyJhbGciOiJIUzI1NiJ9.abcdef12345.sig123 key=AIzaSyA1234567890abcdefg sk-live1234567890abcdef " +
    "token=ghp_1234567890abcdefghij123456 https://alice:s3cr3tPass@example.com/db?token=mySecretVal";
  const clean = redactSensitiveText(dirty);
  assert.equal(clean.includes("s3cr3tPass"), false);
  assert.equal(clean.includes("AIzaSyA"), false);
  assert.equal(clean.includes("sk-live1234"), false);
  assert.equal(clean.includes("ghp_1234"), false);
  assert.equal(clean.includes("mySecretVal"), false);
  assert.ok(clean.includes("[REDACTED]"));
});

test("errorMonitor groups recurring errors by deterministic fingerprint, reopens resolved ones, and clears resolved", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "oten-err-test-"));
  const sqlite = new DatabaseSync(path.join(dir, "err.db"));
  try {
    initErrorMonitoringTable(sqlite);

    const fp1 = computeErrorFingerprint("api", "Timeout waiting for request 12345", "/api/projects/99", "backend");
    const fp2 = computeErrorFingerprint("api", "Timeout waiting for request 67890", "/api/projects/42", "backend");
    assert.equal(fp1, fp2);

    const first = recordErrorEvent(sqlite, {
      severity: "error",
      source: "backend",
      component: "api",
      message: "Timeout waiting for request 12345",
      route: "/api/projects/99",
      method: "POST",
      statusCode: 504,
      requestId: "req-1",
    });
    assert.equal(first.occurrence_count, 1);
    assert.equal(first.is_recurring, false);

    assert.equal(resolveErrorEvent(sqlite, first.id, true), true);
    const second = recordErrorEvent(sqlite, {
      severity: "critical",
      source: "backend",
      component: "api",
      message: "Timeout waiting for request 67890",
      route: "/api/projects/42",
      method: "POST",
      statusCode: 504,
      requestId: "req-2",
    });
    assert.equal(second.occurrence_count, 2);
    assert.equal(second.is_recurring, true);

    const summary = getErrorMonitoringSummary(sqlite);
    assert.equal(summary.open_count, 1);
    assert.equal(summary.recurring_count, 1);
    assert.equal(summary.critical_open_count, 1);

    const rows = listErrorEvents(sqlite, { status: "open" });
    assert.equal(rows.length, 1);
    assert.equal(rows[0].occurrence_count, 2);

    assert.equal(resolveErrorEvent(sqlite, second.id, true), true);
    assert.equal(clearErrorEvents(sqlite, "resolved"), 1);
    assert.equal(listErrorEvents(sqlite, { status: "all" }).length, 0);
  } finally {
    sqlite.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("parseSpreadsheetBuffer and sanitizeSpreadsheetRow strip prototype pollution keys and enforce 5 MB limit", () => {
  const rawUnsafe = Object.create(null) as Record<string, unknown>;
  rawUnsafe["name"] = "Alice";
  rawUnsafe["__proto__"] = "polluted";
  rawUnsafe["constructor"] = "bad";
  rawUnsafe["prototype"] = "bad2";
  const direct = sanitizeSpreadsheetRow(rawUnsafe);
  assert.deepEqual(Object.keys(direct), ["name"]);

  const ws = XLSX.utils.aoa_to_sheet([
    ["name", "__proto__", "constructor", "role"],
    ["Alice", "polluted", "bad", "admin"],
  ]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Users");
  const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;

  const parsed = parseSpreadsheetBuffer(buf);
  assert.equal(parsed.sheets.length, 1);
  assert.deepEqual(parsed.sheets[0].columns, ["name", "role"]);
  assert.equal(Object.prototype.hasOwnProperty.call(parsed.sheets[0].preview[0], "__proto__"), false);
  assert.equal(Object.prototype.hasOwnProperty.call(parsed.sheets[0].preview[0], "constructor"), false);

  const oversized = Buffer.alloc(5 * 1024 * 1024 + 10, 65);
  assert.throws(() => parseSpreadsheetBuffer(oversized), /5 MB/i);
});

test("checkpoint script creates, verifies, lists, and safely restores into an isolated temp workspace", () => {
  // Check baseline CLI output (verify existing workspace checkpoints if present)
  const output = execFileSync("node", ["scripts/checkpoint.mjs", "list"], { encoding: "utf-8" });
  const cliRes = JSON.parse(output) as { ok: boolean; checkpoints: Array<{ id: string; file_count: number }> };
  assert.equal(cliRes.ok, true);
  if (cliRes.checkpoints.length > 0) {
    const verifiedBaseline = execFileSync("node", ["scripts/checkpoint.mjs", "verify", cliRes.checkpoints[0].id], {
      encoding: "utf-8",
    });
    const parsedBaseline = JSON.parse(verifiedBaseline) as { valid: boolean; verified_files: number; failures: unknown[] };
    assert.equal(parsedBaseline.valid, true);
    assert.equal(parsedBaseline.failures.length, 0);
    assert.ok(parsedBaseline.verified_files > 50);
  }

  // Full create + mutate + verify + restore round-trip in isolated temp directories
  const tmpWorkspace = fs.mkdtempSync(path.join(os.tmpdir(), "oten-cp-ws-"));
  const tmpStore = fs.mkdtempSync(path.join(os.tmpdir(), "oten-cp-store-"));
  try {
    fs.mkdirSync(path.join(tmpWorkspace, "src"), { recursive: true });
    fs.writeFileSync(path.join(tmpWorkspace, "src/app.ts"), "export const v = 1;\n", "utf-8");
    fs.writeFileSync(path.join(tmpWorkspace, ".env"), "SECRET=never_backup\n", "utf-8");

    const cp = createCheckpoint("unit-roundtrip", tmpWorkspace, tmpStore) as { id: string; file_count: number };
    assert.equal(cp.file_count, 1); // .env is excluded from backups
    assert.equal(listCheckpoints(tmpStore).length, 1);
    assert.equal(verifyCheckpoint(cp.id, tmpStore).valid, true);

    // Mutate workspace then restore
    fs.writeFileSync(path.join(tmpWorkspace, "src/app.ts"), "export const v = 999;\n", "utf-8");
    fs.writeFileSync(path.join(tmpWorkspace, "src/extra.ts"), "export const extra = true;\n", "utf-8");
    restoreCheckpoint(cp.id, tmpWorkspace, tmpStore);

    assert.equal(fs.readFileSync(path.join(tmpWorkspace, "src/app.ts"), "utf-8"), "export const v = 1;\n");
    assert.equal(fs.existsSync(path.join(tmpWorkspace, ".env")), true);
  } finally {
    fs.rmSync(tmpWorkspace, { recursive: true, force: true });
    fs.rmSync(tmpStore, { recursive: true, force: true });
  }
});

test("setApiBaseUrl and getExpectedBackendOrigin enforce HTTPS/localhost origins and strip trailing slashes", () => {
  const prev = getApiBaseUrl();
  try {
    setApiBaseUrl("https://api.oten.example.com/v1/");
    assert.equal(getApiBaseUrl(), "https://api.oten.example.com");
    assert.equal(getExpectedBackendOrigin(), "https://api.oten.example.com");

    // Insecure remote HTTP and malformed URLs must be ignored
    setApiBaseUrl("http://evil.example.com");
    assert.equal(getApiBaseUrl(), "https://api.oten.example.com");
    setApiBaseUrl("not-a-valid-url");
    assert.equal(getApiBaseUrl(), "https://api.oten.example.com");

    // Localhost HTTP is permitted for local dev
    setApiBaseUrl("http://127.0.0.1:3000/");
    assert.equal(getApiBaseUrl(), "http://127.0.0.1:3000");

    // Empty clears back to relative same-origin
    setApiBaseUrl("");
    assert.equal(getApiBaseUrl(), "");
    assert.equal(getExpectedBackendOrigin(), "");
  } finally {
    setApiBaseUrl(prev);
  }
});

test("stopAllSandboxedProcesses terminates active sandbox child processes cleanly", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "oten-term-stop-"));
  try {
    const cmdPromise = runSandboxedCommand({
      runId: 987654,
      cwd: tmpDir,
      cmd: process.execPath,
      args: ["-e", "setInterval(() => {}, 1000)"],
      timeoutMs: 10_000,
    });

    await new Promise((r) => setTimeout(r, 80));
    assert.ok(getActiveProcessCount() >= 1);
    const stopped = stopAllSandboxedProcesses();
    assert.ok(stopped >= 1);

    const result = await cmdPromise;
    assert.equal(result.timedOut, false);
    assert.equal(getActiveProcessCount(), 0);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("production deployment configurations enforce Cloud SQL PostgreSQL, GCS uploads/backups isolation, Cloudflare headers, and zero secrets", () => {
  const root = process.cwd();
  const dockerfile = fs.readFileSync(path.join(root, "Dockerfile"), "utf-8");
  assert.match(dockerfile, /USER\s+node/);
  assert.match(dockerfile, /\/api\/health/);
  assert.match(dockerfile, /PORT=8080/);
  assert.match(dockerfile, /OTEN_UPLOADS_DIR=\/mnt\/uploads/);
  assert.match(dockerfile, /OTEN_BACKUPS_DIR=\/mnt\/backups/);

  const dockerignore = fs.readFileSync(path.join(root, ".dockerignore"), "utf-8");
  assert.match(dockerignore, /^\.env$/m);
  assert.match(dockerignore, /\.oten_data/);
  assert.match(dockerignore, /\.oten_checkpoints/);

  const cloudRunYaml = fs.readFileSync(path.join(root, "cloudrun.service.yaml"), "utf-8");
  assert.match(cloudRunYaml, /run\.googleapis\.com\/cloudsql-instances:/);
  assert.match(cloudRunYaml, /SQL_HOST/);
  assert.match(cloudRunYaml, /\/cloudsql\//);
  assert.match(cloudRunYaml, /mountPath:\s*\/mnt\/uploads/);
  assert.match(cloudRunYaml, /mountPath:\s*\/mnt\/backups/);
  assert.equal(/mountPath:\s*\/data\b/.test(cloudRunYaml), false);
  assert.match(cloudRunYaml, /secretKeyRef:/);
  assert.equal(/AIzaSy|sk-live|ghp_|xoxb-/.test(cloudRunYaml), false);

  const headers = fs.readFileSync(path.join(root, "public/_headers"), "utf-8");
  assert.match(headers, /Cross-Origin-Opener-Policy:\s*same-origin-allow-popups/);
  assert.match(headers, /X-Content-Type-Options:\s*nosniff/);
  assert.match(headers, /Strict-Transport-Security:/);

  const redirects = fs.readFileSync(path.join(root, "public/_redirects"), "utf-8");
  assert.match(redirects, /\/\*\s+\/index\.html\s+200/);

  const robots = fs.readFileSync(path.join(root, "public/robots.txt"), "utf-8");
  assert.match(robots, /Disallow:\s*\/api\//);

  const wrangler = fs.readFileSync(path.join(root, "wrangler.toml"), "utf-8");
  assert.match(wrangler, /pages_build_output_dir\s*=\s*"dist"/);

  const envExample = fs.readFileSync(path.join(root, ".env.example"), "utf-8");
  assert.match(envExample, /VITE_API_BASE_URL=/);
  assert.match(envExample, /FRONTEND_URL=/);
  assert.match(envExample, /SQL_HOST=/);
  assert.match(envExample, /OTEN_UPLOADS_DIR=/);
  assert.match(envExample, /OTEN_BACKUPS_DIR=/);
  assert.match(envExample, /VITE_FIREBASE_API_KEY=/);
  assert.equal(/AIzaSy[A-Za-z0-9_-]{10,}/.test(envExample), false);

  const gitignore = fs.readFileSync(path.join(root, ".gitignore"), "utf-8");
  assert.match(gitignore, /^firebase-applet-config\.json$/m);
  assert.match(gitignore, /^public\/assets\/aistudio\/$/m);
  assert.match(gitignore, /^\*\.pem$/m);
  assert.match(gitignore, /^\*\.key$/m);
  assert.match(gitignore, /^\*\.db$/m);
  assert.match(gitignore, /^\.env\*$/m);
  assert.match(gitignore, /^dist-electron\/$/m);

  assert.match(dockerignore, /public\/assets\/aistudio/);
  assert.match(dockerignore, /admin-cli/);
  assert.match(dockerignore, /\*\.db/);
  assert.match(dockerignore, /walkthrough\.md/);

  const fbExample = fs.readFileSync(path.join(root, "firebase-applet-config.example.json"), "utf-8");
  assert.equal(/AIzaSy[A-Za-z0-9_-]{10,}/.test(fbExample), false);
  assert.match(fbExample, /YOUR_FIREBASE_PROJECT_ID/);
  assert.equal(fs.existsSync(path.join(root, "public/assets/aistudio/image_f4613a1f.png")), false);
});


