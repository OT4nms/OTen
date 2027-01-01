import path from "path";
import type { OtexIndexFileInput, OtexProjectIntelligence } from "./otexIntelligence.ts";
import {
  computeBlastRadius,
  estimateTokens,
  extractPackageName,
  resolveImportSpecifier,
  type OtexSemanticProjectIndex,
  type OtexSemanticRetrievalItem,
} from "./otexSemanticIndex.ts";
import type { OtexArchitectureReport, OtexQualityReport } from "./otexArchitecture.ts";

export type OtexTaskKind =
  | "debug"
  | "architecture"
  | "review"
  | "security"
  | "refactor"
  | "feature"
  | "build"
  | "explain";

export interface OtexReasoningPlan {
  taskKind: OtexTaskKind;
  complexity: "low" | "medium" | "high";
  recommendedSteps: string[];
  tradeOffChecklist: string[];
  regressionRisks: string[];
  blastRadius: { directDependents: string[]; transitiveDependents: string[]; riskLevel: "low" | "medium" | "high" };
  directiveText: string;
}

export interface OtexParsedErrorFrame {
  file: string;
  matchedProjectPath: string | null;
  line: number;
  column?: number;
  symbol?: string;
  errorCode?: string;
  message?: string;
  source: "typescript" | "node" | "python" | "generic";
}

export interface OtexDebugDossier {
  hasDebugArtifact: boolean;
  errorType: string | null;
  rootCauseFrame: OtexParsedErrorFrame | null;
  frames: OtexParsedErrorFrame[];
  cascadingCount: number;
  summaryText: string;
}

export interface OtexEngineeredContext {
  contextText: string;
  includedFullFiles: string[];
  includedOutlineFiles: string[];
  estimatedTokens: number;
  rawTokensWithoutCompression: number;
  savedTokensByCompression: number;
}

export interface OtexVerificationIssue {
  severity: "error" | "warning" | "info";
  code: string;
  file: string;
  line?: number;
  message: string;
}

export interface OtexVerificationResult {
  passed: boolean;
  score: number;
  issues: OtexVerificationIssue[];
  brokenImports: Array<{ file: string; specifier: string; line: number }>;
  missingPackages: Array<{ file: string; pkg: string; line: number }>;
  removedExports: Array<{ file: string; symbol: string }>;
  summary: string;
}

export function classifyEngineeringTask(message: string, hasDebugTrace: boolean): OtexTaskKind {
  const m = String(message || "").toLowerCase();
  if (hasDebugTrace || /\b(error|bug|crash|exception|stack\s*trace|traceback|typeerror|syntaxerror|referenceerror|cannot\s+find|undefined\s+is\s+not|failed\s+to|fix|debug|broken|sall7|sla7|moxkil|mochkil)\b|(?:خطأ|مشكل|صلح)/i.test(m)) {
    return "debug";
  }
  if (/\b(audit|security|vulnerab|owasp|cwe|xss|sqli|injection|secret|hardcode|penetration|threat)\b|(?:أمني|امني|ثغرات)/i.test(m)) {
    return "security";
  }
  if (/\b(architect|circular|coupling|scalab|migration|layer|monolith|decouple|module\s+structure)\b|(?:هندسة|بنية)/i.test(m)) {
    return "architecture";
  }
  if (/\b(review|quality|maintainab|complexity|duplicate|smell|critique|assess)\b|(?:مراجعة|جودة)/i.test(m)) {
    return "review";
  }
  if (/\b(refactor|cleanup|clean\s+up|extract|split|reorganize|dedup|simplify|modernize|optimize|performance)\b/i.test(m)) {
    return "refactor";
  }
  if (/\b(build|create|scaffold|new\s+project|from\s+scratch|generate\s+app|sayeb|9ad|bni)\b|(?:انشئ|أنشئ|صاوب|قاد|بني)/i.test(m)) {
    return "build";
  }
  if (/\b(explain|what\s+does|how\s+does|why\s+|walk\s+me\s+through|understand|summarize|chno|kifach|3lach|شرح)\b/i.test(m)) {
    return "explain";
  }
  return "feature";
}

