import test from "node:test";
import assert from "node:assert/strict";
import {
  OtexAiError,
  OtexRequestDeduper,
  buildOtexCandidateList,
  classifyOtexAiError,
  clearModelCooldowns,
  computeRetryBackoffMs,
  consumeInteractionStream,
  extractJsonFromText,
  formatOtexFriendlyError,
  getModelCooldown,
  invokeOtexInteractionWithResilience,
  markModelCooldown,
} from "../server/otexAgentClient.ts";

test("classifyOtexAiError distinguishes rate limits, zero quota, timeouts, stalls, and aborts", () => {
  const rateLimit = classifyOtexAiError(Object.assign(new Error("Too many requests"), { status: 429 }), {
    model: "gemini-helium",
  });
  assert.equal(rateLimit.kind, "rate_limit");
  assert.equal(rateLimit.retryable, true);
  assert.equal(rateLimit.fallbackAllowed, true);

  const zeroQuota = classifyOtexAiError(
    Object.assign(new Error("Quota exceeded on free tier limit: 0"), { status: 429 }),
    { model: "gemini-4-carbon" }
  );
  assert.equal(zeroQuota.kind, "quota_zero");
  assert.equal(zeroQuota.permanentQuotaZero, true);
  assert.equal(zeroQuota.retryable, false);

  const stall = classifyOtexAiError(new Error("STREAM_STALL: no events"), {
    model: "gemini-helium",
    stallDetected: true,
  });
  assert.equal(stall.kind, "stall");
  assert.equal(stall.statusCode, 504);

  const aborted = classifyOtexAiError(new Error("CLIENT_ABORTED: cancelled"), {
    model: "gemini-helium",
    clientAborted: true,
  });
  assert.equal(aborted.kind, "aborted");
  assert.equal(aborted.isClientAbort, true);
  assert.equal(aborted.fallbackAllowed, false);
});

test("computeRetryBackoffMs respects Retry-After and caps at maxMs", () => {
  assert.equal(computeRetryBackoffMs(0, 700, 6000, 3200, () => 0.5), 3200);
  assert.equal(computeRetryBackoffMs(2, 700, 6000, 12000, () => 0.5), 6000);
  const exp = computeRetryBackoffMs(1, 700, 6000, null, () => 0);
  assert.equal(exp, 1400);
});

test("extractJsonFromText unwraps markdown fences and surrounding prose", () => {
  const fromFence = extractJsonFromText("```json\n{\"ok\":true,\"count\":2}\n```");
  assert.deepEqual(JSON.parse(fromFence), { ok: true, count: 2 });

  const fromProse = extractJsonFromText("Here is the plan:\n{\"reply\":\"hi\",\"action_type\":\"chat\"}\nDone!");
  assert.deepEqual(JSON.parse(fromProse), { reply: "hi", action_type: "chat" });
});

test("OtexRequestDeduper tracks inflight, cached completions, and getStats", () => {
  const deduper = new OtexRequestDeduper<{ ok: boolean }>(60_000, 50);
  assert.equal(deduper.begin(1, "req-1").state, "proceed");
  assert.equal(deduper.begin(1, "req-1").state, "in_flight");
  assert.deepEqual(deduper.getStats(), { inflight: 1, cached: 0, total: 1 });

  deduper.complete(1, "req-1", { ok: true });
  const hit = deduper.begin(1, "req-1");
  assert.equal(hit.state, "cached");
  if (hit.state === "cached") {
    assert.deepEqual(hit.response, { ok: true });
  }
  assert.deepEqual(deduper.getStats(), { inflight: 0, cached: 1, total: 1 });

  deduper.release(1, "req-1");
  assert.deepEqual(deduper.getStats(), { inflight: 0, cached: 0, total: 0 });
});

test("consumeInteractionStream collects delta events cleanly", async () => {
  async function* fakeStream() {
    yield { event_type: "step.delta", delta: { type: "text", text: "{\"hello\":" } };
    yield { event_type: "content.delta", delta: { type: "text", text: "\"world\"}" } };
    yield { event_type: "interaction.completed", interaction: { status: "completed" } };
  }

  const ctrl = new AbortController();
  const res = await consumeInteractionStream(fakeStream(), {
    attemptStartMs: Date.now(),
    firstEventTimeoutMs: 5000,
    stallTimeoutMs: 5000,
    attemptAbortController: ctrl,
    onTimeoutFlag: () => {},
  });
  assert.equal(res.text, "{\"hello\":\"world\"}");
  assert.equal(res.eventCount, 3);
  assert.equal(res.status, "completed");
});

