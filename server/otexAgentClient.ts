import type { GoogleGenAI } from "@google/genai";

export type OtexThinkingLevel = "minimal" | "low" | "medium" | "high";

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
    lower.includes("unexpected token") ||
    lower.includes("json") && (lower.includes("parse") || lower.includes("unterminated") || lower.includes("invalid json"))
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
  const modelLabel = c.model ? ` (${c.model})` : ctx?.model ? ` (${ctx.model})` : "";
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
      return `The requested model${modelLabel} has no available quota on the current API tier. Try Auto or Medium/Low mode to use Gemini Helium.`;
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

export function extractJsonFromText(raw: string): string {
  const stripped = stripMarkdownCodeFence(raw);
  if (!stripped) throw new Error("Empty response from OTEX Code engine.");
  if (stripped.startsWith("{") || stripped.startsWith("[")) return stripped;
  const firstBrace = stripped.indexOf("{");
  const lastBrace = stripped.lastIndexOf("}");
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return stripped.slice(firstBrace, lastBrace + 1).trim();
  }
  return stripped;
}

// Short-term model cooldown cache so permanent zero-quota models (e.g. Free Tier limit: 0)
// do not waste round-trips on every request in `auto` mode.
const modelCooldownUntil = new Map<string, { until: number; reason: string }>();

export function markModelCooldown(model: string, durationMs: number, reason: string) {
  if (!model || durationMs <= 0) return;
  modelCooldownUntil.set(model, { until: Date.now() + durationMs, reason });
}

export function getModelCooldown(model: string): { until: number; reason: string } | null {
  const entry = modelCooldownUntil.get(model);
  if (!entry) return null;
  if (Date.now() >= entry.until) {
    modelCooldownUntil.delete(model);
    return null;
  }
  return entry;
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
  callerSignal?: AbortSignal;
  quotaCooldownMs?: number;
  log?: (entry: Record<string, unknown>) => void;
  parseResult?: (rawText: string) => T;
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
}

export function buildOtexCandidateList(params: {
  requestedModel: string;
  preferredModel: string;
  fallbackModel?: string;
}): { candidates: string[]; explicitModel: boolean } {
  const reqModel = String(params.requestedModel || "auto").trim();
  const fallback = params.fallbackModel || "gemini-helium";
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
  const log = opts.log ?? ((entry) => console.warn("[otex-ai]", JSON.stringify(entry)));
  const attempts: OtexAttemptRecord[] = [];
  const primaryModel = opts.modelCandidates[0] || "gemini-helium";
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

  // Order candidates, skipping models on active zero-quota cooldown when in auto mode
  const activeModels: string[] = [];
  for (let i = 0; i < opts.modelCandidates.length; i++) {
    const model = opts.modelCandidates[i];
    const cooldown = getModelCooldown(model);
    if (cooldown && !opts.explicitModel && i < opts.modelCandidates.length - 1) {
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
  if (activeModels.length === 0) {
    activeModels.push(opts.modelCandidates[opts.modelCandidates.length - 1] || "gemini-helium");
  }

  for (let mIdx = 0; mIdx < activeModels.length; mIdx++) {
    const model = activeModels[mIdx];
    const isFallbackModel = mIdx > 0 || (skippedPrimaryCooldown && model !== primaryModel);
    // When falling back after a primary model failure (e.g. quota_zero on carbon/neon or timeout),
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
          new Error(`Timeout after ${Date.now() - startedAt}ms waiting for OTEX Code (${model})`),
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
        attemptAbort.abort(new Error(`Timeout after ${remainingMs}ms waiting for OTEX Code (${model})`));
      }, remainingMs);

      let firstEventMs: number | null = null;

      try {
        const body: Record<string, unknown> = {
          model,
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

        const stream = await createStreamFn(body, {
          signal: attemptAbort.signal,
          // Disable SDK internal retries so we control backoff, cooldowns, and total deadline
          retries: { strategy: "none" },
        });

        const collected = await consumeInteractionStream(stream, {
          attemptStartMs: attemptStart,
          firstEventTimeoutMs: effectiveFirstEventMs,
          stallTimeoutMs: effectiveStallMs,
          attemptAbortController: attemptAbort,
          callerSignal: opts.callerSignal,
          onTimeoutFlag: (flag) => {
            timeoutFlag = flag;
          },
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
