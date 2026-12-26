export {};

type DesktopInstallerType =
  | "nsis"
  | "msi"
  | "dmg"
  | "appimage"
  | "deb"
  | "dev"
  | "unknown";

type DesktopUpdateMode = "auto" | "manual" | "unsupported";

type DesktopOAuthProvider = "google" | "github" | "discord";

interface DesktopUpdateStateType {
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

interface DesktopOAuthResultType {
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

declare global {
  interface Window {
    otenDesktop?: {
      getAppInfo: () => Promise<{
        name: string;
        version: string;
        platform: string;
        arch: string;
        isPackaged: boolean;
        defaultBackendUrl: string;
        githubRepository: string;
        installerType: DesktopInstallerType;
        updateMode: DesktopUpdateMode;
      }>;
      minimizeWindow: () => Promise<boolean>;
      toggleMaximizeWindow: () => Promise<boolean>;
      closeWindow: () => Promise<boolean>;
      isWindowMaximized: () => Promise<boolean>;
      onWindowMaximizedChange: (cb: (maximized: boolean) => void) => () => void;
      getSettings: () => Promise<{
        backendUrl: string;
        theme: "charcoal" | "light";
        notificationsEnabled: boolean;
        minimizeToTray: boolean;
        launchAtLogin: boolean;
      }>;
      updateSettings: (patch: {
        backendUrl?: string;
        theme?: "charcoal" | "light";
        notificationsEnabled?: boolean;
        minimizeToTray?: boolean;
        launchAtLogin?: boolean;
      }) => Promise<{
        backendUrl: string;
        theme: "charcoal" | "light";
        notificationsEnabled: boolean;
        minimizeToTray: boolean;
        launchAtLogin: boolean;
      }>;
      saveAuthToken: (token: string) => Promise<boolean>;
      loadAuthToken: () => Promise<string | null>;
      clearAuthToken: () => Promise<boolean>;
      startDesktopOAuth: (provider: DesktopOAuthProvider) => Promise<{
        started: boolean;
        error?: string;
      }>;
      cancelDesktopOAuth: () => Promise<boolean>;
      onOAuthResult: (cb: (result: DesktopOAuthResultType) => void) => () => void;
      showNotification: (payload: { title: string; body: string }) => Promise<boolean>;
      openExternal: (url: string) => Promise<boolean>;
      checkForUpdates: () => Promise<DesktopUpdateStateType>;
      installUpdate: () => Promise<boolean>;
      getUpdateState: () => Promise<DesktopUpdateStateType>;
      onUpdateState: (cb: (state: DesktopUpdateStateType) => void) => () => void;
      onMenuAction: (
        cb: (action: "new-chat" | "open-settings" | "toggle-theme" | "check-updates") => void
      ) => () => void;
      openProjectFolder?: () => Promise<
        | { canceled: true }
        | {
            canceled: false;
            name: string;
            localPath: string;
            files: Array<{ path: string; content: string; sizeBytes?: number }>;
            totalBytes?: number;
            skipped?: {
              sensitive: number;
              ignored: number;
              binary: number;
              oversized: number;
              limit: number;
              samples: string[];
            };
          }
      >;
      revealProjectFolder?: (localPath: string) => Promise<boolean>;
      saveExportZip?: (payload: {
        filename: string;
        base64: string;
      }) => Promise<
        | { canceled: true }
        | { canceled: false; filePath: string; bytesWritten: number }
      >;
    };
  }
}
