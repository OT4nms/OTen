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
}
