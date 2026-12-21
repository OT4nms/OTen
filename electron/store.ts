import { app, safeStorage } from "electron";
import fs from "fs";
import path from "path";
import type { DesktopSettings, DesktopTheme } from "./ipc/channels";
import { isValidBackendUrl } from "./security";

const FALLBACK_BACKEND_URL =
  "https://ais-pre-3lj62ahtz2d7rhpwbg5djr-318798534915.europe-west1.run.app";

interface BakedRuntimeConfig {
  defaultBackendUrl?: string;
  githubRepository?: string;
}

function loadBakedRuntimeConfig(): BakedRuntimeConfig {
  try {
    const configPath = path.join(__dirname, "runtime-config.json");
    if (!fs.existsSync(configPath)) return {};
    const parsed = JSON.parse(fs.readFileSync(configPath, "utf8")) as BakedRuntimeConfig;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

const BAKED_CONFIG = loadBakedRuntimeConfig();

export const DEFAULT_BACKEND_URL = (() => {
  const envUrl = process.env.OTEN_BACKEND_URL?.trim();
  if (envUrl && isValidBackendUrl(envUrl)) {
    return envUrl.replace(/\/+$/, "");
  }
  const bakedUrl = BAKED_CONFIG.defaultBackendUrl?.trim();
  if (bakedUrl && isValidBackendUrl(bakedUrl)) {
    return bakedUrl.replace(/\/+$/, "");
  }
  return FALLBACK_BACKEND_URL;
})();

export const GITHUB_REPOSITORY = (() => {
  const raw = String(
    process.env.OTEN_GITHUB_REPOSITORY || BAKED_CONFIG.githubRepository || ""
  ).trim();
  return /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(raw) ? raw : "";
})();

interface PersistedDesktopFile {
  settings?: Partial<DesktopSettings>;
  authTokenEncrypted?: string;
}

function getStorePath(): string {
  return path.join(app.getPath("userData"), "oten-desktop-store.json");
}

function readRawStore(): PersistedDesktopFile {
  try {
    const filePath = getStorePath();
    if (!fs.existsSync(filePath)) return {};
    const raw = fs.readFileSync(filePath, "utf8");
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as PersistedDesktopFile) : {};
  } catch {
    return {};
  }
}

function writeRawStore(data: PersistedDesktopFile): void {
  const filePath = getStorePath();
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${filePath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), { encoding: "utf8", mode: 0o600 });
  fs.renameSync(tmpPath, filePath);
}

function sanitizeTheme(value: unknown): DesktopTheme {
  return value === "light" ? "light" : "charcoal";
}

export function getDesktopSettings(): DesktopSettings {
  const raw = readRawStore().settings || {};
  const backendUrl =
    typeof raw.backendUrl === "string" && isValidBackendUrl(raw.backendUrl)
      ? raw.backendUrl.trim().replace(/\/+$/, "")
      : DEFAULT_BACKEND_URL;

  return {
    backendUrl,
    theme: sanitizeTheme(raw.theme),
    notificationsEnabled: raw.notificationsEnabled !== false,
    minimizeToTray: raw.minimizeToTray !== false,
    launchAtLogin: Boolean(raw.launchAtLogin),
  };
}

export function updateDesktopSettings(patch: Partial<DesktopSettings>): DesktopSettings {
  const current = getDesktopSettings();
  const next: DesktopSettings = {
    backendUrl:
      typeof patch.backendUrl === "string" && isValidBackendUrl(patch.backendUrl)
        ? patch.backendUrl.trim().replace(/\/+$/, "")
        : current.backendUrl,
    theme: patch.theme !== undefined ? sanitizeTheme(patch.theme) : current.theme,
    notificationsEnabled:
      typeof patch.notificationsEnabled === "boolean"
        ? patch.notificationsEnabled
        : current.notificationsEnabled,
    minimizeToTray:
      typeof patch.minimizeToTray === "boolean"
        ? patch.minimizeToTray
        : current.minimizeToTray,
    launchAtLogin:
      typeof patch.launchAtLogin === "boolean"
        ? patch.launchAtLogin
        : current.launchAtLogin,
  };

  const store = readRawStore();
  store.settings = next;
  writeRawStore(store);

  if (typeof patch.launchAtLogin === "boolean" && app.isPackaged) {
    try {
      app.setLoginItemSettings({ openAtLogin: next.launchAtLogin });
    } catch {
      // Unsupported on some Linux desktops
    }
  }

  return next;
}

export function saveSecureAuthToken(token: string): void {
  const cleaned = String(token || "").trim();
  if (!cleaned || cleaned.length > 2048) return;
  const store = readRawStore();

  if (safeStorage.isEncryptionAvailable()) {
    store.authTokenEncrypted = safeStorage.encryptString(cleaned).toString("base64");
  } else {
    // Never write plaintext session tokens to disk when OS keyring is unavailable.
    delete store.authTokenEncrypted;
  }
  writeRawStore(store);
}

export function loadSecureAuthToken(): string | null {
  const store = readRawStore();
  if (!store.authTokenEncrypted) return null;
  if (!safeStorage.isEncryptionAvailable()) return null;
  try {
    const buf = Buffer.from(store.authTokenEncrypted, "base64");
    const decrypted = safeStorage.decryptString(buf);
    return decrypted && decrypted.length <= 2048 ? decrypted : null;
  } catch {
    return null;
  }
}

export function clearSecureAuthToken(): void {
  const store = readRawStore();
  delete store.authTokenEncrypted;
  writeRawStore(store);
}
