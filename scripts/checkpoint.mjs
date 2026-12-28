import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const ROOT_DIR = path.resolve(process.cwd());
const CHECKPOINT_ROOT = path.resolve(ROOT_DIR, ".oten_checkpoints");

const EXCLUDED_DIRS = new Set([
  "node_modules",
  ".git",
  ".oten_data",
  ".jarvis_data",
  ".oten_checkpoints",
  ".backups",
  "dist",
  "dist-electron",
  "release",
  "__pycache__",
  ".venv",
]);

function isExcludedPath(relPosix) {
  const parts = String(relPosix || "").split("/").filter(Boolean);
  for (const part of parts) {
    if (EXCLUDED_DIRS.has(part)) return true;
  }
  const base = parts[parts.length - 1] || "";
  if (base.startsWith(".env") && base !== ".env.example") return true;
  if (base.endsWith(".log") || base.endsWith(".db") || base.endsWith(".db-wal") || base.endsWith(".db-shm")) {
    return true;
  }
  return false;
}

function sha256Buffer(buf) {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

function walkSourceFiles(baseDir, currentDir = baseDir, acc = []) {
  const entries = fs.readdirSync(currentDir, { withFileTypes: true });
  for (const entry of entries) {
    const abs = path.join(currentDir, entry.name);
    const rel = path.relative(baseDir, abs).replace(/\\/g, "/");
    if (!rel || isExcludedPath(rel)) continue;
    if (entry.isDirectory()) {
      walkSourceFiles(baseDir, abs, acc);
    } else if (entry.isFile()) {
      acc.push(rel);
    }
  }
  return acc;
}

function ensureInside(parentDir, targetPath) {
  const resolvedParent = path.resolve(parentDir);
  const resolvedTarget = path.resolve(targetPath);
  if (resolvedTarget !== resolvedParent && !resolvedTarget.startsWith(resolvedParent + path.sep)) {
    throw new Error(`Unsafe path blocked: ${targetPath}`);
  }
  return resolvedTarget;
}

export function createCheckpoint(label = "checkpoint", rootDir = ROOT_DIR, checkpointRoot = CHECKPOINT_ROOT) {
  const safeLabel =
    String(label || "checkpoint")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "checkpoint";
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const id = `${stamp}_${safeLabel}`;
  const cpDir = ensureInside(checkpointRoot, path.join(checkpointRoot, id));
  const filesDir = path.join(cpDir, "files");
  fs.mkdirSync(filesDir, { recursive: true });

  const relFiles = walkSourceFiles(rootDir).sort();
  const manifestEntries = [];

  for (const rel of relFiles) {
    const src = ensureInside(rootDir, path.join(rootDir, rel));
    const dest = ensureInside(filesDir, path.join(filesDir, rel));
    const data = fs.readFileSync(src);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, data);
    manifestEntries.push({
      path: rel,
      size: data.length,
      sha256: sha256Buffer(data),
    });
  }

  const manifest = {
    id,
    label: safeLabel,
    created_at: new Date().toISOString(),
    file_count: manifestEntries.length,
    total_bytes: manifestEntries.reduce((sum, f) => sum + f.size, 0),
    files: manifestEntries,
  };
  fs.writeFileSync(path.join(cpDir, "manifest.json"), JSON.stringify(manifest, null, 2), "utf-8");
  return manifest;
}

