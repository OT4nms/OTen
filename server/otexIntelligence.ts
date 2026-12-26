import path from "path";

export interface OtexIndexFileInput {
  id: number;
  project_id: number;
  path: string;
  language: string;
  content: string;
  size_bytes: number;
  updated_at: string;
}

export interface OtexStaticIssue {
  severity: "warning" | "info" | "error";
  file: string;
  line: number;
  code: string;
  message: string;
}

export interface OtexProjectIntelligence {
  project_type: string;
  primary_language: string;
  languages: Array<{ language: string; files: number; bytes: number; percentage: number }>;
  frameworks: string[];
  package_manager: string;
  build_system: string;
  entry_points: string[];
  architecture: {
    has_frontend: boolean;
    has_backend: boolean;
    has_database: boolean;
    has_auth: boolean;
    has_api: boolean;
    has_tests: boolean;
    has_docs: boolean;
    has_assets: boolean;
    has_env: boolean;
  };
  dependencies: string[];
  dev_dependencies: string[];
  scripts: Record<string, string>;
  api_routes: Array<{ method: string; path: string; file: string }>;
  env_vars: string[];
  assets: string[];
  docs: string[];
  tests: string[];
  config_files: string[];
  module_graph: Array<{ from: string; to: string }>;
  static_issues: OtexStaticIssue[];
  summary_text: string;
  total_files: number;
  total_lines: number;
  total_bytes: number;
  previewable_web: boolean;
  preview_entry: string | null;
}

export interface OtexRelevantFile {
  file: OtexIndexFileInput;
  score: number;
  reasons: string[];
}

const STOPWORDS = new Set([
  "the", "and", "for", "with", "that", "this", "from", "into", "your", "have",
  "are", "was", "were", "will", "would", "can", "could", "should", "about",
  "make", "create", "build", "fix", "add", "update", "please", "code", "file",
  "files", "app", "project", "use", "using", "what", "how", "why", "where",
  "all", "my", "me", "it", "is", "in", "on", "to", "of", "a", "an", "be", "as",
]);

function extractTokens(text: string): string[] {
  const parts = String(text || "")
    .toLowerCase()
    .split(/[^a-z0-9_]+/)
    .filter((t) => t.length >= 2 && !STOPWORDS.has(t));
  return Array.from(new Set(parts)).slice(0, 40);
}

