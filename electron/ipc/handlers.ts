import { Notification, app, ipcMain, type BrowserWindow, type IpcMainInvokeEvent } from "electron";
import {
  IPC_CHANNELS,
  type DesktopAppInfo,
  type DesktopNotificationPayload,
  type DesktopSettings,
} from "./channels";
import { cancelDesktopOAuth, startDesktopOAuth } from "../oauth";
import { isTrustedIpcEvent, isValidBackendUrl, openSafeExternalUrl } from "../security";
import {
  DEFAULT_BACKEND_URL,
  GITHUB_REPOSITORY,
  clearSecureAuthToken,
  getDesktopSettings,
  loadSecureAuthToken,
  saveSecureAuthToken,
  updateDesktopSettings,
} from "../store";
import {
  checkForDesktopUpdates,
  detectInstallerType,
  getUpdateMode,
  getUpdateState,
  installDownloadedUpdate,
} from "../updater";

function assertTrusted(event: IpcMainInvokeEvent): void {
  if (!isTrustedIpcEvent(event)) {
    throw new Error("Blocked untrusted IPC caller.");
  }
}

function validateSettingsPatch(raw: unknown): Partial<DesktopSettings> {
  if (!raw || typeof raw !== "object") return {};
  const input = raw as Record<string, unknown>;
  const patch: Partial<DesktopSettings> = {};

  if (typeof input.backendUrl === "string" && isValidBackendUrl(input.backendUrl)) {
    patch.backendUrl = input.backendUrl.trim().replace(/\/+$/, "");
  }
  if (input.theme === "charcoal" || input.theme === "light") {
    patch.theme = input.theme;
  }
  if (typeof input.notificationsEnabled === "boolean") {
    patch.notificationsEnabled = input.notificationsEnabled;
  }
  if (typeof input.minimizeToTray === "boolean") {
    patch.minimizeToTray = input.minimizeToTray;
  }
  if (typeof input.launchAtLogin === "boolean") {
    patch.launchAtLogin = input.launchAtLogin;
  }
  return patch;
}

