import crypto from "crypto";
import path from "path";
import type { OtexIndexFileInput, OtexProjectIntelligence } from "./otexIntelligence.ts";

export type OtexSymbolKind =
  | "function"
  | "class"
  | "interface"
  | "type"
  | "component"
  | "hook"
  | "method"
  | "const"
  | "route"
  | "table"
  | "css_var";

export interface OtexSymbolRecord {
  name: string;
  kind: OtexSymbolKind;
  file: string;
  line: number;
  endLine: number;
  exported: boolean;
  signature: string;
  doc?: string;
  complexity: number;
}

export interface OtexImportEdge {
  from: string;
  specifier: string;
  resolved: string | null;
  line: number;
  isRelative: boolean;
  isPackage: boolean;
  isDynamic: boolean;
  importedNames: string[];
}

export interface OtexSymbolReference {
  symbol: string;
  definedIn: string;
  referencedIn: string;
  line: number;
}

export interface OtexIndexedFileEntry {
  path: string;
  language: string;
  hash: string;
  lines: number;
  bytes: number;
  symbols: OtexSymbolRecord[];
  exports: string[];
  imports: OtexImportEdge[];
  tokens: string[];
  tokenFreq: Map<string, number>;
  outline: string;
}

export interface OtexSemanticProjectIndex {
  projectKey: string;
  builtAt: number;
  cacheHits: number;
  filesParsed: number;
  files: Map<string, OtexIndexedFileEntry>;
  symbolsByName: Map<string, OtexSymbolRecord[]>;
  references: OtexSymbolReference[];
  importEdges: OtexImportEdge[];
  reverseDeps: Map<string, Set<string>>;
  forwardDeps: Map<string, Set<string>>;
  idf: Map<string, number>;
  avgDocLen: number;
}

const CODE_STOPWORDS = new Set([
  "the", "and", "for", "with", "that", "this", "from", "into", "your", "have",
  "are", "was", "were", "will", "would", "can", "could", "should", "about",
  "make", "create", "build", "fix", "add", "update", "please", "code", "file",
  "files", "app", "project", "use", "using", "what", "how", "why", "where",
  "all", "my", "me", "it", "is", "in", "on", "to", "of", "a", "an", "be", "as",
  "return", "const", "let", "var", "function", "import", "export", "default",
  "true", "false", "null", "undefined", "void", "string", "number", "boolean",
  "async", "await", "new", "try", "catch", "else", "then",
]);

const QUERY_SYNONYMS: Record<string, string[]> = {
  auth: ["login", "signup", "session", "token", "oauth", "jwt", "cookie", "password", "user"],
  login: ["auth", "signin", "session", "password", "token", "user"],
  db: ["database", "sql", "sqlite", "postgres", "prisma", "drizzle", "schema", "migration", "query", "store"],
  database: ["db", "sql", "sqlite", "postgres", "prisma", "drizzle", "schema", "table", "migration"],
  api: ["route", "endpoint", "express", "router", "controller", "handler", "fetch", "server", "rest"],
  ui: ["component", "tsx", "jsx", "css", "style", "layout", "theme", "modal", "panel", "button"],
  style: ["css", "scss", "tailwind", "theme", "color", "font", "ui", "layout"],
  test: ["spec", "assert", "mock", "fixture", "describe", "verify"],
  bug: ["error", "exception", "crash", "fix", "debug", "trace", "fail", "issue"],
  error: ["exception", "throw", "catch", "trace", "debug", "fail", "status"],
  perf: ["performance", "cache", "memo", "optimize", "slow", "latency", "timeout"],
  security: ["xss", "sqli", "csrf", "secret", "sanitize", "escape", "eval", "auth", "permission"],
};

const FILE_ENTRY_CACHE = new Map<string, OtexIndexedFileEntry>();
const MAX_CACHE_ENTRIES = 1200;

export function estimateTokens(text: string): number {
  if (!text) return 0;
  return Math.ceil(text.length / 3.8);
}

function sha1Short(text: string): string {
  return crypto.createHash("sha1").update(text).digest("hex").slice(0, 16);
}

function tokenizeIdentifierAware(text: string): string[] {
  // Split camelCase, PascalCase, snake_case, kebab-case, and paths into normalized tokens
  const spaced = String(text || "")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .toLowerCase();
  return spaced
    .split(/[^a-z0-9_]+/)
    .filter((t) => t.length >= 2 && t.length <= 48 && !CODE_STOPWORDS.has(t));
}

