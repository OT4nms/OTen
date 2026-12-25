"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.registerIpcHandlers = registerIpcHandlers;
const electron_1 = require("electron");
const channels_1 = require("./channels");
const oauth_1 = require("../oauth");
const security_1 = require("../security");
const store_1 = require("../store");
const updater_1 = require("../updater");
function assertTrusted(event) {
    if (!(0, security_1.isTrustedIpcEvent)(event)) {
        throw new Error("Blocked untrusted IPC caller.");
    }
}
function validateSettingsPatch(raw) {
    if (!raw || typeof raw !== "object")
        return {};
    const input = raw;
    const patch = {};
    if (typeof input.backendUrl === "string" && (0, security_1.isValidBackendUrl)(input.backendUrl)) {
        patch.backendUrl = input.backendUrl.trim().replace(/\/+$/, "");
    }
    if (input.theme === "charcoal" || input.theme === "light") {
        patch.theme = input.theme;
    }
    if (typeof input.notificationsEnabled === "boolean") {
        patch.notificationsEnabled = input.notificationsEnabled;
    }
    if (typeof input.minimizeToTray === "boolean") {
        patch.minimizeToTray = input.minimizeToTray;
    }
    if (typeof input.launchAtLogin === "boolean") {
        patch.launchAtLogin = input.launchAtLogin;
    }
    return patch;
}
function registerIpcHandlers(getWindow) {
    const installerType = (0, updater_1.detectInstallerType)();
    const updateMode = (0, updater_1.getUpdateMode)(installerType);
    electron_1.ipcMain.handle(channels_1.IPC_CHANNELS.APP_GET_INFO, (event) => {
        assertTrusted(event);
        return {
            name: electron_1.app.name || "OTen",
            version: electron_1.app.getVersion(),
            platform: process.platform,
            arch: process.arch,
            isPackaged: electron_1.app.isPackaged,
            defaultBackendUrl: store_1.DEFAULT_BACKEND_URL,
            githubRepository: store_1.GITHUB_REPOSITORY,
            installerType,
            updateMode,
        };
    });
    electron_1.ipcMain.handle(channels_1.IPC_CHANNELS.WINDOW_MINIMIZE, (event) => {
        assertTrusted(event);
        getWindow()?.minimize();
        return true;
    });
    electron_1.ipcMain.handle(channels_1.IPC_CHANNELS.WINDOW_MAXIMIZE_TOGGLE, (event) => {
        assertTrusted(event);
        const win = getWindow();
        if (!win)
            return false;
        if (win.isMaximized()) {
            win.unmaximize();
            return false;
        }
        win.maximize();
        return true;
    });
    electron_1.ipcMain.handle(channels_1.IPC_CHANNELS.WINDOW_CLOSE, (event) => {
        assertTrusted(event);
        getWindow()?.close();
        return true;
    });
    electron_1.ipcMain.handle(channels_1.IPC_CHANNELS.WINDOW_IS_MAXIMIZED, (event) => {
        assertTrusted(event);
        return Boolean(getWindow()?.isMaximized());
    });
    electron_1.ipcMain.handle(channels_1.IPC_CHANNELS.SETTINGS_GET, (event) => {
        assertTrusted(event);
        return (0, store_1.getDesktopSettings)();
    });
    electron_1.ipcMain.handle(channels_1.IPC_CHANNELS.SETTINGS_UPDATE, (event, rawPatch) => {
        assertTrusted(event);
        const patch = validateSettingsPatch(rawPatch);
        return (0, store_1.updateDesktopSettings)(patch);
    });
    electron_1.ipcMain.handle(channels_1.IPC_CHANNELS.AUTH_SAVE_TOKEN, (event, rawToken) => {
        assertTrusted(event);
        if (typeof rawToken !== "string")
            return false;
        const trimmed = rawToken.trim();
        if (trimmed.length < 8 || trimmed.length > 2048 || /\s/.test(trimmed)) {
            return false;
        }
        (0, store_1.saveSecureAuthToken)(trimmed);
        return true;
    });
    electron_1.ipcMain.handle(channels_1.IPC_CHANNELS.AUTH_LOAD_TOKEN, (event) => {
        assertTrusted(event);
        return (0, store_1.loadSecureAuthToken)();
    });
    electron_1.ipcMain.handle(channels_1.IPC_CHANNELS.AUTH_CLEAR_TOKEN, (event) => {
        assertTrusted(event);
        (0, store_1.clearSecureAuthToken)();
        return true;
    });
    electron_1.ipcMain.handle(channels_1.IPC_CHANNELS.AUTH_START_OAUTH, async (event, rawProvider) => {
        assertTrusted(event);
        if (rawProvider !== "google" && rawProvider !== "github" && rawProvider !== "discord") {
            return { started: false, error: "Unsupported sign-in provider." };
        }
        return (0, oauth_1.startDesktopOAuth)(rawProvider, getWindow);
    });
    electron_1.ipcMain.handle(channels_1.IPC_CHANNELS.AUTH_CANCEL_OAUTH, (event) => {
        assertTrusted(event);
        return (0, oauth_1.cancelDesktopOAuth)(getWindow);
    });
    electron_1.ipcMain.handle(channels_1.IPC_CHANNELS.NOTIFICATION_SHOW, (event, raw) => {
        assertTrusted(event);
        const settings = (0, store_1.getDesktopSettings)();
        if (!settings.notificationsEnabled)
            return false;
        if (!electron_1.Notification.isSupported())
            return false;
        if (!raw || typeof raw !== "object")
            return false;
        const payload = raw;
        const title = String(payload.title || "OTen").trim().slice(0, 80);
        const body = String(payload.body || "").trim().slice(0, 240);
        if (!body)
            return false;
        const notification = new electron_1.Notification({ title, body });
        notification.on("click", () => {
            const win = getWindow();
            if (!win || win.isDestroyed())
                return;
            if (win.isMinimized())
                win.restore();
            win.show();
            win.focus();
        });
        notification.show();
        return true;
    });
    electron_1.ipcMain.handle(channels_1.IPC_CHANNELS.EXTERNAL_OPEN, async (event, rawUrl) => {
        assertTrusted(event);
        if (typeof rawUrl !== "string")
            return false;
        return (0, security_1.openSafeExternalUrl)(rawUrl);
    });
    electron_1.ipcMain.handle(channels_1.IPC_CHANNELS.UPDATER_CHECK, async (event) => {
        assertTrusted(event);
        return (0, updater_1.checkForDesktopUpdates)(getWindow);
    });
    electron_1.ipcMain.handle(channels_1.IPC_CHANNELS.UPDATER_INSTALL, (event) => {
        assertTrusted(event);
        return (0, updater_1.installDownloadedUpdate)();
    });
    electron_1.ipcMain.handle(channels_1.IPC_CHANNELS.UPDATER_STATE, (event) => {
        assertTrusted(event);
        return (0, updater_1.getUpdateState)();
    });
}
