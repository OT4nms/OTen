import crypto from "crypto";
import type { BrowserWindow } from "electron";
import {
  IPC_CHANNELS,
  type DesktopOAuthProvider,
  type DesktopOAuthResult,
} from "./ipc/channels";
import { isValidBackendUrl, openSafeExternalUrl } from "./security";
import { getDesktopSettings, saveSecureAuthToken } from "./store";

export const OAUTH_PROTOCOL = "oten";
const PENDING_TIMEOUT_MS = 10 * 60 * 1000;

interface PendingDesktopOAuth {
  provider: DesktopOAuthProvider;
  desktopState: string;
  codeVerifier: string;
  backendUrl: string;
  expiresAt: number;
  timer: NodeJS.Timeout;
}

let pendingFlow: PendingDesktopOAuth | null = null;

function base64Url(buf: Buffer): string {
  return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function timingSafeHexEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function clearPendingFlow(): void {
  if (pendingFlow) {
    clearTimeout(pendingFlow.timer);
    pendingFlow = null;
  }
}

function emitResult(getWindow: () => BrowserWindow | null, result: DesktopOAuthResult): void {
  const win = getWindow();
  if (win && !win.isDestroyed()) {
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
    win.webContents.send(IPC_CHANNELS.AUTH_OAUTH_RESULT, result);
  }
}

export function isDesktopOAuthCallbackUrl(rawUrl: string): boolean {
  try {
    const cleaned = rawUrl.trim().replace(/^["']+|["']+$/g, "");
    const parsed = new URL(cleaned);
    return (
      parsed.protocol === `${OAUTH_PROTOCOL}:` &&
      parsed.hostname === "auth" &&
      (parsed.pathname === "/callback" || parsed.pathname === "/callback/")
    );
  } catch {
    return false;
  }
}

export function extractDesktopOAuthCallbackUrl(args: readonly string[]): string | null {
  for (const rawArg of args) {
    if (typeof rawArg !== "string") continue;
    const cleaned = rawArg.trim().replace(/^["']+|["']+$/g, "");
    if (isDesktopOAuthCallbackUrl(cleaned)) {
      return cleaned;
    }
  }
  return null;
}

function formatOAuthErrorMessage(rawError: string): string {
  const trimmed = rawError.trim().slice(0, 240);
  if (/^(access_denied|cancelled|canceled|user_cancelled|user_canceled)$/i.test(trimmed)) {
    return "Sign-in was cancelled.";
  }
  return trimmed || "Sign-in failed. Please try again.";
}

export function cancelDesktopOAuth(getWindow: () => BrowserWindow | null): boolean {
  if (!pendingFlow) return false;
  const provider = pendingFlow.provider;
  clearPendingFlow();
  emitResult(getWindow, {
    ok: false,
    provider,
    error: "Sign-in was cancelled.",
  });
  return true;
}

export async function startDesktopOAuth(
  rawProvider: unknown,
  getWindow: () => BrowserWindow | null
): Promise<{ started: boolean; error?: string }> {
  if (rawProvider !== "google" && rawProvider !== "github" && rawProvider !== "discord") {
    return { started: false, error: "Unsupported sign-in provider." };
  }
  const provider: DesktopOAuthProvider = rawProvider;
  const settings = getDesktopSettings();
  if (!isValidBackendUrl(settings.backendUrl)) {
    return { started: false, error: "Configured backend URL must use HTTPS (or localhost for dev)." };
  }

  clearPendingFlow();

  const desktopState = crypto.randomBytes(32).toString("hex");
  const codeVerifier = base64Url(crypto.randomBytes(32));
  const codeChallenge = base64Url(crypto.createHash("sha256").update(codeVerifier).digest());

  const startUrl = new URL("/api/auth/desktop/start", settings.backendUrl);
  startUrl.searchParams.set("provider", provider);
  startUrl.searchParams.set("challenge", codeChallenge);
  startUrl.searchParams.set("desktop_state", desktopState);

  const timer = setTimeout(() => {
    if (pendingFlow && pendingFlow.desktopState === desktopState) {
      const expiredProvider = pendingFlow.provider;
      clearPendingFlow();
      emitResult(getWindow, {
        ok: false,
        provider: expiredProvider,
        error: "Sign-in timed out. Please try again.",
      });
    }
  }, PENDING_TIMEOUT_MS);

  pendingFlow = {
    provider,
    desktopState,
    codeVerifier,
    backendUrl: settings.backendUrl,
    expiresAt: Date.now() + PENDING_TIMEOUT_MS,
    timer,
  };

  try {
    const opened = await openSafeExternalUrl(startUrl.toString());
    if (!opened) {
      clearPendingFlow();
      return { started: false, error: "Could not open your default browser to sign in." };
    }
    return { started: true };
  } catch {
    clearPendingFlow();
    return { started: false, error: "Could not launch your default browser to sign in." };
  }
}

export async function handleDesktopOAuthCallbackUrl(
  rawUrl: string,
  getWindow: () => BrowserWindow | null
): Promise<boolean> {
  const cleaned = rawUrl.trim().replace(/^["']+|["']+$/g, "");
  if (!isDesktopOAuthCallbackUrl(cleaned)) return false;

  const active = pendingFlow;
  if (!active || active.expiresAt <= Date.now()) {
    clearPendingFlow();
    return true;
  }

  let parsed: URL;
  try {
    parsed = new URL(cleaned);
  } catch {
    return true;
  }

  const incomingState = parsed.searchParams.get("desktop_state") || "";
  const errorMsg = parsed.searchParams.get("error") || "";
  const ticket = parsed.searchParams.get("ticket") || "";

  // Validate desktop_state in constant time before consuming the flow so stray links cannot abort login.
  if (!incomingState || !timingSafeHexEqual(incomingState, active.desktopState)) {
    return true;
  }

  clearPendingFlow();

  if (errorMsg) {
    emitResult(getWindow, {
      ok: false,
      provider: active.provider,
      error: formatOAuthErrorMessage(errorMsg),
    });
    return true;
  }

  if (!ticket || ticket.length < 32 || ticket.length > 256) {
    emitResult(getWindow, {
      ok: false,
      provider: active.provider,
      error: "Invalid sign-in callback ticket. Please try again.",
    });
    return true;
  }

  try {
    const exchangeUrl = new URL("/api/auth/desktop/exchange", active.backendUrl);
    const res = await fetch(exchangeUrl.toString(), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Requested-With": "XMLHttpRequest",
      },
      body: JSON.stringify({
        ticket,
        code_verifier: active.codeVerifier,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      token?: string;
      user?: Record<string, unknown>;
      plan?: string;
      game_studio_unlocked?: boolean;
      daily_limit?: number;
      daily_used?: number;
      tokens_used?: number;
      tokens_limit?: number;
      images_used?: number;
      images_limit?: number;
      error?: string;
    };
    if (!res.ok || !data.token || !data.user) {
      emitResult(getWindow, {
        ok: false,
        provider: active.provider,
        error: data.error || "Could not finish sign-in. Please try again.",
      });
      return true;
    }

    saveSecureAuthToken(data.token);
    emitResult(getWindow, {
      ok: true,
      provider: active.provider,
      token: data.token,
      user: data.user,
      plan: data.plan,
      game_studio_unlocked: data.game_studio_unlocked,
      daily_limit: data.daily_limit,
      daily_used: data.daily_used,
      tokens_used: data.tokens_used,
      tokens_limit: data.tokens_limit,
      images_used: data.images_used,
      images_limit: data.images_limit,
    });
  } catch (err) {
    emitResult(getWindow, {
      ok: false,
      provider: active.provider,
      error: err instanceof Error ? err.message : "Network error completing sign-in.",
    });
  }

  return true;
}
