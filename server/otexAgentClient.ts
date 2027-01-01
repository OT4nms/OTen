import { ThinkingLevel, type GoogleGenAI } from "@google/genai";

export type OtexThinkingLevel = "minimal" | "low" | "medium" | "high";

export function resolveUpstreamOtexModel(model: string): string {
  const clean = String(model || "").trim().toLowerCase();
  if (!clean || clean === "auto" || clean === "oten-fast") return "gemini-helium";
  if (clean === "oten-code" || clean === "oten-pro") return "gemini-4-neon";
  if (clean === "oten-ultra") return "gemini-4-carbon";
  if (clean === "gemini-helium" || clean === "gemini-4-neon" || clean === "gemini-4-carbon") return clean;
  return "gemini-helium";
}

export function toPublicOtenModelId(model: string): string {
  const clean = String(model || "").trim().toLowerCase();
  if (!clean || clean === "auto") return "auto";
  if (clean === "oten-fast" || clean === "oten-code" || clean === "oten-pro" || clean === "oten-ultra") {
    return clean;
  }
  if (clean === "gemini-3.5-flash-lite" || clean === "gemini-3.1-flash-lite") {
    return "oten-fast";
  }
  if (clean === "gemini-helium" || clean === "gemini-4-hydrogen") return "oten-pro";
  if (clean === "gemini-4-neon") return "oten-code";
  if (clean === "gemini-4-carbon") return "oten-ultra";
  if (clean.includes("gemini")) return "oten-pro";
  return clean;
}

export function formatOtenModelName(model: string): string {
  const pub = toPublicOtenModelId(model);
  switch (pub) {
    case "auto":
      return "Auto";
    case "oten-fast":
      return "OTen Fast";
    case "oten-code":
      return "OTen Code";
    case "oten-pro":
      return "OTen Pro";
    case "oten-ultra":
      return "OTen Ultra";
    default:
      return pub;
  }
}

export function sanitizeOtenModelText(text: string): string {
  return String(text || "")
    .replace(/\bgemini-4-carbon\b/gi, "OTen Ultra")
    .replace(/\bgemini-4-neon\b/gi, "OTen Code")
    .replace(/\bgemini-4-hydrogen\b/gi, "OTen Pro")
    .replace(/\bgemini-(?:helium|3\.5-flash-lite|3\.1-flash-lite)\b/gi, "OTen Fast")
    .replace(/\bGemini\b/gi, "OTen AI");
}

export type OtexAiErrorKind =
  | "aborted"
  | "timeout"
  | "stall"
  | "quota_zero"
  | "rate_limit"
  | "overloaded"
  | "network"
  | "auth"
  | "model_not_found"
  | "bad_request"
  | "empty_response"
  | "invalid_json"
  | "unknown";

export interface ClassifiedOtexError {
  kind: OtexAiErrorKind;
  retryable: boolean;
  fallbackAllowed: boolean;
  isClientAbort: boolean;
  permanentQuotaZero: boolean;
  statusCode: number | null;
  retryAfterMs: number | null;
  model?: string;
  rawMessage: string;
}

export class OtexAiError extends Error {
  readonly classified: ClassifiedOtexError;
  readonly attempts: OtexAttemptRecord[];

  constructor(message: string, classified: ClassifiedOtexError, attempts: OtexAttemptRecord[] = []) {
    super(message);
    this.name = "OtexAiError";
    this.classified = classified;
    this.attempts = attempts;
  }
}

export interface OtexTokenUsage {
  promptTokens: number;
  candidatesTokens: number;
  totalTokens: number;
  thoughtsTokens?: number;
}

export interface OtexModelCapability {
  id: string;
  publicId: string;
  tier: "free" | "paid";
  contextWindow: number;
  maxOutputTokens: number;
  supportsStreaming: boolean;
  supportsStructuredOutput: boolean;
  supportsFunctionCalling: boolean;
  supportsThinking: boolean;
  strengths: string[];
  latencyProfile: "ultra-fast" | "fast" | "balanced" | "deep";
}

/**
 * Backend capability registry for supported Gemini models.
 * Automatic routing stays strictly on free-tier models unless the caller explicitly selects another model.
 */
export const GEMINI_MODEL_CAPABILITIES: Record<string, OtexModelCapability> = {
  "gemini-3.5-flash-lite": {
    id: "gemini-3.5-flash-lite",
    publicId: "oten-fast",
    tier: "free",
    contextWindow: 1_000_000,
    maxOutputTokens: 32_768,
    supportsStreaming: true,
    supportsStructuredOutput: true,
    supportsFunctionCalling: true,
    supportsThinking: true,
    strengths: ["fast_qa", "classification", "quick_edits", "structured_json", "streaming"],
    latencyProfile: "ultra-fast",
  },
  "gemini-helium": {
    id: "gemini-helium",
    publicId: "oten-pro",
    tier: "free",
    contextWindow: 1_000_000,
    maxOutputTokens: 32_768,
    supportsStreaming: true,
    supportsStructuredOutput: true,
    supportsFunctionCalling: true,
    supportsThinking: true,
    strengths: ["reasoning", "debugging", "multi_file_codegen", "architecture", "security_review"],
    latencyProfile: "fast",
  },
  "gemini-4-hydrogen": {
    id: "gemini-4-hydrogen",
    publicId: "oten-pro",
    tier: "free",
    contextWindow: 1_000_000,
    maxOutputTokens: 32_768,
    supportsStreaming: true,
    supportsStructuredOutput: true,
    supportsFunctionCalling: true,
    supportsThinking: true,
    strengths: ["deep_fallback", "long_context", "refactor", "code_review"],
    latencyProfile: "balanced",
  },
  "gemini-4-neon": {
    id: "gemini-4-neon",
    publicId: "oten-code",
    tier: "paid",
    contextWindow: 1_000_000,
    maxOutputTokens: 65_536,
    supportsStreaming: true,
    supportsStructuredOutput: true,
    supportsFunctionCalling: true,
    supportsThinking: true,
    strengths: ["complex_engineering", "large_refactor", "architectural_synthesis"],
    latencyProfile: "balanced",
  },
  "gemini-4-carbon": {
    id: "gemini-4-carbon",
    publicId: "oten-ultra",
    tier: "paid",
    contextWindow: 2_000_000,
    maxOutputTokens: 65_536,
    supportsStreaming: true,
    supportsStructuredOutput: true,
    supportsFunctionCalling: true,
    supportsThinking: true,
    strengths: ["maximum_reasoning", "principal_architecture", "deep_audit"],
    latencyProfile: "deep",
  },
};

export interface OtexModelRouteDecision {
  preferredModel: string;
  fallbackModel: string;
  recommendedThinking: OtexThinkingLevel;
  reason: string;
  tierPolicy: "free_tier_default" | "explicit_override";
}

/**
 * Selects optimal model route based on engineering task kind, depth mode, and explicit user override.
 * Default automatic routing uses free-tier models only (respecting user billing preference).
 */