function matchProjectPath(rawFile: string, allPaths: string[]): string | null {
  const clean = rawFile.replace(/\\/g, "/").replace(/^\.\//, "").replace(/^\/+/, "");
  if (allPaths.includes(clean)) return clean;
  // Suffix match for absolute paths like /app/src/App.tsx
  const suffixMatches = allPaths.filter((p) => clean.endsWith(`/${p}`) || clean === p || p.endsWith(`/${clean}`));
  if (suffixMatches.length === 1) return suffixMatches[0];
  if (suffixMatches.length > 1) return suffixMatches.sort((a, b) => b.length - a.length)[0];
  const base = path.posix.basename(clean);
  const byBase = allPaths.filter((p) => path.posix.basename(p) === base);
  return byBase.length === 1 ? byBase[0] : null;
}

export function analyzeDebugArtifacts(
  message: string,
  allFiles: OtexIndexFileInput[],
  index: OtexSemanticProjectIndex
): OtexDebugDossier {
  const text = String(message || "");
  const allPaths = allFiles.map((f) => f.path);
  const frames: OtexParsedErrorFrame[] = [];

  // TypeScript compiler errors: src/App.tsx(12,5): error TS2339: ...
  const tsRe = /([^\s(:]+\.(?:tsx?|jsx?|mjs|cjs))\((\d+),(\d+)\):\s*error\s+(TS\d+):\s*([^\n]+)/gi;
  let m: RegExpExecArray | null;
  while ((m = tsRe.exec(text)) !== null && frames.length < 20) {
    const matched = matchProjectPath(m[1], allPaths);
    const line = Number(m[2]);
    const sym = matched
      ? index.files.get(matched)?.symbols.find((s) => line >= s.line && line <= s.endLine)?.name
      : undefined;
    frames.push({
      file: m[1],
      matchedProjectPath: matched,
      line,
      column: Number(m[3]),
      symbol: sym,
      errorCode: m[4],
      message: m[5].trim().slice(0, 200),
      source: "typescript",
    });
  }

  // Node.js / Browser / V8 stack frames: at fnName (path/file.ts:42:13) or at path/file.ts:42:13
  const nodeRe = /at\s+(?:([A-Za-z0-9_$.<>]+)\s+\()?((?:[A-Za-z]:)?[^\s():]+\.(?:tsx?|jsx?|mjs|cjs)):(\d+):(\d+)\)?/g;
  while ((m = nodeRe.exec(text)) !== null && frames.length < 20) {
    if (/node_modules|node:internal/.test(m[2])) continue;
    const matched = matchProjectPath(m[2], allPaths);
    const line = Number(m[3]);
    frames.push({
      file: m[2],
      matchedProjectPath: matched,
      line,
      column: Number(m[4]),
      symbol: m[1] || (matched ? index.files.get(matched)?.symbols.find((s) => line >= s.line && line <= s.endLine)?.name : undefined),
      source: "node",
    });
  }

  // Python traceback frames: File "app.py", line 17, in handler
  const pyRe = /File\s+"([^"]+\.py)",\s+line\s+(\d+)(?:,\s+in\s+([A-Za-z0-9_<>]+))?/g;
  while ((m = pyRe.exec(text)) !== null && frames.length < 20) {
    const matched = matchProjectPath(m[1], allPaths);
    frames.push({
      file: m[1],
      matchedProjectPath: matched,
      line: Number(m[2]),
      symbol: m[3],
      source: "python",
    });
  }

  // Generic compiler/eslint: src/foo.ts:12:5
  if (frames.length === 0) {
    const genRe = /([a-zA-Z0-9_./-]+\.(?:tsx?|jsx?|mjs|cjs|py|go|rs|css|json)):(\d+)(?::(\d+))?/g;
    while ((m = genRe.exec(text)) !== null && frames.length < 10) {
      const matched = matchProjectPath(m[1], allPaths);
      if (matched) {
        frames.push({
          file: m[1],
          matchedProjectPath: matched,
          line: Number(m[2]),
          column: m[3] ? Number(m[3]) : undefined,
          source: "generic",
        });
      }
    }
  }

  const errTypeMatch = text.match(/\b(TypeError|SyntaxError|ReferenceError|RangeError|URIError|AssertionError|ImportError|ModuleNotFoundError|KeyError|AttributeError|ValueError|ZeroDivisionError|ERR_[A-Z_]+|TS\d{4}|ECONNREFUSED|ENOENT|SQLITE_[A-Z_]+)\b/);
  const hasDebugArtifact = frames.length > 0 || Boolean(errTypeMatch);
  const rootCauseFrame = frames.find((f) => Boolean(f.matchedProjectPath)) || frames[0] || null;
  const cascadingCount = Math.max(0, frames.length - 1);

  const summaryParts: string[] = [];
  if (errTypeMatch) summaryParts.push(`Detected error type: ${errTypeMatch[1]}`);
  if (rootCauseFrame) {
    summaryParts.push(
      `Primary location: ${rootCauseFrame.matchedProjectPath || rootCauseFrame.file}:${rootCauseFrame.line}${rootCauseFrame.symbol ? ` (in ${rootCauseFrame.symbol})` : ""}${rootCauseFrame.errorCode ? ` [${rootCauseFrame.errorCode}]` : ""}${rootCauseFrame.message ? ` — ${rootCauseFrame.message}` : ""}`
    );
  }
  if (cascadingCount > 0) {
    summaryParts.push(`${cascadingCount} additional/cascading frame(s) detected — fix the root cause first.`);
  }

  return {
    hasDebugArtifact,
    errorType: errTypeMatch ? errTypeMatch[1] : null,
    rootCauseFrame,
    frames,
    cascadingCount,
    summaryText: summaryParts.join("\n"),
  };
}