export function registerIpcHandlers(getWindow: () => BrowserWindow | null): void {
  const installerType = detectInstallerType();
  const updateMode = getUpdateMode(installerType);

  ipcMain.handle(IPC_CHANNELS.APP_GET_INFO, (event): DesktopAppInfo => {
    assertTrusted(event);
    return {
      name: app.name || "OTen",
      version: app.getVersion(),
      platform: process.platform,
      arch: process.arch,
      isPackaged: app.isPackaged,
      defaultBackendUrl: DEFAULT_BACKEND_URL,
      githubRepository: GITHUB_REPOSITORY,
      installerType,
      updateMode,
    };
  });

  ipcMain.handle(IPC_CHANNELS.WINDOW_MINIMIZE, (event) => {
    assertTrusted(event);
    getWindow()?.minimize();
    return true;
  });

  ipcMain.handle(IPC_CHANNELS.WINDOW_MAXIMIZE_TOGGLE, (event) => {
    assertTrusted(event);
    const win = getWindow();
    if (!win) return false;
    if (win.isMaximized()) {
      win.unmaximize();
      return false;
    }
    win.maximize();
    return true;
  });

  ipcMain.handle(IPC_CHANNELS.WINDOW_CLOSE, (event) => {
    assertTrusted(event);
    getWindow()?.close();
    return true;
  });

  ipcMain.handle(IPC_CHANNELS.WINDOW_IS_MAXIMIZED, (event) => {
    assertTrusted(event);
    return Boolean(getWindow()?.isMaximized());
  });

  ipcMain.handle(IPC_CHANNELS.SETTINGS_GET, (event) => {
    assertTrusted(event);
    return getDesktopSettings();
  });

  ipcMain.handle(IPC_CHANNELS.SETTINGS_UPDATE, (event, rawPatch: unknown) => {
    assertTrusted(event);
    const patch = validateSettingsPatch(rawPatch);
    return updateDesktopSettings(patch);
  });

  ipcMain.handle(IPC_CHANNELS.AUTH_SAVE_TOKEN, (event, rawToken: unknown) => {
    assertTrusted(event);
    if (typeof rawToken !== "string") return false;
    const trimmed = rawToken.trim();
    if (trimmed.length < 8 || trimmed.length > 2048 || /\s/.test(trimmed)) {
      return false;
    }
    saveSecureAuthToken(trimmed);
    return true;
  });

  ipcMain.handle(IPC_CHANNELS.AUTH_LOAD_TOKEN, (event) => {
    assertTrusted(event);
    return loadSecureAuthToken();
  });

  ipcMain.handle(IPC_CHANNELS.AUTH_CLEAR_TOKEN, (event) => {
    assertTrusted(event);
    clearSecureAuthToken();
    return true;
  });

  ipcMain.handle(IPC_CHANNELS.AUTH_START_OAUTH, async (event, rawProvider: unknown) => {
    assertTrusted(event);
    if (rawProvider !== "google" && rawProvider !== "github" && rawProvider !== "discord") {
      return { started: false, error: "Unsupported sign-in provider." };
    }
    return startDesktopOAuth(rawProvider, getWindow);
  });

  ipcMain.handle(IPC_CHANNELS.AUTH_CANCEL_OAUTH, (event) => {
    assertTrusted(event);
    return cancelDesktopOAuth(getWindow);
  });

  ipcMain.handle(IPC_CHANNELS.NOTIFICATION_SHOW, (event, raw: unknown) => {
    assertTrusted(event);
    const settings = getDesktopSettings();
    if (!settings.notificationsEnabled) return false;
    if (!Notification.isSupported()) return false;
    if (!raw || typeof raw !== "object") return false;
    const payload = raw as Partial<DesktopNotificationPayload>;
    const title = String(payload.title || "OTen").trim().slice(0, 80);
    const body = String(payload.body || "").trim().slice(0, 240);
    if (!body) return false;

    const notification = new Notification({ title, body });
    notification.on("click", () => {
      const win = getWindow();
      if (!win || win.isDestroyed()) return;
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
    });
    notification.show();
    return true;
  });

  ipcMain.handle(IPC_CHANNELS.EXTERNAL_OPEN, async (event, rawUrl: unknown) => {
    assertTrusted(event);
    if (typeof rawUrl !== "string") return false;
    return openSafeExternalUrl(rawUrl);
  });

  ipcMain.handle(IPC_CHANNELS.UPDATER_CHECK, async (event) => {
    assertTrusted(event);
    return checkForDesktopUpdates(getWindow);
  });

  ipcMain.handle(IPC_CHANNELS.UPDATER_INSTALL, (event) => {
    assertTrusted(event);
    return installDownloadedUpdate();
  });

  ipcMain.handle(IPC_CHANNELS.UPDATER_STATE, (event) => {
    assertTrusted(event);
    return getUpdateState();
  });

  ipcMain.handle(IPC_CHANNELS.PROJECT_OPEN_FOLDER, async (event) => {
    assertTrusted(event);
    const { dialog } = await import("electron");
    const fs = await import("fs");
    const path = await import("path");
    const win = getWindow();
    const dialogOpts: Electron.OpenDialogOptions = {
      title: "Open Project Folder in OTEX Code",
      properties: ["openDirectory"],
    };
    const res = win ? await dialog.showOpenDialog(win, dialogOpts) : await dialog.showOpenDialog(dialogOpts);
    if (res.canceled || !res.filePaths[0]) {
      return { canceled: true as const };
    }
    const rootDir = path.resolve(res.filePaths[0]);
    const name = path.basename(rootDir) || "Local Project";
    const ignored = new Set([
      "node_modules", ".git", "dist", "build", ".next", ".nuxt", ".svelte-kit", ".cache",
      "__pycache__", ".venv", "venv", "coverage", "release", "target", "bin", "obj",
      ".ssh", ".aws", ".kube", ".gnupg", ".terraform", ".parcel-cache", ".turbo",
    ]);
    const binaryRe = /\.(png|jpe?g|gif|webp|ico|bmp|tiff?|pdf|zip|tar|gz|bz2|xz|7z|rar|exe|dll|so|dylib|apk|ipa|dmg|msi|mp3|mp4|wav|ogg|flac|mov|avi|webm|woff2?|ttf|otf|eot|db|sqlite3?|class|o|a|pyc|pyo|wasm)$/i;
    const sensitiveFileRe =
      /^(?:\.env(?:\..+)?|.*\.env|\.npmrc|\.pypirc|\.netrc|\.git-credentials|\.htpasswd|id_rsa(?:\..+)?|id_ed25519(?:\..+)?|id_ecdsa(?:\..+)?|id_dsa(?:\..+)?|credentials\.json|secrets?\.(?:json|ya?ml|toml|ini|cfg|conf|txt|xml)|service-account.*\.json|firebase-adminsdk.*\.json|google-services\.json|googleservice-info\.plist|token\.json|.*\.pem|.*\.key|.*\.p12|.*\.pfx|.*\.jks|.*\.keystore|.*\.ppk|.*\.kdbx|.*\.tfvars|.*\.tfstate(?:\..+)?)$/i;
    const sensitiveHintRe =
      /(?:^|[-_.])(secret|secrets|credential|credentials|private[-_]?key|api[-_]?key|auth[-_]?token|access[-_]?token)(?:[-_.]|$)/i;
    const configExtRe = /\.(json|ya?ml|toml|ini|cfg|conf|txt|xml|properties)$/i;
    const MAX_FILES = 100;
    const MAX_FILE_BYTES = 256 * 1024;
    const MAX_TOTAL_BYTES = 4 * 1024 * 1024;

    const files: Array<{ path: string; content: string; sizeBytes: number }> = [];
    const skipped = { sensitive: 0, ignored: 0, binary: 0, oversized: 0, limit: 0, samples: [] as string[] };
    let totalBytes = 0;

    const addSkip = (kind: "sensitive" | "ignored" | "binary" | "oversized" | "limit", label: string) => {
      skipped[kind] += 1;
      if (skipped.samples.length < 18) {
        const tag = kind === "oversized" ? "too large" : kind;
        skipped.samples.push(`${label} (${tag})`);
      }
    };

    const walk = (dir: string, depth: number) => {
      if (depth > 8) return;
      let entries: import("fs").Dirent[];
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        const full = path.resolve(dir, entry.name);
        if (!full.startsWith(rootDir + path.sep)) continue;
        const rel = path.relative(rootDir, full).replace(/\\/g, "/");
        // Never follow symlinks to avoid escaping the selected folder
        if (entry.isSymbolicLink()) {
          addSkip("ignored", rel);
          continue;
        }
        if (entry.isDirectory()) {
          if (ignored.has(entry.name)) {
            addSkip("ignored", `${rel}/`);
            continue;
          }
          walk(full, depth + 1);
        } else if (entry.isFile()) {
          if (
            sensitiveFileRe.test(entry.name) ||
            (configExtRe.test(entry.name) && sensitiveHintRe.test(entry.name))
          ) {
            addSkip("sensitive", rel);
            continue;
          }
          if (binaryRe.test(entry.name)) {
            addSkip("binary", rel);
            continue;
          }
          if (files.length >= MAX_FILES) {
            addSkip("limit", rel);
            continue;
          }
          try {
            const stat = fs.statSync(full);
            if (stat.size === 0 || stat.size > MAX_FILE_BYTES) {
              addSkip("oversized", rel);
              continue;
            }
            if (totalBytes + stat.size > MAX_TOTAL_BYTES) {
              addSkip("limit", rel);
              continue;
            }
            const buf = fs.readFileSync(full);
            if (buf.includes(0)) {
              addSkip("binary", rel);
              continue;
            }
            files.push({ path: rel, content: buf.toString("utf-8"), sizeBytes: stat.size });
            totalBytes += stat.size;
          } catch {
            // Skip unreadable files
          }
        }
      }
    };

    walk(rootDir, 0);
    files.sort((a, b) => a.path.localeCompare(b.path));
    return { canceled: false as const, name, localPath: rootDir, files, totalBytes, skipped };
  });

  ipcMain.handle(IPC_CHANNELS.PROJECT_REVEAL_FOLDER, async (event, rawPath: unknown) => {
    assertTrusted(event);
    if (typeof rawPath !== "string" || !rawPath.trim()) return false;
    const fs = await import("fs");
    const path = await import("path");
    const { shell } = await import("electron");
    const resolved = path.resolve(rawPath.trim());
    if (!fs.existsSync(resolved)) return false;
    const errMsg = await shell.openPath(resolved);
    return errMsg === "";
  });

  ipcMain.handle(
    IPC_CHANNELS.PROJECT_SAVE_EXPORT_ZIP,
    async (event, payload: { filename?: unknown; base64?: unknown }) => {
      assertTrusted(event);
      const { dialog } = await import("electron");
      const fs = await import("fs");
      const path = await import("path");

      const rawName = typeof payload?.filename === "string" ? path.basename(payload.filename.trim()) : "otex-project.zip";
      const safeName = /^[a-zA-Z0-9._-]+\.zip$/i.test(rawName) ? rawName : "otex-project.zip";
      if (typeof payload?.base64 !== "string" || payload.base64.length === 0) {
        throw new Error("Missing ZIP export payload.");
      }
      const buffer = Buffer.from(payload.base64, "base64");
      if (buffer.byteLength === 0 || buffer.byteLength > 50 * 1024 * 1024) {
        throw new Error("Export archive size is invalid or exceeds the 50 MB desktop limit.");
      }

      const win = getWindow();
      const saveOpts: Electron.SaveDialogOptions = {
        title: "Export Project ZIP",
        defaultPath: safeName,
        filters: [{ name: "ZIP Archive", extensions: ["zip"] }],
      };
      const res = win ? await dialog.showSaveDialog(win, saveOpts) : await dialog.showSaveDialog(saveOpts);
      if (res.canceled || !res.filePath) {
        return { canceled: true as const };
      }
      const targetPath = path.resolve(res.filePath);
      fs.writeFileSync(targetPath, buffer);
      return {
        canceled: false as const,
        filePath: targetPath,
        bytesWritten: buffer.byteLength,
      };
    }
  );
}
