"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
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
    electron_1.ipcMain.handle(channels_1.IPC_CHANNELS.PROJECT_OPEN_FOLDER, async (event) => {
        assertTrusted(event);
        const { dialog } = await Promise.resolve().then(() => __importStar(require("electron")));
        const fs = await Promise.resolve().then(() => __importStar(require("fs")));
        const path = await Promise.resolve().then(() => __importStar(require("path")));
        const win = getWindow();
        const dialogOpts = {
            title: "Open Project Folder in OTEX Code",
            properties: ["openDirectory"],
        };
        const res = win ? await dialog.showOpenDialog(win, dialogOpts) : await dialog.showOpenDialog(dialogOpts);
        if (res.canceled || !res.filePaths[0]) {
            return { canceled: true };
        }
        const rootDir = path.resolve(res.filePaths[0]);
        const name = path.basename(rootDir) || "Local Project";
        const ignored = new Set([
            "node_modules", ".git", "dist", "build", ".next", ".nuxt", ".svelte-kit", ".cache",
            "__pycache__", ".venv", "venv", "coverage", "release", "target", "bin", "obj",
            ".ssh", ".aws", ".kube", ".gnupg", ".terraform", ".parcel-cache", ".turbo",
        ]);
        const binaryRe = /\.(png|jpe?g|gif|webp|ico|bmp|tiff?|pdf|zip|tar|gz|bz2|xz|7z|rar|exe|dll|so|dylib|apk|ipa|dmg|msi|mp3|mp4|wav|ogg|flac|mov|avi|webm|woff2?|ttf|otf|eot|db|sqlite3?|class|o|a|pyc|pyo|wasm)$/i;
        const sensitiveFileRe = /^(?:\.env(?:\..+)?|.*\.env|\.npmrc|\.pypirc|\.netrc|\.git-credentials|\.htpasswd|id_rsa(?:\..+)?|id_ed25519(?:\..+)?|id_ecdsa(?:\..+)?|id_dsa(?:\..+)?|credentials\.json|secrets?\.(?:json|ya?ml|toml|ini|cfg|conf|txt|xml)|service-account.*\.json|firebase-adminsdk.*\.json|google-services\.json|googleservice-info\.plist|token\.json|.*\.pem|.*\.key|.*\.p12|.*\.pfx|.*\.jks|.*\.keystore|.*\.ppk|.*\.kdbx|.*\.tfvars|.*\.tfstate(?:\..+)?)$/i;
        const sensitiveHintRe = /(?:^|[-_.])(secret|secrets|credential|credentials|private[-_]?key|api[-_]?key|auth[-_]?token|access[-_]?token)(?:[-_.]|$)/i;
        const configExtRe = /\.(json|ya?ml|toml|ini|cfg|conf|txt|xml|properties)$/i;
        const MAX_FILES = 100;
        const MAX_FILE_BYTES = 256 * 1024;
        const MAX_TOTAL_BYTES = 4 * 1024 * 1024;
        const files = [];
        const skipped = { sensitive: 0, ignored: 0, binary: 0, oversized: 0, limit: 0, samples: [] };
        let totalBytes = 0;
        const addSkip = (kind, label) => {
            skipped[kind] += 1;
            if (skipped.samples.length < 18) {
                const tag = kind === "oversized" ? "too large" : kind;
                skipped.samples.push(`${label} (${tag})`);
            }
        };
        const walk = (dir, depth) => {
            if (depth > 8)
                return;
            let entries;
            try {
                entries = fs.readdirSync(dir, { withFileTypes: true });
            }
            catch {
                return;
            }
            for (const entry of entries) {
                const full = path.resolve(dir, entry.name);
                if (!full.startsWith(rootDir + path.sep))
                    continue;
                const rel = path.relative(rootDir, full).replace(/\\/g, "/");
                // Never follow symlinks to avoid escaping the selected folder
                if (entry.isSymbolicLink()) {
                    addSkip("ignored", rel);
                    continue;
                }
                if (entry.isDirectory()) {
                    if (ignored.has(entry.name)) {
                        addSkip("ignored", `${rel}/`);
                        continue;
                    }
                    walk(full, depth + 1);
                }
                else if (entry.isFile()) {
                    if (sensitiveFileRe.test(entry.name) ||
                        (configExtRe.test(entry.name) && sensitiveHintRe.test(entry.name))) {
                        addSkip("sensitive", rel);
                        continue;
                    }
                    if (binaryRe.test(entry.name)) {
                        addSkip("binary", rel);
                        continue;
                    }
                    if (files.length >= MAX_FILES) {
                        addSkip("limit", rel);
                        continue;
                    }
                    try {
                        const stat = fs.statSync(full);
                        if (stat.size === 0 || stat.size > MAX_FILE_BYTES) {
                            addSkip("oversized", rel);
                            continue;
                        }
                        if (totalBytes + stat.size > MAX_TOTAL_BYTES) {
                            addSkip("limit", rel);
                            continue;
                        }
                        const buf = fs.readFileSync(full);
                        if (buf.includes(0)) {
                            addSkip("binary", rel);
                            continue;
                        }
                        files.push({ path: rel, content: buf.toString("utf-8"), sizeBytes: stat.size });
                        totalBytes += stat.size;
                    }
                    catch {
                        // Skip unreadable files
                    }
                }
            }
        };
        walk(rootDir, 0);
        files.sort((a, b) => a.path.localeCompare(b.path));
        return { canceled: false, name, localPath: rootDir, files, totalBytes, skipped };
    });
    electron_1.ipcMain.handle(channels_1.IPC_CHANNELS.PROJECT_REVEAL_FOLDER, async (event, rawPath) => {
        assertTrusted(event);
        if (typeof rawPath !== "string" || !rawPath.trim())
            return false;
        const fs = await Promise.resolve().then(() => __importStar(require("fs")));
        const path = await Promise.resolve().then(() => __importStar(require("path")));
        const { shell } = await Promise.resolve().then(() => __importStar(require("electron")));
        const resolved = path.resolve(rawPath.trim());
        if (!fs.existsSync(resolved))
            return false;
        const errMsg = await shell.openPath(resolved);
        return errMsg === "";
    });
    electron_1.ipcMain.handle(channels_1.IPC_CHANNELS.PROJECT_SAVE_EXPORT_ZIP, async (event, payload) => {
        assertTrusted(event);
        const { dialog } = await Promise.resolve().then(() => __importStar(require("electron")));
        const fs = await Promise.resolve().then(() => __importStar(require("fs")));
        const path = await Promise.resolve().then(() => __importStar(require("path")));
        const rawName = typeof payload?.filename === "string" ? path.basename(payload.filename.trim()) : "otex-project.zip";
        const safeName = /^[a-zA-Z0-9._-]+\.zip$/i.test(rawName) ? rawName : "otex-project.zip";
        if (typeof payload?.base64 !== "string" || payload.base64.length === 0) {
            throw new Error("Missing ZIP export payload.");
        }
        const buffer = Buffer.from(payload.base64, "base64");
        if (buffer.byteLength === 0 || buffer.byteLength > 50 * 1024 * 1024) {
            throw new Error("Export archive size is invalid or exceeds the 50 MB desktop limit.");
        }
        const win = getWindow();
        const saveOpts = {
            title: "Export Project ZIP",
            defaultPath: safeName,
            filters: [{ name: "ZIP Archive", extensions: ["zip"] }],
        };
        const res = win ? await dialog.showSaveDialog(win, saveOpts) : await dialog.showSaveDialog(saveOpts);
        if (res.canceled || !res.filePath) {
            return { canceled: true };
        }
        const targetPath = path.resolve(res.filePath);
        fs.writeFileSync(targetPath, buffer);
        return {
            canceled: false,
            filePath: targetPath,
            bytesWritten: buffer.byteLength,
        };
    });
}