test("invokeOtexInteractionWithResilience retries 503 network glitch and falls back on quota_zero", async () => {
  clearModelCooldowns();
  let calls = 0;

  const result = await invokeOtexInteractionWithResilience<{ reply: string }>({
    modelCandidates: ["gemini-4-carbon", "gemini-helium"],
    explicitModel: false,
    systemInstruction: "sys",
    userPrompt: "usr",
    thinkingLevel: "high",
    mode: "ultra",
    totalBudgetMs: 25_000,
    firstEventTimeoutMs: 5_000,
    stallTimeoutMs: 5_000,
    maxRetriesPerModel: 1,
    sleepFn: async () => {},
    log: () => {},
    parseResult: (txt) => JSON.parse(extractJsonFromText(txt)) as { reply: string },
    createStream: async (body) => {
      calls += 1;
      if (body.model === "gemini-4-carbon") {
        throw Object.assign(new Error("Exceeded quota free tier limit: 0"), { status: 429 });
      }
      if (calls === 2) {
        throw Object.assign(new Error("503 Service Unavailable"), { status: 503 });
      }
      async function* okStream() {
        yield { event_type: "content.delta", delta: { type: "text", text: "{\"reply\":\"recovered\"}" } };
        yield { event_type: "interaction.completed", interaction: { status: "completed" } };
      }
      return okStream();
    },
  });

  assert.equal(result.modelUsed, "gemini-helium");
  assert.equal(result.fallbackFrom, "gemini-4-carbon");
  assert.equal(result.data.reply, "recovered");
  assert.ok(getModelCooldown("gemini-4-carbon") !== null);
  clearModelCooldowns();
});

test("buildOtexCandidateList preserves requested explicit model and adds fallback", () => {
  const autoCfg = buildOtexCandidateList({ requestedModel: "auto", preferredModel: "gemini-4-carbon" });
  assert.equal(autoCfg.explicitModel, false);
  assert.deepEqual(autoCfg.candidates, ["gemini-4-carbon", "gemini-helium"]);

  const friend = formatOtexFriendlyError(
    new OtexAiError("raw", {
      kind: "timeout",
      retryable: true,
      fallbackAllowed: true,
      isClientAbort: false,
      permanentQuotaZero: false,
      statusCode: 504,
      retryAfterMs: null,
      model: "gemini-helium",
      rawMessage: "Timeout",
    }),
    { mode: "ultra", model: "gemini-helium" }
  );
  assert.match(friend, /timed out/i);
  assert.match(friend, /ULTRA/);
});

test("invokeOtexInteractionWithResilience falls back to generateContentStream when interactions.create hits quota_zero", async () => {
  clearModelCooldowns();
  const deltas: string[] = [];
  let genCalled = 0;

  const fakeAi = {
    interactions: {
      create: async () => {
        throw Object.assign(new Error("Exceeded quota free tier limit: 0"), { status: 429 });
      },
    },
    models: {
      generateContentStream: async () => {
        genCalled += 1;
        async function* okChunks() {
          yield { text: "Hello " };
          yield { text: "from fast stream!" };
        }
        return okChunks();
      },
    },
  } as unknown as Parameters<typeof invokeOtexInteractionWithResilience>[0]["ai"];

  const result = await invokeOtexInteractionWithResilience<string>({
    ai: fakeAi,
    modelCandidates: ["oten-ultra", "oten-pro"],
    explicitModel: true,
    systemInstruction: "You are OTEX Code.",
    userPrompt: "3tini des projet ndirohm",
    thinkingLevel: "minimal",
    mode: "low",
    totalBudgetMs: 15_000,
    firstEventTimeoutMs: 5_000,
    stallTimeoutMs: 5_000,
    maxRetriesPerModel: 0,
    log: () => {},
    onTextDelta: (d) => deltas.push(d),
  });

  assert.equal(genCalled, 1);
  assert.equal(result.data, "Hello from fast stream!");
  assert.equal(result.modelUsed, "oten-fast");
  assert.equal(result.fallbackFrom, "oten-ultra");
  assert.deepEqual(deltas, ["Hello ", "from fast stream!"]);
  clearModelCooldowns();
});

