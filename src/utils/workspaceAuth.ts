import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, type User } from "firebase/auth";
import { auth } from "../firebase";

// Minimal Google Workspace scopes requested and approved for OTen Plugins
export const WORKSPACE_SCOPES = [
  "https://www.googleapis.com/auth/gmail.send",
  "https://www.googleapis.com/auth/drive.readonly",
] as const;

let cachedWorkspaceToken: string | null = null;
let cachedWorkspaceEmail: string | null = null;
let isConnecting = false;
const listeners = new Set<(state: { connected: boolean; email: string | null }) => void>();

function notify() {
  const snapshot = { connected: Boolean(cachedWorkspaceToken), email: cachedWorkspaceEmail };
  listeners.forEach((fn) => fn(snapshot));
}

// Clear in-memory access token whenever the user signs out of Firebase
onAuthStateChanged(auth, (user: User | null) => {
  if (!user && !isConnecting) {
    cachedWorkspaceToken = null;
    cachedWorkspaceEmail = null;
    notify();
  } else if (user && cachedWorkspaceToken && !cachedWorkspaceEmail) {
    cachedWorkspaceEmail = user.email || null;
    notify();
  }
});

export function subscribeWorkspaceAuth(
  listener: (state: { connected: boolean; email: string | null }) => void
): () => void {
  listeners.add(listener);
  listener({ connected: Boolean(cachedWorkspaceToken), email: cachedWorkspaceEmail });
  return () => {
    listeners.delete(listener);
  };
}

export function getWorkspaceAccessToken(): string | null {
  return cachedWorkspaceToken;
}

export function getWorkspaceEmail(): string | null {
  return cachedWorkspaceEmail;
}

export function clearWorkspaceToken(): void {
  cachedWorkspaceToken = null;
  cachedWorkspaceEmail = null;
  notify();
}

export async function disconnectGoogleWorkspace(): Promise<{ revokedRemotely: boolean }> {
  const token = cachedWorkspaceToken;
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
  clearWorkspaceToken();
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
    cachedWorkspaceToken = credential.accessToken;
    cachedWorkspaceEmail = result.user.email || null;
    notify();
    return { accessToken: cachedWorkspaceToken, email: cachedWorkspaceEmail };
  } finally {
    isConnecting = false;
  }
}