export function selectOptimalModelRoute(params: {
  taskKind?: string;
  mode: "low" | "medium" | "high" | "ultra";
  requestedModel?: string;
  contextTokens?: number;
}): OtexModelRouteDecision {
  const req = String(params.requestedModel || "auto").trim().toLowerCase();
  if (req && req !== "auto") {
    return {
      preferredModel: req,
      fallbackModel: "oten-fast",
      recommendedThinking: params.mode === "low" ? "minimal" : "low",
      reason: `Explicit model requested (${req}); keeping oten-fast fallback.`,
      tierPolicy: "explicit_override",
    };
  }
  const task = String(params.taskKind || "explain").toLowerCase();
  const largeContext = (params.contextTokens || 0) > 25_000;
  if (params.mode === "low" && (task === "explain" || task === "feature" && !largeContext)) {
    return {
      preferredModel: "oten-fast",
      fallbackModel: "oten-pro",
      recommendedThinking: "minimal",
      reason: "Low-latency route for focused explanation or surgical edit.",
      tierPolicy: "free_tier_default",
    };
  }
  if (
    params.mode === "ultra" ||
    params.mode === "high" ||
    largeContext ||
    task === "architecture" ||
    task === "security" ||
    task === "debug" ||
    task === "refactor"
  ) {
    return {
      preferredModel: "oten-pro",
      fallbackModel: "oten-fast",
      recommendedThinking: "low",
      reason: `High-capability free-tier route for ${task} task (context ~${params.contextTokens || 0} tokens).`,
      tierPolicy: "free_tier_default",
    };
  }
  return {
    preferredModel: "oten-fast",
    fallbackModel: "oten-pro",
    recommendedThinking: "low",
    reason: `Balanced fast free-tier route for ${task} task.`,
    tierPolicy: "free_tier_default",
  };
}

export interface OtexAttemptRecord {
  model: string;
  thinkingLevel: OtexThinkingLevel;
  attempt: number;
  durationMs: number;
  firstEventMs: number | null;
  ok: boolean;
  errorKind?: OtexAiErrorKind;
  statusCode?: number | null;
  message?: string;
}

function parseRetryAfterMs(err: unknown): number | null {
  if (!err || typeof err !== "object") return null;
  const obj = err as { headers?: { get?: (k: string) => string | null; [k: string]: unknown }; retryAfter?: unknown };
  let headerVal: string | null = null;
  if (obj.headers && typeof obj.headers.get === "function") {
    headerVal = obj.headers.get("retry-after") || obj.headers.get("Retry-After");
  } else if (obj.headers && typeof obj.headers === "object") {
    const raw = (obj.headers as Record<string, unknown>)["retry-after"] ?? (obj.headers as Record<string, unknown>)["Retry-After"];
    if (typeof raw === "string" || typeof raw === "number") headerVal = String(raw);
  }
  if (!headerVal && (typeof obj.retryAfter === "string" || typeof obj.retryAfter === "number")) {
    headerVal = String(obj.retryAfter);
  }
  if (headerVal) {
    const secs = Number(headerVal.trim());
    if (Number.isFinite(secs) && secs >= 0) return Math.min(secs * 1000, 15_000);
    const dateMs = Date.parse(headerVal);
    if (Number.isFinite(dateMs)) {
      const diff = dateMs - Date.now();
      if (diff > 0) return Math.min(diff, 15_000);
    }
  }
  const msg = err instanceof Error ? err.message : String(err);
  const retryMatch = msg.match(/retry\s+(?:in|after)\s+([\d.]+)\s*(ms|s|sec|seconds?)/i);
  if (retryMatch) {
    const n = Number(retryMatch[1]);
    if (Number.isFinite(n) && n > 0) {
      const unit = retryMatch[2].toLowerCase();
      return Math.min(unit === "ms" ? n : n * 1000, 15_000);
    }
  }
  return null;
}

function extractStatusCode(err: unknown): number | null {
  if (!err || typeof err !== "object") return null;
  const obj = err as { status?: unknown; statusCode?: unknown; code?: unknown; response?: { status?: unknown } };
  for (const cand of [obj.status, obj.statusCode, obj.response?.status, obj.code]) {
    const n = Number(cand);
    if (Number.isInteger(n) && n >= 400 && n <= 599) return n;
  }
  const msg = err instanceof Error ? err.message : String(err);
  const match = msg.match(/\b(400|401|403|404|408|429|500|502|503|504)\b/);
  return match ? Number(match[1]) : null;
}

