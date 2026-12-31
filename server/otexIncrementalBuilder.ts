import type { GoogleGenAI } from "@google/genai";
import type { DatabaseSync } from "node:sqlite";
import {
  OtexAiError,
  buildOtexCandidateList,
  classifyOtexAiError,
  extractJsonFromText,
  formatOtexFriendlyError,
  formatOtenModelName,
  invokeOtexInteractionWithResilience,
  stripSingleFileCodeFence,
  type InvokeOtexOptions,
  type InvokeOtexSuccess,
  type OtexThinkingLevel,
} from "./otexAgentClient.ts";
import {
  buildDesignMotionBlueprint,
  gatherProjectMediaImages,
  normalizeOtexDesignOptions,
  type OtexDesignOptions,
  type OtexMediaImage,
  type searchOtexStockImages,
} from "./otexMedia.ts";

export interface PlannedBuildFileSpec {
  path: string;
  purpose: string;
  priority?: number;
}

export interface IncrementalBuildPlan {
  project_name: string;
  description: string;
  stack: string;
  reply: string;
  plan: string[];
  files: PlannedBuildFileSpec[];
  image_queries?: string[];
  proposed_commands: Array<{ command: string; reason: string }>;
}

export interface IncrementalGeneratedFile {
  path: string;
  reason: string;
  content: string;
}

export interface OtexBuildRunRow {
  id: number;
  user_id: number;
  conversation_id: number | null;
  project_id: number | null;
  request_id: string;
  prompt: string;
  intelligence_mode: string;
  requested_model: string;
  stack: string;
  status: "planning" | "building" | "completed" | "failed" | "aborted";
  plan_json: string;
  completed_batches_json: string;
  generated_files_json: string;
  total_batches: number;
  completed_batches: number;
  model_used: string;
  error_message: string;
  created_at: string;
  updated_at: string;
}

export type IncrementalStreamEvent =
  | { type: "status"; phase: string; label: string; detail: string; build_run_id: number }
  | {
      type: "plan";
      build_run_id: number;
      project_name: string;
      stack: string;
      plan: string[];
      total_files: number;
      total_batches: number;
      model_used: string;
    }
  | {
      type: "batch_done";
      build_run_id: number;
      batch_index: number;
      total_batches: number;
      files: Array<{ path: string; reason: string; size_bytes: number }>;
      model_used: string;
    };

export interface ExecuteIncrementalBuildParams {
  sqlite: DatabaseSync;
  ai?: GoogleGenAI;
  userId: number;
  conversationId: number | null;
  projectId: number | null;
  requestId: string;
  prompt: string;
  preferredName?: string;
  preferredStack?: string;
  intelligenceMode: "low" | "medium" | "high" | "ultra";
  preferredModel: string;
  requestedModel: string;
  thinkingLevel: OtexThinkingLevel;
  systemContext: string;
  existingTreeSummary: string;
  skillContext?: string;
  historyContext?: string;
  darijaReminder?: string;
  callerSignal?: AbortSignal;
  designOptions?: OtexDesignOptions;
  rawSingleFileMode?: boolean;
  sanitizePath: (raw: unknown) => string | null;
  maxFileBytes?: number;
  onEvent?: (ev: IncrementalStreamEvent) => void;
  onPersistBatch?: (params: {
    buildRunId: number;
    plan: IncrementalBuildPlan;
    batchFiles: IncrementalGeneratedFile[];
    allFilesSoFar: IncrementalGeneratedFile[];
    batchIndex: number;
    totalBatches: number;
  }) => number | null | void;
  // Injectable seams for deterministic unit testing
  invokeFn?: <T>(opts: InvokeOtexOptions<T>) => Promise<InvokeOtexSuccess<T>>;
  mediaSearchFn?: typeof searchOtexStockImages;
}

export interface IncrementalBuildResult {
  buildRunId: number;
  plan: IncrementalBuildPlan;
  files: IncrementalGeneratedFile[];
  projectId: number | null;
  modelUsed: string;
  fallbackFrom: string | null;
  thinkingUsed: OtexThinkingLevel;
  completedBatches: number;
  totalBatches: number;
}

function nowUtc(): string {
  return new Date().toISOString().replace("T", " ").slice(0, 19) + " UTC";
}

