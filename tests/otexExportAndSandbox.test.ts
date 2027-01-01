import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import JSZip from "jszip";
import {
  buildOtexProjectZipBuffer,
  prepareOtexProjectExport,
  sanitizeExportPath,
} from "../server/otexExport.ts";
import { materializeProjectSandbox, parseSafeCommand } from "../server/otexTerminal.ts";

test("prepareOtexProjectExport excludes secrets/traversal and synthesizes standalone README + gitignore", () => {
  assert.equal(sanitizeExportPath("../../etc/passwd"), null);
  assert.equal(sanitizeExportPath("src/index.ts"), "src/index.ts");

  const { preview, archiveEntries } = prepareOtexProjectExport({
    projectName: "Standalone App",
    description: "Independent dashboard",
    stack: "web",
    files: [
      { path: ".env", content: "SECRET=123" },
      { path: ".env.local", content: "API_KEY=abc" },
      { path: ".env.example", content: "API_KEY=your_api_key_here" },
      { path: "node_modules/pkg/index.js", content: "module.exports = {};" },
      { path: "secrets.json", content: "{}" },
      { path: "index.html", content: "<!doctype html><html><body></body></html>" },
      { path: "src/main.js", content: "console.log('ready');" },
      { path: "package.json", content: JSON.stringify({ name: "standalone-app", version: "1.0.0", scripts: { start: "node src/main.js" } }, null, 2) },
    ],
  });

  const included = preview.includedFiles.map((f) => f.path);
  const excluded = preview.excludedFiles.map((f) => f.path);

  assert.ok(included.includes("package.json"));
  assert.ok(included.includes("index.html"));
  assert.ok(included.includes(".env.example"));
  assert.ok(included.includes("src/main.js"));
  assert.ok(included.includes("README.md"));
  assert.ok(included.includes(".gitignore"));
  assert.ok(excluded.includes(".env"));
  assert.ok(excluded.includes(".env.local"));
  assert.ok(excluded.includes("secrets.json"));
  assert.ok(excluded.includes("node_modules/pkg/index.js"));
  assert.ok(archiveEntries.every((e) => e.path.startsWith("standalone-app/")));
});

test("buildOtexProjectZipBuffer produces a readable standalone ZIP archive that executes independently", async () => {
  const { buffer, filename, preview } = await buildOtexProjectZipBuffer({
    projectName: "Demo CLI",
    stack: "cli",
    files: [
      { path: "index.mjs", content: "console.log(JSON.stringify({ standalone: true, sum: 2 + 3 }));\n" },
      { path: "package.json", content: "{\"name\":\"demo-cli\",\"type\":\"module\",\"version\":\"1.0.0\",\"scripts\":{\"start\":\"node index.mjs\"}}" },
    ],
  });
  const loaded = await JSZip.loadAsync(buffer);
  assert.ok(loaded.file("demo-cli/index.mjs"));
  assert.ok(loaded.file("demo-cli/package.json"));
  assert.equal(filename, "demo-cli.zip");
  assert.equal(preview.slug, "demo-cli");

  const extractDir = fs.mkdtempSync(path.join(os.tmpdir(), "oten-export-run-"));
  try {
    for (const [entryPath, entry] of Object.entries(loaded.files)) {
      if (entry.dir) continue;
      const outPath = path.join(extractDir, entryPath);
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      fs.writeFileSync(outPath, await entry.async("nodebuffer"));
    }
    const out = execFileSync(process.execPath, [path.join(extractDir, "demo-cli/index.mjs")], {
      encoding: "utf-8",
    });
    assert.deepEqual(JSON.parse(out.trim()), { standalone: true, sum: 5 });
  } finally {
    fs.rmSync(extractDir, { recursive: true, force: true });
  }
});

test("materializeProjectSandbox prunes stale files and empty directories while preserving node_modules", () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "oten-sandbox-"));
  try {
    const dir1 = materializeProjectSandbox(tmpRoot, 1, 9, [
      { path: "src/old.ts", content: "old" },
      { path: "nested/dead/file.ts", content: "dead" },
    ]);
    // Simulate cached dependency dir
    fs.mkdirSync(path.join(dir1, "node_modules/foo"), { recursive: true });
    fs.writeFileSync(path.join(dir1, "node_modules/foo/index.js"), "ok");

    const dir2 = materializeProjectSandbox(tmpRoot, 1, 9, [
      { path: "src/new.ts", content: "new" },
    ]);

    assert.equal(fs.existsSync(path.join(dir2, "src/new.ts")), true);
    assert.equal(fs.existsSync(path.join(dir2, "src/old.ts")), false);
    assert.equal(fs.existsSync(path.join(dir2, "nested")), false);
    assert.equal(fs.existsSync(path.join(dir2, "node_modules/foo/index.js")), true);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test("parseSafeCommand blocks shell injection and unsafe evaluations", () => {
  assert.equal(parseSafeCommand("npm test").allowed, true);
  assert.equal(parseSafeCommand("npm test && rm -rf /").allowed, false);
  assert.equal(parseSafeCommand("python -c \"import os\"").allowed, false);
  assert.equal(parseSafeCommand("git status").allowed, true);
  assert.equal(parseSafeCommand("git reset --hard").requiresApproval, true);
});