export function buildReasoningPlan(
  message: string,
  debugDossier: OtexDebugDossier,
  primaryPaths: string[],
  index: OtexSemanticProjectIndex,
  arch: OtexArchitectureReport | null
): OtexReasoningPlan {
  const taskKind = classifyEngineeringTask(message, debugDossier.hasDebugArtifact);
  const blastRadius = computeBlastRadius(index, primaryPaths);
  const complexity: "low" | "medium" | "high" =
    blastRadius.riskLevel === "high" ||
    taskKind === "architecture" ||
    taskKind === "build" ||
    primaryPaths.length >= 5 ||
    message.length > 1000
      ? "high"
      : taskKind === "debug" || taskKind === "refactor" || taskKind === "security" || primaryPaths.length >= 2
        ? "medium"
        : "low";

  const stepMap: Record<OtexTaskKind, string[]> = {
    debug: [
      "Reproduce and isolate the root-cause file/symbol (separate root cause from cascading errors).",
      "Inspect callers, types, null/undefined paths, and state transitions.",
      "Apply the smallest targeted fix preserving unrelated contracts.",
      "Verify imports, types, and edge cases; suggest an alternative approach if the first hypothesis fails.",
    ],
    architecture: [
      "Map current module boundaries, coupling, and dependency cycles.",
      "Compare at least two architectural options with explicit trade-offs.",
      "Propose a safe, incremental, reversible migration path.",
    ],
    review: [
      "Audit correctness, security, performance, complexity, and duplication.",
      "Rank concrete findings by severity with exact file:line citations and patches.",
      "Note regression risks across dependent modules.",
    ],
    security: [
      "Inspect untrusted input paths, auth checks, SQL/shell/DOM sinks, and secrets handling.",
      "Report confirmed vulnerabilities with CWE/OWASP context and realistic exploit paths.",
      "Provide minimal, production-safe remediation patches.",
    ],
    refactor: [
      "Preserve external exports and behavioral contracts across dependent modules.",
      "Break down high-complexity or duplicated logic incrementally.",
      "Double-check all reverse dependents for signature compatibility.",
    ],
    feature: [
      "Understand existing conventions, types, and API contracts before editing.",
      "Design the minimal multi-file change plan across impacted layers.",
      "Implement complete working logic with error handling and zero TODO stubs.",
    ],
    build: [
      "Plan cohesive architecture covering every requirement from the prompt.",
      "Generate foundation configs/types/schemas first, then backend/core, then UI/styles/docs.",
      "Validate imports, dependencies, and runtime readiness.",
    ],
    explain: [
      "Trace the entry points, key symbols, and cross-file data flow.",
      "Explain important design decisions and trade-offs clearly.",
    ],
  };

  const tradeOffChecklist =
    complexity === "high"
      ? [
          "Simplicity vs extensibility",
          "Backward compatibility of exported symbols & API contracts",
          "Performance / bundle / DB query impact",
          "Security boundaries (validation, auth, safe DOM/SQL)",
        ]
      : ["Minimal surgical diff vs broader cleanup", "Contract compatibility with callers"];

  const regressionRisks: string[] = [];
  if (blastRadius.directDependents.length > 0) {
    regressionRisks.push(
      `Direct dependents impacted (${blastRadius.directDependents.length}): ${blastRadius.directDependents.slice(0, 5).join(", ")}`
    );
  }
  if (blastRadius.transitiveDependents.length > 0) {
    regressionRisks.push(`Transitive dependents impacted: ${blastRadius.transitiveDependents.length} file(s).`);
  }
  if (arch && arch.circularDependencies.length > 0) {
    regressionRisks.push(`Project has ${arch.circularDependencies.length} circular dependency cycle(s) — avoid adding reverse imports.`);
  }

  const directiveText = [
    `ENGINEERING REASONING PROFILE: task=${taskKind.toUpperCase()} | complexity=${complexity.toUpperCase()} | blast_radius=${blastRadius.riskLevel.toUpperCase()}`,
    `Plan steps:\n${stepMap[taskKind].map((s, i) => `  ${i + 1}. ${s}`).join("\n")}`,
    regressionRisks.length > 0 ? `Regression risks:\n${regressionRisks.map((r) => `  - ${r}`).join("\n")}` : "",
    `Trade-offs to evaluate: ${tradeOffChecklist.join(" · ")}`,
  ]
    .filter(Boolean)
    .join("\n");

  return {
    taskKind,
    complexity,
    recommendedSteps: stepMap[taskKind],
    tradeOffChecklist,
    regressionRisks,
    blastRadius,
    directiveText,
  };
}

