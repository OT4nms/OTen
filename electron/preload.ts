import { contextBridge, ipcRenderer } from "electron";
import type {
  DesktopAppInfo,
  DesktopMenuAction,
  DesktopNotificationPayload,
  DesktopOAuthProvider,
  DesktopOAuthResult,
  DesktopSettings,
  DesktopUpdateState,
} from "./ipc/channels";

// Inline IPC channel names so the sandboxed preload script has zero local require() calls.
const CHANNELS = {
  APP_GET_INFO: "oten:app:get-info",
  WINDOW_MINIMIZE: "oten:window:minimize",
  WINDOW_MAXIMIZE_TOGGLE: "oten:window:maximize-toggle",
  WINDOW_CLOSE: "oten:window:close",
  WINDOW_IS_MAXIMIZED: "oten:window:is-maximized",
  WINDOW_MAXIMIZED_CHANGED: "oten:window:maximized-changed",
  SETTINGS_GET: "oten:settings:get",
  SETTINGS_UPDATE: "oten:settings:update",
  AUTH_SAVE_TOKEN: "oten:auth:save-token",
  AUTH_LOAD_TOKEN: "oten:auth:load-token",
  AUTH_CLEAR_TOKEN: "oten:auth:clear-token",
  AUTH_START_OAUTH: "oten:auth:start-oauth",
  AUTH_CANCEL_OAUTH: "oten:auth:cancel-oauth",
  AUTH_OAUTH_RESULT: "oten:auth:oauth-result",
  NOTIFICATION_SHOW: "oten:notification:show",
  EXTERNAL_OPEN: "oten:external:open",
  UPDATER_CHECK: "oten:updater:check",
  UPDATER_INSTALL: "oten:updater:install",
  UPDATER_STATE: "oten:updater:state",
  MENU_ACTION: "oten:menu:action",
  PROJECT_OPEN_FOLDER: "oten:project:open-folder",
  PROJECT_REVEAL_FOLDER: "oten:project:reveal-folder",
  PROJECT_SAVE_EXPORT_ZIP: "oten:project:save-export-zip",
} as const;

function subscribe<T>(channel: string, listener: (payload: T) => void): () => void {
  const handler = (_event: Electron.IpcRendererEvent, payload: T) => listener(payload);
  ipcRenderer.on(channel, handler);
  return () => {
    ipcRenderer.removeListener(channel, handler);
  };
}

const api = {
  getAppInfo: (): Promise<DesktopAppInfo> => ipcRenderer.invoke(CHANNELS.APP_GET_INFO),
  minimizeWindow: (): Promise<boolean> => ipcRenderer.invoke(CHANNELS.WINDOW_MINIMIZE),
  toggleMaximizeWindow: (): Promise<boolean> => ipcRenderer.invoke(CHANNELS.WINDOW_MAXIMIZE_TOGGLE),
  closeWindow: (): Promise<boolean> => ipcRenderer.invoke(CHANNELS.WINDOW_CLOSE),
  isWindowMaximized: (): Promise<boolean> => ipcRenderer.invoke(CHANNELS.WINDOW_IS_MAXIMIZED),
  onWindowMaximizedChange: (cb: (maximized: boolean) => void) =>
    subscribe<boolean>(CHANNELS.WINDOW_MAXIMIZED_CHANGED, cb),
  getSettings: (): Promise<DesktopSettings> => ipcRenderer.invoke(CHANNELS.SETTINGS_GET),
  updateSettings: (patch: Partial<DesktopSettings>): Promise<DesktopSettings> =>
    ipcRenderer.invoke(CHANNELS.SETTINGS_UPDATE, patch),
  saveAuthToken: (token: string): Promise<boolean> => ipcRenderer.invoke(CHANNELS.AUTH_SAVE_TOKEN, token),
  loadAuthToken: (): Promise<string | null> => ipcRenderer.invoke(CHANNELS.AUTH_LOAD_TOKEN),
  clearAuthToken: (): Promise<boolean> => ipcRenderer.invoke(CHANNELS.AUTH_CLEAR_TOKEN),
  startDesktopOAuth: (provider: DesktopOAuthProvider): Promise<{ started: boolean; error?: string }> =>
    ipcRenderer.invoke(CHANNELS.AUTH_START_OAUTH, provider),
  cancelDesktopOAuth: (): Promise<boolean> =>
    ipcRenderer.invoke(CHANNELS.AUTH_CANCEL_OAUTH),
  onOAuthResult: (cb: (result: DesktopOAuthResult) => void) =>
    subscribe<DesktopOAuthResult>(CHANNELS.AUTH_OAUTH_RESULT, cb),
  showNotification: (payload: DesktopNotificationPayload): Promise<boolean> =>
    ipcRenderer.invoke(CHANNELS.NOTIFICATION_SHOW, payload),
  openExternal: (url: string): Promise<boolean> => ipcRenderer.invoke(CHANNELS.EXTERNAL_OPEN, url),
  checkForUpdates: (): Promise<DesktopUpdateState> => ipcRenderer.invoke(CHANNELS.UPDATER_CHECK),
  installUpdate: (): Promise<boolean> => ipcRenderer.invoke(CHANNELS.UPDATER_INSTALL),
  getUpdateState: (): Promise<DesktopUpdateState> => ipcRenderer.invoke(CHANNELS.UPDATER_STATE),
  onUpdateState: (cb: (state: DesktopUpdateState) => void) =>
    subscribe<DesktopUpdateState>(CHANNELS.UPDATER_STATE, cb),
  onMenuAction: (cb: (action: DesktopMenuAction) => void) =>
    subscribe<DesktopMenuAction>(CHANNELS.MENU_ACTION, cb),
  openProjectFolder: (): Promise<
    | { canceled: true }
    | { canceled: false; name: string; localPath: string; files: Array<{ path: string; content: string }> }
  > => ipcRenderer.invoke(CHANNELS.PROJECT_OPEN_FOLDER),
  revealProjectFolder: (localPath: string): Promise<boolean> =>
    ipcRenderer.invoke(CHANNELS.PROJECT_REVEAL_FOLDER, localPath),
  saveExportZip: (payload: {
    filename: string;
    base64: string;
  }): Promise<
    | { canceled: true }
    | { canceled: false; filePath: string; bytesWritten: number }
  > => ipcRenderer.invoke(CHANNELS.PROJECT_SAVE_EXPORT_ZIP, payload),
};

contextBridge.exposeInMainWorld("otenDesktop", api);