test("invokeOtexInteractionWithResilience prefers gemini-3.5-flash-lite first for structured JSON builds", async () => {
  clearModelCooldowns();
  const modelsTried: string[] = [];

  const fakeAi = {
    models: {
      generateContentStream: async (params: { model: string; config?: { maxOutputTokens?: number } }) => {
        modelsTried.push(params.model);
        assert.equal(params.config?.maxOutputTokens, 32768);
        async function* okChunks() {
          yield { text: "{\"project_name\":\"Clinic\",\"files\":[]}" };
        }
        return okChunks();
      },
    },
  } as unknown as Parameters<typeof invokeOtexInteractionWithResilience>[0]["ai"];

  const result = await invokeOtexInteractionWithResilience<{ project_name: string; files: unknown[] }>({
    ai: fakeAi,
    modelCandidates: ["oten-pro", "oten-fast"],
    explicitModel: false,
    preferGenerateContent: true,
    systemInstruction: "Plan a doctor website.",
    userPrompt: "9ad lia web dyal douctour",
    thinkingLevel: "low",
    schema: { type: "object", properties: { project_name: { type: "string" } } },
    mode: "medium",
    totalBudgetMs: 15_000,
    firstEventTimeoutMs: 5_000,
    stallTimeoutMs: 5_000,
    maxRetriesPerModel: 1,
    log: () => {},
    parseResult: (raw) => JSON.parse(extractJsonFromText(raw)) as { project_name: string; files: unknown[] },
  });

  assert.deepEqual(modelsTried, ["gemini-3.5-flash-lite"]);
  assert.equal(result.data.project_name, "Clinic");
  assert.equal(result.modelUsed, "oten-fast");
  clearModelCooldowns();
});

test("extractJsonFromText strips trailing commas and stripSingleFileCodeFence unwraps raw code", async () => {
  const { stripSingleFileCodeFence } = await import("../server/otexAgentClient.ts");
  assert.deepEqual(
    JSON.parse(extractJsonFromText("```json\n{\"a\":1,\"b\":[2,3,],}\n```")),
    { a: 1, b: [2, 3] }
  );
  assert.equal(
    stripSingleFileCodeFence("```html\n<!doctype html>\n<html><body>Hi</body></html>\n```"),
    "<!doctype html>\n<html><body>Hi</body></html>"
  );
});

test("invokeOtexInteractionWithResilience retries 503 on flash-lite and falls back to gemini-4-hydrogen when helium times out", async () => {
  clearModelCooldowns();
  const tried: string[] = [];

  const fakeAi = {
    models: {
      generateContentStream: async (params: { model: string }) => {
        tried.push(params.model);
        if (params.model === "gemini-3.5-flash-lite") {
          throw Object.assign(new Error("503 Service Unavailable"), { status: 503 });
        }
        if (params.model === "gemini-helium") {
          throw Object.assign(new Error("Timeout waiting for stream"), { status: 504 });
        }
        async function* okChunks() {
          yield { text: "Recovered via hydrogen" };
        }
        return okChunks();
      },
    },
  } as unknown as Parameters<typeof invokeOtexInteractionWithResilience>[0]["ai"];

  const result = await invokeOtexInteractionWithResilience<string>({
    ai: fakeAi,
    modelCandidates: ["oten-ultra", "oten-fast"],
    explicitModel: false,
    preferGenerateContent: true,
    systemInstruction: "sys",
    userPrompt: "usr",
    thinkingLevel: "low",
    mode: "ultra",
    totalBudgetMs: 60_000,
    firstEventTimeoutMs: 40_000,
    stallTimeoutMs: 20_000,
    sleepFn: async () => {},
    log: () => {},
  });

  assert.deepEqual(tried, [
    "gemini-3.5-flash-lite",
    "gemini-3.5-flash-lite",
    "gemini-helium",
    "gemini-4-hydrogen",
  ]);
  assert.equal(result.data, "Recovered via hydrogen");
  clearModelCooldowns();
});

test("classifyOtexAiError classifies Node JSON SyntaxError as invalid_json and extractJsonFromText repairs raw newlines", () => {
  const err1 = new SyntaxError("Expected ',' or '}' after property value in JSON at position 42");
  const cls1 = classifyOtexAiError(err1, { model: "oten-fast" });
  assert.equal(cls1.kind, "invalid_json");
  assert.equal(cls1.retryable, true);

  const err2 = new Error("Unexpected end of JSON input");
  const cls2 = classifyOtexAiError(err2, { model: "oten-fast" });
  assert.equal(cls2.kind, "invalid_json");

  const messy = 'Sure! Here is the JSON:\n```json\n{"code":"line1\nline2\ttab","ok":true,}\n```\nHope that helps!';
  const parsed = JSON.parse(extractJsonFromText(messy)) as { code: string; ok: boolean };
  assert.equal(parsed.code, "line1\nline2\ttab");
  assert.equal(parsed.ok, true);
});