export function buildEngineeredContext(params: {
  allFiles: OtexIndexFileInput[];
  retrieved: OtexSemanticRetrievalItem[];
  index: OtexSemanticProjectIndex;
  intel: OtexProjectIntelligence;
  architecture: OtexArchitectureReport;
  quality: OtexQualityReport;
  reasoning: OtexReasoningPlan;
  debugDossier: OtexDebugDossier;
  budgetChars: number;
}): OtexEngineeredContext {
  const sections: string[] = [];
  const includedFullFiles: string[] = [];
  const includedOutlineFiles: string[] = [];
  let remaining = Math.max(4000, params.budgetChars);

  const rawTokensWithoutCompression = params.allFiles.reduce(
    (sum, f) => sum + estimateTokens(f.content),
    0
  );

  // 1. Compact architectural & quality digest
  const digest = [
    `Project Digest: ${params.intel.summary_text}`,
    `Quality: ${params.quality.summary}`,
    params.architecture.circularDependencies.length > 0
      ? `Circular deps: ${params.architecture.circularDependencies.slice(0, 3).map((c) => c.join(" <-> ")).join("; ")}`
      : "",
    params.architecture.layerViolations.length > 0
      ? `Layer violations: ${params.architecture.layerViolations.slice(0, 3).map((v) => `${v.from}->${v.to}`).join(", ")}`
      : "",
    params.index.references.length > 0
      ? `Key cross-file refs: ${params.index.references.slice(0, 12).map((r) => `${r.symbol}(${r.definedIn}->${r.referencedIn})`).join(", ")}`
      : "",
  ]
    .filter(Boolean)
    .join("\n");
  sections.push(digest);
  remaining -= digest.length;

  // 2. Reasoning & debug dossier
  if (params.debugDossier.hasDebugArtifact && params.debugDossier.summaryText) {
    const dbg = `DEBUG ROOT-CAUSE DOSSIER:\n${params.debugDossier.summaryText}`;
    sections.push(dbg);
    remaining -= dbg.length;
  }
  sections.push(params.reasoning.directiveText);
  remaining -= params.reasoning.directiveText.length;

  // 3. Full source code for primary/high-score files (up to ~75% of remaining budget)
  const fullBudget = Math.floor(remaining * 0.78);
  let usedFull = 0;
  const fullBlocks: string[] = [];
  const outlineBlocks: string[] = [];

  for (const item of params.retrieved) {
    const entry = params.index.files.get(item.file.path);
    const shouldTryFull =
      item.role === "primary" || (item.role === "linked" && item.file.size_bytes <= 10_000 && usedFull < fullBudget * 0.85);
    if (shouldTryFull && usedFull < fullBudget) {
      const numbered = item.file.content
        .split("\n")
        .map((line, idx) => `${idx + 1}: ${line}`)
        .join("\n");
      const block = `\n=== FULL FILE: ${item.file.path} (${item.file.language}, score=${Math.round(item.score)}, ${item.reasons.join("; ") || "relevant"}) ===\n${numbered}`;
      if (usedFull + block.length <= fullBudget || fullBlocks.length === 0) {
        const safeBlock =
          usedFull + block.length <= fullBudget
            ? block
            : `${block.slice(0, Math.max(800, fullBudget - usedFull))}\n...[truncated — request specific section if needed]`;
        fullBlocks.push(safeBlock);
        usedFull += safeBlock.length;
        includedFullFiles.push(item.file.path);
        continue;
      }
    }
    if (entry && entry.outline) {
      outlineBlocks.push(entry.outline);
      includedOutlineFiles.push(item.file.path);
    }
  }

  // Add compressed outlines for remaining unincluded linked/important files within budget
  const remainingAfterFull = Math.max(0, remaining - usedFull);
  let usedOutlines = 0;
  const selectedOutlines: string[] = [];
  for (const ob of outlineBlocks) {
    if (usedOutlines + ob.length > remainingAfterFull) break;
    selectedOutlines.push(ob);
    usedOutlines += ob.length + 1;
  }
  const alreadyCovered = new Set([...includedFullFiles, ...includedOutlineFiles]);
  for (const [p, entry] of params.index.files.entries()) {
    if (alreadyCovered.has(p)) continue;
    if (entry.exports.length === 0 && entry.symbols.length === 0) continue;
    if (usedOutlines + entry.outline.length > remainingAfterFull) break;
    selectedOutlines.push(entry.outline);
    includedOutlineFiles.push(p);
    usedOutlines += entry.outline.length + 1;
  }

  if (fullBlocks.length > 0) {
    sections.push(`Relevant file contents:\n${fullBlocks.join("\n")}`);
  }
  if (selectedOutlines.length > 0) {
    sections.push(`Compressed module outlines (symbol index for cross-file awareness):\n${selectedOutlines.join("\n")}`);
  }

  const contextText = sections.join("\n\n");
  const estimatedTokens = estimateTokens(contextText);
  return {
    contextText,
    includedFullFiles,
    includedOutlineFiles,
    estimatedTokens,
    rawTokensWithoutCompression,
    savedTokensByCompression: Math.max(0, rawTokensWithoutCompression - estimatedTokens),
  };
}