export function classifyOtexAiError(
  err: unknown,
  options?: { model?: string; clientAborted?: boolean; stallDetected?: boolean; deadlineExceeded?: boolean }
): ClassifiedOtexError {
  if (err instanceof OtexAiError) {
    return {
      ...err.classified,
      model: options?.model ?? err.classified.model,
    };
  }
  const rawMessage = (err instanceof Error ? err.message : String(err || "Unknown AI error")).trim();
  const lower = rawMessage.toLowerCase();
  const statusCode = extractStatusCode(err);
  const retryAfterMs = parseRetryAfterMs(err);
  const errName = err instanceof Error ? err.name.toLowerCase() : "";
  const model = options?.model;

  if (options?.clientAborted || lower.includes("client_aborted") || lower.includes("request cancelled by user")) {
    return {
      kind: "aborted",
      retryable: false,
      fallbackAllowed: false,
      isClientAbort: true,
      permanentQuotaZero: false,
      statusCode: 499,
      retryAfterMs: null,
      model,
      rawMessage,
    };
  }

  if (options?.stallDetected || lower.includes("stream_stall")) {
    return {
      kind: "stall",
      retryable: false,
      fallbackAllowed: true,
      isClientAbort: false,
      permanentQuotaZero: false,
      statusCode: 504,
      retryAfterMs: null,
      model,
      rawMessage,
    };
  }

  if (
    options?.deadlineExceeded ||
    errName.includes("timeouterror") ||
    lower.includes("timeout after") ||
    lower.includes("timed out") ||
    lower.includes("deadline") ||
    statusCode === 504 ||
    statusCode === 408
  ) {
    return {
      kind: "timeout",
      retryable: false,
      fallbackAllowed: true,
      isClientAbort: false,
      permanentQuotaZero: false,
      statusCode: statusCode || 504,
      retryAfterMs: null,
      model,
      rawMessage,
    };
  }

  if (
    errName === "aborterror" ||
    lower.includes("the operation was aborted") ||
    lower.includes("aborted")
  ) {
    return {
      kind: "aborted",
      retryable: false,
      fallbackAllowed: false,
      isClientAbort: true,
      permanentQuotaZero: false,
      statusCode: 499,
      retryAfterMs: null,
      model,
      rawMessage,
    };
  }

  if (
    statusCode === 401 ||
    statusCode === 403 ||
    lower.includes("api_key_invalid") ||
    lower.includes("api key not valid") ||
    lower.includes("permission_denied") ||
    lower.includes("unauthorized")
  ) {
    return {
      kind: "auth",
      retryable: false,
      fallbackAllowed: false,
      isClientAbort: false,
      permanentQuotaZero: false,
      statusCode: statusCode || 401,
      retryAfterMs: null,
      model,
      rawMessage,
    };
  }

  const isZeroQuota =
    (statusCode === 429 || lower.includes("rate limit") || lower.includes("quota")) &&
    (lower.includes("limit: 0") ||
      lower.includes("limit\":0") ||
      lower.includes("free tier") && lower.includes("0 ") ||
      lower.includes("exceeded your current quota") && lower.includes("billing"));

  if (isZeroQuota) {
    return {
      kind: "quota_zero",
      retryable: false,
      fallbackAllowed: true,
      isClientAbort: false,
      permanentQuotaZero: true,
      statusCode: 429,
      retryAfterMs: null,
      model,
      rawMessage,
    };
  }

  if (
    statusCode === 429 ||
    lower.includes("resource_exhausted") ||
    lower.includes("rate limit") ||
    lower.includes("too many requests") ||
    lower.includes("quota")
  ) {
    return {
      kind: "rate_limit",
      retryable: true,
      fallbackAllowed: true,
      isClientAbort: false,
      permanentQuotaZero: false,
      statusCode: 429,
      retryAfterMs,
      model,
      rawMessage,
    };
  }

  if (
    statusCode === 404 ||
    lower.includes("not_found") ||
    lower.includes("model not found") ||
    lower.includes("is not supported")
  ) {
    return {
      kind: "model_not_found",
      retryable: false,
      fallbackAllowed: true,
      isClientAbort: false,
      permanentQuotaZero: false,
      statusCode: 404,
      retryAfterMs: null,
      model,
      rawMessage,
    };
  }

  if (
    statusCode === 503 ||
    statusCode === 502 ||
    statusCode === 500 ||
    lower.includes("unavailable") ||
    lower.includes("overloaded") ||
    lower.includes("high demand") ||
    lower.includes("internal error") ||
    lower.includes("service unavailable")
  ) {
    return {
      kind: "overloaded",
      retryable: true,
      fallbackAllowed: true,
      isClientAbort: false,
      permanentQuotaZero: false,
      statusCode: statusCode || 503,
      retryAfterMs,
      model,
      rawMessage,
    };
  }

  if (
    lower.includes("econnreset") ||
    lower.includes("etimedout") ||
    lower.includes("enotfound") ||
    lower.includes("eai_again") ||
    lower.includes("econnrefused") ||
    lower.includes("socket hang up") ||
    lower.includes("fetch failed") ||
    lower.includes("network error") ||
    lower.includes("connection reset") ||
    lower.includes("premature close")
  ) {
    return {
      kind: "network",
      retryable: true,
      fallbackAllowed: true,
      isClientAbort: false,
      permanentQuotaZero: false,
      statusCode: 502,
      retryAfterMs: null,
      model,
      rawMessage,
    };
  }

  if (lower.includes("empty response")) {
    return {
      kind: "empty_response",
      retryable: true,
      fallbackAllowed: true,
      isClientAbort: false,
      permanentQuotaZero: false,
      statusCode: 502,
      retryAfterMs: null,
      model,
      rawMessage,
    };
  }

  if (
    err instanceof SyntaxError ||
    lower.includes("unexpected token") ||
    lower.includes("unexpected end of json") ||
    lower.includes("bad control character") ||
    lower.includes("unterminated string") ||
    lower.includes("invalid escape") ||
    (lower.includes("json") &&
      (lower.includes("parse") ||
        lower.includes("unterminated") ||
        lower.includes("invalid") ||
        lower.includes("expected") ||
        lower.includes("unexpected") ||
        lower.includes("position") ||
        lower.includes("control character")))
  ) {
    return {
      kind: "invalid_json",
      retryable: true,
      fallbackAllowed: true,
      isClientAbort: false,
      permanentQuotaZero: false,
      statusCode: 502,
      retryAfterMs: null,
      model,
      rawMessage,
    };
  }

  if (statusCode === 400 || lower.includes("invalid_argument") || lower.includes("invalid argument")) {
    return {
      kind: "bad_request",
      retryable: false,
      fallbackAllowed: false,
      isClientAbort: false,
      permanentQuotaZero: false,
      statusCode: 400,
      retryAfterMs: null,
      model,
      rawMessage,
    };
  }

  return {
    kind: "unknown",
    retryable: false,
    fallbackAllowed: true,
    isClientAbort: false,
    permanentQuotaZero: false,
    statusCode,
    retryAfterMs: null,
    model,
    rawMessage,
  };
}

export function httpStatusForOtexErrorKind(kind: OtexAiErrorKind): number {
  switch (kind) {
    case "aborted":
      return 499;
    case "timeout":
    case "stall":
      return 504;
    case "quota_zero":
    case "rate_limit":
      return 429;
    case "overloaded":
      return 503;
    case "network":
    case "empty_response":
    case "invalid_json":
      return 502;
    case "auth":
      return 401;
    case "model_not_found":
      return 404;
    case "bad_request":
      return 400;
    default:
      return 500;
  }
}

export function formatOtexFriendlyError(err: unknown, ctx?: { mode?: string; model?: string }): string {
  const c = classifyOtexAiError(err, { model: ctx?.model });
  const rawModel = c.model || ctx?.model || "";
  const modelLabel = rawModel ? ` (${formatOtenModelName(rawModel)})` : "";
  const modeHint = ctx?.mode && (ctx.mode === "ultra" || ctx.mode === "high")
    ? " Try switching from " + ctx.mode.toUpperCase() + " to Medium or Low mode for a faster response, or click Retry."
    : " Please click Retry or send a shorter prompt.";

  switch (c.kind) {
    case "aborted":
      return "Request was cancelled.";
    case "timeout":
      return `OTEX Code took too long to respond${modelLabel} and the request timed out.${modeHint}`;
    case "stall":
      return `The AI stream stopped responding${modelLabel} and was reset safely.${modeHint}`;
    case "quota_zero":
      return `The requested model${modelLabel} has no available quota on the current API tier. Try Auto or Medium/Low mode to use OTen Fast.`;
    case "rate_limit":
      return `AI rate limit reached (429)${modelLabel}. Wait a few seconds and click Retry.`;
    case "overloaded":
      return `OTen AI is temporarily overloaded (503)${modelLabel}. Please wait a moment and click Retry.`;
    case "network":
      return `Temporary network issue connecting to OTen AI${modelLabel}. Please check your connection and click Retry.`;
    case "auth":
      return "Server AI authentication failed. Please check the server key configuration.";
    case "model_not_found":
      return `The selected AI model${modelLabel} is unavailable on this server. Try switching the model to Auto.`;
    case "bad_request":
      return "The AI request could not be processed (invalid input or prompt too large). Try selecting fewer files and retrying.";
    case "empty_response":
      return `OTEX Code received an empty response${modelLabel}. Please click Retry.`;
    case "invalid_json":
      return `OTEX Code received an incomplete or malformed structured response${modelLabel}.${modeHint}`;
    default:
      return `Unable to complete the OTEX Code request right now${modelLabel}. Please click Retry.`;
  }
}

