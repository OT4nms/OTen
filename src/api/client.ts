import type {
  AdminActivityEntry,
  AdminConsoleAuthStatus,
  AdminConversationSummary,
  AdminOverview,
  AdminUserDetails,
  AdminUserMessage,
  AdminUserRecord,
  AppSettings,
  AuditLogEntry,
  AuthSessionState,
  AuthUser,
  BillingCycle,
  BillingProduct,
  ChatMessage,
  CloudRegisteredAccount,
  Conversation,
  CookieConsentChoice,
  CookieConsentState,
  GameProject,
  GameScale,
  ModelOption,
  OtexAssistAction,
  OtexAssistResult,
  OtexAuditReport,
  OtexBinaryInspection,
  OtexChatMessage,
  OtexChatResponse,
  OtexCommandRun,
  OtexConversation,
  OtexDocFormat,
  OtexFileSnapshot,
  OtexGeneratedDoc,
  OtexIntelligenceMode,
  OtexModeConfig,
  OtexModelOption,
  OtexProject,
  OtexProjectFile,
  OtexProjectIntelligence,
  OtexStack,
  OtexStatus,
  OtexSystemTools,
  OtexTemplateSummary,
  PricingConfig,
  PricingCurrency,
  QuotaState,
  SeasonStats,
  SupportMessageRecord,
  UpgradeRequestRecord,
  UploadedDocument,
  UserPlan,
  Workflow,
  WorkflowRunStepResult,
  WorkflowStep,
  WorkspaceRestoreResult,
  WorkspaceSnapshot,
} from "../types";

const ADMIN_CONSOLE_TOKEN_KEY = "oten_admin_console_token";

let memoryAuthToken: string | null = null;
let memoryApiBaseUrl = "";
let memoryAdminConsoleToken: string | null =
  typeof window !== "undefined" ? window.sessionStorage.getItem(ADMIN_CONSOLE_TOKEN_KEY) : null;
let unauthorizedHandler: (() => void) | null = null;

