"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.buildApplicationMenu = buildApplicationMenu;
const electron_1 = require("electron");
const channels_1 = require("./ipc/channels");
const security_1 = require("./security");
function sendMenuAction(win, action) {
    if (!win || win.isDestroyed())
        return;
    if (win.isMinimized())
        win.restore();
    win.show();
    win.focus();
    win.webContents.send(channels_1.IPC_CHANNELS.MENU_ACTION, action);
}
function buildApplicationMenu(getWindow, onCheckUpdates, onQuit) {
    const isMac = process.platform === "darwin";
    const template = [];
    if (isMac) {
        template.push({
            label: electron_1.app.name,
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
                { label: `Quit ${electron_1.app.name}`, accelerator: "CmdOrCtrl+Q", click: onQuit },
            ],
        });
    }
    template.push({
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
    }, {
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
    }, {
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
            ...(!electron_1.app.isPackaged ? [{ type: "separator" }, { role: "toggleDevTools" }] : []),
        ],
    }, {
        label: "Window",
        submenu: [
            { role: "minimize" },
            { role: "zoom" },
            ...(isMac
                ? [{ type: "separator" }, { role: "front" }]
                : [{ role: "close" }]),
        ],
    }, {
        label: "Help",
        submenu: [
            {
                label: "Check for Updates",
                click: () => onCheckUpdates(),
            },
            {
                label: "Contact Support",
                click: () => void (0, security_1.openSafeExternalUrl)("mailto:support.otenai@gmail.com"),
            },
            {
                label: "OTen Discord Community",
                click: () => void (0, security_1.openSafeExternalUrl)("https://discord.gg/NwC38kt4mu"),
            },
        ],
    });
    const menu = electron_1.Menu.buildFromTemplate(template);
    electron_1.Menu.setApplicationMenu(menu);
}
