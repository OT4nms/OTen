"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.createSystemTray = createSystemTray;
exports.destroySystemTray = destroySystemTray;
const electron_1 = require("electron");
const path_1 = __importDefault(require("path"));
const channels_1 = require("./ipc/channels");
let trayInstance = null;
function resolveTrayIconPath() {
    const candidates = electron_1.app.isPackaged
        ? [
            path_1.default.join(process.resourcesPath, "assets", "pwa-192x192.png"),
            path_1.default.join(electron_1.app.getAppPath(), "dist", "pwa-192x192.png"),
        ]
        : [
            path_1.default.join(electron_1.app.getAppPath(), "public", "pwa-192x192.png"),
            path_1.default.join(electron_1.app.getAppPath(), "dist", "pwa-192x192.png"),
        ];
    return candidates[0];
}
function createSystemTray(getWindow, onAction, onQuit) {
    if (trayInstance)
        return trayInstance;
    try {
        const rawIcon = electron_1.nativeImage.createFromPath(resolveTrayIconPath());
        const icon = rawIcon.isEmpty()
            ? electron_1.nativeImage.createEmpty()
            : rawIcon.resize({ width: 18, height: 18 });
        const tray = new electron_1.Tray(icon);
        tray.setToolTip("OTen — AI Workspace");
        const showWindow = () => {
            const win = getWindow();
            if (!win || win.isDestroyed())
                return;
            if (win.isMinimized())
                win.restore();
            win.show();
            win.focus();
        };
        const contextMenu = electron_1.Menu.buildFromTemplate([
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
                        win.webContents.send(channels_1.IPC_CHANNELS.MENU_ACTION, "toggle-theme");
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
            if (!win || win.isDestroyed())
                return;
            if (win.isVisible() && win.isFocused()) {
                win.hide();
            }
            else {
                showWindow();
            }
        });
        trayInstance = tray;
        return tray;
    }
    catch {
        return null;
    }
}
function destroySystemTray() {
    if (trayInstance) {
        trayInstance.destroy();
        trayInstance = null;
    }
}
