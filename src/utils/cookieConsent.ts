import type { CookieConsentChoice, CookieConsentStatus } from "../types";

const CONSENT_COOKIE_NAME = "oten_cookie_consent";
const UI_STATE_KEY = "oten_ui_state_v1";
const SNAPSHOT_FALLBACK_KEY = "oten_workspace_snapshot_fallback_v1";
const SNOW_KEY = "oten_snow_active";
const IDB_NAME = "oten_workspace_db";

let inMemoryConsent: CookieConsentStatus | null = null;

export function readCookieConsentFromDocument(): CookieConsentStatus {
  if (typeof document === "undefined") {
    return inMemoryConsent ?? "unset";
  }
  const cookieString = String(document.cookie || "");
  for (const part of cookieString.split(";")) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    const name = part.slice(0, eq).trim();
    if (name !== CONSENT_COOKIE_NAME) continue;
    const val = decodeURIComponent(part.slice(eq + 1).trim()).toLowerCase();
    if (val === "all" || val === "essential") {
      inMemoryConsent = val;
      return val;
    }
  }
  return inMemoryConsent ?? "unset";
}

export function getEffectiveCookieConsent(serverStatus?: CookieConsentStatus | null): CookieConsentStatus {
  if (serverStatus === "all" || serverStatus === "essential") {
    inMemoryConsent = serverStatus;
    return serverStatus;
  }
  return readCookieConsentFromDocument();
}

export function hasOptionalCookieConsent(serverStatus?: CookieConsentStatus | null): boolean {
  return getEffectiveCookieConsent(serverStatus) === "all";
}

export function setCookieConsentChoiceLocally(choice: CookieConsentChoice): void {
  inMemoryConsent = choice;
  if (typeof document !== "undefined") {
    const isHttps = typeof window !== "undefined" && window.location.protocol === "https:";
    const attrs = [
      `${CONSENT_COOKIE_NAME}=${encodeURIComponent(choice)}`,
      "Path=/",
      `Max-Age=${365 * 24 * 60 * 60}`,
      isHttps ? "SameSite=None" : "SameSite=Lax",
    ];
    if (isHttps) {
      attrs.push("Secure", "Partitioned");
    }
    document.cookie = attrs.join("; ");
  }
  if (choice === "essential") {
    pruneOptionalBrowserStorage();
  }
}

export function pruneOptionalBrowserStorage(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(SNOW_KEY);
    // Remove optional drafts/navigation cache while never touching authentication cookies/state.
    const rawUi = window.localStorage.getItem(UI_STATE_KEY);
    if (rawUi) {
      const parsed = JSON.parse(rawUi) as Record<string, unknown>;
      // Preserve only essential theme preference if needed or clear optional caches completely
      delete parsed.chatDraft;
      delete parsed.gamePromptDraft;
      window.localStorage.setItem(UI_STATE_KEY, JSON.stringify(parsed));
    }
    for (let i = window.localStorage.length - 1; i >= 0; i--) {
      const key = window.localStorage.key(i);
      if (key && key.startsWith(SNAPSHOT_FALLBACK_KEY)) {
        window.localStorage.removeItem(key);
      }
    }
  } catch {
    // Ignore storage quota/access errors
  }

  try {
    if (typeof indexedDB !== "undefined") {
      const req = indexedDB.deleteDatabase(IDB_NAME);
      req.onerror = () => {};
    }
  } catch {
    // Ignore IndexedDB deletion errors
  }
}