function safeJsonParse(raw: string): Record<string, unknown> | null {
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function resolveRelativeImport(fromPath: string, spec: string, allPaths: Set<string>): string | null {
  if (!spec.startsWith(".")) return null;
  const dir = path.posix.dirname(fromPath);
  const base = path.posix.normalize(path.posix.join(dir, spec));
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.js`,
    `${base}.jsx`,
    `${base}.mjs`,
    `${base}.css`,
    `${base}.json`,
    `${base}/index.ts`,
    `${base}/index.tsx`,
    `${base}/index.js`,
    `${base}/index.jsx`,
  ];
  for (const c of candidates) {
    if (allPaths.has(c)) return c;
  }
  return null;
}

export function analyzeOtexProject(files: OtexIndexFileInput[]): OtexProjectIntelligence {
  const allPaths = new Set(files.map((f) => f.path));
  const langMap = new Map<string, { files: number; bytes: number }>();
  const frameworks = new Set<string>();
  const dependencies = new Set<string>();
  const devDependencies = new Set<string>();
  const scripts: Record<string, string> = {};
  const entryPoints: string[] = [];
  const apiRoutes: Array<{ method: string; path: string; file: string }> = [];
  const envVars = new Set<string>();
  const assets: string[] = [];
  const docs: string[] = [];
  const tests: string[] = [];
  const configFiles: string[] = [];
  const moduleGraph: Array<{ from: string; to: string }> = [];
  const staticIssues: OtexStaticIssue[] = [];

  let packageManager = "unknown";
  let buildSystem = "none";
  let totalLines = 0;
  let totalBytes = 0;
  let hasFrontend = false;
  let hasBackend = false;
  let hasDatabase = false;
  let hasAuth = false;
  let hasApi = false;
  let previewEntry: string | null = null;

  for (const f of files) {
    const p = f.path;
    const pl = p.toLowerCase();
    const base = path.posix.basename(pl);
    totalBytes += f.size_bytes;
    const lines = f.content.split("\n");
    totalLines += lines.length;

    const curLang = langMap.get(f.language) || { files: 0, bytes: 0 };
    curLang.files += 1;
    curLang.bytes += f.size_bytes;
    langMap.set(f.language, curLang);

    // Categorize special files
    if (/\.(md|txt|rst|adoc)$/i.test(p) || base === "license") docs.push(p);
    if (/\.(test|spec)\.[a-z0-9]+$/i.test(p) || /(^|\/)(tests?|__tests__|spec)\//i.test(p)) tests.push(p);
    if (/\.(png|jpe?g|gif|svg|webp|ico|woff2?|ttf|mp3|wav|mp4)$/i.test(p) || /(^|\/)(assets|public|static|images)\//i.test(p)) {
      assets.push(p);
    }
    if (
      /^(package\.json|tsconfig.*\.json|vite\.config\.|next\.config\.|webpack\.config\.|tailwind\.config\.|eslint\.config\.|postcss\.config\.|dockerfile|docker-compose\.ya?ml|pyproject\.toml|requirements\.txt|cargo\.toml|go\.mod|composer\.json|pubspec\.yaml|build\.gradle|cmakelists\.txt|\.env)/i.test(
        base
      ) ||
      base.endsWith(".csproj") ||
      base.endsWith(".sln") ||
      base.endsWith(".uproject")
    ) {
      configFiles.push(p);
    }

    // Entry point detection
    if (
      /^(index\.html|src\/main\.(t|j)sx?|src\/index\.(t|j)sx?|src\/app\.(t|j)sx?|app\.(t|j)s|server\.(t|j)s|src\/server\.(t|j)s|main\.py|app\.py|manage\.py|main\.go|src\/main\.rs|lib\/main\.dart|program\.cs|index\.php|artisan)$/i.test(
        pl
      )
    ) {
      entryPoints.push(p);
    }

    // Web preview entry
    if (base === "index.html" && (!previewEntry || !p.includes("/"))) {
      previewEntry = p;
    }

    // Package manager / ecosystem markers
    if (base === "pnpm-lock.yaml") packageManager = "pnpm";
    else if (base === "yarn.lock") packageManager = "yarn";
    else if (base === "bun.lock" || base === "bun.lockb") packageManager = "bun";
    else if (base === "package-lock.json" && packageManager === "unknown") packageManager = "npm";
    else if (base === "requirements.txt" || base === "pyproject.toml" || base === "poetry.lock") {
      if (packageManager === "unknown") packageManager = base === "poetry.lock" ? "poetry" : "pip";
    } else if (base === "cargo.toml") {
      packageManager = "cargo";
      buildSystem = "cargo";
      frameworks.add("Rust");
    } else if (base === "go.mod") {
      packageManager = "go";
      buildSystem = "go";
      frameworks.add("Go");
    } else if (base === "composer.json") {
      packageManager = "composer";
      frameworks.add("PHP");
    } else if (base === "pubspec.yaml") {
      packageManager = "pub";
      buildSystem = "flutter";
      frameworks.add("Flutter");
    } else if (base.endsWith(".csproj") || base.endsWith(".sln")) {
      packageManager = "nuget";
      buildSystem = "dotnet";
      frameworks.add(".NET / C#");
    } else if (base === "build.gradle" || base === "build.gradle.kts") {
      packageManager = "gradle";
      buildSystem = "gradle";
      frameworks.add("Android / JVM");
    } else if (base === "cmakelists.txt") {
      buildSystem = "cmake";
      frameworks.add("C/C++ CMake");
    } else if (base.endsWith(".uproject")) {
      buildSystem = "unreal";
      frameworks.add("Unreal Engine");
    } else if (base === "project.godot") {
      buildSystem = "godot";
      frameworks.add("Godot");
    } else if (pl.includes("projectsettings/projectversion.txt") || pl.includes("assets/") && pl.endsWith(".unity")) {
      buildSystem = "unity";
      frameworks.add("Unity");
    }

    // Parse package.json
    if (base === "package.json") {
      if (packageManager === "unknown") packageManager = "npm";
      const pkg = safeJsonParse(f.content);
      if (pkg) {
        const depsObj = (pkg.dependencies || {}) as Record<string, unknown>;
        const devObj = (pkg.devDependencies || {}) as Record<string, unknown>;
        const scriptsObj = (pkg.scripts || {}) as Record<string, unknown>;
        for (const k of Object.keys(depsObj)) dependencies.add(k);
        for (const k of Object.keys(devObj)) devDependencies.add(k);
        for (const [k, v] of Object.entries(scriptsObj)) {
          if (typeof v === "string") scripts[k] = v;
        }
        const allDeps = new Set([...Object.keys(depsObj), ...Object.keys(devObj)]);
        if (allDeps.has("react")) {
          frameworks.add("React");
          hasFrontend = true;
        }
        if (allDeps.has("next")) {
          frameworks.add("Next.js");
          buildSystem = "next";
          hasFrontend = true;
          hasBackend = true;
        }
        if (allDeps.has("vue")) {
          frameworks.add("Vue");
          hasFrontend = true;
        }
        if (allDeps.has("svelte")) {
          frameworks.add("Svelte");
          hasFrontend = true;
        }
        if (allDeps.has("vite")) {
          frameworks.add("Vite");
          if (buildSystem === "none") buildSystem = "vite";
        }
        if (allDeps.has("tailwindcss")) frameworks.add("Tailwind CSS");
        if (allDeps.has("express")) {
          frameworks.add("Express");
          hasBackend = true;
          hasApi = true;
        }
        if (allDeps.has("fastify") || allDeps.has("hono") || allDeps.has("koa")) {
          frameworks.add("Node API");
          hasBackend = true;
          hasApi = true;
        }
        if (allDeps.has("electron")) {
          frameworks.add("Electron");
          buildSystem = "electron-builder";
        }
        if (allDeps.has("three")) frameworks.add("Three.js");
        if (allDeps.has("prisma") || allDeps.has("drizzle-orm") || allDeps.has("mongoose") || allDeps.has("better-sqlite3") || allDeps.has("pg") || allDeps.has("mysql2")) {
          hasDatabase = true;
        }
        if (allDeps.has("passport") || allDeps.has("jsonwebtoken") || allDeps.has("next-auth") || allDeps.has("bcryptjs") || allDeps.has("argon2")) {
          hasAuth = true;
        }
        if (allDeps.has("typescript")) frameworks.add("TypeScript");
        if (buildSystem === "none" && scripts.build) buildSystem = "npm scripts";
      }
    }

    // Parse Python requirements.txt / pyproject.toml
    if (base === "requirements.txt" || base === "pyproject.toml") {
      const lower = f.content.toLowerCase();
      if (lower.includes("fastapi")) {
        frameworks.add("FastAPI");
        hasBackend = true;
        hasApi = true;
      }
      if (lower.includes("flask")) {
        frameworks.add("Flask");
        hasBackend = true;
        hasApi = true;
      }
      if (lower.includes("django")) {
        frameworks.add("Django");
        hasBackend = true;
        hasApi = true;
        hasDatabase = true;
      }
      if (lower.includes("sqlalchemy") || lower.includes("psycopg") || lower.includes("pymongo") || lower.includes("sqlite")) {
        hasDatabase = true;
      }
      for (const ln of lines) {
        const m = ln.trim().match(/^([a-zA-Z0-9_.-]+)\s*(?:==|>=|<=|~=|!=|>|<|$)/);
        if (m && base === "requirements.txt" && !ln.trim().startsWith("#")) {
          dependencies.add(m[1]);
        }
      }
    }

    if (base === "composer.json" && f.content.toLowerCase().includes("laravel")) {
      frameworks.add("Laravel");
      hasBackend = true;
      hasDatabase = true;
    }

    // Frontend/backend/DB/Auth heuristics from file content
    if (/\.(html|css|scss|jsx|tsx)$/i.test(p)) hasFrontend = true;
    if (/(CREATE TABLE|sqlite|prisma|mongoose|sequelize|drizzle|SELECT\s+.+\s+FROM)/i.test(f.content)) hasDatabase = true;
    if (/(auth|login|password|session|jwt|oauth|scrypt|bcrypt)/i.test(f.content)) hasAuth = true;

    // Extract API routes (Express/Fastify/FastAPI/Flask)
    if (/\.(ts|tsx|js|jsx|mjs|cjs|py)$/i.test(p)) {
      const routeRe = /\b(?:app|router)\.(get|post|put|patch|delete)\(\s*["'`]([^"'`]+)["'`]/gi;
      let rm: RegExpExecArray | null;
      while ((rm = routeRe.exec(f.content)) !== null && apiRoutes.length < 60) {
        apiRoutes.push({ method: rm[1].toUpperCase(), path: rm[2], file: p });
        hasApi = true;
        hasBackend = true;
      }
      const pyRouteRe = /@(?:app|router)\.(get|post|put|patch|delete)\(\s*["']([^"']+)["']/gi;
      while ((rm = pyRouteRe.exec(f.content)) !== null && apiRoutes.length < 60) {
        apiRoutes.push({ method: rm[1].toUpperCase(), path: rm[2], file: p });
        hasApi = true;
        hasBackend = true;
      }
    }

    // Extract env variable references (names only — never values!)
    const envRe = /process\.env\.([A-Z][A-Z0-9_]{1,60})|os\.getenv\(\s*["']([A-Z][A-Z0-9_]{1,60})["']|import\.meta\.env\.([A-Z][A-Z0-9_]{1,60})/g;
    let em: RegExpExecArray | null;
    while ((em = envRe.exec(f.content)) !== null && envVars.size < 40) {
      const v = em[1] || em[2] || em[3];
      if (v) envVars.add(v);
    }
    if (base.startsWith(".env")) {
      for (const ln of lines) {
        const m = ln.trim().match(/^([A-Z][A-Z0-9_]{1,60})\s*=/);
        if (m) envVars.add(m[1]);
      }
    }

    // Build import/dependency graph for JS/TS/HTML
    if (/\.(ts|tsx|js|jsx|mjs|cjs)$/i.test(p)) {
      const impRe = /(?:import\s+(?:[^"']+from\s+)?|require\()\s*["']([^"']+)["']/g;
      let im: RegExpExecArray | null;
      while ((im = impRe.exec(f.content)) !== null && moduleGraph.length < 150) {
        const target = resolveRelativeImport(p, im[1], allPaths);
        if (target && target !== p) {
          moduleGraph.push({ from: p, to: target });
        }
      }
    } else if (/\.html?$/i.test(p)) {
      const linkRe = /(?:src|href)=["']([^"'#?]+)["']/gi;
      let lm: RegExpExecArray | null;
      while ((lm = linkRe.exec(f.content)) !== null && moduleGraph.length < 150) {
        const spec = lm[1].trim();
        if (/^(https?:|data:|mailto:)/i.test(spec)) continue;
        const normalized = path.posix.normalize(path.posix.join(path.posix.dirname(p), spec));
        if (allPaths.has(normalized)) moduleGraph.push({ from: p, to: normalized });
      }
    }

    // Fast static issue & security hygiene hints
    if (!/\.(md|txt|json|lock|env\.example)$/i.test(p) && staticIssues.length < 40) {
      for (let i = 0; i < lines.length && staticIssues.length < 40; i++) {
        const ln = lines[i];
        if (/\beval\s*\(/.test(ln) && /\.(js|jsx|ts|tsx|py)$/i.test(p)) {
          staticIssues.push({ severity: "warning", file: p, line: i + 1, code: "EVAL", message: "Avoid dynamic eval() execution." });
        }
        if (/innerHTML\s*=/.test(ln)) {
          staticIssues.push({ severity: "warning", file: p, line: i + 1, code: "DOM_HTML", message: "Direct innerHTML assignment; use textContent or sanitize." });
        }
        if (/dangerouslySetInnerHTML/.test(ln)) {
          staticIssues.push({ severity: "info", file: p, line: i + 1, code: "RAW_HTML", message: "Review dangerouslySetInnerHTML for untrusted input." });
        }
        if (/(?:api[_-]?key|secret|password)\s*[:=]\s*["'][A-Za-z0-9_\-+/=]{20,}["']/i.test(ln) && !/example|placeholder|your_/i.test(ln)) {
          staticIssues.push({ severity: "error", file: p, line: i + 1, code: "SECRET", message: "Possible hardcoded credential detected." });
        }
        if (/shell\s*:\s*true|subprocess\.(?:call|run|Popen)\([^)]*shell\s*=\s*True/i.test(ln)) {
          staticIssues.push({ severity: "warning", file: p, line: i + 1, code: "SHELL", message: "Avoid shell=true with dynamic arguments." });
        }
      }
    }
  }

  const languages = Array.from(langMap.entries())
    .map(([language, stats]) => ({
      language,
      files: stats.files,
      bytes: stats.bytes,
      percentage: totalBytes > 0 ? Math.round((stats.bytes / totalBytes) * 100) : 0,
    }))
    .sort((a, b) => b.bytes - a.bytes);

  const primaryLanguage = languages[0]?.language || "text";
  let projectType = "General Workspace";
  if (frameworks.has("Electron")) projectType = "Electron Desktop App";
  else if (frameworks.has("Next.js")) projectType = "Next.js Full-Stack App";
  else if (frameworks.has("Unity")) projectType = "Unity Game Project";
  else if (frameworks.has("Unreal Engine")) projectType = "Unreal Engine Project";
  else if (frameworks.has("Godot")) projectType = "Godot Game Project";
  else if (frameworks.has("Flutter")) projectType = "Flutter Mobile App";
  else if (frameworks.has("Laravel")) projectType = "Laravel PHP Web App";
  else if (frameworks.has("FastAPI") || frameworks.has("Flask") || frameworks.has("Django")) {
    projectType = hasFrontend ? "Python Full-Stack App" : "Python Backend API";
  } else if (frameworks.has("React") && hasBackend) projectType = "Full-Stack React App";
  else if (frameworks.has("React") || frameworks.has("Vue") || frameworks.has("Svelte")) projectType = "Modern Web Frontend";
  else if (frameworks.has("Express") || frameworks.has("Node API")) projectType = "Node.js Backend API";
  else if (frameworks.has("Rust")) projectType = "Rust Project";
  else if (frameworks.has("Go")) projectType = "Go Project";
  else if (frameworks.has(".NET / C#")) projectType = ".NET / C# Application";
  else if (frameworks.has("C/C++ CMake")) projectType = "C/C++ Native Project";
  else if (previewEntry) projectType = "Web Site / HTML5 App";
  else if (primaryLanguage === "python") projectType = "Python Application";

  const fwList = Array.from(frameworks);
  const summaryText = [
    `${projectType} (${primaryLanguage})`,
    fwList.length > 0 ? `Stack: ${fwList.join(", ")}` : "",
    `${files.length} files · ${totalLines.toLocaleString()} lines`,
    apiRoutes.length > 0 ? `${apiRoutes.length} API routes` : "",
    staticIssues.length > 0 ? `${staticIssues.length} static hint(s)` : "",
  ]
    .filter(Boolean)
    .join(" — ");

  return {
    project_type: projectType,
    primary_language: primaryLanguage,
    languages,
    frameworks: fwList,
    package_manager: packageManager,
    build_system: buildSystem,
    entry_points: Array.from(new Set(entryPoints)).slice(0, 10),
    architecture: {
      has_frontend: hasFrontend,
      has_backend: hasBackend,
      has_database: hasDatabase,
      has_auth: hasAuth,
      has_api: hasApi,
      has_tests: tests.length > 0,
      has_docs: docs.length > 0,
      has_assets: assets.length > 0,
      has_env: envVars.size > 0,
    },
    dependencies: Array.from(dependencies).slice(0, 80),
    dev_dependencies: Array.from(devDependencies).slice(0, 80),
    scripts,
    api_routes: apiRoutes,
    env_vars: Array.from(envVars),
    assets: assets.slice(0, 50),
    docs: docs.slice(0, 30),
    tests: tests.slice(0, 30),
    config_files: configFiles.slice(0, 30),
    module_graph: moduleGraph.slice(0, 100),
    static_issues: staticIssues,
    summary_text: summaryText,
    total_files: files.length,
    total_lines: totalLines,
    total_bytes: totalBytes,
    previewable_web: Boolean(previewEntry),
    preview_entry: previewEntry,
  };
}

export function retrieveRelevantProjectFiles(
  files: OtexIndexFileInput[],
  query: string,
  intel: OtexProjectIntelligence,
  explicitFileIds: number[],
  maxFiles: number
): OtexRelevantFile[] {
  const explicitSet = new Set(explicitFileIds);
  const tokens = extractTokens(query);

  // Domain boost mapping (e.g., "login" boosts auth/session/user files)
  const domainBoosts: string[] = [];
  const qLower = query.toLowerCase();
  if (/login|auth|signup|sign in|password|session|cookie|oauth|token/.test(qLower)) {
    domainBoosts.push("auth", "login", "session", "cookie", "user", "oauth", "security", "server", "api");
  }
  if (/db|database|sql|schema|table|migration|persist|save|delete|history/.test(qLower)) {
    domainBoosts.push("db", "database", "schema", "sql", "migration", "model", "store", "server");
  }
  if (/ui|style|css|theme|dark|light|design|layout|mobile|responsive|page/.test(qLower)) {
    domainBoosts.push("css", "style", "theme", "index.html", "component", "layout", "app");
  }
  if (/build|test|error|bug|crash|fix|lint/.test(qLower)) {
    domainBoosts.push("package.json", "tsconfig", "test", "spec", "main", "index", "server");
  }

  const scored: OtexRelevantFile[] = files.map((file) => {
    let score = 0;
    const reasons: string[] = [];
    const pathLower = file.path.toLowerCase();
    const contentLower = file.content.toLowerCase();

    if (explicitSet.has(file.id)) {
      score += 50;
      reasons.push("Selected by user");
    }
    if (intel.entry_points.includes(file.path)) {
      score += 12;
      reasons.push("Entry point");
    }
    if (intel.config_files.includes(file.path)) {
      score += 6;
      reasons.push("Config");
    }
    for (const tok of tokens) {
      if (pathLower.includes(tok)) {
        score += 16;
        if (!reasons.includes(`Path match: ${tok}`)) reasons.push(`Path match: ${tok}`);
      } else if (contentLower.includes(tok)) {
        score += 5;
        if (reasons.length < 4) reasons.push(`Content match: ${tok}`);
      }
    }
    for (const b of domainBoosts) {
      if (pathLower.includes(b)) {
        score += 8;
        if (reasons.length < 5) reasons.push(`Domain: ${b}`);
      }
    }
    return { file, score, reasons: reasons.slice(0, 4) };
  });

  // Expand 1-hop dependencies for top matched files
  const topSeedPaths = new Set(
    scored
      .filter((s) => s.score >= 16)
      .sort((a, b) => b.score - a.score)
      .slice(0, 5)
      .map((s) => s.file.path)
  );
  const linkedPaths = new Set<string>();
  for (const edge of intel.module_graph) {
    if (topSeedPaths.has(edge.from)) linkedPaths.add(edge.to);
    if (topSeedPaths.has(edge.to)) linkedPaths.add(edge.from);
  }
  for (const s of scored) {
    if (linkedPaths.has(s.file.path) && !topSeedPaths.has(s.file.path)) {
      s.score += 9;
      if (s.reasons.length < 4) s.reasons.push("Linked module");
    }
  }

  return scored.sort((a, b) => b.score - a.score || a.file.path.localeCompare(b.file.path)).slice(0, maxFiles);
}
