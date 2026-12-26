import { Menu, app, type BrowserWindow, type MenuItemConstructorOptions } from "electron";
import { IPC_CHANNELS, type DesktopMenuAction } from "./ipc/channels";
import { openSafeExternalUrl } from "./security";

function sendMenuAction(win: BrowserWindow | null, action: DesktopMenuAction) {
  if (!win || win.isDestroyed()) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
  win.webContents.send(IPC_CHANNELS.MENU_ACTION, action);
}

export function buildApplicationMenu(
  getWindow: () => BrowserWindow | null,
  onCheckUpdates: () => void,
  onQuit: () => void
): void {
  const isMac = process.platform === "darwin";

  const template: MenuItemConstructorOptions[] = [];

  if (isMac) {
    template.push({
      label: app.name,
      submenu: [
        { role: "about" },
        {
          label: "Check for Updates...",
          click: () => onCheckUpdates(),
        },
        { type: "separator" },
        {
          label: "Settings...",
          accelerator: "CmdOrCtrl+,",
          click: () => sendMenuAction(getWindow(), "open-settings"),
        },
        { type: "separator" },
        { role: "services" },
        { type: "separator" },
        { role: "hide" },
        { role: "hideOthers" },
        { role: "unhide" },
        { type: "separator" },
        { label: `Quit ${app.name}`, accelerator: "CmdOrCtrl+Q", click: onQuit },
      ],
    });
  }

  template.push(
    {
      label: "File",
      submenu: [
        {
          label: "New Chat",
          accelerator: "CmdOrCtrl+N",
          click: () => sendMenuAction(getWindow(), "new-chat"),
        },
        {
          label: "Settings",
          accelerator: "CmdOrCtrl+,",
          click: () => sendMenuAction(getWindow(), "open-settings"),
        },
        { type: "separator" },
        isMac
          ? { role: "close" }
          : { label: "Quit", accelerator: "CmdOrCtrl+Q", click: onQuit },
      ],
    },
    {
      label: "Edit",
      submenu: [
        { role: "undo" },
        { role: "redo" },
        { type: "separator" },
        { role: "cut" },
        { role: "copy" },
        { role: "paste" },
        { role: "selectAll" },
      ],
    },
    {
      label: "View",
      submenu: [
        {
          label: "Toggle Dark / Light Theme",
          accelerator: "CmdOrCtrl+Shift+D",
          click: () => sendMenuAction(getWindow(), "toggle-theme"),
        },
        { type: "separator" },
        { role: "reload" },
        { role: "forceReload" },
        { type: "separator" },
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        { type: "separator" },
        { role: "togglefullscreen" },
        ...(!app.isPackaged ? ([{ type: "separator" }, { role: "toggleDevTools" }] as MenuItemConstructorOptions[]) : []),
      ],
    },
    {
      label: "Window",
      submenu: [
        { role: "minimize" },
        { role: "zoom" },
        ...(isMac
          ? ([{ type: "separator" }, { role: "front" }] as MenuItemConstructorOptions[])
          : ([{ role: "close" }] as MenuItemConstructorOptions[])),
      ],
    },
    {
      label: "Help",
      submenu: [
        {
          label: "Check for Updates",
          click: () => onCheckUpdates(),
        },
        {
          label: "Contact Support",
          click: () => void openSafeExternalUrl("mailto:support.otenai@gmail.com"),
        },
        {
          label: "OTen Discord Community",
          click: () => void openSafeExternalUrl("https://discord.gg/NwC38kt4mu"),
        },
      ],
    }
  );

  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
}
