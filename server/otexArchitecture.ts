import crypto from "crypto";
import type { OtexIndexFileInput, OtexProjectIntelligence } from "./otexIntelligence.ts";
import { estimateCyclomaticComplexity, type OtexSemanticProjectIndex } from "./otexSemanticIndex.ts";

export interface OtexCouplingMetric {
  file: string;
  fanIn: number;
  fanOut: number;
  instability: number;
  lines: number;
  complexity: number;
}

export interface OtexLayerViolation {
  from: string;
  to: string;
  rule: string;
  message: string;
}

export interface OtexDuplicateBlock {
  files: Array<{ file: string; startLine: number; endLine: number }>;
  linesCount: number;
  preview: string;
}

export interface OtexQualityFinding {
  severity: "critical" | "high" | "medium" | "low" | "info";
  category: "security" | "performance" | "complexity" | "maintainability" | "duplication" | "architecture";
  file: string;
  line: number;
  code: string;
  message: string;
  suggestion: string;
}

export interface OtexArchitectureReport {
  healthScore: number;
  circularDependencies: string[][];
  tightlyCoupled: OtexCouplingMetric[];
  hubModules: OtexCouplingMetric[];
  godFiles: Array<{ file: string; lines: number; symbols: number; complexity: number }>;
  orphanFiles: string[];
  layerViolations: OtexLayerViolation[];
  recommendations: string[];
}

export interface OtexQualityReport {
  maintainabilityScore: number;
  averageComplexity: number;
  maxComplexity: { file: string; symbol?: string; complexity: number };
  duplicateBlocks: OtexDuplicateBlock[];
  findings: OtexQualityFinding[];
  summary: string;
}

// Tarjan's Strongly Connected Components algorithm for real circular dependency detection
export function detectCircularDependencies(index: OtexSemanticProjectIndex): string[][] {
  let currentIndex = 0;
  const indices = new Map<string, number>();
  const lowlink = new Map<string, number>();
  const onStack = new Set<string>();
  const stack: string[] = [];
  const cycles: string[][] = [];

  const strongConnect = (v: string) => {
    indices.set(v, currentIndex);
    lowlink.set(v, currentIndex);
    currentIndex++;
    stack.push(v);
    onStack.add(v);

    for (const w of index.forwardDeps.get(v) || []) {
      if (!index.files.has(w)) continue;
      if (!indices.has(w)) {
        strongConnect(w);
        lowlink.set(v, Math.min(lowlink.get(v)!, lowlink.get(w)!));
      } else if (onStack.has(w)) {
        lowlink.set(v, Math.min(lowlink.get(v)!, indices.get(w)!));
      }
    }

    if (lowlink.get(v) === indices.get(v)) {
      const component: string[] = [];
      while (true) {
        const w = stack.pop()!;
        onStack.delete(w);
        component.push(w);
        if (w === v) break;
      }
      if (component.length > 1) {
        cycles.push(component.sort());
      }
    }
  };

  for (const filePath of index.files.keys()) {
    if (!indices.has(filePath)) strongConnect(filePath);
  }
  return cycles.slice(0, 15);
}