export function initOtexBuildRunsTable(sqlite: DatabaseSync): void {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS otex_build_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      conversation_id INTEGER,
      project_id INTEGER,
      request_id TEXT NOT NULL DEFAULT '',
      prompt TEXT NOT NULL,
      intelligence_mode TEXT NOT NULL DEFAULT 'medium',
      requested_model TEXT NOT NULL DEFAULT 'auto',
      stack TEXT NOT NULL DEFAULT 'web',
      status TEXT NOT NULL DEFAULT 'planning',
      plan_json TEXT NOT NULL DEFAULT '{}',
      completed_batches_json TEXT NOT NULL DEFAULT '[]',
      generated_files_json TEXT NOT NULL DEFAULT '[]',
      total_batches INTEGER NOT NULL DEFAULT 0,
      completed_batches INTEGER NOT NULL DEFAULT 0,
      model_used TEXT NOT NULL DEFAULT '',
      error_message TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_otex_build_runs_user ON otex_build_runs(user_id, id DESC);
  `);
}

export const OTEX_DARIJA_GLOSSARY = [
  "MOROCCAN DARIJA & ARABIZI COMPREHENSION GUIDE (numbers: 3=ع, 7=ح, 9=ق, 5/kh=خ, 2=أ):",
  "- 9ad / qad / sayb / sayeb / bni / dir / wadir = build / create / fix / make.",
  "- ms7 / mse7 / msa7 / 7ayed / 7yed / hayed / dir delet = delete / remove / clear / erase.",
  "- kolxi / kolchi / kulchi / kamlin / kaml = everything / all.",
  "- bdel / bedel / ghayer = change / replace / switch.",
  "- zid / zido = add / include.",
  "- rdo / redo / rj3o / 7awlo = make it / turn it into / convert it.",
  "- sall7 / sla7 / sala7 = fix / repair.",
  "- tbib / tbeb / doctour / douctour / doktor = doctor / medical clinic.",
  "- tswira / tsawer / soura / swar = image / photos.",
  "- mawa3id / lmawa3id = appointments / booking schedule.",
  "- blach / mn ghir / maxi / machi = not / without / other than.",
  "- k7el = black/dark; byad = white/light; zre9 = blue; khdar = green; 7mer = red.",
  "- wa3er / wa3ra / wa3rin / zwin / nadi = awesome / impressive / professional.",
  "- mab9ax / mab9ach / kyfhamni / kykharb9 / tangol / kangol = stopped understanding / talking nonsense / what I say.",
].join(" ");

export function looksLikeDarija(text: string): boolean {
  const t = String(text || "").toLowerCase();
  if (!t.trim()) return false;
  const arabiziRe =
    /(?:^|\s)(?:salam|slm|labas|lbas|cv|kifach|kifash|chno|shno|achno|ax|ach|bghit|bghti|bghina|baghi|bagha|khasni|khassni|kayn|kayna|makaynch|mzyan|mzian|bzaf|bzzaf|db|daba|3afak|afak|wach|wash|wax|dyal|dial|dyali|dyalk|khas|khask|khaso|khass|machi|maxi|m3a|m3ah|m3atl|3adi|3la|fiya|ghir|walakin|wlkn|chokran|shokran|hanya|sf|safi|9ad|9ado|qad|sayeb|sayb|saybo|khdam|khdama|khedam|khdem|t9ad|t9adat|xof|chof|shouf|fin|fink|walo|walou|hna|tama|ktab|yktab|iktab|arbia|3arbiya|l3arbiya|bina|ndozo|deja|bzzf|wla|ola|raha|rah|ms7|mse7|msa7|7ayed|7yed|hayed|hyed|kolxi|kolchi|kulchi|kolshi|kamlin|bdel|bedel|rdo|rj3o|7awlo|sall7|sla7|tbib|tbeb|douctour|doktor|tswira|tsawer|soura|mawa3id|lmawa3id|loun|blach|blash|wadir|ndir|ndiro|dirha|dir\s+(?:delet|delete|l\s+|fih|lia|liya|li|xi|shi|chi)|l\s+(?:web|site|code|projet|tbib|doctour|loun|header|footer|menu|page)|mab9ax|mab9ach|mabqach|kyfhamni|fhamtini|mafhamtch|kykharb9|khrb9|tangol|kangol|ngol|goliya|golia|lih|l7al|mouchkil|mochkil|wa3er|wa3ra|wa3rin|zwin|zwina|nadi|k7el|byad|3tini|a3tini|yalla|yallah|had\s+l|xi\s+7aja|shi\s+7aja|chi\s+7aja)(?=\s|$|[?.!,])/i;
  const arabicDarijaRe =
    /(?:سلام|لاباس|كيفاش|شنو|أشنو|بغيت|بغينا|كاين|كاينة|مزيان|بزاف|دابا|عافاك|واش|ديال|خص|خاص|ماشي|معاه|عادي|غير|ولكن|شكرا|صافي|قاد|صاوب|خدام|خدامة|شوف|فين|والو|هنا|تم|تقاد|يكتب|بغيتي|ديالك|مسح|كلشي|حيد|بدل|ماباقيش|تخربيق|تصاور|مواعيد)/;
  return arabiziRe.test(t) || arabicDarijaRe.test(text);
}

export type DestructiveWorkspaceIntent =
  | { kind: "delete_files"; pathsHint: string[] }
  | { kind: "delete_project" }
  | { kind: "clear_or_delete_all" };

export function detectDestructiveWorkspaceIntent(message: string): DestructiveWorkspaceIntent | null {
  const m = String(message || "").trim();
  if (!m || m.length > 260) return null;

  // Never hijack feature-building requests like "add a delete button" or "build an admin tool to delete records"
  const buildingFeatureRe =
    /\b(?:add|include|implement|create|build|make|design|with|zid)\b[\s\S]{0,40}\b(?:delete|remove|trash|clear)\s+(?:button|btn|icon|modal|dialog|confirm|confirmation|feature|option|endpoint|route|api|action|row|item|user|post|record|tool)\b/i;
  if (buildingFeatureRe.test(m)) return null;

  const hasDeleteVerb =
    /\b(?:delete|delet|del|remove|rm|erase|wipe|purge|clear|destroy|ms7|mse7|msa7|7ayed|7yed|hayed|hyed|7yd|n7ayed|supprime|supprimer|efface|effacer)\b/i.test(
      m
    ) || /(?:مسح|امسح|حيد|حذف|احذف|شطب)/.test(m);
  if (!hasDeleteVerb) return null;

  // Extract explicit filenames (e.g. "ms7 style.css", "delete script.js and README.md")
  const explicitFileMatches = m.match(/[a-zA-Z0-9_./-]+\.(?:html|css|js|jsx|ts|tsx|json|md|py|txt|yml|yaml|sql|svg|env)\b/gi);
  if (explicitFileMatches && explicitFileMatches.length > 0) {
    return {
      kind: "delete_files",
      pathsHint: Array.from(new Set(explicitFileMatches.map((p) => p.replace(/^\/+/, "")))),
    };
  }

  // Delete website / project / app commands (e.g., "dir delet l web site", "delete this website", "ms7 l projet")
  const targetsWebsiteOrProject =
    /\b(?:web\s*site|website|site|web|app|application|projet|project|workspace|repo|this|hada|had|هاد|الموقع|السيت|المشروع|التطبيق)\b/i.test(
      m
    );
  const targetsAll =
    /\b(?:kolxi|kolchi|kulchi|kolshi|kamlin|kaml|everything|all(?:\s+files|\s+projects)?|tout)\b/i.test(m) ||
    /(?:كلشي|الكل|كامل|جميع\s+الملفات)/.test(m);

  if (targetsAll && !targetsWebsiteOrProject) {
    return { kind: "clear_or_delete_all" };
  }
  if (targetsWebsiteOrProject) {
    return { kind: "delete_project" };
  }
  return null;
}

const IDEA_OR_QUESTION_RE =
  /(?:^|\s)(?:3tini|a3tini|give\s+me\s+(?:some\s+)?(?:project|app|website|site|coding)?\s*ideas?|ideas?\s+(?:for|of|to\s+(?:build|make|create|code))|suggest|recommend|propose|brainstorm|id[eé]es?\s+de\s+projet|des\s+projets?|propose[- ]moi|what\s+(?:should|can|is|are|does|do)|why\s+|when\s+|where\s+|who\s+|which\s+|how\s+(?:to|do|does|can|is|are)|can\s+you\s+(?:explain|tell|check|answer|help)|do\s+you\s+|are\s+you\s+|explain|compare|difference\s+between|tell\s+me|help\s+me\s+understand|i\s+have\s+a\s+question|kifach|kifash|chno|shno|achno|xno|3lach|3lax|wach|wash|wax|golia|goli|goulia|moxkil|mochkil|moshkil|mab9ax|makyjawbx|mkyjawbx|kykharb9|kkharb9|fhamti\w*|mafhemt\w*|mafhamt\w*|bghit\s+(?:nsawl\w*|nfhem\w*|nchof\w*|n3raf\w*|nhder\w*)|baghi\s+(?:nsawl\w*|nfhem\w*|nchof\w*|n3raf\w*|nhder\w*)|khasni\s+nfhem\w*|khasek\s+tfhem\w*|khaso\s+ifham\w*|afkar|افكار|أفكار|اقترح|اعطيني|أعطيني|عطيني|مشاريع\s+نديرو|شنو|علاش|كيفاش|واش|قوليا|مشكل|ما\s*كيفهمش|ما\s*فهمتش|ما\s*كيجاوبش|كايخربق|بغيت\s+نسول\w*|بغيت\s+نفهم\w*|خاصو\s+يفهم|شرح|اشرح|قارن)(?=\s|$|[?.!,])/i;

const NEGATED_BUILD_RE =
  /\b(?:don'?t|do\s+not|stop|never|maxi\s+ghir|machi\s+ghir|bla\s+ma|matdirx|matdirch|madirx|madirch|ma\s+t?dirx|ma\s+t?dirch)\b|(?:ما\s*ديرش|بلا\s+ما|ماشي\s+غير|وقف)/i;

const EXPLICIT_BUILD_COMMAND_RE =
  /\b(?:build|bild|buid|create|creat|crate|make|mkae|mak|generate|generat|scaffold|scaffol|develop|implement|rebuild|rewrite)\b|\b(?:i\s+want\s+you\s+to\s+(?:build|create|make|code|scaffold)|i\s+need\s+you\s+to\s+(?:build|create|make|code|scaffold)|je\s+veux\s+(?:que\s+tu\s+)?(?:cr[eé]er|cr[eé]es|fais|construis))\b|\b(?:bni|bnih|sayeb|sayb|saybo|9ad|9ado|qad|qado|wadir|bghit(?:k)?\s+(?:t|n)?(?:9ad|qad|sayeb|sayb|bni|dir)|baghi\s+(?:n)?(?:9ad|qad|sayeb|sayb|bni|dir)|khasni\s+(?:t|n)?(?:9ad|qad|sayeb|sayb|bni)|bghit\s+(?:shi|xi|wa7d|wahed|un|une|a)?\s*(?:web\s*site|website|site|web\s*app|webapp|app|application|landing|dashboard|portfolio|store|shop|ecommerce|projet|project)|dir\s+(?:lia|liya|l)\s+(?:web\s*site|website|site|web|app|page|projet|project|dashboard|portfolio|store|shop|api)|ktb|kteb|7ot|hott|dakhlo|صاوب|انشئ|أنشئ|بني|قاد|كتب|حط|بغيت(?:ك)?\s+(?:ت|ن)?(?:قاد|صاوب|بني|دير)|بغيت\s+(?:شي|واحد)?\s*(?:موقع|تطبيق|متجر|سيت))(?:\s+(?:liya|lia|li|l|ليا|لي))?\b/i;

const NEW_PROJECT_NOUN_RE =
  /\b(?:web\s*site|website|site|web\s*app|webapp|web|app|application|landing|dashboard|portfolio|store|shop|ecommerce|e-commerce|clinic|doctour|doctor|tbib|tbeb|medecin|saas|api|backend|server|fullstack|full-stack|game|cli|tool|page|pages|projet|project|code|موقع|تطبيق|متجر|سيت|ويب|كود)\b/i;

export function isDirectWriteCodeCommand(message: string): boolean {
  const m = String(message || "").trim();
  if (!m) return false;
  if (detectDestructiveWorkspaceIntent(m) !== null) return false;
  if (NEGATED_BUILD_RE.test(m)) return false;
  return (
    /\b(?:wadir|dir)\s+(?:l\s*)?(?:code|kod|koud|files?|site|web|app|projet|project)\b/i.test(m) ||
    /\b(?:write|create|creat|build|make|put|apply|add)\s+(?:the\s+|it\s+|them\s+)?(?:code|files?|in|into)\b/i.test(m) ||
    /\b(?:do\s+it|build\s+it|create\s+it|creat\s+it|scaffold\s+it|make\s+it|write\s+it|apply\s+it|yourself|nta\s+maxi\s+ana|nta\s+machi\s+ana|ntta\s+machi\s+ana)\b/i.test(m) ||
    /(?:دير\s+الكود|كتب\s+الكود|نتا\s+ماشي\s+أنا|ديرها\s+نتا|قادها\s+نتا)/i.test(m)
  );
}

export function isNewProjectBuildRequest(message: string): boolean {
  const m = String(message || "").trim();
  if (!m) return false;
  if (detectDestructiveWorkspaceIntent(m) !== null) {
    return false;
  }
  if (NEGATED_BUILD_RE.test(m)) {
    return false;
  }
  if (IDEA_OR_QUESTION_RE.test(m) && !isDirectWriteCodeCommand(m)) {
    return false;
  }
  // Pure trailing question about an idea shouldn't auto-build unless user explicitly commands writing code
  if (m.endsWith("?") && !isDirectWriteCodeCommand(m)) {
    return false;
  }
  return EXPLICIT_BUILD_COMMAND_RE.test(m) && NEW_PROJECT_NOUN_RE.test(m);
}

export function isMultiFileProjectRequest(message: string, hasProject: boolean): boolean {
  const m = String(message || "").trim();
  if (!m) return false;
  if (detectDestructiveWorkspaceIntent(m) !== null) {
    return false;
  }
  if (NEGATED_BUILD_RE.test(m)) {
    return false;
  }
  // Brainstorming, project ideas, complaints, and Q&A should answer immediately instead of scaffolding files.
  if (IDEA_OR_QUESTION_RE.test(m) && !isDirectWriteCodeCommand(m)) {
    return false;
  }
  if (m.endsWith("?") && !isDirectWriteCodeCommand(m)) {
    return false;
  }
  if (isDirectWriteCodeCommand(m)) {
    return true;
  }
  if (!hasProject) {
    // Creating a new website/app/API/dashboard from scratch -> incremental multi-file build prevents monolithic timeouts
    return (
      NEW_PROJECT_NOUN_RE.test(m) &&
      EXPLICIT_BUILD_COMMAND_RE.test(m)
    );
  }
  if (isNewProjectBuildRequest(m)) {
    return true;
  }
  return /\b(rebuild|rewrite|refactor\s+entire|scaffold|multi-?file|full\s+website|full\s+app|complete\s+project|add\s+pages|new\s+pages|architecture)\b/i.test(
    m
  );
}

export function groupFilePlanIntoBatches(
  specs: PlannedBuildFileSpec[],
  maxPerBatch = 3
): PlannedBuildFileSpec[][] {
  const sorted = [...specs].sort((a, b) => {
    const score = (p: string, pri?: number) => {
      if (typeof pri === "number" && Number.isFinite(pri)) return pri;
      const lower = p.toLowerCase();
      if (lower.endsWith("package.json") || lower.endsWith("requirements.txt") || lower.endsWith(".env.example")) return 1;
      if (lower.endsWith("tsconfig.json") || lower.includes("config") || lower.includes("schema") || lower.includes("types")) return 2;
      if (lower.includes("server") || lower.includes("api") || lower.includes("utils") || lower.includes("lib/")) return 3;
      if (lower.endsWith("index.html") || lower.includes("styles") || lower.endsWith(".css")) return 4;
      if (lower.includes("components/") || lower.includes("src/")) return 5;
      if (lower.includes("test") || lower.endsWith("readme.md")) return 7;
      return 6;
    };
    return score(a.path, a.priority) - score(b.path, b.priority);
  });

  const batches: PlannedBuildFileSpec[][] = [];
  const size = Math.max(1, Math.min(4, maxPerBatch));
  for (let i = 0; i < sorted.length; i += size) {
    batches.push(sorted.slice(i, i + size));
  }
  return batches;
}

const PLAN_SCHEMA: Record<string, unknown> = {
  type: "object",
  properties: {
    project_name: { type: "string" },
    description: { type: "string" },
    stack: { type: "string", enum: ["web", "fullstack", "api", "python", "security", "cli", "custom"] },
    reply: { type: "string" },
    plan: { type: "array", items: { type: "string" } },
    files: {
      type: "array",
      items: {
        type: "object",
        properties: {
          path: { type: "string" },
          purpose: { type: "string" },
          priority: { type: "number" },
        },
        required: ["path", "purpose"],
      },
    },
    image_queries: {
      type: "array",
      items: { type: "string" },
    },
    proposed_commands: {
      type: "array",
      items: {
        type: "object",
        properties: {
          command: { type: "string" },
          reason: { type: "string" },
        },
        required: ["command", "reason"],
      },
    },
  },
  required: ["project_name", "description", "stack", "reply", "plan", "files"],
};

const BATCH_FILES_SCHEMA: Record<string, unknown> = {
  type: "object",
  properties: {
    files: {
      type: "array",
      items: {
        type: "object",
        properties: {
          path: { type: "string" },
          reason: { type: "string" },
          content: { type: "string" },
        },
        required: ["path", "reason", "content"],
      },
    },
  },
  required: ["files"],
};

function adaptiveBudgetsForMode(mode: "low" | "medium" | "high" | "ultra", stepKind: "plan" | "batch") {
  if (stepKind === "plan") {
    return mode === "ultra" || mode === "high"
      ? { totalBudgetMs: 95_000, firstEventTimeoutMs: 75_000, stallTimeoutMs: 28_000 }
      : { totalBudgetMs: 65_000, firstEventTimeoutMs: 50_000, stallTimeoutMs: 25_000 };
  }
  return mode === "ultra"
    ? { totalBudgetMs: 120_000, firstEventTimeoutMs: 95_000, stallTimeoutMs: 32_000 }
    : mode === "high"
      ? { totalBudgetMs: 105_000, firstEventTimeoutMs: 85_000, stallTimeoutMs: 30_000 }
      : { totalBudgetMs: 80_000, firstEventTimeoutMs: 65_000, stallTimeoutMs: 26_000 };
}

export function getOtexBuildRun(sqlite: DatabaseSync, buildRunId: number, userId: number): OtexBuildRunRow | null {
  const row = sqlite
    .prepare("SELECT * FROM otex_build_runs WHERE id = ? AND user_id = ?")
    .get(buildRunId, userId) as unknown as OtexBuildRunRow | undefined;
  return row || null;
}

export async function runIncrementalProjectBuild(
  params: ExecuteIncrementalBuildParams & { resumeBuildId?: number }
): Promise<IncrementalBuildResult> {
  const invoke = params.invokeFn ?? invokeOtexInteractionWithResilience;
  const maxFileBytes = params.maxFileBytes ?? 512 * 1024;
  const { candidates, explicitModel } = buildOtexCandidateList({
    requestedModel: params.requestedModel || "auto",
    preferredModel: params.preferredModel,
    fallbackModel: params.preferredModel.startsWith("oten-") ? "oten-fast" : "gemini-helium",
  });

  let buildRunId = params.resumeBuildId ?? 0;
  let plan: IncrementalBuildPlan | null = null;
  let completedBatchIndices = new Set<number>();
  let accumulatedFiles: IncrementalGeneratedFile[] = [];
  let projectId: number | null = params.projectId;
  let modelUsed = candidates[0] || params.preferredModel;
  let fallbackFrom: string | null = null;
  let thinkingUsed: OtexThinkingLevel = params.thinkingLevel;

  if (buildRunId > 0) {
    const existing = getOtexBuildRun(params.sqlite, buildRunId, params.userId);
    if (!existing) {
      throw new Error("Build run not found.");
    }
    if (existing.project_id) {
      projectId = Number(existing.project_id);
    }
    try {
      const parsedPlan = JSON.parse(existing.plan_json || "{}") as IncrementalBuildPlan;
      if (Array.isArray(parsedPlan.files) && parsedPlan.files.length > 0) {
        plan = parsedPlan;
      }
    } catch {
      plan = null;
    }
    try {
      const completedArr = JSON.parse(existing.completed_batches_json || "[]");
      if (Array.isArray(completedArr)) {
        completedBatchIndices = new Set(completedArr.map((n) => Number(n)).filter((n) => Number.isInteger(n) && n >= 0));
      }
    } catch {
      completedBatchIndices = new Set();
    }
    try {
      const savedFiles = JSON.parse(existing.generated_files_json || "[]");
      if (Array.isArray(savedFiles)) {
        accumulatedFiles = savedFiles.filter(
          (f): f is IncrementalGeneratedFile =>
            Boolean(f && typeof f.path === "string" && typeof f.content === "string")
        );
      }
    } catch {
      accumulatedFiles = [];
    }
  } else {
    const ts = nowUtc();
    const cur = params.sqlite
      .prepare(
        `INSERT INTO otex_build_runs (
          user_id, conversation_id, project_id, request_id, prompt, intelligence_mode, requested_model, stack,
          status, plan_json, completed_batches_json, generated_files_json, total_batches, completed_batches,
          model_used, error_message, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'planning', '{}', '[]', '[]', 0, 0, ?, '', ?, ?)`
      )
      .run(
        params.userId,
        params.conversationId,
        params.projectId,
        params.requestId,
        params.prompt,
        params.intelligenceMode,
        params.requestedModel || "auto",
        params.preferredStack || "web",
        candidates[0] || params.preferredModel,
        ts,
        ts
      );
    buildRunId = Number(cur.lastInsertRowid);
  }

  try {
    // Phase 1: Lightweight architectural planning (if not already completed)
    if (!plan) {
      params.onEvent?.({
        type: "status",
        phase: "planning",
        label: `Planning architecture (${params.intelligenceMode.toUpperCase()})`,
        detail: `Using ${formatOtenModelName(candidates[0])} to design file structure in cohesive steps.`,
        build_run_id: buildRunId,
      });

      const planBudgets = adaptiveBudgetsForMode(params.intelligenceMode, "plan");
      const maxFilesTarget =
        params.intelligenceMode === "ultra" ? 10 : params.intelligenceMode === "high" ? 8 : 5;

      const planResult = await invoke<IncrementalBuildPlan>({
        ai: params.ai,
        modelCandidates: candidates,
        explicitModel,
        preferGenerateContent: true,
        systemInstruction: [
          "You are OTEX Code — a principal software architect.",
          `Plan a complete, production-ready project with 3 to ${maxFilesTarget} cohesive files.`,
          "For static websites/landing pages, prefer index.html, styles.css, app.js, and README.md so the site previews instantly and works standalone without a build step.",
          "Include 3 to 4 crisp English photography search phrases in `image_queries` tailored to the website domain (e.g., ['modern doctor clinic consultation', 'bright medical clinic interior']).",
          "Do NOT output file contents in this step — only output project_name, description, stack, reply, step-by-step plan, the exact ordered files list (with path + purpose), image_queries, and verification commands.",
          "Include package.json / requirements.txt, README.md, and .env.example if env vars are used so the exported project runs standalone.",
          OTEX_DARIJA_GLOSSARY,
          params.systemContext,
        ].join(" "),
        userPrompt: [
          params.preferredName ? `Preferred project name: ${params.preferredName}` : "",
          params.preferredStack ? `Preferred stack: ${params.preferredStack}` : "",
          params.existingTreeSummary ? `Existing workspace files:\n${params.existingTreeSummary}` : "",
          params.skillContext || "",
          params.historyContext ? `Conversation context:\n${params.historyContext}` : "",
          params.darijaReminder || "",
          `Project request:\n${params.prompt}`,
        ]
          .filter(Boolean)
          .join("\n\n"),
        thinkingLevel: params.thinkingLevel,
        schema: PLAN_SCHEMA,
        mode: params.intelligenceMode,
        totalBudgetMs: planBudgets.totalBudgetMs,
        firstEventTimeoutMs: planBudgets.firstEventTimeoutMs,
        stallTimeoutMs: planBudgets.stallTimeoutMs,
        maxRetriesPerModel: 2,
        callerSignal: params.callerSignal,
        parseResult: (rawText) => JSON.parse(extractJsonFromText(rawText)) as IncrementalBuildPlan,
      });

      modelUsed = planResult.modelUsed;
      fallbackFrom = planResult.fallbackFrom;
      thinkingUsed = planResult.thinkingUsed;

      const dedupedSpecs: PlannedBuildFileSpec[] = [];
      const seenSpecPaths = new Set<string>();
      for (const f of Array.isArray(planResult.data.files) ? planResult.data.files : []) {
        if (dedupedSpecs.length >= 16) break;
        const clean = params.sanitizePath(f?.path);
        if (!clean || seenSpecPaths.has(clean)) continue;
        seenSpecPaths.add(clean);
        dedupedSpecs.push({
          path: clean,
          purpose: String(f?.purpose || "Project module").slice(0, 240),
          priority: typeof f?.priority === "number" ? f.priority : undefined,
        });
      }
      if (dedupedSpecs.length === 0) {
        throw new Error("OTEX Code planning returned an empty file plan.");
      }

      plan = {
        project_name:
          (params.preferredName || String(planResult.data.project_name || "OTEX Project")).trim().slice(0, 80) ||
          "OTEX Project",
        description: String(planResult.data.description || params.prompt.slice(0, 220)).trim().slice(0, 400),
        stack: String(planResult.data.stack || params.preferredStack || "web").trim().toLowerCase(),
        reply: String(planResult.data.reply || "Project built in incremental verified steps.").trim(),
        plan: Array.isArray(planResult.data.plan) ? planResult.data.plan.slice(0, 12).map(String) : [],
        files: dedupedSpecs,
        image_queries: Array.isArray(planResult.data.image_queries)
          ? planResult.data.image_queries.map((q) => String(q || "").trim()).filter(Boolean).slice(0, 4)
          : [],
        proposed_commands: Array.isArray(planResult.data.proposed_commands)
          ? planResult.data.proposed_commands.slice(0, 5)
          : [],
      };
    }

    const earlyIsWebLike =
      plan.stack === "web" ||
      plan.stack === "fullstack" ||
      plan.files.some((f) => /\.(html|css|tsx|jsx)$/i.test(f.path));
    // For real web builds, generate 1 raw file per call so rich HTML/CSS/JS with motion, Arabic/FR/EN,
    // and verified photo URLs NEVER hits JSON string escaping or 16k output truncation limits.
    const useRawSingleFile =
      typeof params.rawSingleFileMode === "boolean"
        ? params.rawSingleFileMode
        : earlyIsWebLike && !params.invokeFn;

    const batchSize = useRawSingleFile ? 1 : 3;
    const batches = groupFilePlanIntoBatches(plan.files, batchSize);
    const totalBatches = batches.length;

    params.sqlite
      .prepare(
        `UPDATE otex_build_runs
         SET status = 'building', plan_json = ?, total_batches = ?, model_used = ?, error_message = '', updated_at = ?
         WHERE id = ? AND user_id = ?`
      )
      .run(JSON.stringify(plan), totalBatches, modelUsed, nowUtc(), buildRunId, params.userId);

    params.onEvent?.({
      type: "plan",
      build_run_id: buildRunId,
      project_name: plan.project_name,
      stack: plan.stack,
      plan: plan.plan,
      total_files: plan.files.length,
      total_batches: totalBatches,
      model_used: modelUsed,
    });

    const designOptions = normalizeOtexDesignOptions(params.designOptions);
    const isWebLikeStack =
      plan.stack === "web" ||
      plan.stack === "fullstack" ||
      plan.files.some((f) => /\.(html|css|tsx|jsx)$/i.test(f.path));

    let mediaImages: OtexMediaImage[] = [];
    if (isWebLikeStack && designOptions.include_images) {
      params.onEvent?.({
        type: "status",
        phase: "media",
        label: "Fetching real high-resolution images",
        detail: (plan.image_queries && plan.image_queries.length > 0
          ? plan.image_queries.slice(0, 2).join(" · ")
          : "Matching domain photography"),
        build_run_id: buildRunId,
      });
      mediaImages = await gatherProjectMediaImages({
        prompt: params.prompt,
        queries: plan.image_queries,
        maxTotal: 6,
        searchFn: params.mediaSearchFn,
      }).catch(() => []);
    }

    const designBlueprint = isWebLikeStack
      ? buildDesignMotionBlueprint(designOptions, mediaImages)
      : "";

    const batchBudgets = adaptiveBudgetsForMode(params.intelligenceMode, "batch");

    // Phase 2: Sequential batch file generation preserving completed work on every step
    for (let bIdx = 0; bIdx < batches.length; bIdx++) {
      if (completedBatchIndices.has(bIdx)) continue;
      if (params.callerSignal?.aborted) {
        throw new Error("CLIENT_ABORTED: Request cancelled by user.");
      }

      const batch = batches[bIdx];
      params.onEvent?.({
        type: "status",
        phase: "building",
        label: `Building step ${bIdx + 1}/${totalBatches}`,
        detail: batch.map((f) => f.path).join(", "),
        build_run_id: buildRunId,
      });

      const alreadyBuiltSummary =
        accumulatedFiles.length > 0
          ? accumulatedFiles
              .map((f) => `- ${f.path} (${Buffer.byteLength(f.content, "utf-8")} bytes): ${f.reason}`)
              .join("\n")
          : "(None yet)";

      let batchSafeFiles: IncrementalGeneratedFile[] = [];

      if (useRawSingleFile && batch.length === 1) {
        const targetSpec = batch[0];
        const rawPrompt = [
          `Project: ${plan.project_name} (${plan.stack})`,
          `Description: ${plan.description}`,
          designBlueprint,
          `Full Architecture File Plan:\n${plan.files.map((f) => `- ${f.path}: ${f.purpose}`).join("\n")}`,
          `Already Completed Files (keep exact IDs, class names, links, and JS hooks consistent with these):\n${alreadyBuiltSummary}`,
          accumulatedFiles.length > 0 && targetSpec.path.toLowerCase().endsWith(".css")
            ? `Reference HTML snippet (style these exact classes & elements):\n${(accumulatedFiles.find((f) => f.path.toLowerCase().endsWith(".html"))?.content || "").slice(0, 12000)}`
            : "",
          accumulatedFiles.length > 0 && targetSpec.path.toLowerCase().endsWith(".js")
            ? `Reference HTML snippet (wire up these exact IDs, buttons, modals, filters, and data attributes):\n${(accumulatedFiles.find((f) => f.path.toLowerCase().endsWith(".html"))?.content || "").slice(0, 12000)}`
            : "",
          `Original User Request:\n${params.prompt}`,
          `TARGET FILE TO GENERATE NOW: ${targetSpec.path}`,
          `Purpose: ${targetSpec.purpose}`,
          `OUTPUT RULES:\n- Output ONLY the complete, raw, production-ready source code for ${targetSpec.path}.\n- Do NOT wrap in JSON. Do NOT add explanations before or after the file.\n- Zero TODO stubs. Every interaction, animation, modal, filter, and fallback must be complete and runnable.`,
        ]
          .filter(Boolean)
          .join("\n\n");

        const rawRes = await invoke<string>({
          ai: params.ai,
          modelCandidates: candidates,
          explicitModel,
          preferGenerateContent: true,
          systemInstruction: [
            "You are OTEX Code — an award-winning creative developer and principal software engineer.",
            `Generate ONLY the raw complete contents of the file \`${targetSpec.path}\` with NO JSON wrapper and NO surrounding prose.`,
            "Make websites visually extraordinary: refined typography, intentional layout rhythm, real verified high-res photography (with graceful onerror fallbacks), smooth GPU-composited motion & effects, and rich working interactivity.",
            "Security rules: never hardcode secrets, sanitize user inputs, avoid eval/innerHTML XSS, use textContent or safe DOM helpers.",
            params.systemContext,
          ].join(" "),
          userPrompt: rawPrompt,
          thinkingLevel: params.thinkingLevel,
          mode: params.intelligenceMode,
          totalBudgetMs: batchBudgets.totalBudgetMs,
          firstEventTimeoutMs: batchBudgets.firstEventTimeoutMs,
          stallTimeoutMs: batchBudgets.stallTimeoutMs,
          maxRetriesPerModel: 2,
          callerSignal: params.callerSignal,
          parseResult: (rawText) => stripSingleFileCodeFence(rawText),
        });

        modelUsed = rawRes.modelUsed;
        if (rawRes.fallbackFrom && !fallbackFrom) fallbackFrom = rawRes.fallbackFrom;
        thinkingUsed = rawRes.thinkingUsed;

        const cleanPath = params.sanitizePath(targetSpec.path);
        const content = String(rawRes.data ?? "").trim();
        if (!cleanPath || !content || Buffer.byteLength(content, "utf-8") > maxFileBytes) {
          throw new Error(`File ${targetSpec.path} returned empty or invalid content.`);
        }
        batchSafeFiles = [
          {
            path: cleanPath,
            reason: targetSpec.purpose.slice(0, 260) || `Step ${bIdx + 1}/${totalBatches}`,
            content,
          },
        ];
      } else {
        const batchPrompt = [
          `Project: ${plan.project_name} (${plan.stack})`,
          `Description: ${plan.description}`,
          designBlueprint,
          `Full Architecture File Plan:\n${plan.files.map((f) => `- ${f.path}: ${f.purpose}`).join("\n")}`,
          `Already Completed Files (stay API/import compatible with these):\n${alreadyBuiltSummary}`,
          `Original User Request:\n${params.prompt}`,
          `GENERATE FULL PRODUCTION CONTENTS FOR ONLY THIS BATCH (${batch.length} files):`,
          batch.map((f, i) => `${i + 1}. ${f.path} — ${f.purpose}`).join("\n"),
          "Return complete, runnable, non-truncated source code for every file in this batch. Zero TODO stubs. Every button, filter, modal, menu, and animation must be fully wired.",
        ]
          .filter(Boolean)
          .join("\n\n");

        const batchRes = await invoke<{ files: Array<{ path: string; reason: string; content: string }> }>({
          ai: params.ai,
          modelCandidates: candidates,
          explicitModel,
          preferGenerateContent: true,
          systemInstruction: [
            "You are OTEX Code — an award-winning creative developer and principal software engineer generating one cohesive batch of a planned project.",
            "Return ONLY valid JSON matching the schema with full, working, production-ready contents for the requested batch files.",
            "Make websites visually extraordinary: refined typography, intentional layout rhythm, real verified high-res photography (with graceful fallbacks), smooth GPU-composited motion & effects, and rich working interactivity.",
            "Security rules: never hardcode secrets (use env vars + .env.example), parameterize SQL, sanitize paths, avoid eval/innerHTML/XSS.",
            params.systemContext,
          ].join(" "),
          userPrompt: batchPrompt,
          thinkingLevel: params.thinkingLevel,
          schema: BATCH_FILES_SCHEMA,
          mode: params.intelligenceMode,
          totalBudgetMs: batchBudgets.totalBudgetMs,
          firstEventTimeoutMs: batchBudgets.firstEventTimeoutMs,
          stallTimeoutMs: batchBudgets.stallTimeoutMs,
          maxRetriesPerModel: 2,
          callerSignal: params.callerSignal,
          parseResult: (rawText) =>
            JSON.parse(extractJsonFromText(rawText)) as {
              files: Array<{ path: string; reason: string; content: string }>;
            },
        });

        modelUsed = batchRes.modelUsed;
        if (batchRes.fallbackFrom && !fallbackFrom) fallbackFrom = batchRes.fallbackFrom;
        thinkingUsed = batchRes.thinkingUsed;

        const seenBatchPaths = new Set<string>();
        for (const rawFile of Array.isArray(batchRes.data.files) ? batchRes.data.files : []) {
          const cleanPath = params.sanitizePath(rawFile?.path);
          if (!cleanPath || seenBatchPaths.has(cleanPath)) continue;
          const content = String(rawFile?.content ?? "");
          if (!content || Buffer.byteLength(content, "utf-8") > maxFileBytes) continue;
          seenBatchPaths.add(cleanPath);
          batchSafeFiles.push({
            path: cleanPath,
            reason: String(rawFile?.reason || `Step ${bIdx + 1}/${totalBatches}`).slice(0, 260),
            content,
          });
        }
      }

      if (batchSafeFiles.length === 0) {
        throw new Error(`Batch ${bIdx + 1}/${totalBatches} returned no valid files.`);
      }

      // Merge into accumulatedFiles (updating if same path regenerated)
      const byPath = new Map(accumulatedFiles.map((f) => [f.path, f]));
      for (const f of batchSafeFiles) {
        byPath.set(f.path, f);
      }
      accumulatedFiles = Array.from(byPath.values());
      completedBatchIndices.add(bIdx);

      const persistedPid = params.onPersistBatch?.({
        buildRunId,
        plan,
        batchFiles: batchSafeFiles,
        allFilesSoFar: accumulatedFiles,
        batchIndex: bIdx,
        totalBatches,
      });
      if (typeof persistedPid === "number" && persistedPid > 0) {
        projectId = persistedPid;
      }

      params.sqlite
        .prepare(
          `UPDATE otex_build_runs
           SET project_id = COALESCE(?, project_id),
               completed_batches_json = ?,
               generated_files_json = ?,
               completed_batches = ?,
               model_used = ?,
               updated_at = ?
           WHERE id = ? AND user_id = ?`
        )
        .run(
          projectId,
          JSON.stringify(Array.from(completedBatchIndices).sort((a, b) => a - b)),
          JSON.stringify(accumulatedFiles),
          completedBatchIndices.size,
          modelUsed,
          nowUtc(),
          buildRunId,
          params.userId
        );

      params.onEvent?.({
        type: "batch_done",
        build_run_id: buildRunId,
        batch_index: bIdx + 1,
        total_batches: totalBatches,
        files: batchSafeFiles.map((f) => ({
          path: f.path,
          reason: f.reason,
          size_bytes: Buffer.byteLength(f.content, "utf-8"),
        })),
        model_used: modelUsed,
      });
    }

    params.sqlite
      .prepare(
        `UPDATE otex_build_runs
         SET status = 'completed', project_id = COALESCE(?, project_id), model_used = ?, updated_at = ?
         WHERE id = ? AND user_id = ?`
      )
      .run(projectId, modelUsed, nowUtc(), buildRunId, params.userId);

    return {
      buildRunId,
      plan,
      files: accumulatedFiles,
      projectId,
      modelUsed,
      fallbackFrom,
      thinkingUsed,
      completedBatches: completedBatchIndices.size,
      totalBatches,
    };
  } catch (err) {
    const classified =
      err instanceof OtexAiError
        ? err.classified
        : classifyOtexAiError(err, { clientAborted: Boolean(params.callerSignal?.aborted) });
    const nextStatus = classified.isClientAbort ? "aborted" : "failed";
    const errMsg =
      err instanceof OtexAiError
        ? err.message
        : formatOtexFriendlyError(classified, { mode: params.intelligenceMode, model: classified.model || modelUsed });
    try {
      params.sqlite
        .prepare(
          `UPDATE otex_build_runs
           SET status = ?, project_id = COALESCE(?, project_id), error_message = ?, updated_at = ?
           WHERE id = ? AND user_id = ?`
        )
        .run(nextStatus, projectId, errMsg.slice(0, 600), nowUtc(), buildRunId, params.userId);
    } catch {
      // Ignore DB failure during error handling
    }
    throw Object.assign(err instanceof Error ? err : new Error(errMsg), {
      buildRunId,
      projectId,
      partialFilesCount: accumulatedFiles.length,
    });
  }
}