function checkBalancedSyntax(filePath: string, content: string): OtexVerificationIssue[] {
  const issues: OtexVerificationIssue[] = [];
  const lower = filePath.toLowerCase();

  if (lower.endsWith(".json")) {
    try {
      JSON.parse(content);
    } catch (err) {
      issues.push({
        severity: "error",
        code: "INVALID_JSON",
        file: filePath,
        message: `Invalid JSON: ${err instanceof Error ? err.message : String(err)}`,
      });
    }
    return issues;
  }

  if (!/\.(ts|tsx|js|jsx|mjs|cjs|css|scss|go|rs|java|php|cs)$/i.test(lower)) {
    return issues;
  }

  let braces = 0;
  let parens = 0;
  let brackets = 0;
  let quote: '"' | "'" | "`" | null = null;
  let inLineComment = false;
  let inBlockComment = false;
  let escaped = false;
  let line = 1;

  for (let i = 0; i < content.length; i++) {
    const ch = content[i];
    const next = content[i + 1];
    if (ch === "\n") {
      line++;
      inLineComment = false;
      if (quote === '"' || quote === "'") {
        // Non-template strings rarely span raw unescaped newlines
        quote = null;
      }
      escaped = false;
      continue;
    }
    if (inLineComment) continue;
    if (inBlockComment) {
      if (ch === "*" && next === "/") {
        inBlockComment = false;
        i++;
      }
      continue;
    }
    if (quote) {
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === "/" && next === "/") {
      inLineComment = true;
      i++;
      continue;
    }
    if (ch === "/" && next === "*") {
      inBlockComment = true;
      i++;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      quote = ch;
      continue;
    }
    if (ch === "{") braces++;
    else if (ch === "}") {
      braces--;
      if (braces < 0) {
        issues.push({ severity: "error", code: "UNMATCHED_BRACE", file: filePath, line, message: "Unexpected closing `}`." });
        braces = 0;
      }
    } else if (ch === "(") parens++;
    else if (ch === ")") {
      parens--;
      if (parens < 0) {
        issues.push({ severity: "error", code: "UNMATCHED_PAREN", file: filePath, line, message: "Unexpected closing `)`." });
        parens = 0;
      }
    } else if (ch === "[") brackets++;
    else if (ch === "]") {
      brackets--;
      if (brackets < 0) {
        issues.push({ severity: "error", code: "UNMATCHED_BRACKET", file: filePath, line, message: "Unexpected closing `]`." });
        brackets = 0;
      }
    }
  }

  if (braces > 0) issues.push({ severity: "error", code: "UNCLOSED_BRACE", file: filePath, message: `${braces} unclosed \`{\` brace(s).` });
  if (parens > 0) issues.push({ severity: "error", code: "UNCLOSED_PAREN", file: filePath, message: `${parens} unclosed \`(\` parenthesis/es.` });
  if (brackets > 0) issues.push({ severity: "error", code: "UNCLOSED_BRACKET", file: filePath, message: `${brackets} unclosed \`[\` bracket(s).` });
  if (inBlockComment) issues.push({ severity: "error", code: "UNCLOSED_COMMENT", file: filePath, message: "Unclosed `/*` block comment." });

  return issues;
}

