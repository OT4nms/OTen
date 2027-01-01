import test from "node:test";
import assert from "node:assert/strict";
import { analyzeOtexProject } from "../server/otexIntelligence.ts";
import {
  buildFileOutline,
  buildSemanticProjectIndex,
  computeBlastRadius,
  estimateCyclomaticComplexity,
  searchProjectSymbols,
  semanticRetrieveFiles,
} from "../server/otexSemanticIndex.ts";
import {
  analyzeArchitectureAndQuality,
  detectCircularDependencies,
  detectDuplicateCodeBlocks,
} from "../server/otexArchitecture.ts";
import {
  analyzeDebugArtifacts,
  buildEngineeredContext,
  buildReasoningPlan,
  classifyEngineeringTask,
  verifyOtexChanges,
} from "../server/otexReasoningDebug.ts";
import {
  GEMINI_MODEL_CAPABILITIES,
  selectOptimalModelRoute,
} from "../server/otexAgentClient.ts";

function makeFile(path: string, content: string, language = "typescript") {
  return {
    id: Math.abs(path.split("").reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 7)),
    project_id: 1,
    path,
    language,
    content,
    size_bytes: Buffer.byteLength(content, "utf-8"),
    updated_at: "2027-01-01T00:00:00.000Z",
  };
}

test("semantic index extracts multi-language symbols, imports, references, and caches incrementally", () => {
  const files = [
    makeFile(
      "src/utils/math.ts",
      `export function calculateTotal(items: number[]): number {
  let sum = 0;
  for (const x of items) {
    if (x > 0) sum += x;
  }
  return sum;
}
export interface CartItem { id: string; price: number; }
`
    ),
    makeFile(
      "src/App.tsx",
      `import React from "react";
import { calculateTotal } from "./utils/math";

export function CheckoutView() {
  const total = calculateTotal([10, 20, 30]);
  return <div>{total}</div>;
}
`,
      "tsx"
    ),
    makeFile(
      "backend/service.py",
      `from fastapi import APIRouter

@app.get("/api/orders")
def list_orders(limit: int = 10):
    if limit > 100:
        return []
    return []

class OrderProcessor:
    def run(self):
        return True
`,
      "python"
    ),
    makeFile(
      "db/schema.sql",
      `CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY,
  total INTEGER NOT NULL
);`,
      "sql"
    ),
  ];

  const first = buildSemanticProjectIndex(files);
  const allSyms = Array.from(first.symbolsByName.values()).flat();
  assert.ok(allSyms.some((s) => s.name === "calculateTotal" && s.exported));
  assert.ok(allSyms.some((s) => s.name === "CartItem" && s.kind === "interface"));
  assert.ok(allSyms.some((s) => s.name === "CheckoutView" && s.kind === "component"));
  assert.ok(allSyms.some((s) => s.name === "list_orders" && s.file === "backend/service.py"));
  assert.ok(allSyms.some((s) => s.name === "OrderProcessor" && s.kind === "class"));
  assert.ok(allSyms.some((s) => s.name === "orders" && s.kind === "table"));
  assert.ok(first.references.some((r) => r.symbol === "calculateTotal" && r.referencedIn === "src/App.tsx"));

  // Incremental cache hit on unchanged re-index
  const second = buildSemanticProjectIndex(files);
  assert.equal(second.cacheHits, files.length);

  // Symbol search
  const found = searchProjectSymbols(second, "calculateTotal", 10);
  assert.ok(found.length >= 1);
  assert.equal(found[0].name, "calculateTotal");
});