export function computeRetryBackoffMs(
  retryIndex: number,
  baseMs = 700,
  maxMs = 6000,
  retryAfterMs: number | null = null,
  randomFn: () => number = Math.random
): number {
  if (retryAfterMs !== null && Number.isFinite(retryAfterMs) && retryAfterMs > 0) {
    return Math.min(Math.round(retryAfterMs), maxMs);
  }
  const exp = Math.min(baseMs * Math.pow(2, Math.max(0, retryIndex)), maxMs);
  const jitter = Math.round(exp * 0.25 * randomFn());
  return Math.min(exp + jitter, maxMs);
}

export function lowerThinkingLevel(level: OtexThinkingLevel): OtexThinkingLevel {
  if (level === "high") return "medium";
  if (level === "medium") return "low";
  if (level === "low") return "minimal";
  return "minimal";
}

export function stripMarkdownCodeFence(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1].trim() : trimmed;
}

function escapeRawControlCharsInJsonStrings(input: string): string {
  let out = "";
  let inString = false;
  let escaped = false;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (inString) {
      if (escaped) {
        out += ch;
        escaped = false;
        continue;
      }
      if (ch === "\\") {
        out += ch;
        escaped = true;
        continue;
      }
      if (ch === '"') {
        out += ch;
        inString = false;
        continue;
      }
      if (ch === "\n") {
        out += "\\n";
        continue;
      }
      if (ch === "\r") {
        out += "\\r";
        continue;
      }
      if (ch === "\t") {
        out += "\\t";
        continue;
      }
      const code = ch.charCodeAt(0);
      if (code < 0x20) {
        out += `\\u${code.toString(16).padStart(4, "0")}`;
        continue;
      }
      out += ch;
    } else {
      if (ch === '"') inString = true;
      out += ch;
    }
  }
  return out;
}

export function extractJsonFromText(raw: string): string {
  const stripped = stripMarkdownCodeFence(raw);
  if (!stripped) throw new Error("Empty response from OTEX Code engine.");
  let candidate = stripped;
  if (!candidate.startsWith("{") && !candidate.startsWith("[")) {
    const embeddedFence = candidate.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
    if (embeddedFence?.[1]) {
      candidate = embeddedFence[1].trim();
    }
  }
  if (!candidate.startsWith("{") && !candidate.startsWith("[")) {
    const firstBrace = candidate.indexOf("{");
    const lastBrace = candidate.lastIndexOf("}");
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      candidate = candidate.slice(firstBrace, lastBrace + 1).trim();
    } else {
      const firstBracket = candidate.indexOf("[");
      const lastBracket = candidate.lastIndexOf("]");
      if (firstBracket >= 0 && lastBracket > firstBracket) {
        candidate = candidate.slice(firstBracket, lastBracket + 1).trim();
      }
    }
  }
  // Remove harmless trailing commas before } or ] and escape literal control chars inside JSON string values
  return escapeRawControlCharsInJsonStrings(candidate.replace(/,\s*([}\]])/g, "$1"));
}

export function stripSingleFileCodeFence(raw: string): string {
  const text = String(raw || "").trim();
  if (!text) return "";
  const exactFence = text.match(/^```[a-zA-Z0-9_+-]*[ \t]*\r?\n([\s\S]*?)\r?\n?```$/);
  if (exactFence) return exactFence[1].trim();
  if (text.startsWith("```")) {
    const firstNewline = text.indexOf("\n");
    const withoutStart = firstNewline >= 0 ? text.slice(firstNewline + 1) : text.slice(3);
    const lastFence = withoutStart.lastIndexOf("```");
    if (lastFence >= 0) return withoutStart.slice(0, lastFence).trim();
    return withoutStart.trim();
  }
  return text;
}

// Short-term model cooldown cache so permanent zero-quota models (e.g. Free Tier limit: 0)
// do not waste round-trips on every request in `auto` mode.
const modelCooldownUntil = new Map<string, { until: number; reason: string }>();

export function markModelCooldown(model: string, durationMs: number, reason: string) {
  if (!model || durationMs <= 0) return;
  modelCooldownUntil.set(model, { until: Date.now() + durationMs, reason });
}

export function getModelCooldown(model: string): { until: number; reason: string } | null {
  const keys = Array.from(new Set([model, toPublicOtenModelId(model), resolveUpstreamOtexModel(model)]));
  for (const k of keys) {
    const entry = modelCooldownUntil.get(k);
    if (!entry) continue;
    if (Date.now() >= entry.until) {
      modelCooldownUntil.delete(k);
      continue;
    }
    return entry;
  }
  return null;
}

export function clearModelCooldowns() {
  modelCooldownUntil.clear();
}

export interface DedupeEntry<T> {
  status: "in_flight" | "done";
  createdAt: number;
  response?: T;
}

export class OtexRequestDeduper<T = unknown> {
  private readonly entries = new Map<string, DedupeEntry<T>>();
  private readonly ttlMs: number;
  private readonly maxEntries: number;

  constructor(ttlMs = 5 * 60_000, maxEntries = 500) {
    this.ttlMs = ttlMs;
    this.maxEntries = maxEntries;
  }

  private prune(now = Date.now()) {
    for (const [k, v] of this.entries) {
      if (now - v.createdAt > this.ttlMs) {
        this.entries.delete(k);
      }
    }
    while (this.entries.size > this.maxEntries) {
      const oldest = this.entries.keys().next().value;
      if (oldest === undefined) break;
      this.entries.delete(oldest);
    }
  }

  private makeKey(userId: number, requestId: string): string {
    return `${userId}:${requestId}`;
  }

  begin(userId: number, requestId: string): { state: "proceed" } | { state: "in_flight" } | { state: "cached"; response: T } {
    this.prune();
    const key = this.makeKey(userId, requestId);
    const existing = this.entries.get(key);
    if (existing) {
      if (existing.status === "in_flight") return { state: "in_flight" };
      if (existing.status === "done" && existing.response !== undefined) {
        return { state: "cached", response: existing.response };
      }
    }
    this.entries.set(key, { status: "in_flight", createdAt: Date.now() });
    return { state: "proceed" };
  }

  complete(userId: number, requestId: string, response: T) {
    this.prune();
    this.entries.set(this.makeKey(userId, requestId), {
      status: "done",
      createdAt: Date.now(),
      response,
    });
  }

  release(userId: number, requestId: string) {
    this.entries.delete(this.makeKey(userId, requestId));
  }

  getStats(): { inflight: number; cached: number; total: number } {
    this.prune();
    let inflight = 0;
    let cached = 0;
    for (const v of this.entries.values()) {
      if (v.status === "in_flight") inflight += 1;
      else if (v.status === "done") cached += 1;
    }
    return { inflight, cached, total: this.entries.size };
  }
}

export function sanitizeRequestId(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 80) return null;
  if (!/^[a-zA-Z0-9._:-]+$/.test(trimmed)) return null;
  return trimmed;
}

