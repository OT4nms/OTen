import { useCallback, useEffect, useState } from "react";

export type DesktopRuntimeTheme = "charcoal" | "light";

export type DesktopInstallerType =
  | "nsis"
  | "msi"
  | "dmg"
  | "appimage"
  | "deb"
  | "dev"
  | "unknown";

export type DesktopUpdateMode = "auto" | "manual" | "unsupported";

export interface DesktopAppInfoState {
  name: string;
  version: string;
  platform: string;
  arch: string;
  isPackaged: boolean;
  defaultBackendUrl: string;
  githubRepository: string;
  installerType: DesktopInstallerType;
  updateMode: DesktopUpdateMode;
}

export interface DesktopSettingsState {
  backendUrl: string;
  theme: DesktopRuntimeTheme;
  notificationsEnabled: boolean;
  minimizeToTray: boolean;
  launchAtLogin: boolean;
}

export interface DesktopUpdateStateView {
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

export function isElectronDesktop(): boolean {
  return typeof window !== "undefined" && Boolean(window.otenDesktop);
}

export function sendDesktopNotification(title: string, body: string): void {
  if (typeof window === "undefined") return;
  if (document.hasFocus() && document.visibilityState === "visible") return;
  if (window.otenDesktop) {
    void window.otenDesktop.showNotification({ title, body }).catch(() => {});
    return;
  }
}

export function useDesktop() {
  const isDesktop = isElectronDesktop();
  const [info, setInfo] = useState<DesktopAppInfoState | null>(null);
  const [settings, setSettings] = useState<DesktopSettingsState | null>(null);
  const [isMaximized, setIsMaximized] = useState(false);
  const [updateState, setUpdateState] = useState<DesktopUpdateStateView>({ status: "idle" });

  useEffect(() => {
    const bridge = window.otenDesktop;
    if (!bridge) return;
    let active = true;

    void bridge.getAppInfo().then((data) => {
      if (active) setInfo(data);
    }).catch(() => {});

    void bridge.getSettings().then((data) => {
      if (active) setSettings(data);
    }).catch(() => {});

    void bridge.isWindowMaximized().then((max) => {
      if (active) setIsMaximized(max);
    }).catch(() => {});

    void bridge.getUpdateState().then((st) => {
      if (active) setUpdateState(st);
    }).catch(() => {});

    const unsubMax = bridge.onWindowMaximizedChange((max) => {
      setIsMaximized(max);
    });
    const unsubUpdate = bridge.onUpdateState((st) => {
      setUpdateState(st);
    });

    return () => {
      active = false;
      unsubMax();
      unsubUpdate();
    };
  }, []);

  const updateDesktopSettings = useCallback(async (patch: Partial<DesktopSettingsState>) => {
    const bridge = window.otenDesktop;
    if (!bridge) return null;
    const next = await bridge.updateSettings(patch);
    setSettings(next);
    return next;
  }, []);

  const checkForUpdates = useCallback(async () => {
    const bridge = window.otenDesktop;
    if (!bridge) return null;
    const next = await bridge.checkForUpdates();
    setUpdateState(next);
    return next;
  }, []);

  const installUpdate = useCallback(async () => {
    const bridge = window.otenDesktop;
    if (!bridge) return false;
    return bridge.installUpdate();
  }, []);

  return {
    isDesktop,
    info,
    settings,
    isMaximized,
    updateState,
    updateDesktopSettings,
    checkForUpdates,
    installUpdate,
    minimizeWindow: () => window.otenDesktop?.minimizeWindow(),
    toggleMaximizeWindow: () => window.otenDesktop?.toggleMaximizeWindow(),
    closeWindow: () => window.otenDesktop?.closeWindow(),
    cancelDesktopOAuth: () => window.otenDesktop?.cancelDesktopOAuth(),
  };
}