function estimateBlockEndLine(lines: string[], startIdx: number, isPython: boolean): number {
  if (isPython) {
    const baseIndent = (lines[startIdx].match(/^(\s*)/)?.[1] || "").length;
    for (let i = startIdx + 1; i < Math.min(lines.length, startIdx + 300); i++) {
      const trimmed = lines[i].trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const indent = (lines[i].match(/^(\s*)/)?.[1] || "").length;
      if (indent <= baseIndent) return i;
    }
    return Math.min(lines.length, startIdx + 12);
  }
  let depth = 0;
  let sawOpen = false;
  for (let i = startIdx; i < Math.min(lines.length, startIdx + 400); i++) {
    const ln = lines[i];
    for (let c = 0; c < ln.length; c++) {
      const ch = ln[c];
      if (ch === "{") {
        depth++;
        sawOpen = true;
      } else if (ch === "}") {
        depth--;
        if (sawOpen && depth <= 0) return i + 1;
      }
    }
    if (!sawOpen && i > startIdx + 1 && /;\s*$/.test(ln)) return i + 1;
  }
  return Math.min(lines.length, startIdx + 10);
}

export function estimateCyclomaticComplexity(code: string): number {
  // Strip block and line comments cheaply to reduce false counts
  const cleaned = code
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/\/\/[^\n]*/g, " ")
    .replace(/#[^\n]*/g, " ")
    .replace(/(["'`])(?:\\.|(?!\1)[^\\\n])*\1/g, '""');
  const branches = cleaned.match(/\b(?:if|else\s+if|elif|for|while|case|catch|except|when)\b|&&|\|\||\?\?|\?(?![.:?])/g);
  return 1 + (branches ? branches.length : 0);
}

function getPrecedingDocComment(lines: string[], idx: number): string | undefined {
  for (let i = idx - 1; i >= Math.max(0, idx - 3); i--) {
    const t = lines[i].trim();
    if (!t) continue;
    if (t.startsWith("//") || t.startsWith("*") || t.startsWith("/**") || t.startsWith("#")) {
      return t.replace(/^(\/\*\*?|\*|\/\/|#)\s?/, "").replace(/\*\/$/, "").trim().slice(0, 120) || undefined;
    }
    break;
  }
  return undefined;
}

function parseImportNames(clause: string): string[] {
  const names: string[] = [];
  const defaultMatch = clause.match(/^\s*([A-Za-z_$][A-Za-z0-9_$]*)/);
  if (defaultMatch && defaultMatch[1] !== "type") names.push(defaultMatch[1]);
  const nsMatch = clause.match(/\*\s+as\s+([A-Za-z_$][A-Za-z0-9_$]*)/);
  if (nsMatch) names.push(nsMatch[1]);
  const namedMatch = clause.match(/\{([^}]+)\}/);
  if (namedMatch) {
    for (const part of namedMatch[1].split(",")) {
      const clean = part.replace(/^\s*type\s+/, "").trim();
      if (!clean) continue;
      const alias = clean.split(/\s+as\s+/i);
      const local = (alias[1] || alias[0]).trim();
      if (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(local)) names.push(local);
    }
  }
  return Array.from(new Set(names));
}

export function resolveImportSpecifier(fromPath: string, spec: string, allPaths: Set<string>): string | null {
  let base: string | null = null;
  if (spec.startsWith(".")) {
    const dir = path.posix.dirname(fromPath);
    base = path.posix.normalize(path.posix.join(dir, spec));
  } else if (spec.startsWith("@/")) {
    base = path.posix.normalize(`src/${spec.slice(2)}`);
  } else if (spec.startsWith("~/")) {
    base = path.posix.normalize(spec.slice(2));
  }
  if (!base) return null;

  const stripped = base.replace(/\.(js|jsx|mjs|cjs)$/i, "");
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.js`,
    `${base}.jsx`,
    `${base}.mjs`,
    `${base}.css`,
    `${base}.json`,
    `${base}.py`,
    `${base}/index.ts`,
    `${base}/index.tsx`,
    `${base}/index.js`,
    `${base}/index.jsx`,
    `${base}/__init__.py`,
    ...(stripped !== base ? [`${stripped}.ts`, `${stripped}.tsx`, `${stripped}.js`, `${stripped}.jsx`] : []),
  ];
  for (const c of candidates) {
    if (allPaths.has(c)) return c;
  }
  return null;
}

function isBarePackageSpecifier(spec: string): boolean {
  if (!spec || spec.startsWith(".") || spec.startsWith("/") || spec.startsWith("@/") || spec.startsWith("~/")) {
    return false;
  }
  if (spec.startsWith("node:") || spec.startsWith("http:") || spec.startsWith("https:") || spec.startsWith("data:")) {
    return false;
  }
  return true;
}

export function extractPackageName(spec: string): string {
  if (spec.startsWith("@")) {
    const parts = spec.split("/");
    return parts.length >= 2 ? `${parts[0]}/${parts[1]}` : spec;
  }
  return spec.split("/")[0];
}

function extractSymbolsAndImportsForFile(
  file: OtexIndexFileInput,
  allPaths: Set<string>
): { symbols: OtexSymbolRecord[]; exports: string[]; imports: OtexImportEdge[] } {
  const p = file.path;
  const lower = p.toLowerCase();
  const lines = file.content.split(/\r?\n/);
  const symbols: OtexSymbolRecord[] = [];
  const exportsSet = new Set<string>();
  const imports: OtexImportEdge[] = [];

  const isJsTs = /\.(ts|tsx|js|jsx|mjs|cjs)$/i.test(lower);
  const isPython = lower.endsWith(".py");
  const isGo = lower.endsWith(".go");
  const isRust = lower.endsWith(".rs");
  const isCss = /\.(css|scss|less)$/i.test(lower);
  const isSql = lower.endsWith(".sql");
  const isHtml = /\.html?$/i.test(lower);

  if (isJsTs) {
    for (let i = 0; i < lines.length; i++) {
      const ln = lines[i];
      const trimmed = ln.trim();
      if (!trimmed || trimmed.startsWith("//") || trimmed.startsWith("*")) continue;

      // Imports (static ES, re-exports, require, dynamic import)
      const esImp = trimmed.match(/^(?:import|export)\s+(?:type\s+)?([\s\S]*?)\s+from\s+["']([^"']+)["']/);
      if (esImp) {
        const spec = esImp[2];
        const isRel = spec.startsWith(".") || spec.startsWith("@/") || spec.startsWith("~/");
        imports.push({
          from: p,
          specifier: spec,
          resolved: resolveImportSpecifier(p, spec, allPaths),
          line: i + 1,
          isRelative: isRel,
          isPackage: isBarePackageSpecifier(spec),
          isDynamic: false,
          importedNames: parseImportNames(esImp[1]),
        });
        if (trimmed.startsWith("export ")) {
          for (const n of parseImportNames(esImp[1])) exportsSet.add(n);
        }
        continue;
      }
      const sideEffectImp = trimmed.match(/^import\s+["']([^"']+)["']/);
      if (sideEffectImp) {
        const spec = sideEffectImp[1];
        imports.push({
          from: p,
          specifier: spec,
          resolved: resolveImportSpecifier(p, spec, allPaths),
          line: i + 1,
          isRelative: spec.startsWith(".") || spec.startsWith("@/"),
          isPackage: isBarePackageSpecifier(spec),
          isDynamic: false,
          importedNames: [],
        });
        continue;
      }
      const reqMatch = ln.match(/\brequire\(\s*["']([^"']+)["']\s*\)/);
      if (reqMatch) {
        const spec = reqMatch[1];
        imports.push({
          from: p,
          specifier: spec,
          resolved: resolveImportSpecifier(p, spec, allPaths),
          line: i + 1,
          isRelative: spec.startsWith(".") || spec.startsWith("@/"),
          isPackage: isBarePackageSpecifier(spec),
          isDynamic: false,
          importedNames: [],
        });
      }
      const dynMatch = ln.match(/\bimport\(\s*["']([^"']+)["']\s*\)/);
      if (dynMatch) {
        const spec = dynMatch[1];
        imports.push({
          from: p,
          specifier: spec,
          resolved: resolveImportSpecifier(p, spec, allPaths),
          line: i + 1,
          isRelative: spec.startsWith(".") || spec.startsWith("@/"),
          isPackage: isBarePackageSpecifier(spec),
          isDynamic: true,
          importedNames: [],
        });
      }

      // Declarations
      const fnMatch = trimmed.match(
        /^(export\s+(?:default\s+)?)?(?:async\s+)?function\s*\*?\s*([A-Za-z_$][A-Za-z0-9_$]*)\s*(\([^)]*\))?/
      );
      if (fnMatch) {
        const name = fnMatch[2];
        const exported = Boolean(fnMatch[1]);
        const endLine = estimateBlockEndLine(lines, i, false);
        const body = lines.slice(i, endLine).join("\n");
        const isHook = /^use[A-Z]/.test(name);
        const isComp = /^[A-Z]/.test(name) && /\.(tsx|jsx)$/.test(lower);
        symbols.push({
          name,
          kind: isHook ? "hook" : isComp ? "component" : "function",
          file: p,
          line: i + 1,
          endLine,
          exported,
          signature: `${name}${fnMatch[3] || "()"}`.slice(0, 120),
          doc: getPrecedingDocComment(lines, i),
          complexity: estimateCyclomaticComplexity(body),
        });
        if (exported) exportsSet.add(name);
        continue;
      }

      const clsMatch = trimmed.match(/^(export\s+(?:default\s+)?)?(?:abstract\s+)?class\s+([A-Za-z_$][A-Za-z0-9_$]*)/);
      if (clsMatch) {
        const name = clsMatch[2];
        const exported = Boolean(clsMatch[1]);
        const endLine = estimateBlockEndLine(lines, i, false);
        const body = lines.slice(i, endLine).join("\n");
        symbols.push({
          name,
          kind: "class",
          file: p,
          line: i + 1,
          endLine,
          exported,
          signature: trimmed.slice(0, 120),
          doc: getPrecedingDocComment(lines, i),
          complexity: estimateCyclomaticComplexity(body),
        });
        if (exported) exportsSet.add(name);
        continue;
      }

      const ifaceMatch = trimmed.match(/^(export\s+)?(interface|type)\s+([A-Za-z_$][A-Za-z0-9_$]*)/);
      if (ifaceMatch) {
        const name = ifaceMatch[3];
        const exported = Boolean(ifaceMatch[1]);
        symbols.push({
          name,
          kind: ifaceMatch[2] === "interface" ? "interface" : "type",
          file: p,
          line: i + 1,
          endLine: i + 1,
          exported,
          signature: trimmed.slice(0, 120),
          doc: getPrecedingDocComment(lines, i),
          complexity: 1,
        });
        if (exported) exportsSet.add(name);
        continue;
      }

      const arrowMatch = trimmed.match(
        /^(export\s+)?(?:const|let)\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*(?::[^=]+)?=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][A-Za-z0-9_$]*)\s*=>/
      );
      if (arrowMatch) {
        const name = arrowMatch[2];
        const exported = Boolean(arrowMatch[1]);
        const endLine = estimateBlockEndLine(lines, i, false);
        const body = lines.slice(i, endLine).join("\n");
        const isHook = /^use[A-Z]/.test(name);
        const isComp = /^[A-Z]/.test(name) && /\.(tsx|jsx)$/.test(lower);
        symbols.push({
          name,
          kind: isHook ? "hook" : isComp ? "component" : "function",
          file: p,
          line: i + 1,
          endLine,
          exported,
          signature: trimmed.slice(0, 120),
          doc: getPrecedingDocComment(lines, i),
          complexity: estimateCyclomaticComplexity(body),
        });
        if (exported) exportsSet.add(name);
        continue;
      }

      const constExportMatch = trimmed.match(/^export\s+(?:const|let|enum)\s+([A-Za-z_$][A-Za-z0-9_$]*)/);
      if (constExportMatch) {
        const name = constExportMatch[1];
        exportsSet.add(name);
        symbols.push({
          name,
          kind: "const",
          file: p,
          line: i + 1,
          endLine: i + 1,
          exported: true,
          signature: trimmed.slice(0, 120),
          complexity: 1,
        });
      }

      // Named export list: export { a, b }
      const exportListMatch = trimmed.match(/^export\s*\{([^}]+)\}\s*;?$/);
      if (exportListMatch) {
        for (const part of exportListMatch[1].split(",")) {
          const clean = part.replace(/^\s*type\s+/, "").trim();
          const name = clean.split(/\s+as\s+/i)[0]?.trim();
          if (name && /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(name)) exportsSet.add(name);
        }
      }

      // Express/Fastify routes
      const routeMatch = trimmed.match(/\b(?:app|router)\.(get|post|put|patch|delete)\(\s*["'`]([^"'`]+)["'`]/i);
      if (routeMatch) {
        symbols.push({
          name: `${routeMatch[1].toUpperCase()} ${routeMatch[2]}`,
          kind: "route",
          file: p,
          line: i + 1,
          endLine: estimateBlockEndLine(lines, i, false),
          exported: true,
          signature: `${routeMatch[1].toUpperCase()} ${routeMatch[2]}`,
          complexity: 1,
        });
      }
    }
  } else if (isPython) {
    for (let i = 0; i < lines.length; i++) {
      const ln = lines[i];
      const trimmed = ln.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;

      const pyImp = trimmed.match(/^from\s+(\.+[A-Za-z0-9_.]*|[A-Za-z0-9_.]+)\s+import\s+(.+)$/);
      if (pyImp) {
        const spec = pyImp[1];
        const isRel = spec.startsWith(".");
        const resolvedSpec = isRel ? spec.replace(/^\.+/, "./").replace(/\./g, "/") : spec;
        imports.push({
          from: p,
          specifier: spec,
          resolved: isRel ? resolveImportSpecifier(p, resolvedSpec, allPaths) : null,
          line: i + 1,
          isRelative: isRel,
          isPackage: !isRel,
          isDynamic: false,
          importedNames: pyImp[2].split(",").map((s) => s.trim().split(/\s+as\s+/)[0]).filter(Boolean),
        });
        continue;
      }
      const pyFn = ln.match(/^(\s*)(?:async\s+)?def\s+([A-Za-z_][A-Za-z0-9_]*)\s*(\([^)]*\))?/);
      if (pyFn) {
        const indent = pyFn[1].length;
        const name = pyFn[2];
        const endLine = estimateBlockEndLine(lines, i, true);
        const body = lines.slice(i, endLine).join("\n");
        const exported = indent === 0 && !name.startsWith("_");
        symbols.push({
          name,
          kind: indent > 0 ? "method" : "function",
          file: p,
          line: i + 1,
          endLine,
          exported,
          signature: `def ${name}${pyFn[3] || "()"}`.slice(0, 120),
          doc: getPrecedingDocComment(lines, i),
          complexity: estimateCyclomaticComplexity(body),
        });
        if (exported) exportsSet.add(name);
        continue;
      }
      const pyCls = trimmed.match(/^class\s+([A-Za-z_][A-Za-z0-9_]*)/);
      if (pyCls) {
        const name = pyCls[1];
        const endLine = estimateBlockEndLine(lines, i, true);
        const exported = !name.startsWith("_");
        symbols.push({
          name,
          kind: "class",
          file: p,
          line: i + 1,
          endLine,
          exported,
          signature: trimmed.slice(0, 120),
          complexity: estimateCyclomaticComplexity(lines.slice(i, endLine).join("\n")),
        });
        if (exported) exportsSet.add(name);
      }
      const pyRoute = trimmed.match(/^@(?:app|router)\.(get|post|put|patch|delete)\(\s*["']([^"']+)["']/i);
      if (pyRoute) {
        symbols.push({
          name: `${pyRoute[1].toUpperCase()} ${pyRoute[2]}`,
          kind: "route",
          file: p,
          line: i + 1,
          endLine: i + 1,
          exported: true,
          signature: `${pyRoute[1].toUpperCase()} ${pyRoute[2]}`,
          complexity: 1,
        });
      }
    }
  } else if (isGo || isRust) {
    for (let i = 0; i < lines.length; i++) {
      const trimmed = lines[i].trim();
      const goFn = isGo && trimmed.match(/^func\s+(?:\([^)]+\)\s*)?([A-Za-z_][A-Za-z0-9_]*)\s*(\([^)]*\))?/);
      if (goFn) {
        const name = goFn[1];
        const exported = /^[A-Z]/.test(name);
        const endLine = estimateBlockEndLine(lines, i, false);
        symbols.push({
          name,
          kind: "function",
          file: p,
          line: i + 1,
          endLine,
          exported,
          signature: trimmed.slice(0, 120),
          complexity: estimateCyclomaticComplexity(lines.slice(i, endLine).join("\n")),
        });
        if (exported) exportsSet.add(name);
      }
      const rsFn = isRust && trimmed.match(/^(pub\s+)?(?:async\s+)?fn\s+([a-zA-Z_][a-zA-Z0-9_]*)/);
      if (rsFn) {
        const name = rsFn[2];
        const exported = Boolean(rsFn[1]);
        const endLine = estimateBlockEndLine(lines, i, false);
        symbols.push({
          name,
          kind: "function",
          file: p,
          line: i + 1,
          endLine,
          exported,
          signature: trimmed.slice(0, 120),
          complexity: estimateCyclomaticComplexity(lines.slice(i, endLine).join("\n")),
        });
        if (exported) exportsSet.add(name);
      }
    }
  } else if (isCss) {
    for (let i = 0; i < lines.length; i++) {
      const m = lines[i].match(/(--[a-zA-Z0-9_-]{2,})\s*:/);
      if (m) {
        symbols.push({
          name: m[1],
          kind: "css_var",
          file: p,
          line: i + 1,
          endLine: i + 1,
          exported: true,
          signature: lines[i].trim().slice(0, 100),
          complexity: 1,
        });
      }
    }
  } else if (isSql) {
    for (let i = 0; i < lines.length; i++) {
      const m = lines[i].match(/CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?[`"']?([a-zA-Z_][a-zA-Z0-9_]*)[`"']?/i);
      if (m) {
        symbols.push({
          name: m[1],
          kind: "table",
          file: p,
          line: i + 1,
          endLine: i + 1,
          exported: true,
          signature: `TABLE ${m[1]}`,
          complexity: 1,
        });
      }
    }
  } else if (isHtml) {
    const linkRe = /(?:src|href)=["']([^"'#?]+)["']/gi;
    for (let i = 0; i < lines.length; i++) {
      let lm: RegExpExecArray | null;
      while ((lm = linkRe.exec(lines[i])) !== null) {
        const spec = lm[1].trim();
        if (/^(https?:|data:|mailto:|javascript:|#)/i.test(spec)) continue;
        imports.push({
          from: p,
          specifier: spec,
          resolved: resolveImportSpecifier(p, spec.startsWith("/") ? `.${spec}` : `./${spec}`, allPaths),
          line: i + 1,
          isRelative: true,
          isPackage: false,
          isDynamic: false,
          importedNames: [],
        });
      }
    }
  }

  // Also detect SQL CREATE TABLE inside TS/JS/Python strings
  if (!isSql && (isJsTs || isPython)) {
    const sqlRe = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?[`"']?([a-zA-Z_][a-zA-Z0-9_]*)[`"']?/gi;
    let sm: RegExpExecArray | null;
    while ((sm = sqlRe.exec(file.content)) !== null) {
      if (!symbols.some((s) => s.kind === "table" && s.name === sm![1])) {
        const lineNum = file.content.slice(0, sm.index).split("\n").length;
        symbols.push({
          name: sm[1],
          kind: "table",
          file: p,
          line: lineNum,
          endLine: lineNum,
          exported: true,
          signature: `TABLE ${sm[1]}`,
          complexity: 1,
        });
      }
    }
  }

  return { symbols, exports: Array.from(exportsSet), imports };
}

export function buildFileOutline(entry: {
  path: string;
  language: string;
  lines: number;
  imports: OtexImportEdge[];
  exports: string[];
  symbols: OtexSymbolRecord[];
}): string {
  const parts: string[] = [`FILE: ${entry.path} (${entry.language}, ${entry.lines} lines)`];
  const relImports = entry.imports.filter((im) => im.resolved).map((im) => im.resolved!);
  if (relImports.length > 0) {
    parts.push(`  imports: ${Array.from(new Set(relImports)).slice(0, 10).join(", ")}`);
  }
  if (entry.exports.length > 0) {
    parts.push(`  exports: ${entry.exports.slice(0, 16).join(", ")}`);
  }
  const symLines = entry.symbols.slice(0, 24).map(
    (s) => `  L${s.line} ${s.exported ? "export " : ""}${s.kind} ${s.signature}${s.complexity >= 8 ? ` [cc=${s.complexity}]` : ""}`
  );
  if (symLines.length > 0) parts.push(...symLines);
  return parts.join("\n");
}

function pruneCacheIfNeeded() {
  if (FILE_ENTRY_CACHE.size <= MAX_CACHE_ENTRIES) return;
  const toDrop = Math.floor(FILE_ENTRY_CACHE.size * 0.25);
  let dropped = 0;
  for (const key of FILE_ENTRY_CACHE.keys()) {
    FILE_ENTRY_CACHE.delete(key);
    if (++dropped >= toDrop) break;
  }
}

export function buildSemanticProjectIndex(
  files: OtexIndexFileInput[],
  projectKey = "default"
): OtexSemanticProjectIndex {
  const allPaths = new Set(files.map((f) => f.path));
  const pathDigest = sha1Short(Array.from(allPaths).sort().join("|"));
  const indexedFiles = new Map<string, OtexIndexedFileEntry>();
  const symbolsByName = new Map<string, OtexSymbolRecord[]>();
  const importEdges: OtexImportEdge[] = [];
  const forwardDeps = new Map<string, Set<string>>();
  const reverseDeps = new Map<string, Set<string>>();
  let cacheHits = 0;
  let filesParsed = 0;

  for (const f of files) {
    forwardDeps.set(f.path, new Set());
    reverseDeps.set(f.path, new Set());
  }

  for (const f of files) {
    const contentHash = sha1Short(f.content);
    const cacheKey = `${projectKey}:${f.path}:${contentHash}:${pathDigest}`;
    let entry = FILE_ENTRY_CACHE.get(cacheKey);
    if (entry) {
      cacheHits++;
    } else {
      filesParsed++;
      const { symbols, exports, imports } = extractSymbolsAndImportsForFile(f, allPaths);
      const tokenSource = [
        f.path,
        ...symbols.map((s) => `${s.name} ${s.signature} ${s.doc || ""}`),
        f.content.slice(0, 12000),
      ].join(" ");
      const tokens = tokenizeIdentifierAware(tokenSource);
      const tokenFreq = new Map<string, number>();
      for (const tok of tokens) {
        tokenFreq.set(tok, (tokenFreq.get(tok) || 0) + 1);
      }
      const lineCount = f.content.split(/\r?\n/).length;
      const outline = buildFileOutline({
        path: f.path,
        language: f.language,
        lines: lineCount,
        imports,
        exports,
        symbols,
      });
      entry = {
        path: f.path,
        language: f.language,
        hash: contentHash,
        lines: lineCount,
        bytes: f.size_bytes,
        symbols,
        exports,
        imports,
        tokens,
        tokenFreq,
        outline,
      };
      FILE_ENTRY_CACHE.set(cacheKey, entry);
      pruneCacheIfNeeded();
    }

    indexedFiles.set(f.path, entry);
    for (const sym of entry.symbols) {
      const list = symbolsByName.get(sym.name) || [];
      list.push(sym);
      symbolsByName.set(sym.name, list);
    }
    for (const edge of entry.imports) {
      importEdges.push(edge);
      if (edge.resolved && edge.resolved !== f.path) {
        forwardDeps.get(f.path)?.add(edge.resolved);
        if (!reverseDeps.has(edge.resolved)) reverseDeps.set(edge.resolved, new Set());
        reverseDeps.get(edge.resolved)!.add(f.path);
      }
    }
  }

  // Cross-file reference tracking (exported symbols imported/used in other files)
  const references: OtexSymbolReference[] = [];
  for (const edge of importEdges) {
    if (!edge.resolved || edge.importedNames.length === 0) continue;
    for (const name of edge.importedNames) {
      if (references.length >= 250) break;
      const defs = symbolsByName.get(name);
      if (defs && defs.some((d) => d.file === edge.resolved)) {
        references.push({
          symbol: name,
          definedIn: edge.resolved,
          referencedIn: edge.from,
          line: edge.line,
        });
      }
    }
  }

  // Compute BM25 IDF across indexed project files
  const docCount = Math.max(1, indexedFiles.size);
  const df = new Map<string, number>();
  let totalTokens = 0;
  for (const entry of indexedFiles.values()) {
    totalTokens += entry.tokens.length;
    for (const tok of entry.tokenFreq.keys()) {
      df.set(tok, (df.get(tok) || 0) + 1);
    }
  }
  const idf = new Map<string, number>();
  for (const [tok, count] of df.entries()) {
    idf.set(tok, Math.log(1 + (docCount - count + 0.5) / (count + 0.5)));
  }

  return {
    projectKey,
    builtAt: Date.now(),
    cacheHits,
    filesParsed,
    files: indexedFiles,
    symbolsByName,
    references,
    importEdges,
    reverseDeps,
    forwardDeps,
    idf,
    avgDocLen: totalTokens / docCount,
  };
}

export function searchProjectSymbols(
  index: OtexSemanticProjectIndex,
  query: string,
  limit = 25
): Array<OtexSymbolRecord & { references: Array<{ file: string; line: number }> }> {
  const q = String(query || "").trim().toLowerCase();
  const qTokens = tokenizeIdentifierAware(q);
  const results: Array<{ score: number; sym: OtexSymbolRecord }> = [];

  for (const entry of index.files.values()) {
    for (const sym of entry.symbols) {
      let score = 0;
      const nLower = sym.name.toLowerCase();
      if (!q) {
        score = sym.exported ? 10 : 5;
      } else {
        if (nLower === q) score += 100;
        else if (nLower.startsWith(q)) score += 60;
        else if (nLower.includes(q)) score += 35;
        for (const tok of qTokens) {
          if (nLower.includes(tok)) score += 20;
          else if (sym.signature.toLowerCase().includes(tok)) score += 10;
          else if (sym.file.toLowerCase().includes(tok)) score += 6;
        }
      }
      if (score > 0) results.push({ score, sym });
    }
  }

  return results
    .sort((a, b) => b.score - a.score || a.sym.file.localeCompare(b.sym.file) || a.sym.line - b.sym.line)
    .slice(0, limit)
    .map(({ sym }) => ({
      ...sym,
      references: index.references
        .filter((r) => r.symbol === sym.name && r.definedIn === sym.file)
        .slice(0, 10)
        .map((r) => ({ file: r.referencedIn, line: r.line })),
    }));
}

export interface OtexSemanticRetrievalItem {
  file: OtexIndexFileInput;
  score: number;
  reasons: string[];
  role: "primary" | "linked" | "context";
}

export function semanticRetrieveFiles(
  files: OtexIndexFileInput[],
  query: string,
  intel: OtexProjectIntelligence,
  index: OtexSemanticProjectIndex,
  explicitFileIds: number[],
  maxFiles: number
): OtexSemanticRetrievalItem[] {
  const explicitSet = new Set(explicitFileIds);
  const rawTokens = tokenizeIdentifierAware(query);
  const expandedTokens = new Set(rawTokens);
  for (const tok of rawTokens) {
    const syns = QUERY_SYNONYMS[tok];
    if (syns) for (const s of syns) expandedTokens.add(s);
  }

  const k1 = 1.2;
  const b = 0.75;
  const avgdl = Math.max(1, index.avgDocLen);

  const scored = files.map((file) => {
    const entry = index.files.get(file.path);
    let score = 0;
    const reasons: string[] = [];
    const pathLower = file.path.toLowerCase();

    if (explicitSet.has(file.id)) {
      score += 80;
      reasons.push("Selected by user");
    }
    if (intel.entry_points.includes(file.path)) {
      score += 14;
      reasons.push("Entry point");
    }
    if (intel.config_files.includes(file.path)) {
      score += 6;
      reasons.push("Config");
    }

    // BM25 content + symbol + path scoring
    if (entry) {
      const dl = Math.max(1, entry.tokens.length);
      for (const tok of expandedTokens) {
        const isExact = rawTokens.includes(tok);
        const weight = isExact ? 1.0 : 0.45;
        const tf = entry.tokenFreq.get(tok) || 0;
        const idf = index.idf.get(tok) || 0.4;
        if (tf > 0) {
          const bm25 = idf * ((tf * (k1 + 1)) / (tf + k1 * (1 - b + b * (dl / avgdl))));
          score += bm25 * 6 * weight;
          if (isExact && reasons.length < 4) reasons.push(`Semantic: ${tok}`);
        }
        if (pathLower.includes(tok)) {
          score += 18 * weight;
          if (isExact && !reasons.includes(`Path: ${tok}`)) reasons.push(`Path: ${tok}`);
        }
        if (entry.symbols.some((s) => s.name.toLowerCase().includes(tok))) {
          score += 14 * weight;
          if (isExact && reasons.length < 4) {
            const sym = entry.symbols.find((s) => s.name.toLowerCase().includes(tok));
            if (sym) reasons.push(`Symbol: ${sym.name}`);
          }
        }
      }
    }

    return { file, score, reasons: Array.from(new Set(reasons)).slice(0, 4), role: "context" as const };
  });

  // Sort seeds and propagate through 1-hop and 2-hop dependency graph
  const sortedSeeds = [...scored].sort((a, b) => b.score - a.score);
  const primaryPaths = new Set(sortedSeeds.slice(0, Math.min(4, Math.max(2, Math.ceil(maxFiles / 2)))).filter((s) => s.score >= 12).map((s) => s.file.path));
  const hop1 = new Set<string>();
  const hop2 = new Set<string>();
  for (const p of primaryPaths) {
    for (const d of index.forwardDeps.get(p) || []) if (!primaryPaths.has(d)) hop1.add(d);
    for (const d of index.reverseDeps.get(p) || []) if (!primaryPaths.has(d)) hop1.add(d);
  }
  for (const p of hop1) {
    for (const d of index.forwardDeps.get(p) || []) if (!primaryPaths.has(d) && !hop1.has(d)) hop2.add(d);
    for (const d of index.reverseDeps.get(p) || []) if (!primaryPaths.has(d) && !hop1.has(d)) hop2.add(d);
  }

  const results: OtexSemanticRetrievalItem[] = scored.map((item) => {
    let score = item.score;
    const reasons = [...item.reasons];
    let role: "primary" | "linked" | "context" = "context";
    if (primaryPaths.has(item.file.path) || explicitSet.has(item.file.id)) {
      role = "primary";
    } else if (hop1.has(item.file.path)) {
      score += 12;
      role = "linked";
      if (reasons.length < 4) reasons.push("1-hop dep");
    } else if (hop2.has(item.file.path)) {
      score += 5;
      role = "linked";
      if (reasons.length < 4) reasons.push("2-hop dep");
    }
    return { file: item.file, score, reasons: reasons.slice(0, 4), role };
  });

  return results
    .sort((a, b) => b.score - a.score || a.file.path.localeCompare(b.file.path))
    .slice(0, maxFiles);
}

export function computeBlastRadius(
  index: OtexSemanticProjectIndex,
  seedPaths: string[],
  maxDepth = 3
): { directDependents: string[]; transitiveDependents: string[]; riskLevel: "low" | "medium" | "high" } {
  const direct = new Set<string>();
  const transitive = new Set<string>();
  const queue: Array<{ path: string; depth: number }> = seedPaths.map((p) => ({ path: p, depth: 0 }));
  const visited = new Set<string>(seedPaths);

  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (cur.depth >= maxDepth) continue;
    for (const dep of index.reverseDeps.get(cur.path) || []) {
      if (visited.has(dep)) continue;
      visited.add(dep);
      if (cur.depth === 0) direct.add(dep);
      else transitive.add(dep);
      queue.push({ path: dep, depth: cur.depth + 1 });
    }
  }

  const totalImpacted = direct.size + transitive.size;
  const riskLevel: "low" | "medium" | "high" =
    totalImpacted >= 6 || direct.size >= 4 ? "high" : totalImpacted >= 2 ? "medium" : "low";

  return {
    directDependents: Array.from(direct).sort(),
    transitiveDependents: Array.from(transitive).sort(),
    riskLevel,
  };
}