export function sleepAbortable(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  if (signal?.aborted) {
    return Promise.reject(new Error("CLIENT_ABORTED: Request cancelled by user."));
  }
  return new Promise<void>((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error("CLIENT_ABORTED: Request cancelled by user."));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export interface StreamCollectResult {
  text: string;
  firstEventMs: number | null;
  status: string;
  eventCount: number;
}

export async function consumeInteractionStream(
  stream: AsyncIterable<unknown>,
  opts: {
    attemptStartMs: number;
    firstEventTimeoutMs: number;
    stallTimeoutMs: number;
    attemptAbortController: AbortController;
    callerSignal?: AbortSignal;
    onTimeoutFlag: (flag: "stall" | "deadline") => void;
    onTextDelta?: (delta: string) => void;
  }
): Promise<StreamCollectResult> {
  let text = "";
  let firstEventMs: number | null = null;
  let lastEventStatus = "";
  let eventCount = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const armWatchdog = (ms: number, flag: "stall" | "deadline") => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      opts.onTimeoutFlag(flag);
      opts.attemptAbortController.abort(
        new Error(flag === "stall" ? `STREAM_STALL: No data received for ${ms}ms` : `Timeout after ${ms}ms waiting for stream`)
      );
    }, ms);
  };

  armWatchdog(Math.max(1000, opts.firstEventTimeoutMs), "deadline");

  try {
    for await (const rawEv of stream) {
      if (opts.callerSignal?.aborted) {
        throw new Error("CLIENT_ABORTED: Request cancelled by user.");
      }
      if (firstEventMs === null) {
        firstEventMs = Date.now() - opts.attemptStartMs;
      }
      eventCount += 1;
      const ev = rawEv as {
        event_type?: string;
        delta?: { type?: string; text?: string };
        error?: { message?: string; code?: number | string };
        interaction?: { status?: string; output_text?: string; outputs?: Array<{ text?: string }> };
      };
      const evType = String(ev?.event_type || "");

      if (evType === "error") {
        const msg = ev?.error?.message || "Upstream AI stream returned an error.";
        const err = new Error(msg) as Error & { code?: number | string };
        if (ev?.error?.code !== undefined) err.code = ev.error.code;
        throw err;
      }

      if ((evType === "step.delta" || evType === "content.delta") && ev?.delta?.type === "text" && typeof ev.delta.text === "string") {
        text += ev.delta.text;
        opts.onTextDelta?.(ev.delta.text);
      }

      if (evType === "step.stop" && !text) {
        const stepObj = (rawEv as { step?: { output_text?: string; outputs?: Array<{ text?: string }>; content?: Array<{ text?: string }> } })?.step;
        if (typeof stepObj?.output_text === "string" && stepObj.output_text.trim()) {
          text = stepObj.output_text;
        } else if (Array.isArray(stepObj?.outputs)) {
          text = stepObj.outputs.map((p) => (typeof p?.text === "string" ? p.text : "")).join("");
        } else if (Array.isArray(stepObj?.content)) {
          text = stepObj.content.map((p) => (typeof p?.text === "string" ? p.text : "")).join("");
        }
      }

      if (evType === "interaction.completed" && ev?.interaction) {
        lastEventStatus = String(ev.interaction.status || "completed");
        if (!text && typeof ev.interaction.output_text === "string" && ev.interaction.output_text.trim()) {
          text = ev.interaction.output_text;
        } else if (!text && Array.isArray(ev.interaction.outputs)) {
          text = ev.interaction.outputs
            .map((p) => (typeof p?.text === "string" ? p.text : ""))
            .join("");
        }
        if (lastEventStatus === "failed") {
          throw new Error("Upstream AI interaction failed before completing.");
        }
        if (lastEventStatus === "cancelled") {
          throw new Error("CLIENT_ABORTED: Upstream AI interaction was cancelled.");
        }
      }

      // Reset idle watchdog on active streaming events
      armWatchdog(Math.max(1000, opts.stallTimeoutMs), "stall");
    }
  } finally {
    if (timer) clearTimeout(timer);
  }

  return {
    text: text.trim(),
    firstEventMs,
    status: lastEventStatus || "completed",
    eventCount,
  };
}

export interface RunOtexPlanCandidate {
  model: string;
  thinkingLevel: OtexThinkingLevel;
  firstEventTimeoutMs: number;
  stallTimeoutMs: number;
  isFallback: boolean;
}

export interface InvokeOtexOptions<T> {
  ai?: GoogleGenAI;
  modelCandidates: string[];
  explicitModel: boolean;
  systemInstruction: string;
  userPrompt: string;
  thinkingLevel: OtexThinkingLevel;
  schema?: Record<string, unknown>;
  mode: string;
  totalBudgetMs: number;
  firstEventTimeoutMs: number;
  stallTimeoutMs: number;
  maxRetriesPerModel?: number;
  maxOutputTokens?: number;
  callerSignal?: AbortSignal;
  quotaCooldownMs?: number;
  log?: (entry: Record<string, unknown>) => void;
  parseResult?: (rawText: string) => T;
  onTextDelta?: (delta: string) => void;
  preferGenerateContent?: boolean;
  // Injectable seam for deterministic unit testing
  createStream?: (
    body: Record<string, unknown>,
    requestOptions: { signal: AbortSignal; retries: { strategy: "none" } }
  ) => Promise<AsyncIterable<unknown>>;
  sleepFn?: (ms: number, signal?: AbortSignal) => Promise<void>;
  randomFn?: () => number;
}

export interface InvokeOtexSuccess<T> {
  data: T;
  rawText: string;
  modelUsed: string;
  thinkingUsed: OtexThinkingLevel;
  fallbackFrom: string | null;
  attempts: OtexAttemptRecord[];
  totalDurationMs: number;
  tokenUsage?: OtexTokenUsage;
}

export function buildOtexCandidateList(params: {
  requestedModel: string;
  preferredModel: string;
  fallbackModel?: string;
}): { candidates: string[]; explicitModel: boolean } {
  const reqModel = String(params.requestedModel || "auto").trim();
  const defaultFallback = params.preferredModel.startsWith("oten-") ? "oten-fast" : "gemini-helium";
  const fallback = params.fallbackModel || defaultFallback;
  const explicitModel = Boolean(reqModel && reqModel !== "auto");
  const candidates: string[] = [explicitModel ? reqModel : params.preferredModel];
  if (!candidates.includes(fallback)) {
    candidates.push(fallback);
  }
  return { candidates, explicitModel };
}