function classifyLayer(filePath: string): "ui" | "shared" | "server" | "db" | "test" | "config" | "other" {
  const lower = filePath.toLowerCase();
  if (/(^|\/)(tests?|__tests__|spec)\/|\.(test|spec)\.[a-z0-9]+$/.test(lower)) return "test";
  if (/(^|\/)(db|database|migrations?)\/|schema\.(ts|js|sql)$/.test(lower)) return "db";
  if (/(^|\/)(server|backend|api)\/|server\.(ts|js)$/.test(lower)) return "server";
  if (/(^|\/)(src\/components|components|pages|views|app)\/|\.(tsx|jsx|css|scss|html)$/.test(lower)) return "ui";
  if (/(^|\/)(shared|common|utils|lib|types)\//.test(lower)) return "shared";
  if (/(package\.json|tsconfig|vite\.config|tailwind\.config|\.env)/.test(lower)) return "config";
  return "other";
}

export function detectDuplicateCodeBlocks(
  files: OtexIndexFileInput[],
  windowSize = 6
): OtexDuplicateBlock[] {
  const hashMap = new Map<string, Array<{ file: string; startLine: number; endLine: number; preview: string }>>();

  for (const f of files) {
    if (!/\.(ts|tsx|js|jsx|mjs|cjs|py|go|rs|java|php|cs|css)$/i.test(f.path)) continue;
    if (f.size_bytes > 180_000) continue;
    const rawLines = f.content.split(/\r?\n/);
    const normLines = rawLines.map((ln) =>
      ln
        .trim()
        .replace(/\/\/.*$/, "")
        .replace(/\s+/g, " ")
    );

    for (let i = 0; i <= normLines.length - windowSize; i++) {
      const slice = normLines.slice(i, i + windowSize);
      // Skip trivial blocks (mostly empty, imports, closing braces)
      const substantive = slice.filter(
        (l) => l.length >= 8 && !/^import\s+/.test(l) && !/^[}\]);,]+$/.test(l)
      );
      if (substantive.length < 4) continue;
      const joined = slice.join("\n");
      if (joined.length < 120) continue;
      const h = crypto.createHash("sha1").update(joined).digest("hex").slice(0, 14);
      const list = hashMap.get(h) || [];
      if (list.length < 6) {
        list.push({
          file: f.path,
          startLine: i + 1,
          endLine: i + windowSize,
          preview: rawLines.slice(i, i + 2).join(" | ").trim().slice(0, 110),
        });
        hashMap.set(h, list);
      }
    }
  }

  const results: OtexDuplicateBlock[] = [];
  const seenPairs = new Set<string>();
  for (const occurrences of hashMap.values()) {
    const distinctFiles = new Set(occurrences.map((o) => o.file));
    if (occurrences.length < 2 || distinctFiles.size < 2) continue;
    const pairKey = Array.from(distinctFiles).sort().join("|") + ":" + occurrences[0].preview.slice(0, 30);
    if (seenPairs.has(pairKey)) continue;
    seenPairs.add(pairKey);
    results.push({
      files: occurrences.slice(0, 4).map(({ file, startLine, endLine }) => ({ file, startLine, endLine })),
      linesCount: windowSize,
      preview: occurrences[0].preview,
    });
    if (results.length >= 12) break;
  }
  return results;
}

