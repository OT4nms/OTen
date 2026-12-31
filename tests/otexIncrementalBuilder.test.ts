import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  detectDestructiveWorkspaceIntent,
  getOtexBuildRun,
  groupFilePlanIntoBatches,
  initOtexBuildRunsTable,
  isDirectWriteCodeCommand,
  isMultiFileProjectRequest,
  isNewProjectBuildRequest,
  looksLikeDarija,
  runIncrementalProjectBuild,
  safeInsertOtexChatMessage,
} from "../server/otexIncrementalBuilder.ts";

function makeTempDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "oten-inc-test-"));
  const dbPath = path.join(dir, "test.db");
  const sqlite = new DatabaseSync(dbPath);
  initOtexBuildRunsTable(sqlite);
  return {
    sqlite,
    cleanup: () => {
      try {
        sqlite.close();
      } catch {}
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

const sanitizeTestPath = (raw: unknown): string | null => {
  const p = String(raw || "").replace(/\\/g, "/").replace(/^\/+/, "").trim();
  if (!p || p.includes("..")) return null;
  return p;
};

test("isMultiFileProjectRequest and groupFilePlanIntoBatches order foundation files first", () => {
  assert.equal(isMultiFileProjectRequest("Build a fullstack SaaS analytics dashboard", false), true);
  assert.equal(isMultiFileProjectRequest("Explain what closure means", false), false);
  assert.equal(isMultiFileProjectRequest("3tini des projet ndirohm", false), false);
  assert.equal(isMultiFileProjectRequest("give me website ideas to build", false), false);
  assert.equal(isMultiFileProjectRequest("how to build a doctor website?", false), false);
  assert.equal(isMultiFileProjectRequest("suggest an app idea", false), false);
  assert.equal(isMultiFileProjectRequest("idées de projets react", false), false);
  assert.equal(isMultiFileProjectRequest("sayeb liya website portfolio", false), true);
  assert.equal(isMultiFileProjectRequest("9ad lia web dyal douctour", false), true);
  assert.equal(isMultiFileProjectRequest("9ad lia web dyal douctour", true), true);
  assert.equal(isMultiFileProjectRequest("creat web site doctour", true), true);
  assert.equal(isMultiFileProjectRequest("creat in gardii", true), true);
  assert.equal(isMultiFileProjectRequest("wadir l code nta maxi ana", true), true);
  assert.equal(isDirectWriteCodeCommand("wadir l code nta maxi ana"), true);
  assert.equal(isDirectWriteCodeCommand("creat in gardii"), true);
  assert.equal(isDirectWriteCodeCommand("write the code yourself"), true);
  assert.equal(isDirectWriteCodeCommand("3tini des projet ndirohm"), false);
  assert.equal(isNewProjectBuildRequest("9ad lia web dyal douctour"), true);
  assert.equal(isNewProjectBuildRequest("creat web site doctour"), true);
  assert.equal(isNewProjectBuildRequest("give me website ideas to build"), false);
  assert.equal(isNewProjectBuildRequest("3tini des projet ndirohm"), false);
  assert.equal(isNewProjectBuildRequest("fix the navbar button color"), false);

  const batches = groupFilePlanIntoBatches(
    [
      { path: "README.md", purpose: "Docs" },
      { path: "src/App.tsx", purpose: "Main UI" },
      { path: "package.json", purpose: "Manifest" },
      { path: "tsconfig.json", purpose: "TS config" },
      { path: "index.html", purpose: "Entry HTML" },
      { path: "src/styles.css", purpose: "CSS" },
    ],
    2
  );
  assert.equal(batches.length, 3);
  assert.equal(batches[0][0].path, "package.json");
  assert.equal(batches[batches.length - 1][batches[batches.length - 1].length - 1].path, "README.md");
});

test("runIncrementalProjectBuild preserves ULTRA gemini-4-carbon, saves partial files on step 2 failure, and resumes cleanly", async () => {
  const { sqlite, cleanup } = makeTempDb();
  try {
    const events: string[] = [];
    const seenRequestedModels: string[] = [];
    let batchInvocation = 0;

    await assert.rejects(async () => {
      await runIncrementalProjectBuild({
        sqlite,
        userId: 1,
        conversationId: 10,
        projectId: null,
        requestId: "req-ultra-1",
        prompt: "Build a full website storefront with cart",
        intelligenceMode: "ultra",
        preferredModel: "gemini-4-carbon",
        requestedModel: "auto",
        thinkingLevel: "high",
        systemContext: "Test context",
        existingTreeSummary: "",
        sanitizePath: sanitizeTestPath,
        onEvent: (ev) => events.push(ev.type),
        onPersistBatch: () => 42,
        invokeFn: async <T,>(opts: { modelCandidates: string[]; userPrompt: string }) => {
          seenRequestedModels.push(opts.modelCandidates[0]);
          if (opts.userPrompt.includes("Project request:")) {
            return {
              data: {
                project_name: "Lumina Store",
                description: "Modern storefront",
                stack: "web",
                reply: "Built Lumina Store.",
                plan: ["Config", "UI", "Docs"],
                files: [
                  { path: "package.json", purpose: "Manifest", priority: 1 },
                  { path: "index.html", purpose: "HTML", priority: 2 },
                  { path: "src/App.tsx", purpose: "App", priority: 3 },
                  { path: "src/Cart.tsx", purpose: "Cart", priority: 4 },
                  { path: "README.md", purpose: "Docs", priority: 5 },
                ],
                proposed_commands: [{ command: "npm run build", reason: "Verify build" }],
              } as unknown as T,
              rawText: "{}",
              modelUsed: "gemini-4-carbon",
              thinkingUsed: "high",
              fallbackFrom: null,
              attempts: [],
              totalDurationMs: 120,
            };
          }

          batchInvocation += 1;
          if (batchInvocation === 1) {
            return {
              data: {
                files: [
                  { path: "package.json", reason: "manifest", content: "{\"name\":\"lumina-store\"}" },
                  { path: "index.html", reason: "entry", content: "<!doctype html><html></html>" },
                  { path: "src/App.tsx", reason: "app", content: "export default function App() { return null; }" },
                ],
              } as unknown as T,
              rawText: "{}",
              modelUsed: "gemini-4-carbon",
              thinkingUsed: "high",
              fallbackFrom: null,
              attempts: [],
              totalDurationMs: 150,
            };
          }
          throw Object.assign(new Error("Temporary network reset"), { code: 503 });
        },
      });
    });

    // ULTRA must never be silently downgraded
    assert.ok(seenRequestedModels.every((m) => m === "gemini-4-carbon"));
    assert.ok(events.includes("plan"));
    assert.ok(events.includes("batch_done"));

    const failedRun = sqlite.prepare("SELECT * FROM otex_build_runs WHERE user_id = 1 ORDER BY id DESC LIMIT 1").get() as {
      id: number;
      status: string;
      completed_batches: number;
      total_batches: number;
      project_id: number;
    };
    assert.equal(failedRun.status, "failed");
    assert.equal(failedRun.completed_batches, 1);
    assert.equal(failedRun.total_batches, 2);
    assert.equal(failedRun.project_id, 42);

    // Resume from step 2 and confirm completed batches are skipped
    const resumedPrompts: string[] = [];
    const resumed = await runIncrementalProjectBuild({
      sqlite,
      userId: 1,
      conversationId: 10,
      projectId: failedRun.project_id,
      requestId: "req-ultra-resume",
      prompt: "Build a full website storefront with cart",
      intelligenceMode: "ultra",
      preferredModel: "gemini-4-carbon",
      requestedModel: "auto",
      thinkingLevel: "high",
      systemContext: "Test context",
      existingTreeSummary: "",
      sanitizePath: sanitizeTestPath,
      resumeBuildId: failedRun.id,
      invokeFn: async <T,>(opts: { userPrompt: string }) => {
        resumedPrompts.push(opts.userPrompt);
        return {
          data: {
            files: [
              { path: "src/Cart.tsx", reason: "cart", content: "export function Cart() { return null; }" },
              { path: "README.md", reason: "docs", content: "# Lumina Store" },
            ],
          } as unknown as T,
          rawText: "{}",
          modelUsed: "gemini-4-carbon",
          thinkingUsed: "high",
          fallbackFrom: null,
          attempts: [],
          totalDurationMs: 140,
        };
      },
    });

    assert.equal(resumedPrompts.length, 1);
    assert.equal(resumed.files.length, 5);
    assert.equal(resumed.completedBatches, 2);
    assert.equal(resumed.projectId, 42);
    const savedRun = getOtexBuildRun(sqlite, failedRun.id, 1);
    assert.equal(savedRun?.status, "completed");
  } finally {
    cleanup();
  }
});

test("runIncrementalProjectBuild supports immediate cancellation via AbortSignal", async () => {
  const { sqlite, cleanup } = makeTempDb();
  try {
    const ctrl = new AbortController();
    ctrl.abort(new Error("CLIENT_ABORTED: Request cancelled by user."));

    await assert.rejects(async () => {
      await runIncrementalProjectBuild({
        sqlite,
        userId: 2,
        conversationId: 11,
        projectId: null,
        requestId: "req-abort",
        prompt: "Build an API server",
        intelligenceMode: "medium",
        preferredModel: "gemini-4-neon",
        requestedModel: "auto",
        thinkingLevel: "medium",
        systemContext: "Test",
        existingTreeSummary: "",
        callerSignal: ctrl.signal,
        sanitizePath: sanitizeTestPath,
        invokeFn: async () => {
          throw new Error("CLIENT_ABORTED: Request cancelled by user.");
        },
      });
    });

    const row = sqlite.prepare("SELECT status FROM otex_build_runs WHERE user_id = 2 ORDER BY id DESC LIMIT 1").get() as {
      status: string;
    };
    assert.equal(row.status, "aborted");
  } finally {
    cleanup();
  }
});

test("runIncrementalProjectBuild injects verified media images and designOptions into web batch prompts", async () => {
  const { sqlite, cleanup } = makeTempDb();
  try {
    const batchPrompts: string[] = [];
    const queriesSeen: string[] = [];
    const res = await runIncrementalProjectBuild({
      sqlite,
      userId: 3,
      conversationId: 12,
      projectId: null,
      requestId: "req-media-design",
      prompt: "creat web site doctour",
      intelligenceMode: "medium",
      preferredModel: "oten-pro",
      requestedModel: "auto",
      thinkingLevel: "low",
      designOptions: {
        style: "editorial",
        motion: "cinematic",
        accent: "teal",
        fonts: "luxury-classic",
        include_images: true,
        multilingual: true,
        dark_mode_toggle: true,
      },
      systemContext: "Test context",
      existingTreeSummary: "",
      sanitizePath: sanitizeTestPath,
      mediaSearchFn: async (q) => {
        queriesSeen.push(q);
        return [
          {
            id: `img-${queriesSeen.length}`,
            url: `https://cdn.stocksnap.io/img-thumbs/960w/TEST${queriesSeen.length}.jpg`,
            thumbnail_url: `https://cdn.stocksnap.io/img-thumbs/960w/TEST${queriesSeen.length}.jpg`,
            alt: `Photo for ${q}`,
            width: 1920,
            height: 1280,
            source: "stocksnap",
            query: q,
            orientation: "landscape",
          },
        ];
      },
      invokeFn: async <T,>(opts: { userPrompt: string }) => {
        if (opts.userPrompt.includes("Project request:")) {
          return {
            data: {
              project_name: "Aura Clinic",
              description: "Cardiology clinic website",
              stack: "web",
              reply: "Built Aura Clinic.",
              plan: ["Design HTML", "Styles & Motion", "Interactivity"],
              image_queries: ["modern doctor clinic consultation"],
              files: [
                { path: "index.html", purpose: "Main page", priority: 1 },
                { path: "styles.css", purpose: "Styles & motion", priority: 2 },
                { path: "app.js", purpose: "Interactions", priority: 3 },
              ],
              proposed_commands: [],
            } as unknown as T,
            rawText: "{}",
            modelUsed: "gemini-3.5-flash-lite",
            thinkingUsed: "low",
            fallbackFrom: null,
            attempts: [],
            totalDurationMs: 100,
          };
        }
        batchPrompts.push(opts.userPrompt);
        return {
          data: {
            files: [
              { path: "index.html", reason: "html", content: "<!doctype html><html><body>Aura</body></html>" },
              { path: "styles.css", reason: "css", content: "body{margin:0}" },
              { path: "app.js", reason: "js", content: "console.log('ready')" },
            ],
          } as unknown as T,
          rawText: "{}",
          modelUsed: "gemini-3.5-flash-lite",
          thinkingUsed: "low",
          fallbackFrom: null,
          attempts: [],
          totalDurationMs: 120,
        };
      },
    });

    assert.equal(res.files.length, 3);
    assert.deepEqual(queriesSeen, ["modern doctor clinic consultation"]);
    assert.equal(batchPrompts.length, 1);
    assert.match(batchPrompts[0], /CINEMATIC/i);
    assert.match(batchPrompts[0], /Cormorant Garamond/i);
    assert.match(batchPrompts[0], /EN \/ FR \/ AR/i);
    assert.match(batchPrompts[0], /https:\/\/cdn\.stocksnap\.io\/img-thumbs\/960w\/TEST1\.jpg/);
  } finally {
    cleanup();
  }
});

test("runIncrementalProjectBuild rawSingleFileMode emits one raw file per call without JSON wrapping", async () => {
  const { sqlite, cleanup } = makeTempDb();
  try {
    const fileCalls: Array<{ hasSchema: boolean; prompt: string }> = [];
    const res = await runIncrementalProjectBuild({
      sqlite,
      userId: 4,
      conversationId: 13,
      projectId: null,
      requestId: "req-raw-single",
      prompt: "9ad lia website احترافي ديال عيادة طبية",
      intelligenceMode: "ultra",
      preferredModel: "oten-ultra",
      requestedModel: "auto",
      thinkingLevel: "high",
      rawSingleFileMode: true,
      designOptions: { motion: "cinematic", include_images: false },
      systemContext: "Test",
      existingTreeSummary: "",
      sanitizePath: sanitizeTestPath,
      invokeFn: async <T,>(opts: { userPrompt: string; schema?: Record<string, unknown>; parseResult?: (raw: string) => T }) => {
        if (opts.userPrompt.includes("Project request:")) {
          return {
            data: {
              project_name: "MediCare Casa",
              description: "Modern clinic website",
              stack: "web",
              reply: "تم إنشاء الموقع.",
              plan: ["HTML", "CSS", "JS"],
              files: [
                { path: "index.html", purpose: "Markup", priority: 1 },
                { path: "styles.css", purpose: "Motion & styles", priority: 2 },
                { path: "app.js", purpose: "Interactions", priority: 3 },
              ],
              proposed_commands: [],
            } as unknown as T,
            rawText: "{}",
            modelUsed: "oten-fast",
            thinkingUsed: "low",
            fallbackFrom: null,
            attempts: [],
            totalDurationMs: 80,
          };
        }
        fileCalls.push({ hasSchema: Boolean(opts.schema), prompt: opts.userPrompt });
        const content = opts.userPrompt.includes("TARGET FILE TO GENERATE NOW: index.html")
          ? "```html\n<!doctype html><html dir=\"rtl\"><body><h1>عيادة \"ميديكير\"</h1></body></html>\n```"
          : opts.userPrompt.includes("TARGET FILE TO GENERATE NOW: styles.css")
            ? "```css\n:root { --accent: #0d9488; }\n```"
            : "```js\nconst msg = `مرحبا \"بك\"`; console.log(msg);\n```";
        return {
          data: (opts.parseResult ? opts.parseResult(content) : content) as unknown as T,
          rawText: content,
          modelUsed: "oten-fast",
          thinkingUsed: "low",
          fallbackFrom: null,
          attempts: [],
          totalDurationMs: 90,
        };
      },
    });

    assert.equal(fileCalls.length, 3);
    assert.ok(fileCalls.every((c) => !c.hasSchema));
    assert.equal(res.files.length, 3);
    assert.equal(res.totalBatches, 3);
    assert.match(res.files[0].content, /^<!doctype html>/);
    assert.ok(!res.files[0].content.includes("```"));
    assert.match(res.files[2].content, /مرحبا/);
  } finally {
    cleanup();
  }
});

test("safeInsertOtexChatMessage skips orphaned inserts cleanly when conversation or project is deleted mid-build", () => {
  const { sqlite, cleanup } = makeTempDb();
  try {
    sqlite.exec(`
      PRAGMA foreign_keys = ON;
      CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT);
      CREATE TABLE otex_projects (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE);
      CREATE TABLE otex_conversations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        project_id INTEGER REFERENCES otex_projects(id) ON DELETE SET NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE otex_chat_messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        conversation_id INTEGER REFERENCES otex_conversations(id) ON DELETE CASCADE,
        project_id INTEGER REFERENCES otex_projects(id) ON DELETE SET NULL,
        role TEXT NOT NULL,
        content TEXT NOT NULL,
        meta_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      INSERT INTO users (id) VALUES (1);
      INSERT INTO otex_projects (id, user_id) VALUES (6, 1);
      INSERT INTO otex_conversations (id, user_id, project_id, updated_at) VALUES (5, 1, NULL, '2026-12-27 11:34:50 UTC');
    `);

    // 1. Project deleted mid-build, conversation still exists -> inserts with project_id = null
    sqlite.exec("DELETE FROM otex_projects WHERE id = 6");
    const withDeletedProject = safeInsertOtexChatMessage(sqlite, {
      userId: 1,
      conversationId: 5,
      projectId: 6,
      role: "assistant",
      content: "Saved files",
      metaJson: "{}",
      createdAt: "2026-12-27 11:35:32 UTC",
      attachProjectToConversation: true,
    });
    assert.equal(withDeletedProject.persisted, true);
    assert.equal(withDeletedProject.projectId, null);

    // 2. Conversation deleted mid-build -> skips insert instead of throwing FOREIGN KEY constraint failed
    sqlite.exec("DELETE FROM otex_conversations WHERE id = 5");
    const withDeletedConv = safeInsertOtexChatMessage(sqlite, {
      userId: 1,
      conversationId: 5,
      projectId: 6,
      role: "assistant",
      content: "Completed 4 files",
      metaJson: "{}",
      createdAt: "2026-12-27 11:35:33 UTC",
      attachProjectToConversation: true,
    });
    assert.equal(withDeletedConv.persisted, false);
    assert.ok(withDeletedConv.id < 0);
  } finally {
    cleanup();
  }
});

test("looksLikeDarija and detectDestructiveWorkspaceIntent accurately understand Arabizi & delete commands", () => {
  // Real user Darija phrases
  assert.equal(looksLikeDarija("ms7 kolxi"), true);
  assert.equal(looksLikeDarija("dir delet l web site"), true);
  assert.equal(looksLikeDarija("mab9ax kyfhamni ax tangol lih wla ghir kykharb9"), true);
  assert.equal(looksLikeDarija("bghit site dyal tbib"), true);
  assert.equal(looksLikeDarija("مسح كلشي"), true);
  // Plain English / French should NOT trigger Darija false positives
  assert.equal(looksLikeDarija("I had a bug in the header component"), false);
  assert.equal(looksLikeDarija("Build a modern restaurant website"), false);

  // Destructive commands vs feature-building requests
  assert.deepEqual(detectDestructiveWorkspaceIntent("ms7 kolxi"), { kind: "clear_or_delete_all" });
  assert.deepEqual(detectDestructiveWorkspaceIntent("مسح كلشي"), { kind: "clear_or_delete_all" });
  assert.deepEqual(detectDestructiveWorkspaceIntent("dir delet l web site"), { kind: "delete_project" });
  assert.deepEqual(detectDestructiveWorkspaceIntent("delete this project"), { kind: "delete_project" });
  assert.deepEqual(detectDestructiveWorkspaceIntent("ms7 style.css"), {
    kind: "delete_files",
    pathsHint: ["style.css"],
  });
  // Feature building mentioning "delete" must NOT be flagged as workspace deletion
  assert.equal(detectDestructiveWorkspaceIntent("add a delete button to the table"), null);
  assert.equal(detectDestructiveWorkspaceIntent("build a CRUD app with delete confirmation modal"), null);

  // Delete commands must NEVER trigger isNewProjectBuildRequest or isMultiFileProjectRequest
  assert.equal(isNewProjectBuildRequest("dir delet l web site"), false);
  assert.equal(isMultiFileProjectRequest("dir delet l web site", true), false);
  assert.equal(isNewProjectBuildRequest("ms7 kolxi"), false);
  assert.equal(isMultiFileProjectRequest("ms7 kolxi", true), false);

  // Darija "bghit site..." SHOULD trigger project build
  assert.equal(isNewProjectBuildRequest("bghit site dyal cafe"), true);
  assert.equal(isMultiFileProjectRequest("bghit site dyal cafe", false), true);
  assert.equal(isNewProjectBuildRequest("bghit t9ad lia website dyal restaurant"), true);
  assert.equal(isMultiFileProjectRequest("bghit t9ad lia website dyal restaurant", false), true);

  // Ambiguous, complaint, meta-instruction, and question messages must NEVER trigger building
  const nonBuildMessages = [
    "bghit nsawlek 3la had l app",
    "khasni nfhem had l code",
    "mkyjawbx 3la les message wla ghir kkharb9",
    "khaso ifham l message 3ad ibda itab9 maxi ghir ay message idir building",
    "i want to discuss my project",
    "i need help with this page",
    "code",
    "don't build a project when i just say hi",
  ];
  for (const msg of nonBuildMessages) {
    assert.equal(isNewProjectBuildRequest(msg), false, `Expected isNewProjectBuildRequest(${JSON.stringify(msg)}) to be false`);
    assert.equal(isMultiFileProjectRequest(msg, false), false, `Expected isMultiFileProjectRequest(${JSON.stringify(msg)}, false) to be false`);
    assert.equal(isMultiFileProjectRequest(msg, true), false, `Expected isMultiFileProjectRequest(${JSON.stringify(msg)}, true) to be false`);
  }
});
