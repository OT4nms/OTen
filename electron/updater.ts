import { app, type BrowserWindow } from "electron";
import { autoUpdater } from "electron-updater";
import fs from "fs";
import path from "path";
import {
  IPC_CHANNELS,
  type DesktopInstallerType,
  type DesktopUpdateMode,
  type DesktopUpdateState,
} from "./ipc/channels";
import { GITHUB_REPOSITORY } from "./store";

export function detectInstallerType(): DesktopInstallerType {
  if (!app.isPackaged) return "dev";
  if (process.platform === "win32") {
    try {
      const exeDir = path.dirname(app.getPath("exe"));
      const entries = fs.readdirSync(exeDir);
      const hasNsisUninstaller = entries.some(
        (name) => /^uninstall.*\.exe$/i.test(name)
      );
      return hasNsisUninstaller ? "nsis" : "msi";
    } catch {
      return "unknown";
    }
  }
  if (process.platform === "darwin") return "dmg";
  if (process.platform === "linux") {
    return process.env.APPIMAGE ? "appimage" : "deb";
  }
  return "unknown";
}

export function getUpdateMode(installerType: DesktopInstallerType): DesktopUpdateMode {
  if (installerType === "dev") return "unsupported";
  if (installerType === "nsis" || installerType === "dmg" || installerType === "appimage") {
    return "auto";
  }
  if (installerType === "msi" || installerType === "deb") {
    return "manual";
  }
  return "unsupported";
}

function getReleasesPageUrl(): string | undefined {
  return GITHUB_REPOSITORY
    ? `https://github.com/${GITHUB_REPOSITORY}/releases/latest`
    : undefined;
}