export function setApiBaseUrl(baseUrl: string | null | undefined) {
  const cleaned = String(baseUrl || "").trim().replace(/\/+$/, "");
  if (!cleaned) {
    memoryApiBaseUrl = "";
    return;
  }
  try {
    const parsed = new URL(cleaned);
    if (
      parsed.protocol === "https:" ||
      (parsed.protocol === "http:" &&
        (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1"))
    ) {
      memoryApiBaseUrl = parsed.origin;
    }
  } catch {
    // Ignore invalid URL
  }
}

export function getApiBaseUrl(): string {
  return memoryApiBaseUrl;
}

function resolveApiUrl(url: string): string {
  if (!memoryApiBaseUrl || /^https?:\/\//i.test(url)) return url;
  return `${memoryApiBaseUrl}${url.startsWith("/") ? url : `/${url}`}`;
}

export function setAuthToken(token: string | null) {
  memoryAuthToken = token;
  if (!token) {
    setAdminConsoleToken(null);
  }
}

export function setAdminConsoleToken(token: string | null) {
  memoryAdminConsoleToken = token;
  if (typeof window !== "undefined") {
    if (token) {
      window.sessionStorage.setItem(ADMIN_CONSOLE_TOKEN_KEY, token);
    } else {
      window.sessionStorage.removeItem(ADMIN_CONSOLE_TOKEN_KEY);
    }
  }
}

export function getAdminConsoleToken(): string | null {
  return memoryAdminConsoleToken;
}

export function getAuthToken(): string | null {
  return memoryAuthToken;
}

export function setUnauthorizedHandler(handler: (() => void) | null) {
  unauthorizedHandler = handler;
}

async function requestJson<T>(url: string, options?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "X-Requested-With": "XMLHttpRequest",
    ...(memoryAuthToken ? { Authorization: `Bearer ${memoryAuthToken}` } : {}),
    ...((options?.headers as Record<string, string>) || {}),
  };
  const res = await fetch(resolveApiUrl(url), {
    ...options,
    credentials: "include",
    headers,
  });
  const data = await res.json().catch(() => ({}));
  if (
    res.status === 401 &&
    !url.startsWith("/api/auth/") &&
    !url.startsWith("/api/admin-console/auth/") &&
    !data.admin_console_locked &&
    !data.admin_console_auth_error
  ) {
    unauthorizedHandler?.();
  }
  if (!res.ok) {
    const err = new Error(data.detail || data.error || `Request failed (${res.status})`) as Error & {
      noAccountsYet?: boolean;
      upgradeRequired?: boolean;
      status?: number;
      errorKind?: string;
      retryable?: boolean;
      conversation?: unknown;
      userMessage?: unknown;
    };
    err.status = res.status;
    if (data.no_accounts_yet) err.noAccountsYet = true;
    if (data.upgrade_required) err.upgradeRequired = true;
    if (typeof data.error_kind === "string") err.errorKind = data.error_kind;
    if (typeof data.retryable === "boolean") err.retryable = data.retryable;
    if (data.conversation) err.conversation = data.conversation;
    if (data.user_message) err.userMessage = data.user_message;
    throw err;
  }
  return data as T;
}

export interface AuthLoginSuccess extends QuotaState {
  verification_required?: false;
  token: string;
  user: AuthUser;
  cookie_consent?: CookieConsentState;
}

export interface AuthVerificationPending {
  verification_required: true;
  email: string;
  expires_in_seconds: number;
  email_sent?: boolean;
  email_error?: string;
}

export type AuthResult = AuthLoginSuccess | AuthVerificationPending;

export const api = {
  getMe: () => requestJson<AuthSessionState>("/api/auth/me"),
  register: (name: string, email: string, password: string) =>
    requestJson<AuthResult>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({ name, email, password }),
    }),
  login: (email: string, password: string) =>
    requestJson<AuthResult>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),
  verifyEmailCode: (email: string, code: string) =>
    requestJson<AuthLoginSuccess>("/api/auth/verify-code", {
      method: "POST",
      body: JSON.stringify({ email, code }),
    }),
  loginWithFirebaseToken: (idToken: string) =>
    requestJson<AuthLoginSuccess>("/api/auth/firebase-session", {
      method: "POST",
      body: JSON.stringify({ id_token: idToken }),
    }),
  getOAuthProviders: () =>
    requestJson<{ github: boolean; discord: boolean; callback_url: string }>("/api/auth/oauth/providers"),
  getOAuthUrl: (provider: "github" | "discord") =>
    requestJson<{ url: string }>(`/api/auth/oauth/url?provider=${encodeURIComponent(provider)}`),
  resendVerificationCode: (email: string) =>
    requestJson<{ ok: boolean; email: string; expires_in_seconds: number }>("/api/auth/resend-code", {
      method: "POST",
      body: JSON.stringify({ email }),
    }),
  logout: () => requestJson<{ ok: boolean }>("/api/auth/logout", { method: "POST" }),

  getHealth: () =>
    requestJson<{
      status: string;
      ai_online: boolean;
      key_source: string;
      model: string;
      email_verification_configured?: boolean;
      has_users?: boolean;
    }>("/api/health"),

  getPricing: () => requestJson<{ pricing: PricingConfig }>("/api/pricing"),
  getSeasonActivity: () => requestJson<SeasonStats>("/api/activity/season"),
  getMyUpgradeRequests: () => requestJson<{ requests: UpgradeRequestRecord[] }>("/api/billing/my-requests"),
  requestProUpgrade: (billingCycle: BillingCycle, note = "", product: BillingProduct = "pro") =>
    requestJson<{ request: UpgradeRequestRecord; requests: UpgradeRequestRecord[] }>("/api/billing/upgrade-request", {
      method: "POST",
      body: JSON.stringify({ product, billing_cycle: billingCycle, note }),
    }),
  createPayPalOrder: (product: BillingProduct, billingCycle: BillingCycle = "monthly") =>
    requestJson<{ order_id: string; approve_url: string }>("/api/billing/paypal/create-order", {
      method: "POST",
      body: JSON.stringify({ product, billing_cycle: billingCycle }),
    }),
  capturePayPalOrder: (orderId: string) =>
    requestJson<{ ok: boolean; unlocked: boolean; product: BillingProduct } & Partial<QuotaState>>(
      "/api/billing/paypal/capture-order",
      {
        method: "POST",
        body: JSON.stringify({ order_id: orderId }),
      }
    ),
  createStripeSession: (product: BillingProduct, billingCycle: BillingCycle = "monthly") =>
    requestJson<{ session_id: string; checkout_url: string }>("/api/billing/stripe/create-session", {
      method: "POST",
      body: JSON.stringify({ product, billing_cycle: billingCycle }),
    }),
  verifyStripeSession: (sessionId: string) =>
    requestJson<{ ok: boolean; unlocked: boolean; product: BillingProduct } & Partial<QuotaState>>(
      "/api/billing/stripe/verify-session",
      {
        method: "POST",
        body: JSON.stringify({ session_id: sessionId }),
      }
    ),

  listConversations: () => requestJson<{ conversations: Conversation[] }>("/api/conversations"),
  createConversation: (title: string) =>
    requestJson<{ conversation: Conversation }>("/api/conversations", {
      method: "POST",
      body: JSON.stringify({ title }),
    }),
  deleteConversation: (id: number) =>
    requestJson<{ deleted: boolean; deleted_id?: number; remaining_count?: number }>(`/api/conversations/${id}`, {
      method: "DELETE",
    }),
  clearAllConversations: () =>
    requestJson<{ ok: boolean; cleared: boolean; deleted_conversations: number }>("/api/conversations", {
      method: "DELETE",
    }),

  getMessages: (conversationId: number) =>
    requestJson<{ messages: ChatMessage[] }>(`/api/conversations/${conversationId}/messages`),
  clearMessages: (conversationId: number) =>
    requestJson<{ cleared: boolean }>(`/api/conversations/${conversationId}/messages`, { method: "DELETE" }),

  sendChat: (conversationId: number, message: string, language: string, docIds: number[] = []) =>
    requestJson<
      {
        success: boolean;
        error?: string;
        user_message: ChatMessage;
        assistant_message: ChatMessage;
        tokens_used_turn?: number;
        units_used_turn?: number;
      } & Partial<QuotaState>
    >("/api/chat", {
      method: "POST",
      body: JSON.stringify({ conversation_id: conversationId, message, language, doc_ids: docIds }),
    }),

  sendChatStream: async (
    conversationId: number,
    message: string,
    language: string,
    docIds: number[] = [],
    callbacks?: {
      onStart?: (payload: { user_message: ChatMessage }) => void;
      onDelta?: (delta: string) => void;
      onDone?: (
        payload: {
          success: boolean;
          user_message: ChatMessage;
          assistant_message: ChatMessage;
          tokens_used_turn?: number;
          units_used_turn?: number;
        } & Partial<QuotaState>
      ) => void;
      onErrorEvent?: (
        payload: {
          success: false;
          error?: string;
          user_message: ChatMessage;
          assistant_message: ChatMessage;
        } & Partial<QuotaState>
      ) => void;
    }
  ): Promise<void> => {
    const res = await fetch(resolveApiUrl("/api/chat/stream"), {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        "X-Requested-With": "XMLHttpRequest",
        ...(memoryAuthToken ? { Authorization: `Bearer ${memoryAuthToken}` } : {}),
      },
      body: JSON.stringify({ conversation_id: conversationId, message, language, doc_ids: docIds }),
    });

    if (res.status === 401) {
      unauthorizedHandler?.();
    }
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.detail || data.error || `Request failed (${res.status})`);
    }
    if (!res.body) {
      throw new Error("Streaming response is not supported by this browser.");
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    const processBlock = (rawBlock: string) => {
      const lines = rawBlock.split(/\r?\n/);
      let eventName = "message";
      const dataLines: string[] = [];
      for (const line of lines) {
        if (line.startsWith("event:")) {
          eventName = line.slice(6).trim();
        } else if (line.startsWith("data:")) {
          dataLines.push(line.slice(5).trimStart());
        }
      }
      if (dataLines.length === 0) return;
      const rawData = dataLines.join("\n");
      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(rawData) as Record<string, unknown>;
      } catch {
        return;
      }
      if (eventName === "start") {
        callbacks?.onStart?.(parsed as { user_message: ChatMessage });
      } else if (eventName === "delta") {
        if (typeof parsed.text === "string" && parsed.text.length > 0) {
          callbacks?.onDelta?.(parsed.text);
        }
      } else if (eventName === "done") {
        callbacks?.onDone?.(
          parsed as {
            success: boolean;
            user_message: ChatMessage;
            assistant_message: ChatMessage;
            tokens_used_turn?: number;
            units_used_turn?: number;
          } & Partial<QuotaState>
        );
      } else if (eventName === "error") {
        callbacks?.onErrorEvent?.(
          parsed as {
            success: false;
            error?: string;
            user_message: ChatMessage;
            assistant_message: ChatMessage;
          } & Partial<QuotaState>
        );
      }
    };

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let sepIdx = buffer.indexOf("\n\n");
      while (sepIdx !== -1) {
        const block = buffer.slice(0, sepIdx);
        buffer = buffer.slice(sepIdx + 2);
        if (block.trim()) {
          processBlock(block);
        }
        sepIdx = buffer.indexOf("\n\n");
      }
    }
    if (buffer.trim()) {
      processBlock(buffer);
    }
  },

  generateVisual: (conversationId: number, prompt: string, language = "auto") =>
    requestJson<
      {
        success: boolean;
        error?: string;
        user_message: ChatMessage;
        assistant_message: ChatMessage;
      } & Partial<QuotaState>
    >("/api/visuals/generate", {
      method: "POST",
      body: JSON.stringify({ conversation_id: conversationId, prompt, language }),
    }),

  analyzeImage: (conversationId: number, docId: number, language = "auto", prompt = "") =>
    requestJson<
      {
        success: boolean;
        error?: string;
        user_message: ChatMessage;
        assistant_message: ChatMessage;
        metadata?: Record<string, unknown>;
      } & Partial<QuotaState>
    >("/api/osint/analyze-image", {
      method: "POST",
      body: JSON.stringify({ conversation_id: conversationId, doc_id: docId, language, prompt }),
    }),

  listFiles: () => requestJson<{ files: UploadedDocument[] }>("/api/files"),
  uploadFile: (filename: string, mimeType: string, content: string, encoding: "utf8" | "base64" = "utf8") =>
    requestJson<{ file: UploadedDocument }>("/api/files/upload", {
      method: "POST",
      body: JSON.stringify({ filename, mime_type: mimeType, content, encoding }),
    }),
  readFile: (docId: number) =>
    requestJson<{ success: boolean; filename: string; content: string }>(`/api/files/${docId}`),
  scanFile: (docId: number) =>
    requestJson<{
      success: boolean;
      filename: string;
      findings: Array<{ line: number; issue: string; snippet: string }>;
    }>(`/api/files/${docId}/scan`, { method: "POST" }),
  deleteFile: (docId: number) =>
    requestJson<{ deleted: boolean }>(`/api/files/${docId}`, { method: "DELETE" }),

  listWorkflows: () => requestJson<{ workflows: Workflow[] }>("/api/workflows"),
  createWorkflow: (name: string, description: string, steps: WorkflowStep[]) =>
    requestJson<{ workflow: Workflow }>("/api/workflows", {
      method: "POST",
      body: JSON.stringify({ name, description, steps }),
    }),
  deleteWorkflow: (id: number) =>
    requestJson<{ deleted: boolean }>(`/api/workflows/${id}`, { method: "DELETE" }),
  runWorkflow: (id: number, conversationId?: number, docId?: number) =>
    requestJson<{ workflow: Workflow; results: WorkflowRunStepResult[] }>(`/api/workflows/${id}/run`, {
      method: "POST",
      body: JSON.stringify({ conversation_id: conversationId, doc_id: docId }),
    }),

  listGames: () => requestJson<{ games: GameProject[] }>("/api/games"),
  getGame: (id: number) => requestJson<{ game: GameProject }>(`/api/games/${id}`),
  generateGame: (prompt: string, language = "auto", scale: GameScale = "3d_big") =>
    requestJson<{ game: GameProject } & Partial<QuotaState>>("/api/games/generate", {
      method: "POST",
      body: JSON.stringify({ prompt, language, scale }),
    }),
  upgradeGame: (id: number, instruction: string, language = "auto") =>
    requestJson<{ game: GameProject } & Partial<QuotaState>>(`/api/games/${id}/upgrade`, {
      method: "POST",
      body: JSON.stringify({ instruction, language }),
    }),
  deleteGame: (id: number) => requestJson<{ deleted: boolean }>(`/api/games/${id}`, { method: "DELETE" }),

  getSettings: () =>
    requestJson<{
      settings: AppSettings;
      models: ModelOption[];
      key_configured: boolean;
      key_source: string;
    }>("/api/settings"),
  updateSettings: (payload: Partial<AppSettings>) =>
    requestJson<{
      settings: AppSettings;
      models: ModelOption[];
      key_configured: boolean;
      key_source: string;
    }>("/api/settings", {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  listAuditLogs: () => requestJson<{ logs: AuditLogEntry[] }>("/api/audit-logs"),
  clearAuditLogs: () => requestJson<{ cleared: boolean }>("/api/audit-logs", { method: "DELETE" }),

  privacy: {
    getSummary: () =>
      requestJson<{
        conversation_count: number;
        message_count: number;
        document_count: number;
        active_sessions: number;
        data_retention_days: number;
        ephemeral_uploads: boolean;
        is_owner: boolean;
      }>("/api/privacy/summary"),
    updatePreferences: (payload: { data_retention_days?: number; ephemeral_uploads?: boolean }) =>
      requestJson<{ ok: boolean; data_retention_days: number; ephemeral_uploads: boolean }>(
        "/api/privacy/preferences",
        {
          method: "PUT",
          body: JSON.stringify(payload),
        }
      ),
    revokeOtherSessions: () =>
      requestJson<{ ok: boolean; revoked_count: number }>("/api/privacy/revoke-other-sessions", {
        method: "POST",
      }),
    deleteAllConversations: () =>
      requestJson<{ ok: boolean; deleted_conversations: number }>("/api/privacy/conversations", {
        method: "DELETE",
      }),
    deleteAllFiles: () =>
      requestJson<{ ok: boolean; deleted_files: number }>("/api/privacy/files", {
        method: "DELETE",
      }),
    deleteAccount: (confirm: string) =>
      requestJson<{ ok: boolean; deleted: boolean }>("/api/privacy/account", {
        method: "DELETE",
        body: JSON.stringify({ confirm }),
      }),
    getCookieConsent: () => requestJson<CookieConsentState>("/api/privacy/cookie-consent"),
    setCookieConsent: (choice: CookieConsentChoice) =>
      requestJson<CookieConsentState & { ok: boolean }>("/api/privacy/cookie-consent", {
        method: "PUT",
        body: JSON.stringify({ choice }),
      }),
  },

  memories: {
    list: (q?: string) =>
      requestJson<{
        memories: Array<{
          id: number;
          category: string;
          content: string;
          created_at: string;
          updated_at: string;
        }>;
      }>(`/api/memories${q ? `?q=${encodeURIComponent(q)}` : ""}`),
    add: (content: string, category = "general") =>
      requestJson<{
        success: boolean;
        updated: boolean;
        memory: {
          id: number;
          category: string;
          content: string;
          created_at: string;
          updated_at: string;
        };
      }>("/api/memories", {
        method: "POST",
        body: JSON.stringify({ content, category }),
      }),
    remove: (id: number) =>
      requestJson<{ deleted: boolean }>(`/api/memories/${id}`, { method: "DELETE" }),
    clearAll: () =>
      requestJson<{ cleared: boolean; deleted_count: number }>("/api/memories", { method: "DELETE" }),
  },

  downloadProArchive: async (archiveId: number, filename: string) => {
    const res = await fetch(resolveApiUrl(`/api/pro/archives/${archiveId}/download`), {
      credentials: "include",
      headers: {
        "X-Requested-With": "XMLHttpRequest",
        ...(memoryAuthToken ? { Authorization: `Bearer ${memoryAuthToken}` } : {}),
      },
    });
    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      throw new Error(String((errBody as { error?: string }).error || `Download failed (${res.status})`));
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename || "oten-project.zip";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  },

  exportWorkspace: () => requestJson<WorkspaceSnapshot>("/api/workspace/export"),
  restoreWorkspace: (snapshot: WorkspaceSnapshot, mode: "auto" | "force" = "auto") =>
    requestJson<WorkspaceRestoreResult>("/api/workspace/restore", {
      method: "POST",
      body: JSON.stringify({ ...snapshot, mode }),
    }),

  adminConsole: {
    getAuthStatus: (firebaseIdToken?: string) =>
      requestJson<AdminConsoleAuthStatus>("/api/admin-console/auth/status", {
        headers: {
          ...(memoryAdminConsoleToken ? { "X-Admin-Console-Token": memoryAdminConsoleToken } : {}),
          ...(firebaseIdToken ? { "X-Firebase-Id-Token": firebaseIdToken } : {}),
        },
      }),
    setup: async (name: string, password: string) => {
      const res = await requestJson<{ token: string; admin_name: string; password_hash?: string }>(
        "/api/admin-console/auth/setup",
        {
          method: "POST",
          body: JSON.stringify({ name, password }),
        }
      );
      setAdminConsoleToken(res.token);
      return res;
    },
    reset: async (name: string, password: string) => {
      const res = await requestJson<{ token: string; admin_name: string; password_hash?: string }>(
        "/api/admin-console/auth/reset",
        {
          method: "POST",
          body: JSON.stringify({ name, password }),
        }
      );
      setAdminConsoleToken(res.token);
      return res;
    },
    login: async (name: string, password: string, firebaseIdToken?: string) => {
      const res = await requestJson<{ token: string; admin_name: string; password_hash?: string }>(
        "/api/admin-console/auth/login",
        {
          method: "POST",
          headers: firebaseIdToken ? { "X-Firebase-Id-Token": firebaseIdToken } : {},
          body: JSON.stringify({ name, password }),
        }
      );
      setAdminConsoleToken(res.token);
      return res;
    },
    logout: async () => {
      const token = memoryAdminConsoleToken;
      setAdminConsoleToken(null);
      await requestJson<{ ok: boolean }>("/api/admin-console/auth/logout", {
        method: "POST",
        headers: token ? { "X-Admin-Console-Token": token } : {},
      }).catch(() => {});
    },
    getOverview: () =>
      requestJson<AdminOverview>("/api/admin-console/overview", {
        headers: memoryAdminConsoleToken ? { "X-Admin-Console-Token": memoryAdminConsoleToken } : {},
      }),
    listUsers: (q = "", status: "all" | "active" | "banned" = "all") => {
      const params = new URLSearchParams();
      if (q.trim()) params.set("q", q.trim());
      if (status !== "all") params.set("status", status);
      return requestJson<{ users: AdminUserRecord[] }>(`/api/admin-console/users?${params.toString()}`, {
        headers: memoryAdminConsoleToken ? { "X-Admin-Console-Token": memoryAdminConsoleToken } : {},
      });
    },
    syncCloudAccounts: (accounts: CloudRegisteredAccount[]) =>
      requestJson<{ accounts: CloudRegisteredAccount[] }>("/api/admin-console/users/sync-cloud", {
        method: "POST",
        headers: memoryAdminConsoleToken ? { "X-Admin-Console-Token": memoryAdminConsoleToken } : {},
        body: JSON.stringify({ accounts }),
      }),
    getUserDetails: (userId: number) =>
      requestJson<AdminUserDetails>(`/api/admin-console/users/${userId}/details`, {
        headers: memoryAdminConsoleToken ? { "X-Admin-Console-Token": memoryAdminConsoleToken } : {},
      }),
    getConversationMessages: (conversationId: number) =>
      requestJson<{ conversation: AdminConversationSummary; messages: AdminUserMessage[] }>(
        `/api/admin-console/conversations/${conversationId}/messages`,
        {
          headers: memoryAdminConsoleToken ? { "X-Admin-Console-Token": memoryAdminConsoleToken } : {},
        }
      ),
    setUserBan: (userId: number, banned: boolean, reason = "") =>
      requestJson<{ ok: boolean; user_id: number; is_banned: number }>(`/api/admin-console/users/${userId}/ban`, {
        method: "POST",
        headers: memoryAdminConsoleToken ? { "X-Admin-Console-Token": memoryAdminConsoleToken } : {},
        body: JSON.stringify({ banned, reason }),
      }),
    revokeUserSessions: (userId: number) =>
      requestJson<{ ok: boolean }>(`/api/admin-console/users/${userId}/revoke-sessions`, {
        method: "POST",
        headers: memoryAdminConsoleToken ? { "X-Admin-Console-Token": memoryAdminConsoleToken } : {},
      }),
    setUserPlan: (userId: number, plan: UserPlan) =>
      requestJson<{ ok: boolean; user_id: number; plan: UserPlan }>(`/api/admin-console/users/${userId}/plan`, {
        method: "POST",
        headers: memoryAdminConsoleToken ? { "X-Admin-Console-Token": memoryAdminConsoleToken } : {},
        body: JSON.stringify({ plan }),
      }),
    setUserGameStudio: (userId: number, unlocked: boolean) =>
      requestJson<{ ok: boolean; user_id: number; game_studio_unlocked: boolean }>(
        `/api/admin-console/users/${userId}/game-studio`,
        {
          method: "POST",
          headers: memoryAdminConsoleToken ? { "X-Admin-Console-Token": memoryAdminConsoleToken } : {},
          body: JSON.stringify({ unlocked }),
        }
      ),
    setUserOtexCode: (userId: number, unlocked: boolean) =>
      requestJson<{ ok: boolean; user_id: number; otex_code_unlocked: boolean }>(
        `/api/admin-console/users/${userId}/otex-code`,
        {
          method: "POST",
          headers: memoryAdminConsoleToken ? { "X-Admin-Console-Token": memoryAdminConsoleToken } : {},
          body: JSON.stringify({ unlocked }),
        }
      ),
    getPricing: () =>
      requestJson<{ pricing: PricingConfig }>("/api/admin-console/pricing", {
        headers: memoryAdminConsoleToken ? { "X-Admin-Console-Token": memoryAdminConsoleToken } : {},
      }),
    updatePricing: (payload: {
      currency: PricingCurrency;
      price_monthly: number;
      price_yearly: number;
      payment_link: string;
      game_studio_price_monthly?: number;
      game_studio_payment_link?: string;
      billing_note: string;
    }) =>
      requestJson<{ pricing: PricingConfig }>("/api/admin-console/pricing", {
        method: "PUT",
        headers: memoryAdminConsoleToken ? { "X-Admin-Console-Token": memoryAdminConsoleToken } : {},
        body: JSON.stringify(payload),
      }),
    getUpgradeRequests: () =>
      requestJson<{ requests: UpgradeRequestRecord[] }>("/api/admin-console/upgrade-requests", {
        headers: memoryAdminConsoleToken ? { "X-Admin-Console-Token": memoryAdminConsoleToken } : {},
      }),
    resolveUpgradeRequest: (id: number, action: "approve" | "reject", adminNote = "") =>
      requestJson<{ ok: boolean; request: UpgradeRequestRecord }>(`/api/admin-console/upgrade-requests/${id}/resolve`, {
        method: "POST",
        headers: memoryAdminConsoleToken ? { "X-Admin-Console-Token": memoryAdminConsoleToken } : {},
        body: JSON.stringify({ action, admin_note: adminNote }),
      }),
    getActivity: () =>
      requestJson<{ logs: AdminActivityEntry[] }>("/api/admin-console/activity", {
        headers: memoryAdminConsoleToken ? { "X-Admin-Console-Token": memoryAdminConsoleToken } : {},
      }),
    getSupportMessages: () =>
      requestJson<{ messages: SupportMessageRecord[] }>("/api/admin-console/support-messages", {
        headers: memoryAdminConsoleToken ? { "X-Admin-Console-Token": memoryAdminConsoleToken } : {},
      }),
    setSupportMessageStatus: (id: number, status: "open" | "resolved") =>
      requestJson<{ ok: boolean; id: number; status: "open" | "resolved"; resolved_at: string | null }>(
        `/api/admin-console/support-messages/${id}/status`,
        {
          method: "POST",
          headers: memoryAdminConsoleToken ? { "X-Admin-Console-Token": memoryAdminConsoleToken } : {},
          body: JSON.stringify({ status }),
        }
      ),
    deleteSupportMessage: (id: number) =>
      requestJson<{ ok: boolean; deleted: boolean }>(`/api/admin-console/support-messages/${id}`, {
        method: "DELETE",
        headers: memoryAdminConsoleToken ? { "X-Admin-Console-Token": memoryAdminConsoleToken } : {},
      }),
  },

  submitSupportMessage: (payload: { name: string; email: string; subject: string; message: string }) =>
    requestJson<{ ok: boolean; id: number }>("/api/support/messages", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  otex: {
    getStatus: () => requestJson<OtexStatus>("/api/otex/status"),
    listProjects: () => requestJson<{ projects: OtexProject[] }>("/api/otex/projects"),
    createProject: (payload: { name: string; description?: string; stack?: OtexStack; include_starter?: boolean }) =>
      requestJson<{ project: OtexProject; files: OtexProjectFile[] }>("/api/otex/projects", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    generateProject: (payload: { name?: string; stack?: OtexStack; prompt: string }) =>
      requestJson<{ project: OtexProject; files: OtexProjectFile[]; summary: string }>("/api/otex/projects/generate", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    importProject: (payload: {
      name: string;
      description?: string;
      files: Array<{ path: string; content: string }>;
    }) =>
      requestJson<{ project: OtexProject; files: OtexProjectFile[] }>("/api/otex/projects/import", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    listConversations: () => requestJson<{ conversations: OtexConversation[] }>("/api/otex/conversations"),
    createConversation: (payload: { title?: string; project_id?: number | null }) =>
      requestJson<{ conversation: OtexConversation }>("/api/otex/conversations", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    renameConversation: (id: number, payload: { title?: string; project_id?: number | null }) =>
      requestJson<{ conversation: OtexConversation }>(`/api/otex/conversations/${id}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      }),
    deleteConversation: (id: number) =>
      requestJson<{ deleted: boolean; deleted_id: number }>(`/api/otex/conversations/${id}`, {
        method: "DELETE",
      }),
    clearAllConversations: () =>
      requestJson<{ ok: boolean; cleared: boolean; deleted_conversations: number }>("/api/otex/conversations", {
        method: "DELETE",
      }),
    listConversationMessages: (conversationId: number) =>
      requestJson<{ messages: OtexChatMessage[] }>(`/api/otex/conversations/${conversationId}/messages`),
    clearConversationMessages: (conversationId: number) =>
      requestJson<{ cleared: boolean }>(`/api/otex/conversations/${conversationId}/messages`, {
        method: "DELETE",
      }),
    listChatMessages: (projectId: number | null, conversationId?: number | null) => {
      const params = new URLSearchParams();
      if (conversationId) params.set("conversation_id", String(conversationId));
      else if (projectId) params.set("project_id", String(projectId));
      const qs = params.toString();
      return requestJson<{ messages: OtexChatMessage[] }>(`/api/otex/chat/messages${qs ? `?${qs}` : ""}`);
    },
    clearChatMessages: (projectId: number | null, conversationId?: number | null) => {
      const params = new URLSearchParams();
      if (conversationId) params.set("conversation_id", String(conversationId));
      else if (projectId) params.set("project_id", String(projectId));
      const qs = params.toString();
      return requestJson<{ cleared: boolean }>(`/api/otex/chat/messages${qs ? `?${qs}` : ""}`, {
        method: "DELETE",
      });
    },
    sendChat: (
      payload: {
        message: string;
        project_id: number | null;
        conversation_id?: number | null;
        file_ids?: number[];
        intelligence_mode?: OtexIntelligenceMode;
        model?: string;
        auto_apply?: boolean;
        request_id?: string;
      },
      options?: { signal?: AbortSignal }
    ) =>
      requestJson<OtexChatResponse>("/api/otex/chat", {
        method: "POST",
        body: JSON.stringify(payload),
        signal: options?.signal,
      }),
    getModels: () =>
      requestJson<{ configured: boolean; modes: OtexModeConfig[]; models: OtexModelOption[] }>("/api/otex/models"),
    getProject: (projectId: number) =>
      requestJson<{ project: OtexProject; files: OtexProjectFile[] }>(`/api/otex/projects/${projectId}`),
    updateProject: (
      projectId: number,
      payload: { name?: string; description?: string; is_pinned?: boolean; local_path?: string }
    ) =>
      requestJson<{ project: OtexProject }>(`/api/otex/projects/${projectId}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      }),
    getProjectIntelligence: (projectId: number) =>
      requestJson<{ intelligence: OtexProjectIntelligence }>(`/api/otex/projects/${projectId}/intelligence`),
    deleteProject: (projectId: number) =>
      requestJson<{ deleted: boolean }>(`/api/otex/projects/${projectId}`, { method: "DELETE" }),
    saveFile: (projectId: number, path: string, content: string, snapshotReason?: string) =>
      requestJson<{ file: OtexProjectFile }>(`/api/otex/projects/${projectId}/files`, {
        method: "PUT",
        body: JSON.stringify({ path, content, snapshot_reason: snapshotReason }),
      }),
    renameFile: (projectId: number, fileId: number, newPath: string) =>
      requestJson<{ file: OtexProjectFile }>(`/api/otex/projects/${projectId}/files/${fileId}/rename`, {
        method: "POST",
        body: JSON.stringify({ path: newPath }),
      }),
    deleteFile: (projectId: number, fileId: number) =>
      requestJson<{ deleted: boolean }>(`/api/otex/projects/${projectId}/files/${fileId}`, {
        method: "DELETE",
      }),
    listSnapshots: (projectId: number, filePath?: string) => {
      const qs = filePath ? `?path=${encodeURIComponent(filePath)}` : "";
      return requestJson<{ snapshots: OtexFileSnapshot[] }>(`/api/otex/projects/${projectId}/snapshots${qs}`);
    },
    restoreSnapshot: (projectId: number, snapshotId: number) =>
      requestJson<{ restored: boolean; file: OtexProjectFile }>(
        `/api/otex/projects/${projectId}/snapshots/${snapshotId}/restore`,
        { method: "POST" }
      ),
    listTemplates: () => requestJson<{ templates: OtexTemplateSummary[] }>("/api/otex/templates"),
    applyTemplate: (templateId: string, payload: { name?: string; project_id?: number | null }) =>
      requestJson<{ project: OtexProject; files: OtexProjectFile[]; template_id: string }>(
        `/api/otex/templates/${encodeURIComponent(templateId)}/apply`,
        { method: "POST", body: JSON.stringify(payload) }
      ),
    listDocs: () => requestJson<{ docs: OtexGeneratedDoc[] }>("/api/otex/docs"),
    generateDoc: (payload: { format: OtexDocFormat; title: string; content: string; project_id?: number | null }) =>
      requestJson<{ doc: OtexGeneratedDoc }>("/api/otex/docs/generate", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    downloadDoc: async (doc: OtexGeneratedDoc) => {
      const res = await fetch(resolveApiUrl(`/api/otex/docs/${doc.id}/download`), {
        credentials: "include",
        headers: {
          "X-Requested-With": "XMLHttpRequest",
          ...(memoryAuthToken ? { Authorization: `Bearer ${memoryAuthToken}` } : {}),
        },
      });
      if (!res.ok) throw new Error(`Download failed (${res.status})`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = doc.filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
    deleteDoc: (docId: number) =>
      requestJson<{ deleted: boolean }>(`/api/otex/docs/${docId}`, { method: "DELETE" }),
    inspectBinary: (filename: string, contentBase64: string) =>
      requestJson<{ report: OtexBinaryInspection }>("/api/otex/inspect/binary", {
        method: "POST",
        body: JSON.stringify({ filename, content_base64: contentBase64 }),
      }),
    inspectZip: (payload: { content_base64: string; import_as_project?: boolean; name?: string }) =>
      requestJson<{
        entries: Array<{ path: string; size: number; is_dir: boolean }>;
        extractable_count?: number;
        extractable_preview?: Array<{ path: string; size: number }>;
        project?: OtexProject;
        files?: OtexProjectFile[];
      }>("/api/otex/inspect/zip", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    inspectSpreadsheet: (contentBase64: string) =>
      requestJson<{
        sheets: Array<{ name: string; rows: number; columns: string[]; preview: Array<Record<string, unknown>> }>;
      }>("/api/otex/inspect/spreadsheet", {
        method: "POST",
        body: JSON.stringify({ content_base64: contentBase64 }),
      }),
    getSystemTools: () => requestJson<{ tools: OtexSystemTools }>("/api/otex/system/tools"),
    listCommandRuns: (projectId: number) =>
      requestJson<{ runs: OtexCommandRun[] }>(`/api/otex/projects/${projectId}/commands`),
    runCommand: async (
      projectId: number,
      command: string,
      approved = false
    ): Promise<
      | { approval_required: true; command: string; reason: string }
      | { approval_required?: false; run: OtexCommandRun }
    > => {
      const res = await fetch(resolveApiUrl(`/api/otex/projects/${projectId}/commands/run`), {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          "X-Requested-With": "XMLHttpRequest",
          ...(memoryAuthToken ? { Authorization: `Bearer ${memoryAuthToken}` } : {}),
        },
        body: JSON.stringify({ command, approved }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 409 && data && (data as { approval_required?: boolean }).approval_required) {
        return data as { approval_required: true; command: string; reason: string };
      }
      if (!res.ok) {
        throw new Error(String((data as { error?: string }).error || `Command failed (${res.status})`));
      }
      return data as { run: OtexCommandRun };
    },
    stopCommand: (runId: number) =>
      requestJson<{ stopped: boolean }>(`/api/otex/commands/${runId}/stop`, { method: "POST" }),
    skills: {
      list: () => requestJson<{ skills: import("../types").OtexSkill[] }>("/api/otex/skills"),
      get: (id: number) => requestJson<{ skill: import("../types").OtexSkill }>(`/api/otex/skills/${id}`),
      create: async (payload: {
        name?: string;
        description?: string;
        category?: string;
        version?: string;
        tags?: string[];
        keywords?: string[];
        body?: string;
        skill_md?: string;
        confirm_warnings?: boolean;
      }): Promise<
        | { skill: import("../types").OtexSkill; warnings: string[] }
        | import("../types").OtexSkillWarningResponse
      > => {
        const res = await fetch(resolveApiUrl("/api/otex/skills"), {
          method: "POST",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            "X-Requested-With": "XMLHttpRequest",
            ...(memoryAuthToken ? { Authorization: `Bearer ${memoryAuthToken}` } : {}),
          },
          body: JSON.stringify(payload),
        });
        const data = await res.json().catch(() => ({}));
        if (res.status === 409 && (data as { warning_required?: boolean }).warning_required) {
          return data as import("../types").OtexSkillWarningResponse;
        }
        if (!res.ok) throw new Error(String((data as { error?: string }).error || `Request failed (${res.status})`));
        return data as { skill: import("../types").OtexSkill; warnings: string[] };
      },
      import: async (payload: {
        skill_md?: string;
        filename?: string;
        content_base64?: string;
        confirm_warnings?: boolean;
      }): Promise<
        | { skill: import("../types").OtexSkill; warnings: string[] }
        | import("../types").OtexSkillWarningResponse
      > => {
        const res = await fetch(resolveApiUrl("/api/otex/skills/import"), {
          method: "POST",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            "X-Requested-With": "XMLHttpRequest",
            ...(memoryAuthToken ? { Authorization: `Bearer ${memoryAuthToken}` } : {}),
          },
          body: JSON.stringify(payload),
        });
        const data = await res.json().catch(() => ({}));
        if (res.status === 409 && (data as { warning_required?: boolean }).warning_required) {
          return data as import("../types").OtexSkillWarningResponse;
        }
        if (!res.ok) throw new Error(String((data as { error?: string }).error || `Import failed (${res.status})`));
        return data as { skill: import("../types").OtexSkill; warnings: string[] };
      },
      update: (
        id: number,
        payload: { skill_md?: string; is_enabled?: boolean; is_installed?: boolean }
      ) =>
        requestJson<{ skill: import("../types").OtexSkill; warnings: string[] }>(`/api/otex/skills/${id}`, {
          method: "PUT",
          body: JSON.stringify(payload),
        }),
      toggle: (id: number, payload?: { is_enabled?: boolean; is_installed?: boolean }) =>
        requestJson<{ skill: import("../types").OtexSkill }>(`/api/otex/skills/${id}/toggle`, {
          method: "POST",
          body: JSON.stringify(payload || {}),
        }),
      remove: (id: number) =>
        requestJson<{ deleted: boolean; uninstalled?: boolean; id: number }>(`/api/otex/skills/${id}`, {
          method: "DELETE",
        }),
      resetBuiltins: () =>
        requestJson<{ skills: import("../types").OtexSkill[] }>("/api/otex/skills/reset-builtins", {
          method: "POST",
        }),
      match: (payload: { message: string; project_id?: number | null; intelligence_mode?: OtexIntelligenceMode }) =>
        requestJson<{ loaded_skills: import("../types").OtexLoadedSkillInfo[]; total_chars_used: number }>(
          "/api/otex/skills/match",
          {
            method: "POST",
            body: JSON.stringify(payload),
          }
        ),
    },
    assist: (
      projectId: number,
      payload: { prompt: string; action: OtexAssistAction; file_ids: number[] }
    ) =>
      requestJson<OtexAssistResult>(`/api/otex/projects/${projectId}/assist`, {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    audit: (projectId: number, fileIds: number[] = []) =>
      requestJson<OtexAuditReport>(`/api/otex/projects/${projectId}/audit`, {
        method: "POST",
        body: JSON.stringify({ file_ids: fileIds }),
      }),
    exportProject: async (projectId: number, projectName: string) => {
      const res = await fetch(resolveApiUrl(`/api/otex/projects/${projectId}/export`), {
        credentials: "include",
        headers: {
          "X-Requested-With": "XMLHttpRequest",
          ...(memoryAuthToken ? { Authorization: `Bearer ${memoryAuthToken}` } : {}),
        },
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(String((errBody as { error?: string }).error || `Export failed (${res.status})`));
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const slug = projectName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "otex-project";
      a.href = url;
      a.download = `${slug}-otex-bundle.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
    previewProjectExport: (projectId: number) =>
      requestJson<{ preview: import("../types").OtexExportPreview }>(
        `/api/otex/projects/${projectId}/export/preview`
      ),
    exportProjectZipBlob: async (projectId: number, fallbackName: string) => {
      const res = await fetch(resolveApiUrl(`/api/otex/projects/${projectId}/export-zip`), {
        credentials: "include",
        headers: {
          "X-Requested-With": "XMLHttpRequest",
          ...(memoryAuthToken ? { Authorization: `Bearer ${memoryAuthToken}` } : {}),
        },
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(String((errBody as { error?: string }).error || `Export failed (${res.status})`));
      }
      const slug = fallbackName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "otex-project";
      const headerFilename = res.headers.get("X-OTEX-Export-Filename");
      const filename = headerFilename && /^[a-z0-9._-]+\.zip$/i.test(headerFilename) ? headerFilename : `${slug}.zip`;
      const fileCount = Number(res.headers.get("X-OTEX-Export-Files") || 0);
      const excludedCount = Number(res.headers.get("X-OTEX-Export-Excluded") || 0);
      const blob = await res.blob();
      return { blob, filename, fileCount, excludedCount };
    },
  },

  plugins: {
    getStatus: () =>
      requestJson<{
        callback_url: string;
        providers: Record<
          "github" | "canva" | "spotify",
          { configured: boolean; connected: boolean; account_label: string | null; scope?: string | null; updated_at: string | null }
        >;
      }>("/api/plugins/status"),
    getOAuthUrl: (provider: "github" | "canva" | "spotify") =>
      requestJson<{ url: string }>(`/api/plugins/oauth/url?provider=${encodeURIComponent(provider)}`),
    disconnect: (provider: "github" | "canva" | "spotify") =>
      requestJson<{ ok: boolean }>(`/api/plugins/${encodeURIComponent(provider)}/disconnect`, {
        method: "POST",
      }),
    sendGmail: (googleAccessToken: string, payload: { to: string; subject: string; body: string }) =>
      requestJson<{ ok: boolean; id?: string }>("/api/plugins/gmail/send", {
        method: "POST",
        headers: { "X-Google-Access-Token": googleAccessToken },
        body: JSON.stringify(payload),
      }),
    listDriveFiles: (googleAccessToken: string, q = "") =>
      requestJson<{
        files: Array<{ id: string; name: string; mimeType: string; modifiedTime?: string; webViewLink?: string }>;
      }>(`/api/plugins/drive/files${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ""}`, {
        headers: { "X-Google-Access-Token": googleAccessToken },
      }),
    verifyGithub: () =>
      requestJson<{ connected: boolean; account_label: string | null; scopes: string }>("/api/plugins/github/verify"),
    listGithubRepos: () =>
      requestJson<{
        account_label?: string | null;
        scopes?: string;
        repos: Array<{
          id: number;
          name: string;
          full_name: string;
          owner?: { login: string };
          html_url: string;
          private: boolean;
          description: string | null;
          default_branch?: string;
          language?: string | null;
          stargazers_count?: number;
          forks_count?: number;
          open_issues_count?: number;
          updated_at: string;
        }>;
      }>("/api/plugins/github/repos"),
    getGithubRepoInfo: (owner: string, repo: string) =>
      requestJson<{
        repo: {
          id: number;
          name: string;
          full_name: string;
          owner: { login: string };
          private: boolean;
          visibility: string;
          description: string | null;
          default_branch: string;
          language: string | null;
          topics: string[];
          stargazers_count: number;
          forks_count: number;
          open_issues_count: number;
          html_url: string;
          created_at: string;
          updated_at: string;
          pushed_at: string;
        };
      }>(`/api/plugins/github/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`),
    listGithubBranches: (owner: string, repo: string) =>
      requestJson<{
        branches: Array<{ name: string; protected: boolean; commit_sha: string }>;
      }>(`/api/plugins/github/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/branches`),
    listGithubCommits: (owner: string, repo: string, branch?: string) =>
      requestJson<{
        commits: Array<{
          sha: string;
          short_sha: string;
          message: string;
          author_name: string;
          author_login: string | null;
          date: string;
          html_url: string;
        }>;
      }>(
        `/api/plugins/github/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/commits${
          branch?.trim() ? `?branch=${encodeURIComponent(branch.trim())}` : ""
        }`
      ),
    listGithubIssues: (owner: string, repo: string, state: "open" | "closed" | "all" = "open") =>
      requestJson<{
        issues: Array<{
          id: number;
          number: number;
          title: string;
          state: string;
          author_login: string | null;
          comments: number;
          labels: string[];
          created_at: string;
          updated_at: string;
          html_url: string;
        }>;
      }>(`/api/plugins/github/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues?state=${state}`),

    listCanvaDesigns: () =>
      requestJson<{
        designs: Array<{ id: string; title: string; updated_at?: number; urls?: { view_url?: string } }>;
      }>("/api/plugins/canva/designs"),
    getSpotifyRecent: () =>
      requestJson<{
        tracks: Array<{ id: string; name: string; artist: string; album: string; played_at: string; url?: string }>;
      }>("/api/plugins/spotify/recent"),
  },
};