export function listCheckpoints(checkpointRoot = CHECKPOINT_ROOT) {
  if (!fs.existsSync(checkpointRoot)) return [];
  const dirs = fs.readdirSync(checkpointRoot, { withFileTypes: true }).filter((d) => d.isDirectory());
  const out = [];
  for (const d of dirs) {
    const manifestPath = path.join(checkpointRoot, d.name, "manifest.json");
    if (!fs.existsSync(manifestPath)) continue;
    try {
      const m = JSON.parse(fs.readFileSync(manifestPath, "utf-8"));
      out.push({
        id: String(m.id || d.name),
        label: String(m.label || ""),
        created_at: String(m.created_at || ""),
        file_count: Number(m.file_count || 0),
        total_bytes: Number(m.total_bytes || 0),
      });
    } catch {
      // Ignore corrupt manifest
    }
  }
  return out.sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export function verifyCheckpoint(id, checkpointRoot = CHECKPOINT_ROOT) {
  const cpDir = ensureInside(checkpointRoot, path.join(checkpointRoot, id));
  const manifestPath = path.join(cpDir, "manifest.json");
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`Checkpoint not found: ${id}`);
  }
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf-8"));
  const filesDir = path.join(cpDir, "files");
  let verified = 0;
  const failures = [];
  for (const entry of manifest.files) {
    const filePath = ensureInside(filesDir, path.join(filesDir, entry.path));
    if (!fs.existsSync(filePath)) {
      failures.push(`Missing file: ${entry.path}`);
      continue;
    }
    const buf = fs.readFileSync(filePath);
    if (sha256Buffer(buf) !== entry.sha256) {
      failures.push(`Checksum mismatch: ${entry.path}`);
      continue;
    }
    verified += 1;
  }
  return {
    id: manifest.id,
    valid: failures.length === 0,
    verified_files: verified,
    expected_files: manifest.files.length,
    failures,
  };
}

export function restoreCheckpoint(id, targetDir = ROOT_DIR, checkpointRoot = CHECKPOINT_ROOT) {
  const check = verifyCheckpoint(id, checkpointRoot);
  if (!check.valid) {
    throw new Error(`Checkpoint verification failed: ${check.failures.join("; ")}`);
  }
  const cpDir = ensureInside(checkpointRoot, path.join(checkpointRoot, id));
  const manifest = JSON.parse(fs.readFileSync(path.join(cpDir, "manifest.json"), "utf-8"));
  const filesDir = path.join(cpDir, "files");
  fs.mkdirSync(targetDir, { recursive: true });
  let restored = 0;
  for (const entry of manifest.files) {
    if (isExcludedPath(entry.path)) continue;
    const src = ensureInside(filesDir, path.join(filesDir, entry.path));
    const dest = ensureInside(targetDir, path.join(targetDir, entry.path));
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
    restored += 1;
  }
  return { id: manifest.id, restored_files: restored, target_dir: targetDir };
}

function runCli() {
  const [, , cmd, arg1, ...rest] = process.argv;
  if (!cmd || cmd === "--help" || cmd === "-h") {
    console.log("Usage: node scripts/checkpoint.mjs <create [label]|list|verify <id>|restore <id> [--target <dir>]>");
    process.exit(0);
  }
  if (cmd === "create") {
    const manifest = createCheckpoint(arg1 || "manual");
    console.log(JSON.stringify({ ok: true, id: manifest.id, files: manifest.file_count, bytes: manifest.total_bytes }));
    return;
  }
  if (cmd === "list") {
    console.log(JSON.stringify({ ok: true, checkpoints: listCheckpoints() }, null, 2));
    return;
  }
  if (cmd === "verify") {
    if (!arg1) throw new Error("Missing checkpoint ID.");
    const res = verifyCheckpoint(arg1);
    console.log(JSON.stringify(res, null, 2));
    if (!res.valid) process.exit(1);
    return;
  }
  if (cmd === "restore") {
    if (!arg1) throw new Error("Missing checkpoint ID.");
    const targetIdx = rest.indexOf("--target");
    const targetDir = targetIdx >= 0 && rest[targetIdx + 1] ? path.resolve(rest[targetIdx + 1]) : ROOT_DIR;
    const res = restoreCheckpoint(arg1, targetDir);
    console.log(JSON.stringify({ ok: true, ...res }, null, 2));
    return;
  }
  throw new Error(`Unknown command: ${cmd}`);
}

const isEntrypoint =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);
if (isEntrypoint) {
  runCli();
}
