import { Menu, Tray, app, nativeImage, type BrowserWindow } from "electron";
import path from "path";
import { IPC_CHANNELS, type DesktopMenuAction } from "./ipc/channels";

let trayInstance: Tray | null = null;

function resolveTrayIconPath(): string {
  const candidates = app.isPackaged
    ? [
        path.join(process.resourcesPath, "assets", "pwa-192x192.png"),
        path.join(app.getAppPath(), "dist", "pwa-192x192.png"),
      ]
    : [
        path.join(app.getAppPath(), "public", "pwa-192x192.png"),
        path.join(app.getAppPath(), "dist", "pwa-192x192.png"),
      ];
  return candidates[0];
}

export function createSystemTray(
  getWindow: () => BrowserWindow | null,
  onAction: (action: DesktopMenuAction) => void,
  onQuit: () => void
): Tray | null {
  if (trayInstance) return trayInstance;

  try {
    const rawIcon = nativeImage.createFromPath(resolveTrayIconPath());
    const icon = rawIcon.isEmpty()
      ? nativeImage.createEmpty()
      : rawIcon.resize({ width: 18, height: 18 });

    const tray = new Tray(icon);
    tray.setToolTip("OTen — AI Workspace");

    const showWindow = () => {
      const win = getWindow();
      if (!win || win.isDestroyed()) return;
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
    };

    const contextMenu = Menu.buildFromTemplate([
      {
        label: "Open OTen",
        click: showWindow,
      },
      {
        label: "New Chat",
        click: () => {
          showWindow();
          onAction("new-chat");
        },
      },
      {
        label: "Settings",
        click: () => {
          showWindow();
          onAction("open-settings");
        },
      },
      {
        label: "Toggle Dark / Light Theme",
        click: () => {
          const win = getWindow();
          if (win && !win.isDestroyed()) {
            win.webContents.send(IPC_CHANNELS.MENU_ACTION, "toggle-theme");
          }
        },
      },
      { type: "separator" },
      {
        label: "Quit OTen",
        click: onQuit,
      },
    ]);

    tray.setContextMenu(contextMenu);
    tray.on("click", () => {
      const win = getWindow();
      if (!win || win.isDestroyed()) return;
      if (win.isVisible() && win.isFocused()) {
        win.hide();
      } else {
        showWindow();
      }
    });

    trayInstance = tray;
    return tray;
  } catch {
    return null;
  }
}

export function destroySystemTray(): void {
  if (trayInstance) {
    trayInstance.destroy();
    trayInstance = null;
  }
}