test("semantic retrieval and outline compression prioritize relevant files and save tokens", () => {
  const bigHelper = Array.from({ length: 40 }, (_, i) => `export function helper_${i}(x: number) { return x + ${i}; }`).join("\n");
  const files = [
    makeFile("src/auth/session.ts", `export function verifySessionToken(token: string) { return token.length > 10; }`),
    makeFile("src/routes/login.ts", `import { verifySessionToken } from "../auth/session";\nexport function handleLogin(t: string) { return verifySessionToken(t); }`),
    makeFile("src/utils/unrelated.ts", bigHelper),
    makeFile("package.json", JSON.stringify({ name: "demo", dependencies: { react: "^19.0.0" } }), "json"),
  ];
  const intel = analyzeOtexProject(files);
  const idx = buildSemanticProjectIndex(files);
  const retrieved = semanticRetrieveFiles(files, "fix verifySessionToken bug in login", intel, idx, [], 3);
  assert.ok(retrieved.length >= 2);
  assert.ok(retrieved.slice(0, 2).some((r) => r.file.path === "src/auth/session.ts"));
  assert.ok(retrieved.slice(0, 2).some((r) => r.file.path === "src/routes/login.ts"));

  const outlineEntry = idx.files.get("src/utils/unrelated.ts")!;
  const outline = buildFileOutline({
    path: "src/utils/unrelated.ts",
    language: "typescript",
    lines: bigHelper.split("\n").length,
    imports: outlineEntry.imports,
    symbols: outlineEntry.symbols,
    exports: outlineEntry.exports,
  });
  assert.ok(outline.length < bigHelper.length);

  const archQ = analyzeArchitectureAndQuality(files, intel, idx);
  const dbg = analyzeDebugArtifacts("Error in src/routes/login.ts:2:10", files, idx);
  const plan = buildReasoningPlan("fix verifySessionToken bug", dbg, ["src/auth/session.ts"], idx, archQ.architecture);
  const ctx = buildEngineeredContext({
    allFiles: files,
    retrieved,
    index: idx,
    intel,
    architecture: archQ.architecture,
    quality: archQ.quality,
    reasoning: plan,
    debugDossier: dbg,
    budgetChars: 6000,
  });
  assert.ok(ctx.contextText.includes("verifySessionToken"));
  assert.ok(ctx.estimatedTokens > 0);
  assert.ok(ctx.includedFullFiles.includes("src/auth/session.ts"));
});

test("architecture intelligence detects circular dependencies, layer violations, duplicates, and security findings", () => {
  const dupBlock = [
    "  const a = input.trim().toLowerCase();",
    "  const b = a.replace(/[^a-z0-9]/g, '-');",
    "  const c = b.replace(/-+/g, '-');",
    "  const d = c.replace(/^-|-$/g, '');",
    "  const e = d.slice(0, 64);",
    "  return e || 'default';",
  ].join("\n");

  const files = [
    makeFile("src/a.ts", `import { b } from "./b";\nexport function a() { return b(); }`),
    makeFile("src/b.ts", `import { a } from "./a";\nexport function b() { return a(); }`),
    makeFile(
      "src/components/BadView.tsx",
      `import { dbQuery } from "../../server/db";
export function BadView(html: string) {
  const x = eval("1+1");
  return <div dangerouslySetInnerHTML={{ __html: html }}>{dbQuery()}{x}</div>;
}`,
      "tsx"
    ),
    makeFile(
      "server/db.ts",
      `export function dbQuery(userId: string) {
  return \`SELECT * FROM users WHERE id = \${userId}\`;
}`
    ),
    makeFile("src/slug1.ts", `export function slug1(input: string) {\n${dupBlock}\n}`),
    makeFile("src/slug2.ts", `export function slug2(input: string) {\n${dupBlock}\n}`),
  ];

  const intel = analyzeOtexProject(files);
  const idx = buildSemanticProjectIndex(files);
  const cycles = detectCircularDependencies(idx);
  assert.ok(cycles.length >= 1);
  assert.ok(cycles[0].includes("src/a.ts") && cycles[0].includes("src/b.ts"));

  const dups = detectDuplicateCodeBlocks(files);
  assert.ok(dups.length >= 1);

  const { architecture, quality } = analyzeArchitectureAndQuality(files, intel, idx);
  assert.ok(architecture.circularDependencies.length >= 1);
  assert.ok(architecture.layerViolations.length >= 1);
  assert.ok(quality.findings.some((f) => f.code === "DYNAMIC_EVAL"));
  assert.ok(quality.findings.some((f) => f.code === "UNSAFE_INNERHTML"));
  assert.ok(quality.findings.some((f) => f.code === "SQL_INTERPOLATION"));
  assert.ok(architecture.healthScore < 100);
  assert.ok(quality.maintainabilityScore < 100);

  const complexity = estimateCyclomaticComplexity("if (a && b) { for (const x of arr) { return x || c; } }");
  assert.ok(complexity >= 5);
});