const NODE_BUILTINS = new Set([
  "fs", "path", "os", "http", "https", "url", "crypto", "stream", "util", "events",
  "buffer", "child_process", "zlib", "net", "tls", "dns", "assert", "readline", "timers",
  "worker_threads", "cluster", "perf_hooks", "async_hooks", "querystring", "string_decoder",
  "vm", "module", "process", "console", "sqlite", "test",
]);

export function verifyOtexChanges(params: {
  allFiles: OtexIndexFileInput[];
  patches: Array<{ path: string; content: string; previous_content?: string }>;
  index: OtexSemanticProjectIndex;
  previousIndex?: OtexSemanticProjectIndex;
}): OtexVerificationResult {
  const issues: OtexVerificationIssue[] = [];
  const brokenImports: Array<{ file: string; specifier: string; line: number }> = [];
  const missingPackages: Array<{ file: string; pkg: string; line: number }> = [];
  const removedExports: Array<{ file: string; symbol: string }> = [];

  // Build merged virtual file path set (existing + newly created patch files)
  const mergedMap = new Map<string, string>();
  for (const f of params.allFiles) mergedMap.set(f.path, f.content);
  for (const p of params.patches) mergedMap.set(p.path, p.content);
  const allPaths = new Set(mergedMap.keys());

  // Collect declared npm dependencies from package.json (fall back to previous valid copy if patch breaks JSON)
  const declaredPkgs = new Set<string>();
  const pkgCandidates = [
    mergedMap.get("package.json"),
    params.allFiles.find((f) => f.path === "package.json")?.content,
  ].filter((v): v is string => typeof v === "string" && v.length > 0);
  let hasPackageJson = false;
  for (const pkgRaw of pkgCandidates) {
    try {
      const pkg = JSON.parse(pkgRaw) as { dependencies?: Record<string, string>; devDependencies?: Record<string, string>; peerDependencies?: Record<string, string> };
      hasPackageJson = true;
      for (const k of Object.keys(pkg.dependencies || {})) declaredPkgs.add(k);
      for (const k of Object.keys(pkg.devDependencies || {})) declaredPkgs.add(k);
      for (const k of Object.keys(pkg.peerDependencies || {})) declaredPkgs.add(k);
      break;
    } catch {
      // Handled by checkBalancedSyntax; continue to prior valid package.json if available
    }
  }

  for (const patch of params.patches) {
    // 1. Syntax / JSON validation
    issues.push(...checkBalancedSyntax(patch.path, patch.content));

    // 2. Security regression checks on newly generated content
    const lines = patch.content.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const ln = lines[i];
      if (/(SELECT|INSERT|UPDATE|DELETE)[\s\S]{0,60}\$\{/i.test(ln)) {
        issues.push({ severity: "warning", code: "SQL_INTERPOLATION", file: patch.path, line: i + 1, message: "Possible SQL string interpolation." });
      }
      if (/\beval\s*\(/.test(ln) && /\.(js|jsx|ts|tsx|py)$/i.test(patch.path)) {
        issues.push({ severity: "warning", code: "EVAL", file: patch.path, line: i + 1, message: "Avoid dynamic eval()." });
      }
      if (/\.innerHTML\s*=|\bdangerouslySetInnerHTML\b/.test(ln)) {
        issues.push({ severity: "warning", code: "DOM_HTML", file: patch.path, line: i + 1, message: "Direct innerHTML / dangerouslySetInnerHTML usage." });
      }
      if (/(?:api[_-]?key|secret|password)\s*[:=]\s*["'][A-Za-z0-9_\-+/=]{20,}["']/i.test(ln) && !/example|placeholder|your_/i.test(ln)) {
        issues.push({ severity: "error", code: "SECRET", file: patch.path, line: i + 1, message: "Possible hardcoded credential." });
      }
      if (/TODO|FIXME|\/\/\s*\.\.\.\s*rest/i.test(ln) && /\.(ts|tsx|js|jsx|py)$/i.test(patch.path)) {
        issues.push({ severity: "info", code: "PLACEHOLDER", file: patch.path, line: i + 1, message: "Placeholder or incomplete marker detected." });
      }
    }

    // 3. Relative import & package dependency verification for JS/TS
    if (/\.(ts|tsx|js|jsx|mjs|cjs)$/i.test(patch.path)) {
      const impRe = /(?:import\s+(?:[^"']+from\s+)?|export\s+[^"']+from\s+|require\(\s*)["']([^"']+)["']/g;
      let im: RegExpExecArray | null;
      while ((im = impRe.exec(patch.content)) !== null) {
        const spec = im[1];
        const lineNum = patch.content.slice(0, im.index).split("\n").length;
        if (spec.startsWith(".") || spec.startsWith("@/") || spec.startsWith("~/")) {
          const resolved = resolveImportSpecifier(patch.path, spec, allPaths);
          if (!resolved) {
            brokenImports.push({ file: patch.path, specifier: spec, line: lineNum });
            issues.push({
              severity: "error",
              code: "BROKEN_IMPORT",
              file: patch.path,
              line: lineNum,
              message: `Import \`${spec}\` does not match any file in the project.`,
            });
          }
        } else if (hasPackageJson && !spec.startsWith("node:") && !spec.startsWith("http:") && !spec.startsWith("https:")) {
          const pkgName = extractPackageName(spec);
          if (!NODE_BUILTINS.has(pkgName) && !declaredPkgs.has(pkgName)) {
            missingPackages.push({ file: patch.path, pkg: pkgName, line: lineNum });
            issues.push({
              severity: "warning",
              code: "MISSING_DEP",
              file: patch.path,
              line: lineNum,
              message: `Package \`${pkgName}\` is imported but not listed in package.json.`,
            });
          }
        }
      }
    }

    // 4. Export regression detection (compare against previousIndex when file existed before)
    if (patch.previous_content || params.previousIndex?.files.has(patch.path)) {
      const prevEntry = params.previousIndex?.files.get(patch.path);
      const prevExports = prevEntry?.exports || [];
      if (prevExports.length > 0) {
        const reverseDeps = params.previousIndex?.reverseDeps.get(patch.path);
        for (const sym of prevExports) {
          const stillPresent = new RegExp(`\\bexport\\b[^\\n]*\\b${sym}\\b|\\bexport\\s*\\{[^}]*\\b${sym}\\b[^}]*\\}`).test(
            patch.content
          );
          if (!stillPresent && reverseDeps && reverseDeps.size > 0) {
            removedExports.push({ file: patch.path, symbol: sym });
            issues.push({
              severity: "warning",
              code: "REMOVED_EXPORT",
              file: patch.path,
              message: `Exported symbol \`${sym}\` was removed while ${reverseDeps.size} file(s) import \`${patch.path}\`.`,
            });
          }
        }
      }
    }
  }

  const errorCount = issues.filter((i) => i.severity === "error").length;
  const warningCount = issues.filter((i) => i.severity === "warning").length;
  const score = Math.max(0, Math.min(100, 100 - errorCount * 20 - warningCount * 6));
  const passed = errorCount === 0;
  const summary = passed
    ? warningCount === 0
      ? `Verification passed (${score}/100): syntax, imports, dependencies, and exports look clean.`
      : `Verification passed with ${warningCount} warning(s) (${score}/100).`
    : `Verification flagged ${errorCount} error(s) and ${warningCount} warning(s) (${score}/100).`;

  return {
    passed,
    score,
    issues: issues.slice(0, 30),
    brokenImports: brokenImports.slice(0, 15),
    missingPackages: missingPackages.slice(0, 15),
    removedExports: removedExports.slice(0, 15),
    summary,
  };
}