export function safeInsertOtexChatMessage(
  sqlite: DatabaseSync,
  params: {
    userId: number;
    conversationId: number;
    projectId: number | null;
    role: "user" | "assistant";
    content: string;
    metaJson: string;
    createdAt: string;
    attachProjectToConversation?: boolean;
  }
): { id: number; persisted: boolean; projectId: number | null } {
  const convExists = sqlite
    .prepare("SELECT id FROM otex_conversations WHERE id = ? AND user_id = ?")
    .get(params.conversationId, params.userId) as { id: number } | undefined;
  if (!convExists) {
    return { id: -Date.now(), persisted: false, projectId: params.projectId };
  }
  const safeProjectId =
    params.projectId !== null
      ? sqlite
          .prepare("SELECT id FROM otex_projects WHERE id = ? AND user_id = ?")
          .get(params.projectId, params.userId)
        ? params.projectId
        : null
      : null;
  const ins = sqlite
    .prepare(
      `INSERT INTO otex_chat_messages (user_id, conversation_id, project_id, role, content, meta_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(params.userId, params.conversationId, safeProjectId, params.role, params.content, params.metaJson, params.createdAt);
  if (params.attachProjectToConversation) {
    sqlite
      .prepare("UPDATE otex_conversations SET updated_at = ?, project_id = COALESCE(project_id, ?) WHERE id = ? AND user_id = ?")
      .run(params.createdAt, safeProjectId, params.conversationId, params.userId);
  } else {
    sqlite
      .prepare("UPDATE otex_conversations SET updated_at = ? WHERE id = ? AND user_id = ?")
      .run(params.createdAt, params.conversationId, params.userId);
  }
  return { id: Number(ins.lastInsertRowid), persisted: true, projectId: safeProjectId };
}

