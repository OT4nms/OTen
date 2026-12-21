"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.GITHUB_REPOSITORY = exports.DEFAULT_BACKEND_URL = void 0;
exports.getDesktopSettings = getDesktopSettings;
exports.updateDesktopSettings = updateDesktopSettings;
exports.saveSecureAuthToken = saveSecureAuthToken;
exports.loadSecureAuthToken = loadSecureAuthToken;
exports.clearSecureAuthToken = clearSecureAuthToken;
const electron_1 = require("electron");
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const security_1 = require("./security");
const FALLBACK_BACKEND_URL = "https://ais-pre-3lj62ahtz2d7rhpwbg5djr-318798534915.europe-west1.run.app";
function loadBakedRuntimeConfig() {
    try {
        const configPath = path_1.default.join(__dirname, "runtime-config.json");
        if (!fs_1.default.existsSync(configPath))
            return {};
        const parsed = JSON.parse(fs_1.default.readFileSync(configPath, "utf8"));
        return parsed && typeof parsed === "object" ? parsed : {};
    }
    catch {
        return {};
    }
}
const BAKED_CONFIG = loadBakedRuntimeConfig();
exports.DEFAULT_BACKEND_URL = (() => {
    const envUrl = process.env.OTEN_BACKEND_URL?.trim();
    if (envUrl && (0, security_1.isValidBackendUrl)(envUrl)) {
        return envUrl.replace(/\/+$/, "");
    }
    const bakedUrl = BAKED_CONFIG.defaultBackendUrl?.trim();
    if (bakedUrl && (0, security_1.isValidBackendUrl)(bakedUrl)) {
        return bakedUrl.replace(/\/+$/, "");
    }
    return FALLBACK_BACKEND_URL;
})();
exports.GITHUB_REPOSITORY = (() => {
    const raw = String(process.env.OTEN_GITHUB_REPOSITORY || BAKED_CONFIG.githubRepository || "").trim();
    return /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(raw) ? raw : "";
})();
function getStorePath() {
    return path_1.default.join(electron_1.app.getPath("userData"), "oten-desktop-store.json");
}
function readRawStore() {
    try {
        const filePath = getStorePath();
        if (!fs_1.default.existsSync(filePath))
            return {};
        const raw = fs_1.default.readFileSync(filePath, "utf8");
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === "object" ? parsed : {};
    }
    catch {
        return {};
    }
}
function writeRawStore(data) {
    const filePath = getStorePath();
    const dir = path_1.default.dirname(filePath);
    fs_1.default.mkdirSync(dir, { recursive: true });
    const tmpPath = `${filePath}.tmp`;
    fs_1.default.writeFileSync(tmpPath, JSON.stringify(data, null, 2), { encoding: "utf8", mode: 0o600 });
    fs_1.default.renameSync(tmpPath, filePath);
}
function sanitizeTheme(value) {
    return value === "light" ? "light" : "charcoal";
}
function getDesktopSettings() {
    const raw = readRawStore().settings || {};
    const backendUrl = typeof raw.backendUrl === "string" && (0, security_1.isValidBackendUrl)(raw.backendUrl)
        ? raw.backendUrl.trim().replace(/\/+$/, "")
        : exports.DEFAULT_BACKEND_URL;
    return {
        backendUrl,
        theme: sanitizeTheme(raw.theme),
        notificationsEnabled: raw.notificationsEnabled !== false,
        minimizeToTray: raw.minimizeToTray !== false,
        launchAtLogin: Boolean(raw.launchAtLogin),
    };
}
function updateDesktopSettings(patch) {
    const current = getDesktopSettings();
    const next = {
        backendUrl: typeof patch.backendUrl === "string" && (0, security_1.isValidBackendUrl)(patch.backendUrl)
            ? patch.backendUrl.trim().replace(/\/+$/, "")
            : current.backendUrl,
        theme: patch.theme !== undefined ? sanitizeTheme(patch.theme) : current.theme,
        notificationsEnabled: typeof patch.notificationsEnabled === "boolean"
            ? patch.notificationsEnabled
            : current.notificationsEnabled,
        minimizeToTray: typeof patch.minimizeToTray === "boolean"
            ? patch.minimizeToTray
            : current.minimizeToTray,
        launchAtLogin: typeof patch.launchAtLogin === "boolean"
            ? patch.launchAtLogin
            : current.launchAtLogin,
    };
    const store = readRawStore();
    store.settings = next;
    writeRawStore(store);
    if (typeof patch.launchAtLogin === "boolean" && electron_1.app.isPackaged) {
        try {
            electron_1.app.setLoginItemSettings({ openAtLogin: next.launchAtLogin });
        }
        catch {
            // Unsupported on some Linux desktops
        }
    }
    return next;
}
function saveSecureAuthToken(token) {
    const cleaned = String(token || "").trim();
    if (!cleaned || cleaned.length > 2048)
        return;
    const store = readRawStore();
    if (electron_1.safeStorage.isEncryptionAvailable()) {
        store.authTokenEncrypted = electron_1.safeStorage.encryptString(cleaned).toString("base64");
    }
    else {
        // Never write plaintext session tokens to disk when OS keyring is unavailable.
        delete store.authTokenEncrypted;
    }
    writeRawStore(store);
}
function loadSecureAuthToken() {
    const store = readRawStore();
    if (!store.authTokenEncrypted)
        return null;
    if (!electron_1.safeStorage.isEncryptionAvailable())
        return null;
    try {
        const buf = Buffer.from(store.authTokenEncrypted, "base64");
        const decrypted = electron_1.safeStorage.decryptString(buf);
        return decrypted && decrypted.length <= 2048 ? decrypted : null;
    }
    catch {
        return null;
    }
}
function clearSecureAuthToken() {
    const store = readRawStore();
    delete store.authTokenEncrypted;
    writeRawStore(store);
}
