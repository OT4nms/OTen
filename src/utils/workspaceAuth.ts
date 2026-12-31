import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, type User } from "firebase/auth";
import { auth } from "../firebase";

// Minimal Google Workspace scopes requested and approved for OTen Plugins
export const WORKSPACE_SCOPES = [
  "https://www.googleapis.com/auth/gmail.send",
  "https://www.googleapis.com/auth/drive.readonly",
] as const;

const WORKSPACE_AUTH_STORAGE_KEY = "oten_workspace_auth_v1";
const WORKSPACE_HISTORY_STORAGE_KEY = "oten_workspace_history_v1";
// Google OAuth access tokens typically live ~60 minutes; treat as expired at 55 min for safety.
const DEFAULT_TOKEN_TTL_MS = 55 * 60 * 1000;

interface StoredWorkspaceAuth {
  accessToken: string;
  email: string | null;
  expiresAt: number;
}

export interface WorkspaceHistory {
  email: string | null;
  connectedAt: string;
}

export interface WorkspaceAuthSnapshot {
  connected: boolean;
  email: string | null;
  expired: boolean;
  history: WorkspaceHistory | null;
}

function safeReadStorage(key: string): string | null {
  try {
    if (typeof window === "undefined" || !window.localStorage) return null;
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeWriteStorage(key: string, value: string): void {
  try {
    if (typeof window === "undefined" || !window.localStorage) return;
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota/privacy mode errors
  }
}

function safeRemoveStorage(key: string): void {
  try {
    if (typeof window === "undefined" || !window.localStorage) return;
    window.localStorage.removeItem(key);
  } catch {
    // Ignore storage errors
  }
}

function loadStoredWorkspaceAuth(): StoredWorkspaceAuth | null {
  const raw = safeReadStorage(WORKSPACE_AUTH_STORAGE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<StoredWorkspaceAuth>;
    if (!parsed || typeof parsed.accessToken !== "string" || !parsed.accessToken.trim()) {
      safeRemoveStorage(WORKSPACE_AUTH_STORAGE_KEY);
      return null;
    }
    const expiresAt = typeof parsed.expiresAt === "number" ? parsed.expiresAt : 0;
    if (!expiresAt || expiresAt <= Date.now()) {
      safeRemoveStorage(WORKSPACE_AUTH_STORAGE_KEY);
      return null;
    }
    return {
      accessToken: parsed.accessToken,
      email: typeof parsed.email === "string" ? parsed.email : null,
      expiresAt,
    };
  } catch {
    safeRemoveStorage(WORKSPACE_AUTH_STORAGE_KEY);
    return null;
  }
}

function loadWorkspaceHistory(): WorkspaceHistory | null {
  const raw = safeReadStorage(WORKSPACE_HISTORY_STORAGE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<WorkspaceHistory>;
    if (!parsed || typeof parsed.connectedAt !== "string") return null;
    return {
      email: typeof parsed.email === "string" ? parsed.email : null,
      connectedAt: parsed.connectedAt,
    };
  } catch {
    return null;
  }
}

const initialStored = loadStoredWorkspaceAuth();
let cachedWorkspaceToken: string | null = initialStored?.accessToken ?? null;
let cachedWorkspaceEmail: string | null = initialStored?.email ?? null;
let cachedExpiresAt: number = initialStored?.expiresAt ?? 0;
let cachedHistory: WorkspaceHistory | null = loadWorkspaceHistory();
let isConnecting = false;
const listeners = new Set<(state: WorkspaceAuthSnapshot) => void>();

function ensureNotExpired(): void {
  if (cachedWorkspaceToken && cachedExpiresAt && cachedExpiresAt <= Date.now()) {
    cachedWorkspaceToken = null;
    cachedExpiresAt = 0;
    safeRemoveStorage(WORKSPACE_AUTH_STORAGE_KEY);
  }
}

function getSnapshot(): WorkspaceAuthSnapshot {
  ensureNotExpired();
  const connected = Boolean(cachedWorkspaceToken);
  return {
    connected,
    email: cachedWorkspaceEmail ?? cachedHistory?.email ?? null,
    expired: !connected && Boolean(cachedHistory),
    history: cachedHistory,
  };
}

function notify() {
  const snapshot = getSnapshot();
  listeners.forEach((fn) => fn(snapshot));
}

let hadFirebaseUser = Boolean(auth.currentUser);

// Clear client-side access token only when a signed-in Firebase user explicitly signs out
onAuthStateChanged(auth, (user: User | null) => {
  if (user) {
    hadFirebaseUser = true;
    if (cachedWorkspaceToken && !cachedWorkspaceEmail) {
      cachedWorkspaceEmail = user.email || null;
      safeWriteStorage(
        WORKSPACE_AUTH_STORAGE_KEY,
        JSON.stringify({
          accessToken: cachedWorkspaceToken,
          email: cachedWorkspaceEmail,
          expiresAt: cachedExpiresAt || Date.now() + DEFAULT_TOKEN_TTL_MS,
        })
      );
      notify();
    }
    return;
  }
  if (hadFirebaseUser && !isConnecting) {
    hadFirebaseUser = false;
    cachedWorkspaceToken = null;
    cachedWorkspaceEmail = null;
    cachedExpiresAt = 0;
    cachedHistory = null;
    safeRemoveStorage(WORKSPACE_AUTH_STORAGE_KEY);
    safeRemoveStorage(WORKSPACE_HISTORY_STORAGE_KEY);
    notify();
  }
});

export function subscribeWorkspaceAuth(listener: (state: WorkspaceAuthSnapshot) => void): () => void {
  listeners.add(listener);
  listener(getSnapshot());
  return () => {
    listeners.delete(listener);
  };
}

export function getWorkspaceAccessToken(): string | null {
  ensureNotExpired();
  return cachedWorkspaceToken;
}

export function getWorkspaceEmail(): string | null {
  ensureNotExpired();
  return cachedWorkspaceEmail ?? cachedHistory?.email ?? null;
}

export function isWorkspaceTokenExpired(): boolean {
  ensureNotExpired();
  return !cachedWorkspaceToken && Boolean(cachedHistory);
}

export function getWorkspaceHistory(): WorkspaceHistory | null {
  return cachedHistory;
}

export function clearWorkspaceToken(forgetHistory = false): void {
  cachedWorkspaceToken = null;
  cachedWorkspaceEmail = null;
  cachedExpiresAt = 0;
  safeRemoveStorage(WORKSPACE_AUTH_STORAGE_KEY);
  if (forgetHistory) {
    cachedHistory = null;
    safeRemoveStorage(WORKSPACE_HISTORY_STORAGE_KEY);
  }
  notify();
}

export async function disconnectGoogleWorkspace(): Promise<{ revokedRemotely: boolean }> {
  const token = getWorkspaceAccessToken();
  let revokedRemotely = false;
  if (token) {
    try {
      const resp = await fetch("https://oauth2.googleapis.com/revoke", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ token }),
      });
      revokedRemotely = resp.ok;
    } catch {
      revokedRemotely = false;
    }
  }
  clearWorkspaceToken(true);
  return { revokedRemotely };
}

export async function connectGoogleWorkspace(): Promise<{ accessToken: string; email: string | null }> {
  const provider = new GoogleAuthProvider();
  for (const scope of WORKSPACE_SCOPES) {
    provider.addScope(scope);
  }
  provider.setCustomParameters({ prompt: "consent select_account" });

  isConnecting = true;
  try {
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error("Could not retrieve Google Workspace access token. Please allow popups and try again.");
    }
    const token = credential.accessToken;
    const email = result.user.email || null;
    const expiresAt = Date.now() + DEFAULT_TOKEN_TTL_MS;
    const history: WorkspaceHistory = { email, connectedAt: new Date().toISOString() };

    cachedWorkspaceToken = token;
    cachedWorkspaceEmail = email;
    cachedExpiresAt = expiresAt;
    cachedHistory = history;

    safeWriteStorage(WORKSPACE_AUTH_STORAGE_KEY, JSON.stringify({ accessToken: token, email, expiresAt }));
    safeWriteStorage(WORKSPACE_HISTORY_STORAGE_KEY, JSON.stringify(history));
    notify();
    return { accessToken: token, email };
  } finally {
    isConnecting = false;
  }
}