function compareSemver(a: string, b: string): number {
  const cleanA = a.replace(/^v/i, "").split("-")[0].split(".").map((n) => parseInt(n, 10) || 0);
  const cleanB = b.replace(/^v/i, "").split("-")[0].split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    const diff = (cleanA[i] || 0) - (cleanB[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

const detectedInstaller = detectInstallerType();
const detectedUpdateMode = getUpdateMode(detectedInstaller);

let currentUpdateState: DesktopUpdateState = {
  status: "idle",
  installerType: detectedInstaller,
  updateMode: detectedUpdateMode,
  releaseUrl: getReleasesPageUrl(),
};
let initialized = false;

function broadcast(getWindow: () => BrowserWindow | null, state: DesktopUpdateState) {
  currentUpdateState = {
    ...state,
    installerType: detectedInstaller,
    updateMode: detectedUpdateMode,
    releaseUrl: state.releaseUrl || getReleasesPageUrl(),
  };
  const win = getWindow();
  if (win && !win.isDestroyed()) {
    win.webContents.send(IPC_CHANNELS.UPDATER_STATE, currentUpdateState);
  }
}

export function initAutoUpdater(getWindow: () => BrowserWindow | null): void {
  if (initialized) return;
  initialized = true;

  if (!app.isPackaged) {
    currentUpdateState = {
      status: "unsupported",
      installerType: detectedInstaller,
      updateMode: "unsupported",
      releaseUrl: getReleasesPageUrl(),
      message: "Auto-updates run automatically in packaged desktop releases.",
    };
    return;
  }

  // Windows MSI and Linux .deb installs cannot self-update via electron-updater.
  if (detectedUpdateMode === "manual") {
    currentUpdateState = {
      status: "idle",
      installerType: detectedInstaller,
      updateMode: "manual",
      releaseUrl: getReleasesPageUrl(),
      message:
        detectedInstaller === "msi"
          ? "MSI installs use manual updates. Use the .exe (NSIS) installer for automatic updates."
          : "This package uses manual updates from GitHub Releases.",
    };
    return;
  }

  if (detectedUpdateMode !== "auto") {
    currentUpdateState = {
      status: "unsupported",
      installerType: detectedInstaller,
      updateMode: "unsupported",
      releaseUrl: getReleasesPageUrl(),
      message: "Automatic updates are not available for this package format.",
    };
    return;
  }

  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on("checking-for-update", () => {
    broadcast(getWindow, { status: "checking", message: "Checking for updates..." });
  });

  autoUpdater.on("update-available", (info) => {
    broadcast(getWindow, {
      status: "available",
      version: info.version,
      message: `Downloading OTen ${info.version}...`,
    });
  });

  autoUpdater.on("update-not-available", () => {
    broadcast(getWindow, {
      status: "not-available",
      message: "You are on the latest version.",
    });
  });

  autoUpdater.on("download-progress", (progressObj) => {
    broadcast(getWindow, {
      status: "downloading",
      progress: Math.round(progressObj.percent || 0),
      message: `Downloading update (${Math.round(progressObj.percent || 0)}%)...`,
    });
  });

  autoUpdater.on("update-downloaded", (info) => {
    broadcast(getWindow, {
      status: "downloaded",
      version: info.version,
      progress: 100,
      message: `OTen ${info.version} is ready to install.`,
    });
  });

  autoUpdater.on("error", (err) => {
    broadcast(getWindow, {
      status: "error",
      message: err?.message || "Could not check for updates.",
    });
  });

  // Gentle background check shortly after launch.
  setTimeout(() => {
    void checkForDesktopUpdates(getWindow);
  }, 15_000);
}

export function getUpdateState(): DesktopUpdateState {
  return currentUpdateState;
}

export async function checkForDesktopUpdates(
  getWindow: () => BrowserWindow | null
): Promise<DesktopUpdateState> {
  if (!app.isPackaged) {
    const state: DesktopUpdateState = {
      status: "unsupported",
      message: "Auto-updates run in installed desktop releases built via GitHub Actions.",
    };
    broadcast(getWindow, state);
    return currentUpdateState;
  }

  if (detectedUpdateMode === "manual") {
    const releaseUrl = getReleasesPageUrl();
    if (!GITHUB_REPOSITORY) {
      broadcast(getWindow, {
        status: "unsupported",
        message:
          detectedInstaller === "msi"
            ? "MSI installs do not auto-update. Install the .exe (NSIS) build for automatic updates."
            : "This package format does not support automatic updates.",
      });
      return currentUpdateState;
    }

    broadcast(getWindow, { status: "checking", message: "Checking GitHub Releases..." });
    try {
      const res = await fetch(
        `https://api.github.com/repos/${GITHUB_REPOSITORY}/releases/latest`,
        {
          headers: {
            Accept: "application/vnd.github+json",
            "User-Agent": "OTen-Desktop",
          },
        }
      );
      if (!res.ok) {
        throw new Error(`Release check failed (${res.status}).`);
      }
      const latest = (await res.json()) as { tag_name?: string; html_url?: string };
      const latestVersion = String(latest.tag_name || "").replace(/^v/i, "").trim();
      const targetUrl =
        latest.html_url && latest.html_url.startsWith("https://github.com/")
          ? latest.html_url
          : releaseUrl;

      if (latestVersion && compareSemver(latestVersion, app.getVersion()) > 0) {
        broadcast(getWindow, {
          status: "available",
          version: latestVersion,
          releaseUrl: targetUrl,
          message:
            detectedInstaller === "msi"
              ? `OTen ${latestVersion} is available. Download the new installer from GitHub Releases (or switch to .exe for auto-updates).`
              : `OTen ${latestVersion} is available. Download the latest package from GitHub Releases.`,
        });
      } else {
        broadcast(getWindow, {
          status: "not-available",
          releaseUrl: targetUrl,
          message: "You are on the latest version.",
        });
      }
    } catch (err) {
      broadcast(getWindow, {
        status: "error",
        releaseUrl,
        message: err instanceof Error ? err.message : "Could not check for updates.",
      });
    }
    return currentUpdateState;
  }

  try {
    await autoUpdater.checkForUpdates();
    return currentUpdateState;
  } catch (err) {
    const state: DesktopUpdateState = {
      status: "error",
      message: err instanceof Error ? err.message : "Could not check for updates.",
    };
    broadcast(getWindow, state);
    return currentUpdateState;
  }
}

export function installDownloadedUpdate(): boolean {
  if (
    !app.isPackaged ||
    detectedUpdateMode !== "auto" ||
    currentUpdateState.status !== "downloaded"
  ) {
    return false;
  }
  autoUpdater.quitAndInstall(false, true);
  return true;
}
