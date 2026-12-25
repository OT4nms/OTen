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
  GameProject,
  GameScale,
  ModelOption,
  OtexAssistAction,
  OtexAssistResult,
  OtexAuditReport,
  OtexChatMessage,
  OtexChatResponse,
  OtexProject,
  OtexProjectFile,
  OtexStack,
  OtexStatus,
  PricingConfig,
  PricingCurrency,
  QuotaState,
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
    };
    err.status = res.status;
    if (data.no_accounts_yet) err.noAccountsYet = true;
    if (data.upgrade_required) err.upgradeRequired = true;
    throw err;
  }
  return data as T;
}

export interface AuthLoginSuccess extends QuotaState {
  verification_required?: false;
  token: string;
  user: AuthUser;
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
    requestJson<{ deleted: boolean }>(`/api/conversations/${id}`, { method: "DELETE" }),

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
    listChatMessages: (projectId: number | null) =>
      requestJson<{ messages: OtexChatMessage[] }>(
        `/api/otex/chat/messages${projectId ? `?project_id=${projectId}` : ""}`
      ),
    clearChatMessages: (projectId: number | null) =>
      requestJson<{ cleared: boolean }>(
        `/api/otex/chat/messages${projectId ? `?project_id=${projectId}` : ""}`,
        { method: "DELETE" }
      ),
    sendChat: (payload: { message: string; project_id: number | null; file_ids?: number[] }) =>
      requestJson<OtexChatResponse>("/api/otex/chat", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    getProject: (projectId: number) =>
      requestJson<{ project: OtexProject; files: OtexProjectFile[] }>(`/api/otex/projects/${projectId}`),
    deleteProject: (projectId: number) =>
      requestJson<{ deleted: boolean }>(`/api/otex/projects/${projectId}`, { method: "DELETE" }),
    saveFile: (projectId: number, path: string, content: string) =>
      requestJson<{ file: OtexProjectFile }>(`/api/otex/projects/${projectId}/files`, {
        method: "PUT",
        body: JSON.stringify({ path, content }),
      }),
    deleteFile: (projectId: number, fileId: number) =>
      requestJson<{ deleted: boolean }>(`/api/otex/projects/${projectId}/files/${fileId}`, {
        method: "DELETE",
      }),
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
  },
};