export function analyzeArchitectureAndQuality(
  files: OtexIndexFileInput[],
  intel: OtexProjectIntelligence,
  index: OtexSemanticProjectIndex
): { architecture: OtexArchitectureReport; quality: OtexQualityReport } {
  const circularDependencies = detectCircularDependencies(index);
  const metrics: OtexCouplingMetric[] = [];
  const godFiles: Array<{ file: string; lines: number; symbols: number; complexity: number }> = [];
  const orphanFiles: string[] = [];
  const layerViolations: OtexLayerViolation[] = [];
  const findings: OtexQualityFinding[] = [];

  const entrySet = new Set(intel.entry_points);
  let totalComplexity = 0;
  let complexityCount = 0;
  let maxComplexity: { file: string; symbol?: string; complexity: number } = { file: "", complexity: 0 };
  let totalLines = 0;
  let commentLines = 0;

  for (const f of files) {
    const entry = index.files.get(f.path);
    const fanOut = index.forwardDeps.get(f.path)?.size || 0;
    const fanIn = index.reverseDeps.get(f.path)?.size || 0;
    const instability = fanIn + fanOut > 0 ? Number((fanOut / (fanIn + fanOut)).toFixed(2)) : 0;
    const lines = f.content.split(/\r?\n/);
    const isCode = /\.(ts|tsx|js|jsx|mjs|cjs|py|go|rs|java|php|cs)$/i.test(f.path);
    totalLines += lines.length;
    for (const ln of lines) {
      const t = ln.trim();
      if (t.startsWith("//") || t.startsWith("*") || t.startsWith("#")) commentLines++;
    }

    const fileComplexity = isCode ? estimateCyclomaticComplexity(f.content) : 1;
    if (isCode) {
      totalComplexity += fileComplexity;
      complexityCount++;
      if (fileComplexity > maxComplexity.complexity) {
        maxComplexity = { file: f.path, complexity: fileComplexity };
      }
    }

    for (const sym of entry?.symbols || []) {
      if (sym.complexity > maxComplexity.complexity) {
        maxComplexity = { file: f.path, symbol: sym.name, complexity: sym.complexity };
      }
      if (sym.complexity >= 18) {
        findings.push({
          severity: sym.complexity >= 30 ? "high" : "medium",
          category: "complexity",
          file: f.path,
          line: sym.line,
          code: "HIGH_COMPLEXITY",
          message: `Symbol \`${sym.name}\` has high cyclomatic complexity (${sym.complexity}).`,
          suggestion: "Extract cohesive helper functions and use early returns to simplify control flow.",
        });
      }
    }

    metrics.push({ file: f.path, fanIn, fanOut, instability, lines: lines.length, complexity: fileComplexity });

    if (isCode && (lines.length >= 450 || (entry?.symbols.length || 0) >= 25 || fileComplexity >= 60)) {
      godFiles.push({
        file: f.path,
        lines: lines.length,
        symbols: entry?.symbols.length || 0,
        complexity: fileComplexity,
      });
    }

    const layer = classifyLayer(f.path);
    if (
      isCode &&
      fanIn === 0 &&
      !entrySet.has(f.path) &&
      layer !== "test" &&
      layer !== "config" &&
      !/index\.(ts|tsx|js|jsx)$/.test(f.path)
    ) {
      orphanFiles.push(f.path);
    }

    // Layer boundary checks
    if (layer === "ui") {
      for (const dep of index.forwardDeps.get(f.path) || []) {
        const depLayer = classifyLayer(dep);
        if (depLayer === "server" || depLayer === "db") {
          layerViolations.push({
            from: f.path,
            to: dep,
            rule: "UI_IMPORTS_SERVER",
            message: `Frontend/UI module \`${f.path}\` directly imports ${depLayer} module \`${dep}\`.`,
          });
        }
      }
    }

    // Deep security & performance static checks
    if (isCode && findings.length < 45) {
      for (let i = 0; i < lines.length && findings.length < 45; i++) {
        const ln = lines[i];
        if (/(SELECT|INSERT|UPDATE|DELETE)[\s\S]{0,60}\$\{/i.test(ln) || /execute\(\s*f["'].*(SELECT|INSERT|UPDATE|DELETE)/i.test(ln)) {
          findings.push({
            severity: "critical",
            category: "security",
            file: f.path,
            line: i + 1,
            code: "SQL_INTERPOLATION",
            message: "Possible SQL string interpolation detected (SQL injection risk).",
            suggestion: "Use parameterized placeholders (? or $1) instead of interpolating values into SQL.",
          });
        } else if (/\bnew\s+Function\s*\(/.test(ln) || /\beval\s*\(/.test(ln)) {
          findings.push({
            severity: "high",
            category: "security",
            file: f.path,
            line: i + 1,
            code: "DYNAMIC_EVAL",
            message: "Dynamic code evaluation (`eval`/`new Function`) introduces code-injection risk.",
            suggestion: "Replace dynamic evaluation with safe lookup tables or structured parsing.",
          });
        } else if (/\.innerHTML\s*=|\bdangerouslySetInnerHTML\b/.test(ln)) {
          findings.push({
            severity: "high",
            category: "security",
            file: f.path,
            line: i + 1,
            code: "UNSAFE_INNERHTML",
            message: "Direct `innerHTML` assignment can expose XSS vulnerabilities.",
            suggestion: "Use `textContent`, safe DOM creation, or a strict HTML sanitizer.",
          });
        } else if (/(?:api[_-]?key|secret|password|private[_-]?key)\s*[:=]\s*["'][A-Za-z0-9_\-+/=]{20,}["']/i.test(ln) && !/example|placeholder|your_/i.test(ln)) {
          findings.push({
            severity: "critical",
            category: "security",
            file: f.path,
            line: i + 1,
            code: "HARDCODED_SECRET",
            message: "Possible hardcoded credential/secret detected in source code.",
            suggestion: "Move secrets into environment variables and document names in `.env.example`.",
          });
        } else if (/\bfs\.(?:readFileSync|writeFileSync|existsSync|statSync|readdirSync)\(/.test(ln) && /app\.(?:get|post|put|delete)|router\./.test(lines.slice(Math.max(0, i - 12), i + 1).join("\n"))) {
          findings.push({
            severity: "medium",
            category: "performance",
            file: f.path,
            line: i + 1,
            code: "SYNC_FS_IN_ROUTE",
            message: "Synchronous filesystem call inside an HTTP route handler blocks the event loop.",
            suggestion: "Prefer async `fs.promises` operations inside request handlers.",
          });
        } else if (/shell\s*:\s*true|subprocess\.(?:call|run|Popen)\([^)]*shell\s*=\s*True/i.test(ln)) {
          findings.push({
            severity: "high",
            category: "security",
            file: f.path,
            line: i + 1,
            code: "SHELL_INJECTION",
            message: "Executing commands with `shell: true` risks command injection.",
            suggestion: "Pass argument arrays directly with `shell: false` and validate inputs.",
          });
        }
      }
    }
  }

  const duplicateBlocks = detectDuplicateCodeBlocks(files);
  for (const dup of duplicateBlocks.slice(0, 5)) {
    findings.push({
      severity: "low",
      category: "duplication",
      file: dup.files[0].file,
      line: dup.files[0].startLine,
      code: "DUPLICATE_BLOCK",
      message: `Repeated ${dup.linesCount}-line code block across ${dup.files.map((x) => `${x.file}:${x.startLine}`).join(", ")}.`,
      suggestion: "Extract the shared logic into a reusable helper module.",
    });
  }

  for (const cyc of circularDependencies) {
    findings.push({
      severity: "medium",
      category: "architecture",
      file: cyc[0],
      line: 1,
      code: "CIRCULAR_DEP",
      message: `Circular dependency detected: ${cyc.join(" <-> ")}.`,
      suggestion: "Extract shared types/interfaces into a neutral module to break the cycle.",
    });
  }

  for (const v of layerViolations.slice(0, 6)) {
    findings.push({
      severity: "high",
      category: "architecture",
      file: v.from,
      line: 1,
      code: v.rule,
      message: v.message,
      suggestion: "Communicate via typed HTTP/IPC APIs or shared DTO interfaces instead.",
    });
  }

  const tightlyCoupled = [...metrics]
    .filter((m) => m.fanIn + m.fanOut >= 5)
    .sort((a, b) => b.fanIn + b.fanOut - (a.fanIn + a.fanOut))
    .slice(0, 8);
  const hubModules = [...metrics]
    .filter((m) => m.fanIn >= 3)
    .sort((a, b) => b.fanIn - a.fanIn)
    .slice(0, 6);

  // Scores
  const criticalCount = findings.filter((f) => f.severity === "critical").length;
  const highCount = findings.filter((f) => f.severity === "high").length;
  const archPenalty =
    circularDependencies.length * 12 +
    layerViolations.length * 14 +
    Math.min(20, godFiles.length * 5) +
    Math.min(10, Math.max(0, orphanFiles.length - 2) * 2);
  const healthScore = Math.max(10, Math.min(100, 100 - archPenalty));

  const avgComplexity = complexityCount > 0 ? Number((totalComplexity / complexityCount).toFixed(1)) : 1;
  const commentRatio = totalLines > 0 ? commentLines / totalLines : 0;
  const maintPenalty =
    criticalCount * 15 +
    highCount * 7 +
    Math.min(20, duplicateBlocks.length * 3) +
    Math.max(0, (avgComplexity - 8) * 1.5) -
    Math.min(6, commentRatio * 30);
  const maintainabilityScore = Math.max(15, Math.min(100, Math.round(100 - maintPenalty)));

  const recommendations: string[] = [];
  if (circularDependencies.length > 0) {
    recommendations.push(`Break ${circularDependencies.length} circular dependency cycle(s) by extracting shared interfaces/types.`);
  }
  if (layerViolations.length > 0) {
    recommendations.push(`Fix ${layerViolations.length} layer violation(s) where UI modules directly import server/database code.`);
  }
  if (godFiles.length > 0) {
    recommendations.push(`Consider splitting large/complex module(s): ${godFiles.slice(0, 3).map((g) => g.file).join(", ")}.`);
  }
  if (duplicateBlocks.length > 0) {
    recommendations.push(`Deduplicate ${duplicateBlocks.length} repeated code block(s) into shared helpers.`);
  }
  if (criticalCount > 0 || highCount > 0) {
    recommendations.push(`Prioritize resolving ${criticalCount} critical and ${highCount} high-severity security/quality findings.`);
  }
  if (recommendations.length === 0) {
    recommendations.push("Architecture is clean and well-factored with no circular dependencies or layer violations detected.");
  }

  return {
    architecture: {
      healthScore,
      circularDependencies,
      tightlyCoupled,
      hubModules,
      godFiles: godFiles.slice(0, 10),
      orphanFiles: orphanFiles.slice(0, 20),
      layerViolations: layerViolations.slice(0, 12),
      recommendations,
    },
    quality: {
      maintainabilityScore,
      averageComplexity: avgComplexity,
      maxComplexity,
      duplicateBlocks,
      findings: findings.slice(0, 40),
      summary: `Maintainability ${maintainabilityScore}/100 · Architecture ${healthScore}/100 · Avg complexity ${avgComplexity} · ${circularDependencies.length} cycle(s) · ${duplicateBlocks.length} duplicate(s) · ${findings.length} finding(s).`,
    },
  };
}
