export const IPC_CHANNELS = {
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

export type DesktopTheme = "charcoal" | "light";

export type DesktopOAuthProvider = "google" | "github" | "discord";

export type DesktopInstallerType =
  | "nsis"
  | "msi"
  | "dmg"
  | "appimage"
  | "deb"
  | "dev"
  | "unknown";

export type DesktopUpdateMode = "auto" | "manual" | "unsupported";

export type DesktopMenuAction =
  | "new-chat"
  | "open-settings"
  | "toggle-theme"
  | "check-updates";

export interface DesktopSettings {
  backendUrl: string;
  theme: DesktopTheme;
  notificationsEnabled: boolean;
  minimizeToTray: boolean;
  launchAtLogin: boolean;
}

export interface DesktopAppInfo {
  name: string;
  version: string;
  platform: NodeJS.Platform;
  arch: string;
  isPackaged: boolean;
  defaultBackendUrl: string;
  githubRepository: string;
  installerType: DesktopInstallerType;
  updateMode: DesktopUpdateMode;
}

export interface DesktopUpdateState {
  status:
    | "idle"
    | "checking"
    | "available"
    | "not-available"
    | "downloading"
    | "downloaded"
    | "error"
    | "unsupported";
  version?: string;
  progress?: number;
  message?: string;
  updateMode?: DesktopUpdateMode;
  installerType?: DesktopInstallerType;
  releaseUrl?: string;
}

export interface DesktopOAuthResult {
  ok: boolean;
  provider: DesktopOAuthProvider;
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
}

export interface DesktopNotificationPayload {
  title: string;
  body: string;
}