test("debug dossier parses TypeScript errors and Node stack traces with root-cause mapping", () => {
  const files = [
    makeFile("src/utils/date.ts", `export function formatDate(d: Date) {\n  return d.toISOString();\n}`),
    makeFile("src/App.tsx", `import { formatDate } from "./utils/date";\nexport function App() { return formatDate(new Date()); }`, "tsx"),
  ];
  const idx = buildSemanticProjectIndex(files);
  const trace = `src/utils/date.ts(2,10): error TS2339: Property 'toISOString' does not exist on type 'never'.
    at formatDate (src/utils/date.ts:2:10)
    at App (src/App.tsx:2:35)`;
  const dossier = analyzeDebugArtifacts(trace, files, idx);
  assert.equal(dossier.hasDebugArtifact, true);
  assert.ok(dossier.frames.length >= 2);
  assert.equal(dossier.rootCauseFrame?.file, "src/utils/date.ts");
  assert.equal(classifyEngineeringTask(trace, dossier.hasDebugArtifact), "debug");

  const blast = computeBlastRadius(idx, ["src/utils/date.ts"]);
  assert.ok(blast.directDependents.includes("src/App.tsx"));
});

test("verification engine catches broken imports, missing npm deps, invalid JSON, and removed exports", () => {
  const prevFiles = [
    makeFile("package.json", JSON.stringify({ name: "app", dependencies: { react: "^19.0.0" } }), "json"),
    makeFile("src/lib.ts", `export function greet() { return "hi"; }\nexport function bye() { return "bye"; }`),
    makeFile("src/consumer.ts", `import { greet, bye } from "./lib";\nexport const out = greet() + bye();`),
  ];
  const prevIndex = buildSemanticProjectIndex(prevFiles);

  const patchedFiles = [
    { path: "package.json", content: `{"name": "app", }` }, // invalid JSON
    { path: "src/lib.ts", content: `export function greet() { return "hi"; }` }, // removed bye()
    { path: "src/new.ts", content: `import { x } from "./missingFile";\nimport z from "nonexistent-pkg-xyz";\nexport const y = x || z;` },
  ];
  const merged = [
    ...prevFiles.filter((f) => !patchedFiles.some((p) => p.path === f.path)),
    ...patchedFiles.map((p) => makeFile(p.path, p.content, p.path.endsWith(".json") ? "json" : "typescript")),
  ];
  const nextIndex = buildSemanticProjectIndex(merged);
  const verification = verifyOtexChanges({
    allFiles: prevFiles,
    patches: patchedFiles,
    index: nextIndex,
    previousIndex: prevIndex,
  });

  assert.equal(verification.passed, false);
  assert.ok(verification.score < 100);
  assert.ok(verification.issues.some((i) => i.code === "INVALID_JSON"));
  assert.ok(verification.brokenImports.some((b) => b.specifier === "./missingFile"));
  assert.ok(verification.missingPackages.some((m) => m.pkg === "nonexistent-pkg-xyz"));
  assert.ok(verification.removedExports.some((r) => r.symbol === "bye" && r.file === "src/lib.ts"));
});

test("model capability registry and intelligent router stay free-tier by default", () => {
  assert.equal(GEMINI_MODEL_CAPABILITIES["gemini-3.5-flash-lite"].tier, "free");
  assert.equal(GEMINI_MODEL_CAPABILITIES["gemini-helium"].tier, "free");
  assert.equal(GEMINI_MODEL_CAPABILITIES["gemini-4-hydrogen"].tier, "free");
  assert.equal(GEMINI_MODEL_CAPABILITIES["gemini-4-neon"].tier, "paid");

  const fastRoute = selectOptimalModelRoute({ taskKind: "explain", mode: "low", requestedModel: "auto" });
  assert.equal(fastRoute.preferredModel, "oten-fast");
  assert.equal(fastRoute.tierPolicy, "free_tier_default");

  const deepRoute = selectOptimalModelRoute({ taskKind: "architecture", mode: "ultra", requestedModel: "auto" });
  assert.equal(deepRoute.preferredModel, "oten-pro");
  assert.equal(deepRoute.tierPolicy, "free_tier_default");

  const explicitRoute = selectOptimalModelRoute({ taskKind: "debug", mode: "medium", requestedModel: "oten-code" });
  assert.equal(explicitRoute.preferredModel, "oten-code");
  assert.equal(explicitRoute.tierPolicy, "explicit_override");
});
