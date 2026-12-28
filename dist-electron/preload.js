"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const electron_1 = require("electron");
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
};
function subscribe(channel, listener) {
    const handler = (_event, payload) => listener(payload);
    electron_1.ipcRenderer.on(channel, handler);
    return () => {
        electron_1.ipcRenderer.removeListener(channel, handler);
    };
}
const api = {
    getAppInfo: () => electron_1.ipcRenderer.invoke(CHANNELS.APP_GET_INFO),
    minimizeWindow: () => electron_1.ipcRenderer.invoke(CHANNELS.WINDOW_MINIMIZE),
    toggleMaximizeWindow: () => electron_1.ipcRenderer.invoke(CHANNELS.WINDOW_MAXIMIZE_TOGGLE),
    closeWindow: () => electron_1.ipcRenderer.invoke(CHANNELS.WINDOW_CLOSE),
    isWindowMaximized: () => electron_1.ipcRenderer.invoke(CHANNELS.WINDOW_IS_MAXIMIZED),
    onWindowMaximizedChange: (cb) => subscribe(CHANNELS.WINDOW_MAXIMIZED_CHANGED, cb),
    getSettings: () => electron_1.ipcRenderer.invoke(CHANNELS.SETTINGS_GET),
    updateSettings: (patch) => electron_1.ipcRenderer.invoke(CHANNELS.SETTINGS_UPDATE, patch),
    saveAuthToken: (token) => electron_1.ipcRenderer.invoke(CHANNELS.AUTH_SAVE_TOKEN, token),
    loadAuthToken: () => electron_1.ipcRenderer.invoke(CHANNELS.AUTH_LOAD_TOKEN),
    clearAuthToken: () => electron_1.ipcRenderer.invoke(CHANNELS.AUTH_CLEAR_TOKEN),
    startDesktopOAuth: (provider) => electron_1.ipcRenderer.invoke(CHANNELS.AUTH_START_OAUTH, provider),
    cancelDesktopOAuth: () => electron_1.ipcRenderer.invoke(CHANNELS.AUTH_CANCEL_OAUTH),
    onOAuthResult: (cb) => subscribe(CHANNELS.AUTH_OAUTH_RESULT, cb),
    showNotification: (payload) => electron_1.ipcRenderer.invoke(CHANNELS.NOTIFICATION_SHOW, payload),
    openExternal: (url) => electron_1.ipcRenderer.invoke(CHANNELS.EXTERNAL_OPEN, url),
    checkForUpdates: () => electron_1.ipcRenderer.invoke(CHANNELS.UPDATER_CHECK),
    installUpdate: () => electron_1.ipcRenderer.invoke(CHANNELS.UPDATER_INSTALL),
    getUpdateState: () => electron_1.ipcRenderer.invoke(CHANNELS.UPDATER_STATE),
    onUpdateState: (cb) => subscribe(CHANNELS.UPDATER_STATE, cb),
    onMenuAction: (cb) => subscribe(CHANNELS.MENU_ACTION, cb),
    openProjectFolder: () => electron_1.ipcRenderer.invoke(CHANNELS.PROJECT_OPEN_FOLDER),
    revealProjectFolder: (localPath) => electron_1.ipcRenderer.invoke(CHANNELS.PROJECT_REVEAL_FOLDER, localPath),
    saveExportZip: (payload) => electron_1.ipcRenderer.invoke(CHANNELS.PROJECT_SAVE_EXPORT_ZIP, payload),
};
electron_1.contextBridge.exposeInMainWorld("otenDesktop", api);
