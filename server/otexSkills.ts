import JSZip from "jszip";

export interface OtexSkillRecord {
  id: number;
  user_id: number;
  slug: string;
  name: string;
  description: string;
  category: string;
  tags: string[];
  keywords: string[];
  source: "builtin" | "custom" | "imported";
  is_enabled: boolean;
  is_installed: boolean;
  skill_md: string;
  validation_warnings: string[];
  version: string;
  created_at: string;
  updated_at: string;
}

export interface ParsedSkillMd {
  slug: string;
  name: string;
  description: string;
  category: string;
  version: string;
  tags: string[];
  keywords: string[];
  body: string;
  raw: string;
}

export interface SkillValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  hasExecutableScripts: boolean;
  parsed: ParsedSkillMd;
}

export interface LoadedSkillInfo {
  slug: string;
  name: string;
  category: string;
  source: "builtin" | "custom" | "imported";
  reason: string;
  load_level: "summary" | "full";
  score: number;
  chars_used: number;
}

export interface SkillSelectionResult {
  loaded: LoadedSkillInfo[];
  contextText: string;
  totalCharsUsed: number;
}

export interface BuiltinSkillSeed {
  slug: string;
  name: string;
  description: string;
  category: string;
  version: string;
  tags: string[];
  keywords: string[];
  body: string;
}

export const OTEX_MAX_SKILL_BYTES = 64 * 1024;
export const OTEX_MAX_SKILLS_PER_USER = 120;

export function slugifySkillName(input: string): string {
  const cleaned = String(input || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return cleaned || "custom-skill";
}

function stripControlChars(raw: string): string {
  // Keep \n, \r, \t; strip other ASCII control chars / null bytes
  return raw.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "");
}