export async function invokeOtexInteractionWithResilience<T>(
  opts: InvokeOtexOptions<T>
): Promise<InvokeOtexSuccess<T>> {
  const startedAt = Date.now();
  const deadlineAt = startedAt + Math.max(5_000, opts.totalBudgetMs);
  const maxRetries = opts.maxRetriesPerModel ?? 2;
  const quotaCooldownMs = opts.quotaCooldownMs ?? 15 * 60_000;
  const sleep = opts.sleepFn ?? sleepAbortable;
  const log = opts.log ?? ((entry) => {
    if (entry.event === "otex_attempt_failed") {
      // Handled internally via retry/fallback; real unrecoverable failures throw OtexAiError and are logged by the route handler.
      return;
    }
    console.info("[otex-ai]", JSON.stringify(entry));
  });
  const attempts: OtexAttemptRecord[] = [];
  const primaryModel = opts.modelCandidates[0] || "oten-fast";
  let lastError: ClassifiedOtexError | null = null;
  let skippedPrimaryCooldown = false;

  const createStreamFn =
    opts.createStream ??
    (async (body: Record<string, unknown>, requestOptions: { signal: AbortSignal; retries: { strategy: "none" } }) => {
      if (!opts.ai) throw new Error("AI client not initialized.");
      const interactionsApi = opts.ai.interactions as unknown as {
        create: (
          req: Record<string, unknown>,
          reqOpts: { signal: AbortSignal; retries: { strategy: "none" } }
        ) => Promise<AsyncIterable<unknown>>;
      };
      return interactionsApi.create(body, requestOptions);
    });

  // Order candidates, skipping models on active zero-quota cooldown when another path is available
  const hasGenerateFallback = Boolean(
    opts.ai && typeof (opts.ai as { models?: { generateContentStream?: unknown } }).models?.generateContentStream === "function"
  );
  const activeModels: string[] = [];
  if (!opts.preferGenerateContent || !hasGenerateFallback) {
    for (let i = 0; i < opts.modelCandidates.length; i++) {
      const model = opts.modelCandidates[i];
      const cooldown = getModelCooldown(model);
      if (cooldown && (!opts.explicitModel || hasGenerateFallback) && (i < opts.modelCandidates.length - 1 || hasGenerateFallback)) {
        skippedPrimaryCooldown = true;
        log({
          event: "model_skipped_cooldown",
          model,
          mode: opts.mode,
          reason: cooldown.reason,
        });
        continue;
      }
      activeModels.push(model);
    }
    if (activeModels.length === 0 && !hasGenerateFallback) {
      activeModels.push(opts.modelCandidates[opts.modelCandidates.length - 1] || "oten-fast");
    }
  }

  for (let mIdx = 0; mIdx < activeModels.length; mIdx++) {
    const model = activeModels[mIdx];
    const isFallbackModel = mIdx > 0 || (skippedPrimaryCooldown && model !== primaryModel);
    // When falling back after a primary model failure (e.g. quota_zero on deep/reasoning tiers or timeout),
    // step down `high` -> `medium` so fallback completes reliably instead of timing out at 140s.
    let currentThinking: OtexThinkingLevel =
      isFallbackModel && opts.thinkingLevel === "high" ? lowerThinkingLevel(opts.thinkingLevel) : opts.thinkingLevel;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      if (opts.callerSignal?.aborted) {
        const aborted = classifyOtexAiError(new Error("CLIENT_ABORTED: Request cancelled by user."), {
          model,
          clientAborted: true,
        });
        throw new OtexAiError(formatOtexFriendlyError(aborted, { mode: opts.mode, model }), aborted, attempts);
      }

      const remainingMs = deadlineAt - Date.now();
      if (remainingMs < 4_000) {
        const timeoutErr = classifyOtexAiError(
          new Error(`Timeout after ${Date.now() - startedAt}ms waiting for OTEX Code (${formatOtenModelName(model)})`),
          { model, deadlineExceeded: true }
        );
        lastError = timeoutErr;
        break;
      }

      const attemptStart = Date.now();
      const attemptAbort = new AbortController();
      let timeoutFlag: "stall" | "deadline" | null = null;
      let callerAborted = false;

      const onCallerAbort = () => {
        callerAborted = true;
        attemptAbort.abort(new Error("CLIENT_ABORTED: Request cancelled by user."));
      };
      opts.callerSignal?.addEventListener("abort", onCallerAbort, { once: true });

      const effectiveFirstEventMs = Math.min(opts.firstEventTimeoutMs, Math.max(4_000, remainingMs - 1_000));
      const effectiveStallMs = Math.min(opts.stallTimeoutMs, Math.max(4_000, remainingMs - 1_000));
      const hardTimer = setTimeout(() => {
        if (!timeoutFlag) timeoutFlag = "deadline";
        attemptAbort.abort(new Error(`Timeout after ${remainingMs}ms waiting for OTEX Code (${formatOtenModelName(model)})`));
      }, remainingMs);

      let firstEventMs: number | null = null;

      try {
        const body: Record<string, unknown> = {
          model: resolveUpstreamOtexModel(model),
          store: false,
          stream: true,
          system_instruction: opts.systemInstruction,
          input: opts.userPrompt,
          generation_config: {
            thinking_level: currentThinking,
          },
        };
        if (opts.schema) {
          body.response_format = {
            type: "text",
            mime_type: "application/json",
            schema: opts.schema,
          };
        }

        const createTimer = setTimeout(() => {
          if (!timeoutFlag) timeoutFlag = "deadline";
          attemptAbort.abort(new Error(`Timeout after ${effectiveFirstEventMs}ms waiting to open stream`));
        }, effectiveFirstEventMs);
        let stream: AsyncIterable<unknown>;
        try {
          stream = await createStreamFn(body, {
            signal: attemptAbort.signal,
            // Disable SDK internal retries so we control backoff, cooldowns, and total deadline
            retries: { strategy: "none" },
          });
        } finally {
          clearTimeout(createTimer);
        }

        const collected = await consumeInteractionStream(stream, {
          attemptStartMs: attemptStart,
          firstEventTimeoutMs: effectiveFirstEventMs,
          stallTimeoutMs: effectiveStallMs,
          attemptAbortController: attemptAbort,
          callerSignal: opts.callerSignal,
          onTimeoutFlag: (flag) => {
            timeoutFlag = flag;
          },
          onTextDelta: opts.onTextDelta,
        });
        firstEventMs = collected.firstEventMs;

        if (!collected.text) {
          throw new Error("Empty response from OTEX Code engine.");
        }

        const parsed = opts.parseResult ? opts.parseResult(collected.text) : (collected.text as unknown as T);
        const durationMs = Date.now() - attemptStart;
        attempts.push({
          model,
          thinkingLevel: currentThinking,
          attempt: attempt + 1,
          durationMs,
          firstEventMs,
          ok: true,
        });

        if (isFallbackModel || attempt > 0) {
          log({
            event: "otex_recovered",
            model,
            thinkingLevel: currentThinking,
            attempt: attempt + 1,
            durationMs,
            firstEventMs,
            fallbackFrom: isFallbackModel ? primaryModel : null,
            mode: opts.mode,
          });
        }

        return {
          data: parsed,
          rawText: collected.text,
          modelUsed: model,
          thinkingUsed: currentThinking,
          fallbackFrom: isFallbackModel ? primaryModel : null,
          attempts,
          totalDurationMs: Date.now() - startedAt,
        };
      } catch (err) {
        const durationMs = Date.now() - attemptStart;
        const classified = classifyOtexAiError(err, {
          model,
          clientAborted: callerAborted || Boolean(opts.callerSignal?.aborted),
          stallDetected: timeoutFlag === "stall",
          deadlineExceeded: timeoutFlag === "deadline",
        });
        lastError = classified;
        attempts.push({
          model,
          thinkingLevel: currentThinking,
          attempt: attempt + 1,
          durationMs,
          firstEventMs,
          ok: false,
          errorKind: classified.kind,
          statusCode: classified.statusCode,
          message: classified.rawMessage.slice(0, 180),
        });

        log({
          event: "otex_attempt_failed",
          model,
          thinkingLevel: currentThinking,
          attempt: attempt + 1,
          durationMs,
          firstEventMs,
          errorKind: classified.kind,
          statusCode: classified.statusCode,
          mode: opts.mode,
        });

        if (classified.isClientAbort) {
          throw new OtexAiError(formatOtexFriendlyError(classified, { mode: opts.mode, model }), classified, attempts);
        }

        if (classified.permanentQuotaZero) {
          markModelCooldown(model, quotaCooldownMs, "quota_zero_free_tier");
          break; // Do NOT retry a zero-quota model; fall back immediately if possible
        }

        if (!classified.fallbackAllowed) {
          // Non-recoverable errors like 401/403/400 — stop immediately
          throw new OtexAiError(formatOtexFriendlyError(classified, { mode: opts.mode, model }), classified, attempts);
        }

        // Targeted same-model timeout/stall step-down retry if on `high` or `medium` and enough budget remains
        const remainingAfter = deadlineAt - Date.now();
        if (
          (classified.kind === "timeout" || classified.kind === "stall") &&
          mIdx === activeModels.length - 1 &&
          currentThinking !== "minimal" &&
          currentThinking !== "low" &&
          remainingAfter >= 15_000 &&
          attempt < maxRetries
        ) {
          currentThinking = lowerThinkingLevel(currentThinking);
          continue;
        }

        // Controlled retry with exponential backoff for transient errors only
        const canRetrySameModel =
          classified.retryable &&
          attempt < maxRetries &&
          remainingAfter >= 6_000 &&
          // Only allow 1 retry on invalid_json / empty_response
          ((classified.kind !== "invalid_json" && classified.kind !== "empty_response") || attempt === 0);

        if (canRetrySameModel) {
          const delayMs = computeRetryBackoffMs(attempt, 700, 5_000, classified.retryAfterMs, opts.randomFn);
          if (delayMs + 4_000 < remainingAfter) {
            await sleep(delayMs, opts.callerSignal);
            continue;
          }
        }

        // Move to fallback candidate model
        break;
      } finally {
        clearTimeout(hardTimer);
        opts.callerSignal?.removeEventListener("abort", onCallerAbort);
      }
    }
  }

  // Seamless fallback to the fast Chat streaming endpoint (`models.generateContentStream`)
  // when `interactions.create` hits quota_zero / rate_limit / unavailable or is skipped due to cooldown.
  const canTryGenerateContent =
    hasGenerateFallback &&
    !opts.callerSignal?.aborted &&
    (Boolean(opts.preferGenerateContent) ||
      activeModels.length === 0 ||
      !lastError ||
      lastError.fallbackAllowed);

  if (canTryGenerateContent && opts.ai) {
    // Prefer gemini-3.5-flash-lite first: it responds in <1s and reliably streams structured JSON.
    // Fall back through gemini-helium and gemini-4-hydrogen if a provider tier is overloaded or times out.
    const genModels = ["gemini-3.5-flash-lite", "gemini-helium", "gemini-4-hydrogen"];
    const genRetriesUsed = new Map<string, number>();

    for (let gIdx = 0; gIdx < genModels.length; gIdx++) {
      const genModel = genModels[gIdx];
      const hasMoreGenFallbacks = gIdx < genModels.length - 1;
      if (opts.callerSignal?.aborted) {
        const aborted = classifyOtexAiError(new Error("CLIENT_ABORTED: Request cancelled by user."), {
          model: genModel,
          clientAborted: true,
        });
        throw new OtexAiError(formatOtexFriendlyError(aborted, { mode: opts.mode, model: genModel }), aborted, attempts);
      }

      const genCooldownKey = `gen:${genModel}`;
      const existingGenCd = modelCooldownUntil.get(genCooldownKey);
      if (existingGenCd && Date.now() < existingGenCd.until && hasMoreGenFallbacks) {
        continue;
      }

      const remainingMs = deadlineAt - Date.now();
      if (remainingMs < 3_000) break;

      const attemptStart = Date.now();
      const attemptAbort = new AbortController();
      let timeoutFlag: "stall" | "deadline" | null = null;
      let callerAborted = false;
      const onCallerAbort = () => {
        callerAborted = true;
        attemptAbort.abort(new Error("CLIENT_ABORTED: Request cancelled by user."));
      };
      opts.callerSignal?.addEventListener("abort", onCallerAbort, { once: true });

      const isDeepMode = opts.mode === "high" || opts.mode === "ultra";
      const isFastLowMode = opts.mode === "low";
      const firstCapMs =
        genModel === "gemini-3.5-flash-lite"
          ? Math.min(isFastLowMode ? 8_000 : 20_000, opts.firstEventTimeoutMs)
          : Math.min(isDeepMode ? 40_000 : isFastLowMode ? 12_000 : 32_000, opts.firstEventTimeoutMs);
      const effectiveFirstMs = Math.min(firstCapMs, Math.max(2_500, remainingMs - 1_000));
      const effectiveStallMs = Math.min(opts.stallTimeoutMs, Math.max(2_500, remainingMs - 1_000));
      let watchdog: ReturnType<typeof setTimeout> | null = setTimeout(() => {
        timeoutFlag = "deadline";
        attemptAbort.abort(new Error(`Timeout after ${effectiveFirstMs}ms waiting for stream`));
      }, effectiveFirstMs);

      let firstEventMs: number | null = null;
      let streamedText = "";
      const mappedThinking =
        opts.thinkingLevel === "minimal" ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW;
      const systemInstructionWithSchema = opts.schema
        ? `${opts.systemInstruction}\n\nIMPORTANT: Return ONLY valid JSON matching this JSON schema (no markdown fences, no commentary outside JSON):\n${JSON.stringify(opts.schema)}`
        : opts.systemInstruction;
      const effectiveMaxOutputTokens =
        typeof opts.maxOutputTokens === "number" && Number.isFinite(opts.maxOutputTokens) && opts.maxOutputTokens > 0
          ? Math.min(32768, Math.max(32, Math.floor(opts.maxOutputTokens)))
          : 32768;

      try {
        const stream = await opts.ai.models.generateContentStream({
          model: genModel,
          contents: [{ role: "user", parts: [{ text: opts.userPrompt }] }],
          config: {
            systemInstruction: systemInstructionWithSchema,
            thinkingConfig: { thinkingLevel: mappedThinking },
            abortSignal: attemptAbort.signal,
            maxOutputTokens: effectiveMaxOutputTokens,
            ...(opts.schema
              ? { responseMimeType: "application/json" }
              : {}),
          },
        });

        let capturedUsage: OtexTokenUsage | undefined;
        for await (const chunk of stream) {
          if (opts.callerSignal?.aborted) {
            throw new Error("CLIENT_ABORTED: Request cancelled by user.");
          }
          if (firstEventMs === null) {
            firstEventMs = Date.now() - attemptStart;
          }
          const usageMeta = (chunk as { usageMetadata?: Record<string, unknown> })?.usageMetadata;
          if (usageMeta && typeof usageMeta === "object") {
            const pTok = Number(usageMeta.promptTokenCount ?? 0);
            const cTok = Number(usageMeta.candidatesTokenCount ?? 0);
            const tTok = Number(usageMeta.totalTokenCount ?? pTok + cTok);
            const thTok = Number(usageMeta.thoughtsTokenCount ?? 0);
            if (Number.isFinite(tTok) && tTok > 0) {
              capturedUsage = {
                promptTokens: Number.isFinite(pTok) ? pTok : 0,
                candidatesTokens: Number.isFinite(cTok) ? cTok : 0,
                totalTokens: tTok,
                ...(Number.isFinite(thTok) && thTok > 0 ? { thoughtsTokens: thTok } : {}),
              };
            }
          }
          const piece = typeof (chunk as { text?: unknown })?.text === "string" ? (chunk as { text: string }).text : "";
          if (piece) {
            streamedText += piece;
            opts.onTextDelta?.(piece);
          }
          if (watchdog) clearTimeout(watchdog);
          watchdog = setTimeout(() => {
            timeoutFlag = "stall";
            attemptAbort.abort(new Error(`STREAM_STALL: No data received for ${effectiveStallMs}ms`));
          }, effectiveStallMs);
        }

        const cleanText = streamedText.trim();
        if (!cleanText) {
          throw new Error("Empty response from OTEX Code engine.");
        }

        const parsed = opts.parseResult ? opts.parseResult(cleanText) : (cleanText as unknown as T);
        const durationMs = Date.now() - attemptStart;
        const publicModel = toPublicOtenModelId(genModel);
        attempts.push({
          model: publicModel,
          thinkingLevel: mappedThinking === ThinkingLevel.MINIMAL ? "minimal" : "low",
          attempt: attempts.length + 1,
          durationMs,
          firstEventMs,
          ok: true,
        });

        const fallbackFromVal =
          !opts.preferGenerateContent && publicModel !== toPublicOtenModelId(primaryModel)
            ? toPublicOtenModelId(primaryModel)
            : null;
        if (fallbackFromVal || attempts.length > 1) {
          log({
            event: "otex_recovered",
            model: publicModel,
            via: "generateContentStream",
            thinkingLevel: mappedThinking === ThinkingLevel.MINIMAL ? "minimal" : "low",
            durationMs,
            firstEventMs,
            fallbackFrom: fallbackFromVal,
            mode: opts.mode,
            ...(capturedUsage ? { totalTokens: capturedUsage.totalTokens } : {}),
          });
        }

        return {
          data: parsed,
          rawText: cleanText,
          modelUsed: publicModel,
          thinkingUsed: mappedThinking === ThinkingLevel.MINIMAL ? "minimal" : "low",
          fallbackFrom: fallbackFromVal,
          attempts,
          totalDurationMs: Date.now() - startedAt,
          ...(capturedUsage ? { tokenUsage: capturedUsage } : {}),
        };
      } catch (err) {
        const durationMs = Date.now() - attemptStart;
        const publicModel = toPublicOtenModelId(genModel);
        const classified = classifyOtexAiError(err, {
          model: publicModel,
          clientAborted: callerAborted || Boolean(opts.callerSignal?.aborted),
          stallDetected: timeoutFlag === "stall",
          deadlineExceeded: timeoutFlag === "deadline",
        });
        lastError = classified;
        attempts.push({
          model: publicModel,
          thinkingLevel: mappedThinking === ThinkingLevel.MINIMAL ? "minimal" : "low",
          attempt: attempts.length + 1,
          durationMs,
          firstEventMs,
          ok: false,
          errorKind: classified.kind,
          statusCode: classified.statusCode,
          message: classified.rawMessage.slice(0, 180),
        });
        const safeReason =
          classified.kind === "unknown" || classified.kind === "invalid_json"
            ? classified.rawMessage.replace(/(api[_-]?key|token|secret)=[^\s&]+/gi, "$1=[REDACTED]").slice(0, 140)
            : undefined;
        log({
          event: "otex_attempt_failed",
          model: publicModel,
          via: "generateContentStream",
          thinkingLevel: mappedThinking === ThinkingLevel.MINIMAL ? "minimal" : "low",
          attempt: attempts.length,
          durationMs,
          firstEventMs,
          errorKind: classified.kind,
          statusCode: classified.statusCode,
          mode: opts.mode,
          ...(safeReason ? { reason: safeReason } : {}),
        });
        if (classified.isClientAbort) {
          throw new OtexAiError(formatOtexFriendlyError(classified, { mode: opts.mode, model: publicModel }), classified, attempts);
        }
        if (classified.permanentQuotaZero) {
          modelCooldownUntil.set(genCooldownKey, { until: Date.now() + quotaCooldownMs, reason: "quota_zero_free_tier" });
          continue;
        }
        if (classified.kind === "model_not_found") {
          modelCooldownUntil.set(genCooldownKey, { until: Date.now() + quotaCooldownMs, reason: "model_not_found" });
          continue;
        }

        const remainingAfter = deadlineAt - Date.now();
        const retriesSoFar = genRetriesUsed.get(genModel) || 0;
        const isFastPrimary = genModel === "gemini-3.5-flash-lite";
        const skipSlowRetryOnFastFallback =
          opts.maxRetriesPerModel === 0 && hasMoreGenFallbacks && classified.kind !== "invalid_json";
        const canRetryGen =
          !skipSlowRetryOnFastFallback &&
          retriesSoFar < 1 &&
          remainingAfter >= 6_000 &&
          (classified.kind === "invalid_json" ||
            classified.kind === "empty_response" ||
            (isFastPrimary &&
              opts.mode !== "low" &&
              (classified.kind === "overloaded" ||
                classified.kind === "rate_limit" ||
                classified.kind === "network")));

        if (canRetryGen) {
          genRetriesUsed.set(genModel, retriesSoFar + 1);
          const delayMs = computeRetryBackoffMs(0, 450, 1_800, classified.retryAfterMs, opts.randomFn);
          if (delayMs + 3_000 < remainingAfter) {
            await sleep(delayMs, opts.callerSignal);
            genModels.splice(gIdx + 1, 0, genModel);
            continue;
          }
        }

        if (
          classified.kind === "overloaded" ||
          classified.kind === "rate_limit" ||
          classified.kind === "timeout" ||
          classified.kind === "stall"
        ) {
          // Back off briefly from an overloaded tier (30s on 503/429) so subsequent batches go straight to a healthy model.
          const isOverloadSpike = classified.kind === "overloaded" || classified.kind === "rate_limit";
          const transientCdMs = isOverloadSpike
            ? 30_000
            : genModel === "gemini-3.5-flash-lite"
              ? 10_000
              : 20_000;
          modelCooldownUntil.set(genCooldownKey, { until: Date.now() + transientCdMs, reason: classified.kind });
        }
      } finally {
        if (watchdog) clearTimeout(watchdog);
        opts.callerSignal?.removeEventListener("abort", onCallerAbort);
      }
    }
  }

  const finalError =
    lastError ||
    classifyOtexAiError(new Error("OTEX Code engine failed."), {
      model: activeModels[activeModels.length - 1] || primaryModel,
    });
  throw new OtexAiError(
    formatOtexFriendlyError(finalError, { mode: opts.mode, model: finalError.model }),
    finalError,
    attempts
  );
}
