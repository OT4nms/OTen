"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const electron_1 = require("electron");
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const channels_1 = require("./ipc/channels");
const handlers_1 = require("./ipc/handlers");
const menu_1 = require("./menu");
const oauth_1 = require("./oauth");
const security_1 = require("./security");
const store_1 = require("./store");
const tray_1 = require("./tray");
const updater_1 = require("./updater");
// Must be called before app.whenReady() so app://oten acts like a secure origin.
electron_1.protocol.registerSchemesAsPrivileged([
    {
        scheme: security_1.APP_SCHEME,
        privileges: {
            standard: true,
            secure: true,
            supportFetchAPI: true,
            corsEnabled: true,
            stream: true,
        },
    },
]);
const MIME_TYPES = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".webmanifest": "application/manifest+json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".ico": "image/x-icon",
    ".woff": "font/woff",
    ".woff2": "font/woff2",
    ".ttf": "font/ttf",
    ".txt": "text/plain; charset=utf-8",
    ".xml": "application/xml; charset=utf-8",
};
let mainWindow = null;
let isQuitting = false;
function getDistDir() {
    return path_1.default.join(electron_1.app.getAppPath(), "dist");
}
function registerAppProtocol() {
    const distDir = path_1.default.resolve(getDistDir());
    electron_1.protocol.handle(security_1.APP_SCHEME, async (request) => {
        const parsed = new URL(request.url);
        if (parsed.hostname !== security_1.APP_HOST) {
            return new Response("Not Found", { status: 404 });
        }
        let reqPath = decodeURIComponent(parsed.pathname || "/");
        // Never run PWA service workers inside the Electron desktop shell.
        if (reqPath === "/sw.js" || reqPath === "/registerSW.js" || /^\/workbox-[^/]+\.js$/i.test(reqPath)) {
            return new Response("", {
                status: 200,
                headers: {
                    "Content-Type": "text/javascript; charset=utf-8",
                    "X-Content-Type-Options": "nosniff",
                },
            });
        }
        if (reqPath === "/")
            reqPath = "/index.html";
        const resolved = path_1.default.resolve(distDir, `.${reqPath}`);
        // Strictly confine file reads to dist/ to prevent path traversal.
        if (!resolved.startsWith(distDir + path_1.default.sep) && resolved !== distDir) {
            return new Response("Forbidden", { status: 403 });
        }
        let targetFile = resolved;
        if (!fs_1.default.existsSync(targetFile) || fs_1.default.statSync(targetFile).isDirectory()) {
            targetFile = path_1.default.join(distDir, "index.html");
        }
        const ext = path_1.default.extname(targetFile).toLowerCase();
        const contentType = MIME_TYPES[ext] || "application/octet-stream";
        const body = fs_1.default.readFileSync(targetFile);
        return new Response(body, {
            status: 200,
            headers: {
                "Content-Type": contentType,
                "X-Content-Type-Options": "nosniff",
            },
        });
    });
}
function resolveAppIconPath() {
    return electron_1.app.isPackaged
        ? path_1.default.join(process.resourcesPath, "assets", "pwa-512x512.png")
        : path_1.default.join(electron_1.app.getAppPath(), "public", "pwa-512x512.png");
}
function createMainWindow() {
    const settings = (0, store_1.getDesktopSettings)();
    const isMac = process.platform === "darwin";
    const icon = electron_1.nativeImage.createFromPath(resolveAppIconPath());
    const win = new electron_1.BrowserWindow({
        width: 1280,
        height: 820,
        minWidth: 820,
        minHeight: 560,
        show: false,
        title: "OTen",
        backgroundColor: settings.theme === "light" ? "#f5f5f5" : "#000000",
        icon: icon.isEmpty() ? undefined : icon,
        frame: isMac ? true : false,
        titleBarStyle: isMac ? "hiddenInset" : "hidden",
        trafficLightPosition: isMac ? { x: 14, y: 12 } : undefined,
        webPreferences: {
            preload: path_1.default.join(__dirname, "preload.js"),
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
            webSecurity: true,
            spellcheck: true,
        },
    });
    (0, security_1.attachNavigationGuards)(win);
    win.once("ready-to-show", () => {
        win.show();
    });
    const syncMaximizedState = () => {
        if (!win.isDestroyed() && !win.webContents.isDestroyed()) {
            win.webContents.send(channels_1.IPC_CHANNELS.WINDOW_MAXIMIZED_CHANGED, win.isMaximized());
        }
    };
    win.on("maximize", syncMaximizedState);
    win.on("unmaximize", syncMaximizedState);
    win.on("restore", syncMaximizedState);
    win.on("enter-full-screen", syncMaximizedState);
    win.on("leave-full-screen", syncMaximizedState);
    win.on("close", (event) => {
        const currentSettings = (0, store_1.getDesktopSettings)();
        if (!isQuitting && currentSettings.minimizeToTray) {
            event.preventDefault();
            win.hide();
        }
    });
    win.on("closed", () => {
        if (mainWindow === win) {
            mainWindow = null;
        }
    });
    const devUrl = process.env.OTEN_DEV_URL?.trim();
    if (devUrl && !electron_1.app.isPackaged) {
        void win.loadURL(devUrl);
    }
    else {
        void win.loadURL(`${security_1.APP_ORIGIN}/`);
    }
    return win;
}
function quitApplication() {
    isQuitting = true;
    (0, tray_1.destroySystemTray)();
    electron_1.app.quit();
}
const singleInstance = electron_1.app.requestSingleInstanceLock();
if (!singleInstance) {
    electron_1.app.quit();
}
else {
    electron_1.app.setName("OTen");
    // Register custom oten:// deep link for desktop OAuth callbacks (Google, GitHub, Discord).
    if (electron_1.app.isPackaged) {
        electron_1.app.setAsDefaultProtocolClient(oauth_1.OAUTH_PROTOCOL);
    }
    else if (process.defaultApp && process.argv.length >= 2) {
        electron_1.app.setAsDefaultProtocolClient(oauth_1.OAUTH_PROTOCOL, process.execPath, [path_1.default.resolve(process.argv[1])]);
    }
    electron_1.app.on("open-url", (event, url) => {
        if ((0, oauth_1.isDesktopOAuthCallbackUrl)(url)) {
            event.preventDefault();
            void (0, oauth_1.handleDesktopOAuthCallbackUrl)(url, () => mainWindow);
        }
    });
    electron_1.app.on("second-instance", (_event, commandLine) => {
        const callbackArg = (0, oauth_1.extractDesktopOAuthCallbackUrl)(commandLine);
        if (callbackArg) {
            void (0, oauth_1.handleDesktopOAuthCallbackUrl)(callbackArg, () => mainWindow);
        }
        if (mainWindow && !mainWindow.isDestroyed()) {
            if (mainWindow.isMinimized())
                mainWindow.restore();
            mainWindow.show();
            mainWindow.focus();
        }
    });
    void electron_1.app.whenReady().then(() => {
        const settings = (0, store_1.getDesktopSettings)();
        let backendOrigin = "";
        try {
            backendOrigin = new URL(settings.backendUrl).origin;
        }
        catch {
            backendOrigin = "";
        }
        (0, security_1.configureSessionSecurity)(electron_1.session.defaultSession, backendOrigin);
        registerAppProtocol();
        (0, handlers_1.registerIpcHandlers)(() => mainWindow);
        mainWindow = createMainWindow();
        (0, menu_1.buildApplicationMenu)(() => mainWindow, () => {
            void (0, updater_1.checkForDesktopUpdates)(() => mainWindow);
        }, quitApplication);
        (0, tray_1.createSystemTray)(() => mainWindow, (action) => {
            if (mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.webContents.send(channels_1.IPC_CHANNELS.MENU_ACTION, action);
            }
        }, quitApplication);
        (0, updater_1.initAutoUpdater)(() => mainWindow);
        try {
            electron_1.globalShortcut.register("CommandOrControl+Shift+O", () => {
                if (!mainWindow || mainWindow.isDestroyed()) {
                    mainWindow = createMainWindow();
                    return;
                }
                if (mainWindow.isVisible() && mainWindow.isFocused()) {
                    mainWindow.hide();
                }
                else {
                    if (mainWindow.isMinimized())
                        mainWindow.restore();
                    mainWindow.show();
                    mainWindow.focus();
                }
            });
        }
        catch {
            // Ignore shortcut conflicts with other apps
        }
        electron_1.app.on("activate", () => {
            if (electron_1.BrowserWindow.getAllWindows().length === 0) {
                mainWindow = createMainWindow();
            }
            else if (mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.show();
                mainWindow.focus();
            }
        });
    });
    electron_1.app.on("before-quit", () => {
        isQuitting = true;
        electron_1.globalShortcut.unregisterAll();
        (0, tray_1.destroySystemTray)();
    });
    electron_1.app.on("window-all-closed", () => {
        if (process.platform !== "darwin") {
            electron_1.app.quit();
        }
    });
}