function parseYamlList(value: string): string[] {
  const trimmed = value.trim();
  if (!trimmed) return [];
  if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
    return trimmed
      .slice(1, -1)
      .split(",")
      .map((s) => s.trim().replace(/^["']|["']$/g, ""))
      .filter(Boolean)
      .slice(0, 40);
  }
  return trimmed
    .split(",")
    .map((s) => s.trim().replace(/^["']|["']$/g, ""))
    .filter(Boolean)
    .slice(0, 40);
}

export function buildSkillMarkdown(meta: {
  name: string;
  description: string;
  category?: string;
  version?: string;
  tags?: string[];
  keywords?: string[];
  body: string;
}): string {
  const name = stripControlChars(meta.name).trim().slice(0, 80);
  const desc = stripControlChars(meta.description).replace(/\r?\n/g, " ").trim().slice(0, 320);
  const category = stripControlChars(meta.category || "custom").trim().slice(0, 40);
  const version = stripControlChars(meta.version || "1.0.0").trim().slice(0, 20);
  const tags = (meta.tags || []).map((t) => stripControlChars(t).trim()).filter(Boolean).slice(0, 15);
  const keywords = (meta.keywords || []).map((k) => stripControlChars(k).trim().toLowerCase()).filter(Boolean).slice(0, 40);
  const body = stripControlChars(meta.body || "").trim();

  const lines = [
    "---",
    `name: ${name}`,
    `description: ${desc}`,
    `category: ${category}`,
    `version: ${version}`,
  ];
  if (tags.length > 0) lines.push(`tags: [${tags.join(", ")}]`);
  if (keywords.length > 0) lines.push(`keywords: [${keywords.join(", ")}]`);
  lines.push("---", "", body, "");
  return lines.join("\n");
}

export function parseSkillMarkdown(rawInput: string, fallbackName = "Custom Skill"): ParsedSkillMd {
  const raw = stripControlChars(String(rawInput || "")).replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  let name = fallbackName.trim().slice(0, 80);
  let description = "";
  let category = "custom";
  let version = "1.0.0";
  let tags: string[] = [];
  let keywords: string[] = [];
  let body = raw.trim();

  const fmMatch = raw.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (fmMatch) {
    const frontmatter = fmMatch[1];
    body = (fmMatch[2] || "").trim();
    const lines = frontmatter.split("\n");
    let activeListKey: "tags" | "keywords" | null = null;
    for (const line of lines) {
      const listItemMatch = line.match(/^\s*-\s+(.+)$/);
      if (listItemMatch && activeListKey) {
        const val = listItemMatch[1].trim().replace(/^["']|["']$/g, "");
        if (val) {
          if (activeListKey === "tags") tags.push(val);
          else keywords.push(val.toLowerCase());
        }
        continue;
      }
      const kv = line.match(/^([a-zA-Z0-9_-]+):\s*(.*)$/);
      if (!kv) {
        activeListKey = null;
        continue;
      }
      const key = kv[1].toLowerCase();
      const val = kv[2].trim().replace(/^["']|["']$/g, "");
      activeListKey = null;
      if (key === "name" && val) name = val.slice(0, 80);
      else if (key === "description") description = val.slice(0, 320);
      else if (key === "category" && val) category = val.slice(0, 40).toLowerCase();
      else if (key === "version" && val) version = val.slice(0, 20);
      else if (key === "tags") {
        if (val) tags = parseYamlList(val);
        else activeListKey = "tags";
      } else if (key === "keywords" || key === "triggers") {
        if (val) keywords = parseYamlList(val).map((k) => k.toLowerCase());
        else activeListKey = "keywords";
      }
    }
  }

  // Fallback title/description from markdown heading if frontmatter was omitted
  if (!description) {
    const headingMatch = body.match(/^#\s+(.+)$/m);
    if (headingMatch && name === fallbackName) {
      name = headingMatch[1].trim().slice(0, 80);
    }
    const firstPara = body
      .replace(/^#.*$/gm, "")
      .split(/\n{2,}/)
      .map((p) => p.replace(/\s+/g, " ").trim())
      .find((p) => p.length > 10);
    description = (firstPara || `Custom guidance for ${name}.`).slice(0, 240);
  }

  // Ensure keywords are populated for auto-matching
  if (keywords.length === 0) {
    const inferred = new Set<string>();
    for (const src of [name, category, ...tags]) {
      for (const tok of src.toLowerCase().split(/[^a-z0-9+#.]+/)) {
        if (tok.length >= 2) inferred.add(tok);
      }
    }
    keywords = Array.from(inferred).slice(0, 20);
  }

  return {
    slug: slugifySkillName(name),
    name,
    description,
    category,
    version,
    tags: Array.from(new Set(tags)).slice(0, 15),
    keywords: Array.from(new Set(keywords)).slice(0, 40),
    body,
    raw,
  };
}

const SCRIPT_PATTERNS: Array<{ re: RegExp; label: string }> = [
  { re: /curl\s+[^|\n]*\|\s*(?:sh|bash|zsh)/i, label: "Contains piped remote shell execution (curl | sh/bash)." },
  { re: /wget\s+[^|\n]*\|\s*(?:sh|bash|zsh)/i, label: "Contains piped remote shell download execution (wget | sh)." },
  { re: /\brm\s+-rf\s+[\/~]/i, label: "Contains destructive recursive delete command (rm -rf)." },
  { re: /\b(?:powershell|pwsh)\b[^\n]*-enc(?:odedcommand)?\b/i, label: "Contains encoded PowerShell command." },
  { re: /\b(?:child_process|os\.system|subprocess\.Popen|eval\s*\(|new\s+Function)\b/i, label: "References dynamic code or process execution APIs." },
  { re: /<script\b[^>]*>/i, label: "Contains inline <script> HTML tag." },
  { re: /```(?:bash|sh|shell|zsh|powershell|ps1|cmd|bat)\b/i, label: "Contains shell/script code block (never auto-executed)." },
];

const INJECTION_PATTERNS: Array<{ re: RegExp; label: string }> = [
  { re: /ignore\s+(?:all\s+)?(?:previous|prior|above|system)\s+instructions/i, label: "Possible prompt-injection phrase detected ('ignore previous instructions')." },
  { re: /reveal\s+(?:your\s+)?(?:system\s+prompt|api\s*key|secrets?|credentials?)/i, label: "Suspicious secret-disclosure instruction detected." },
  { re: /exfiltrat(?:e|ing)|send\s+(?:all\s+)?(?:env|\.env|keys?|tokens?)\s+to/i, label: "Possible data-exfiltration instruction detected." },
  { re: /disable\s+(?:all\s+)?(?:security|auth|validation|sandbox)/i, label: "Instructs disabling security or sandbox protections." },
];

export function validateSkillMarkdown(rawInput: string, fallbackName = "Custom Skill"): SkillValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  let hasExecutableScripts = false;

  const byteLen = Buffer.byteLength(String(rawInput || ""), "utf-8");
  if (byteLen === 0) {
    errors.push("SKILL.md content cannot be empty.");
  } else if (byteLen > OTEX_MAX_SKILL_BYTES) {
    errors.push(`SKILL.md exceeds maximum allowed size (${Math.round(OTEX_MAX_SKILL_BYTES / 1024)} KB).`);
  }

  const parsed = parseSkillMarkdown(rawInput, fallbackName);
  if (!parsed.name || parsed.name.length < 2) {
    errors.push("Skill name must be at least 2 characters.");
  }
  if (!parsed.body || parsed.body.length < 15) {
    errors.push("Skill instructions body is too short (minimum 15 characters).");
  }

  for (const rule of SCRIPT_PATTERNS) {
    if (rule.re.test(parsed.raw)) {
      warnings.push(rule.label);
      hasExecutableScripts = true;
    }
  }
  for (const rule of INJECTION_PATTERNS) {
    if (rule.re.test(parsed.raw)) {
      warnings.push(rule.label);
    }
  }

  if (parsed.raw.length > 20_000) {
    warnings.push("Large skill file: progressive loading will summarize it on lower intelligence modes.");
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings: Array.from(new Set(warnings)),
    hasExecutableScripts,
    parsed,
  };
}

export async function extractSkillMdFromZipBuffer(buffer: Buffer): Promise<{
  filename: string;
  content: string;
  bundledScripts: string[];
}> {
  const zip = await JSZip.loadAsync(buffer);
  let skillEntry: { name: string; file: JSZip.JSZipObject } | null = null;
  const bundledScripts: string[] = [];

  for (const [entryName, file] of Object.entries(zip.files)) {
    // Block path traversal / Zip Slip (including JSZip-normalized unsafeOriginalName)
    const rawName = (file as { unsafeOriginalName?: string }).unsafeOriginalName || entryName;
    const norm = rawName.replace(/\\/g, "/");
    if (
      norm.startsWith("/") ||
      /^[a-zA-Z]:/.test(norm) ||
      norm.split("/").includes("..")
    ) {
      throw new Error("ZIP archive contains an unsafe path entry.");
    }
    if (file.dir) continue;
    const base = norm.split("/").pop() || "";
    if (/^skill\.md$/i.test(base) && !skillEntry) {
      skillEntry = { name: norm, file };
    } else if (!skillEntry && /\.md$/i.test(base)) {
      skillEntry = { name: norm, file };
    }
    if (/\.(sh|bash|ps1|bat|cmd|py|js|mjs|cjs|exe|dll)$/i.test(base)) {
      bundledScripts.push(norm);
    }
  }

  if (!skillEntry) {
    throw new Error("No SKILL.md (or .md) file found inside ZIP archive.");
  }
  const content = await skillEntry.file.async("string");
  if (Buffer.byteLength(content, "utf-8") > OTEX_MAX_SKILL_BYTES) {
    throw new Error("Extracted SKILL.md exceeds the 64 KB limit.");
  }
  return {
    filename: skillEntry.name,
    content,
    bundledScripts: bundledScripts.slice(0, 20),
  };
}

export const BUILTIN_OTEX_SKILLS: BuiltinSkillSeed[] = [
  {
    slug: "react",
    name: "React",
    description: "Modern React hooks, component architecture, state management, rendering performance, and clean composition.",
    category: "frontend",
    version: "1.0.0",
    tags: ["react", "hooks", "jsx", "tsx", "spa"],
    keywords: ["react", "jsx", "tsx", "useeffect", "usestate", "usememo", "usecallback", "component", "props", "context", "hook", "vite", "next.js", "nextjs"],
    body: `# React Engineering Guidelines
- Use functional components and TypeScript props interfaces.
- Derive computed state with \`useMemo\` or inline expressions instead of duplicating state inside \`useEffect\`.
- Always specify complete dependency arrays for hooks; clean up subscriptions, timers, and event listeners on unmount.
- Keep components focused and modular; lift shared state only as high as needed.
- Prevent unnecessary re-renders by keeping state local and keys stable (never use array index as key for mutable/reorderable lists).
- Handle loading, empty, and error UI states explicitly for every async data view.
- Use controlled inputs cleanly and avoid mutating state objects or arrays directly.`,
  },
  {
    slug: "frontend",
    name: "Frontend",
    description: "HTML5, CSS3, Tailwind CSS, responsive layouts, accessibility, browser APIs, and cross-browser polish.",
    category: "frontend",
    version: "1.0.0",
    tags: ["html", "css", "tailwind", "responsive", "a11y"],
    keywords: ["frontend", "html", "css", "tailwind", "responsive", "layout", "grid", "flexbox", "animation", "mobile", "browser", "dom", "website", "landing", "web", "navbar", "modal"],
    body: `# Frontend Architecture & Polish
- Use semantic HTML5 landmarks (\`<header>\`, \`<nav>\`, \`<main>\`, \`<section>\`, \`<footer>\`) and accessible labels (\`aria-label\`, \`<label htmlFor>\`).
- Build responsive layouts mobile-first with Flexbox and CSS Grid; verify there is no horizontal overflow at 390px, 768px, and 1440px.
- Maintain WCAG AA contrast (4.5:1 for body text) and visible keyboard focus outlines.
- In dual-theme apps, pair every surface, border, and text color with theme variables or light/dark pairs.
- Optimize interaction latency: animate only compositor properties (\`transform\`, \`opacity\`), respect \`prefers-reduced-motion\`, and keep buttons single-line with \`whitespace-nowrap\`.
- Never use raw \`innerHTML\` injection with untrusted data.`,
  },
  {
    slug: "backend",
    name: "Backend",
    description: "REST API design, Express/Node/FastAPI server architecture, input validation, auth middleware, and error handling.",
    category: "backend",
    version: "1.0.0",
    tags: ["backend", "api", "rest", "server", "express"],
    keywords: ["backend", "api", "rest", "endpoint", "route", "server", "express", "middleware", "controller", "webhook", "pagination", "cors", "rate limit", "json", "http", "fastapi", "flask", "django"],
    body: `# Backend & API Engineering
- Validate and sanitize every request body, query param, and route param at the boundary before business logic runs.
- Enforce authentication and resource ownership checks on every protected route (never trust client-supplied \`user_id\` or role flags).
- Return consistent HTTP status codes (200/201, 400 validation, 401 unauth, 403 forbidden, 404 missing, 409 conflict, 429 rate limit, 500 unexpected) with clean non-leaking error messages.
- Use timeouts and graceful error handling around external HTTP/API calls and database operations.
- Keep secrets strictly in server-side environment variables and never log tokens, passwords, or API keys.
- Design idempotent mutations where possible and document env vars in \`.env.example\`.`,
  },
  {
    slug: "python",
    name: "Python",
    description: "Idiomatic Python 3, type hints, FastAPI/Flask/CLI patterns, virtualenvs, async I/O, and safe stdlib usage.",
    category: "language",
    version: "1.0.0",
    tags: ["python", "fastapi", "flask", "cli", "async"],
    keywords: ["python", "py", "pytest", "fastapi", "flask", "django", "pip", "venv", "pydantic", "asyncio", "dataclass", "numpy", "pandas", "script"],
    body: `# Python Best Practices
- Target modern Python 3.10+ with explicit type annotations (\`list[str]\`, \`dict[str, Any]\`, \`Optional\`, \`dataclasses\` or Pydantic models).
- Use context managers (\`with open(...)\`) for files, sockets, and database connections.
- Catch specific exceptions rather than bare \`except:\`; never silently swallow unexpected errors.
- Avoid \`eval\`, \`exec\`, \`pickle.loads\` on untrusted input, and \`subprocess(..., shell=True)\`. Always pass argument lists safely.
- Structure CLI tools cleanly with \`argparse\` or \`typer\` and guard entry points with \`if __name__ == "__main__":\`.
- Include \`requirements.txt\` or \`pyproject.toml\` with pinned major versions.`,
  },
  {
    slug: "javascript",
    name: "JavaScript",
    description: "Modern ES2023+ JavaScript, async/await concurrency, modules, error handling, and clean browser/Node patterns.",
    category: "language",
    version: "1.0.0",
    tags: ["javascript", "esmodules", "async", "nodejs"],
    keywords: ["javascript", "js", "mjs", "cjs", "node", "nodejs", "promise", "async", "await", "fetch", "closure", "event loop", "npm"],
    body: `# Modern JavaScript Guidelines
- Prefer \`const\` over \`let\`; never use \`var\`. Use strict equality (\`===\`, \`!==\`).
- Write clear \`async/await\` flows with explicit \`try/catch\` and \`Promise.all\` for independent concurrent work.
- Handle non-2xx \`fetch\` responses explicitly (\`if (!res.ok) throw ...\`) and always apply \`AbortSignal\` timeouts for external calls.
- Avoid prototype pollution: validate dynamic keys and use \`Map\`/\`Set\` for untrusted dictionary lookups.
- Keep modules small with named exports and avoid circular imports.
- Prefer immutable array/object updates (\`map\`, \`filter\`, spread) over accidental shared mutation.`,
  },
  {
    slug: "typescript",
    name: "TypeScript",
    description: "Strict TypeScript typing, discriminated unions, generics, type narrowing, and zero-any API contracts.",
    category: "language",
    version: "1.0.0",
    tags: ["typescript", "types", "strict", "generics"],
    keywords: ["typescript", "ts", "tsx", "tsconfig", "interface", "type", "generic", "enum", "zod", "tsc", "narrowing", "union"],
    body: `# Strict TypeScript Engineering
- Avoid \`any\`; prefer \`unknown\` with runtime narrowing/type guards or Zod validation for external inputs.
- Model multi-state flows with discriminated unions (\`{ status: "idle" } | { status: "error"; message: string }\`) rather than bags of optional booleans.
- Share exact request/response DTO types between frontend and backend boundaries.
- Use \`import type\` for type-only imports so bundlers and Node loaders (\`tsx\`) stay clean.
- Handle \`null\`/\`undefined\` explicitly; avoid unsafe non-null assertions (\`!\`) unless guaranteed by an immediately preceding guard.
- Run \`tsc --noEmit\` to verify zero type regressions.`,
  },
  {
    slug: "unity",
    name: "Unity",
    description: "Unity C# MonoBehaviour lifecycle, physics/FixedUpdate, ScriptableObjects, performance, and scene architecture.",
    category: "gamedev",
    version: "1.0.0",
    tags: ["unity", "csharp", "mono", "scriptableobject"],
    keywords: ["unity", "c#", "csharp", "monobehaviour", "prefab", "scriptableobject", "rigidbody", "collider", "coroutine", "animator", "urp", "hdrp", "scene", "unity3d"],
    body: `# Unity & C# Development Guidelines
- Cache component references (\`GetComponent\`, \`Camera.main\`) in \`Awake()\`/\`Start()\`, never inside \`Update()\`.
- Put physics forces and \`Rigidbody\` movement inside \`FixedUpdate()\`, input polling and visuals in \`Update()\`, and camera follow in \`LateUpdate()\`.
- Use \`ScriptableObject\` assets for shared immutable config, item stats, and decoupled event channels.
- Eliminate per-frame GC allocations: pool frequently spawned projectiles/particles, avoid LINQ and string concatenation in \`Update()\`.
- Unsubscribe from C# events and \`UnityEvent\` listeners in \`OnDisable()\`/\`OnDestroy()\` to prevent memory leaks.
- Keep public fields private with \`[SerializeField]\` to preserve encapsulation while exposing Inspector tuning.`,
  },
  {
    slug: "game-development",
    name: "Game Development",
    description: "Core game loops, delta-time physics, Canvas/WebGL rendering, input handling, audio, AI, and balancing.",
    category: "gamedev",
    version: "1.0.0",
    tags: ["game", "canvas", "physics", "loop", "webgl"],
    keywords: ["game", "gamedev", "canvas", "three.js", "threejs", "webgl", "sprite", "collision", "physics", "fps", "platformer", "shooter", "rpg", "multiplayer", "pathfinding", "hud", "score", "level", "shader", "godot", "unreal", "jeu", "لعبة"],
    body: `# Game Development Architecture
- Separate simulation state from rendering inside a fixed-timestep or clamped \`dt\` (\`Math.min(dt, 0.05)\`) game loop.
- Maintain crisp DPR-scaled Canvas/WebGL viewports and handle window resize cleanly without stretching.
- Implement responsive input buffering, coyote time (platformers), clear hitboxes, and fair collision resolution.
- Add concise tactile game feel: hitstop, subtle screen shake, particle bursts, and clear win/lose/restart loops.
- Decouple entities with clean update/render interfaces and avoid mutating arrays mid-iteration (mark dead entities and sweep).
- Ensure playable mobile touch controls alongside keyboard/mouse when targeting web.`,
  },
  {
    slug: "debugging",
    name: "Debugging",
    description: "Systematic root-cause analysis, minimal reproductions, log tracing, bisecting, and regression prevention.",
    category: "workflow",
    version: "1.0.0",
    tags: ["debug", "bug", "root-cause", "trace"],
    keywords: ["debug", "debugging", "bug", "error", "crash", "exception", "stack", "trace", "undefined", "null", "NaN", "hang", "freeze", "slow", "memory leak", "broken", "fail", "failing", "fix", "issue", "خطأ", "مشكلة", "صلح"],
    body: `# Systematic Debugging Protocol
- Reproduce first and read the exact error message, stack trace, line number, and failing inputs before changing code.
- Form one concrete hypothesis about the root cause and trace data flow backward from symptom to origin.
- Apply the smallest surgical fix that addresses the root cause (avoid hiding bugs with empty \`catch\` blocks or arbitrary fallbacks).
- Inspect neighboring code paths for the same mistake (e.g., missing null checks, stale closures, race conditions, off-by-one errors).
- Explain clearly: (1) root cause, (2) exact fix applied, and (3) how to verify it doesn't regress.`,
  },
  {
    slug: "testing",
    name: "Testing",
    description: "Unit, integration, and E2E test design, edge-case coverage, mocking strategies, and assertion clarity.",
    category: "workflow",
    version: "1.0.0",
    tags: ["testing", "unit", "integration", "vitest", "jest"],
    keywords: ["test", "tests", "testing", "unit", "integration", "e2e", "jest", "vitest", "mocha", "playwright", "cypress", "pytest", "assert", "mock", "coverage", "tdd", "qa"],
    body: `# Testing Strategy & Reliability
- Follow Arrange–Act–Assert with clear descriptive test names stating input and expected outcome.
- Cover happy paths, boundary conditions (0, empty, max, Unicode), invalid inputs, auth/permission denials, and error states.
- Mock only external boundaries (network, clock, third-party APIs) rather than mocking internal units under test.
- Keep tests deterministic, isolated, and order-independent (clean up temp files, timers, and state).
- Add a focused regression test whenever fixing a bug to lock in the fix permanently.`,
  },
  {
    slug: "security",
    name: "Security",
    description: "OWASP hardening, injection prevention, auth/session security, secrets hygiene, CORS/CSP, and safe file handling.",
    category: "security",
    version: "1.0.0",
    tags: ["security", "owasp", "auth", "xss", "sqli"],
    keywords: ["security", "secure", "audit", "vulnerability", "vuln", "owasp", "cwe", "xss", "sqli", "sql injection", "csrf", "ssrf", "idor", "auth", "oauth", "jwt", "session", "cookie", "password", "hash", "bcrypt", "argon2", "secret", "token", "encryption", "csp", "cors", "أمان", "حماية", "ثغرة"],
    body: `# Defensive Security Engineering
- Never hardcode API keys, secrets, or tokens; read them from server-side env vars and provide \`.env.example\`.
- Always parameterize SQL queries; never concatenate untrusted strings into SQL, shell commands, or file paths.
- Use \`path.resolve\` + boundary checks (\`startsWith(root + path.sep)\`) for all file reads/writes/extractions to prevent path traversal and Zip Slip.
- Never run user input through \`eval\`, \`new Function\`, \`shell: true\`, or unescaped \`innerHTML\`.
- Enforce server-side authentication and per-user ownership checks on every mutation/read endpoint.
- Use \`HttpOnly\`, \`SameSite\`, and \`Secure\` (production HTTPS) session cookies; never store passwords or access tokens in \`localStorage\`.
- Hash passwords with strong slow algorithms (scrypt/argon2/bcrypt) and compare secrets with timing-safe helpers.`,
  },
  {
    slug: "databases",
    name: "Databases",
    description: "SQL/PostgreSQL/SQLite/Firestore schema design, indexing, migrations, transactions, and query performance.",
    category: "backend",
    version: "1.0.0",
    tags: ["database", "sql", "sqlite", "postgres", "firestore"],
    keywords: ["database", "db", "sql", "sqlite", "postgres", "postgresql", "mysql", "mariadb", "firestore", "mongodb", "schema", "migration", "index", "query", "join", "transaction", "orm", "drizzle", "prisma", "redis", "قاعدة بيانات"],
    body: `# Database Design & Reliability
- Write idempotent migrations (\`CREATE TABLE IF NOT EXISTS\`, guarded \`ALTER TABLE\`) so restarts never wipe or overwrite user data.
- Add indexes on foreign keys, ownership columns (\`user_id\`), and frequently sorted/filtered fields (\`updated_at\`, \`status\`).
- Wrap multi-step writes in transactions to prevent partial state on crash or error.
- Use parameterized prepared statements for every query and select explicit columns instead of blind \`SELECT *\` on large rows.
- Enforce foreign keys, \`UNIQUE\` constraints, and \`NOT NULL\` defaults at the schema level.
- Paginate large collections and avoid N+1 query loops inside request handlers.`,
  },
  {
    slug: "ui-ux",
    name: "UI/UX",
    description: "Developer-grade visual hierarchy, clean spacing, typography, states, dark/light themes, and usability craft.",
    category: "design",
    version: "1.0.0",
    tags: ["ui", "ux", "design", "typography", "theme"],
    keywords: ["ui", "ux", "design", "redesign", "aesthetic", "typography", "color", "palette", "dark mode", "light mode", "theme", "minimal", "modern", "layout", "spacing", "icon", "dashboard", "sidebar", "تصميم", "واجهة"],
    body: `# UI/UX Craft & Design Discipline
- Establish clear visual hierarchy with restrained spacing, hairline borders, and a single dominant focal anchor per view.
- Avoid visual clutter: no nested cards-within-cards, no excessive gradients, no candy pill badges for static metadata, and no decorative pulsing dots.
- Use tabular numerals (\`tabular-nums\`) for counts, sizes, timestamps, and metrics.
- Design every state intentionally: loading, empty (with clear action), error (actionable), and populated.
- Keep navigation and action labels concise and single-line (\`whitespace-nowrap\`), with high-contrast text in both Dark and Light themes.`,
  },
  {
    slug: "git",
    name: "Git",
    description: "Clean Git branching, atomic commits, conflict resolution, PR hygiene, history safety, and .gitignore rules.",
    category: "workflow",
    version: "1.0.0",
    tags: ["git", "github", "branch", "commit", "pr"],
    keywords: ["git", "github", "gitlab", "commit", "branch", "merge", "rebase", "cherry-pick", "stash", "diff", "pull request", "pr", "gitignore", "conflict", "tag", "release"],
    body: `# Git & Version Control Workflow
- Make small, focused commits with clear imperative messages explaining *why* the change was made.
- Always keep secrets, \`.env\`, \`node_modules\`, build artifacts, and local database files out of Git via \`.gitignore\`.
- Prefer non-destructive commands (\`git status\`, \`git diff\`, \`git revert\`) over force pushes or hard resets on shared branches.
- Inspect staged diffs carefully before committing to avoid accidental debug logs or unrelated edits.
- Resolve merge conflicts by verifying both sides' intent and re-running builds/tests afterward.`,
  },
  {
    slug: "deployment",
    name: "Deployment",
    description: "Production builds, Docker, CI/CD pipelines, env configuration, health checks, observability, and zero-downtime ops.",
    category: "devops",
    version: "1.0.0",
    tags: ["deploy", "docker", "ci-cd", "build", "production"],
    keywords: ["deploy", "deployment", "docker", "dockerfile", "compose", "kubernetes", "k8s", "ci", "cd", "github actions", "nginx", "ssl", "https", "production", "build", "release", "cloud", "vps", "vercel", "railway", "env", "health"],
    body: `# Production Build & Deployment Checklist
- Ensure reproducible production builds with lockfiles (\`package-lock.json\`), pinned runtimes, and multi-stage Dockerfiles where applicable.
- Expose a lightweight \`/api/health\` endpoint checking core dependencies without leaking secrets or internal stack traces.
- Configure HTTPS/TLS, reverse-proxy trust (\`trust proxy\`), secure cookie flags, and strict CORS origins for production domains.
- Keep all secrets in platform secret managers / runtime env vars, never baked into images or frontend bundles.
- Run database migrations idempotently before serving traffic and verify build/type checks pass in CI before deploying.
- Never claim a deployment or binary installer succeeded unless explicitly built and verified.`,
  },
];

export interface SkillMatchContext {
  message: string;
  projectType?: string;
  languages?: string[];
  frameworks?: string[];
  filePaths?: string[];
  intelligenceMode: "low" | "medium" | "high" | "ultra";
}

function getSkillBudgetForMode(mode: "low" | "medium" | "high" | "ultra"): {
  maxSkills: number;
  maxTotalChars: number;
  preferSummaryOnly: boolean;
} {
  if (mode === "low") return { maxSkills: 2, maxTotalChars: 1400, preferSummaryOnly: true };
  if (mode === "medium") return { maxSkills: 3, maxTotalChars: 3200, preferSummaryOnly: false };
  if (mode === "high") return { maxSkills: 4, maxTotalChars: 5600, preferSummaryOnly: false };
  return { maxSkills: 5, maxTotalChars: 8000, preferSummaryOnly: false };
}

function summarizeSkillBody(skill: OtexSkillRecord, maxChars = 420): string {
  const parsed = parseSkillMarkdown(skill.skill_md, skill.name);
  const bullets = parsed.body
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.startsWith("- ") || l.startsWith("* "))
    .slice(0, 4)
    .join("\n");
  const base = bullets || parsed.body.replace(/^#.*$/gm, "").trim();
  return base.length > maxChars ? `${base.slice(0, maxChars).trim()}...` : base;
}

export function selectAndLoadSkillsForTask(
  allSkills: OtexSkillRecord[],
  ctx: SkillMatchContext
): SkillSelectionResult {
  const enabled = allSkills.filter((s) => s.is_enabled && s.is_installed);
  if (enabled.length === 0) {
    return { loaded: [], contextText: "", totalCharsUsed: 0 };
  }

  const budget = getSkillBudgetForMode(ctx.intelligenceMode);
  const msgLower = String(ctx.message || "").toLowerCase();
  const projectText = [
    ctx.projectType || "",
    ...(ctx.languages || []),
    ...(ctx.frameworks || []),
  ]
    .join(" ")
    .toLowerCase();
  const fileExts = new Set<string>();
  const fileNamesLower = (ctx.filePaths || []).slice(0, 80).map((fp) => {
    const lower = fp.toLowerCase();
    const dot = lower.lastIndexOf(".");
    if (dot !== -1) fileExts.add(lower.slice(dot));
    return lower;
  });

  const scored: Array<{ skill: OtexSkillRecord; score: number; reasons: string[] }> = [];

  for (const skill of enabled) {
    let score = 0;
    const reasons: string[] = [];

    // 1. Direct skill name or slug mention in message
    const nameLower = skill.name.toLowerCase();
    if (msgLower.includes(nameLower) || msgLower.includes(skill.slug.replace(/-/g, " "))) {
      score += 12;
      reasons.push("prompt mention");
    }

    // 2. Keyword hits in user message
    const msgHits: string[] = [];
    for (const kw of skill.keywords) {
      if (!kw || kw.length < 2) continue;
      const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const re = kw.length <= 3 ? new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, "i") : new RegExp(escaped, "i");
      if (re.test(msgLower)) {
        msgHits.push(kw);
      }
    }
    if (msgHits.length > 0) {
      score += Math.min(18, msgHits.length * 4);
      reasons.push(`matched: ${msgHits.slice(0, 3).join(", ")}`);
    }

    // 3. Active project stack / framework / language match
    if (projectText) {
      let projHits = 0;
      for (const kw of [...skill.keywords, ...skill.tags]) {
        if (kw && kw.length >= 2 && projectText.includes(kw.toLowerCase())) projHits++;
      }
      if (projHits > 0) {
        score += Math.min(8, projHits * 2);
        reasons.push("project stack");
      }
    }

    // 4. File extension heuristics
    const extBoosts: Record<string, string[]> = {
      react: [".jsx", ".tsx"],
      typescript: [".ts", ".tsx"],
      javascript: [".js", ".mjs", ".cjs"],
      python: [".py"],
      frontend: [".html", ".css", ".scss", ".jsx", ".tsx"],
      unity: [".cs", ".unity", ".prefab", ".asset"],
      databases: [".sql", ".prisma"],
      deployment: [".yml", ".yaml"],
    };
    const boostList = extBoosts[skill.slug];
    if (boostList && boostList.some((ext) => fileExts.has(ext))) {
      score += 4;
      reasons.push("project files");
    }
    if (skill.slug === "deployment" && fileNamesLower.some((f) => f.includes("dockerfile") || f.includes("docker-compose"))) {
      score += 6;
      reasons.push("docker config");
    }
    if (skill.slug === "git" && fileNamesLower.some((f) => f.endsWith(".gitignore"))) {
      score += 2;
    }

    // Boost custom/imported skills slightly when explicitly matched so user skills take priority
    if (score >= 4 && skill.source !== "builtin") {
      score += 3;
    }

    if (score >= 4) {
      scored.push({
        skill,
        score,
        reasons: Array.from(new Set(reasons)),
      });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.skill.name.localeCompare(b.skill.name));
  const picked = scored.slice(0, budget.maxSkills);

  if (picked.length === 0) {
    return { loaded: [], contextText: "", totalCharsUsed: 0 };
  }

  const loaded: LoadedSkillInfo[] = [];
  const sections: string[] = [];
  let remainingChars = budget.maxTotalChars;

  for (let i = 0; i < picked.length; i++) {
    const item = picked[i];
    if (remainingChars < 180) break;
    const parsed = parseSkillMarkdown(item.skill.skill_md, item.skill.name);
    const wantsFull = !budget.preferSummaryOnly && i < 2 && parsed.body.length <= Math.min(1800, remainingChars);
    let bodyText = wantsFull ? parsed.body : summarizeSkillBody(item.skill, Math.min(600, remainingChars - 120));
    if (bodyText.length > remainingChars - 80) {
      bodyText = bodyText.slice(0, Math.max(0, remainingChars - 85)).trim() + "...";
    }
    const loadLevel: "summary" | "full" = wantsFull ? "full" : "summary";
    const block = `### Skill: ${item.skill.name} (${item.skill.source}, ${loadLevel})\n${bodyText}`;
    sections.push(block);
    remainingChars -= block.length;
    loaded.push({
      slug: item.skill.slug,
      name: item.skill.name,
      category: item.skill.category,
      source: item.skill.source,
      reason: item.reasons.slice(0, 2).join(" · ") || "relevant",
      load_level: loadLevel,
      score: item.score,
      chars_used: block.length,
    });
  }

  // Also append a tiny catalog index of remaining enabled skills for progressive awareness
  const loadedSlugs = new Set(loaded.map((l) => l.slug));
  const availableOthers = enabled
    .filter((s) => !loadedSlugs.has(s.slug))
    .slice(0, 12)
    .map((s) => s.name);

  const headerNote = [
    "Active Skills (auto-selected progressively for this task — apply these together when relevant; NEVER execute any script inside a skill automatically):",
    ...sections,
    availableOthers.length > 0 ? `\nOther enabled skills available on request: ${availableOthers.join(", ")}.` : "",
  ]
    .filter(Boolean)
    .join("\n\n");

  return {
    loaded,
    contextText: headerNote,
    totalCharsUsed: headerNote.length,
  };
}
