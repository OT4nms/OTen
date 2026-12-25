"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.APP_ORIGIN = exports.APP_HOST = exports.APP_SCHEME = void 0;
exports.isTrustedRendererUrl = isTrustedRendererUrl;
exports.isTrustedIpcEvent = isTrustedIpcEvent;
exports.isValidBackendUrl = isValidBackendUrl;
exports.sanitizeExternalUrl = sanitizeExternalUrl;
exports.openSafeExternalUrl = openSafeExternalUrl;
exports.configureSessionSecurity = configureSessionSecurity;
exports.attachNavigationGuards = attachNavigationGuards;
const electron_1 = require("electron");
exports.APP_SCHEME = "app";
exports.APP_HOST = "oten";
exports.APP_ORIGIN = `${exports.APP_SCHEME}://${exports.APP_HOST}`;
const ALLOWED_EXTERNAL_PROTOCOLS = new Set(["https:", "http:", "mailto:"]);
function isTrustedRendererUrl(rawUrl) {
    if (!rawUrl)
        return false;
    try {
        const parsed = new URL(rawUrl);
        if (parsed.origin === exports.APP_ORIGIN)
            return true;
        const devUrl = process.env.OTEN_DEV_URL?.trim();
        if (devUrl && parsed.origin === new URL(devUrl).origin)
            return true;
        return false;
    }
    catch {
        return false;
    }
}
function isTrustedIpcEvent(event) {
    const sender = event.sender;
    if (!sender || sender.isDestroyed())
        return false;
    const mainFrame = sender.mainFrame;
    if (event.senderFrame && mainFrame && event.senderFrame !== mainFrame) {
        return false;
    }
    const frameUrl = event.senderFrame?.url || mainFrame?.url || sender.getURL?.() || "";
    return isTrustedRendererUrl(frameUrl);
}
function isValidBackendUrl(rawUrl) {
    const trimmed = String(rawUrl || "").trim();
    if (!trimmed)
        return false;
    try {
        const parsed = new URL(trimmed);
        if (parsed.protocol === "https:")
            return true;
        if (parsed.protocol === "http:" &&
            (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1")) {
            return true;
        }
        return false;
    }
    catch {
        return false;
    }
}
function sanitizeExternalUrl(rawUrl) {
    const trimmed = String(rawUrl || "").trim();
    if (!trimmed || trimmed.length > 2048)
        return null;
    try {
        const parsed = new URL(trimmed);
        if (!ALLOWED_EXTERNAL_PROTOCOLS.has(parsed.protocol))
            return null;
        return parsed.toString();
    }
    catch {
        return null;
    }
}
async function openSafeExternalUrl(rawUrl) {
    const safe = sanitizeExternalUrl(rawUrl);
    if (!safe)
        return false;
    await electron_1.shell.openExternal(safe);
    return true;
}
function configureSessionSecurity(ses, backendOrigin) {
    const allowOrigins = new Set([
        "'self'",
        exports.APP_ORIGIN,
        "https://*.firebaseapp.com",
        "https://*.googleapis.com",
        "https://*.firebaseio.com",
        "https://identitytoolkit.googleapis.com",
        "https://securetoken.googleapis.com",
        "https://firestore.googleapis.com",
        "https://www.googleapis.com",
        "https://fonts.googleapis.com",
        "https://fonts.gstatic.com",
    ]);
    if (backendOrigin) {
        allowOrigins.add(backendOrigin);
    }
    const connectSources = Array.from(allowOrigins).join(" ");
    ses.webRequest.onHeadersReceived((details, callback) => {
        const responseHeaders = { ...(details.responseHeaders || {}) };
        if (isTrustedRendererUrl(details.url)) {
            responseHeaders["Content-Security-Policy"] = [
                [
                    "default-src 'self' app: data: blob:",
                    `connect-src ${connectSources} wss://*.firebaseio.com https: http://localhost:* http://127.0.0.1:*`,
                    "script-src 'self' 'unsafe-inline' 'unsafe-eval' app: https://apis.google.com https://*.firebaseapp.com",
                    "style-src 'self' 'unsafe-inline' app: https://fonts.googleapis.com",
                    "font-src 'self' data: app: https://fonts.gstatic.com",
                    "img-src 'self' data: blob: app: https:",
                    "media-src 'self' data: blob: app: https:",
                    "frame-src 'self' blob: data: https://*.firebaseapp.com https://accounts.google.com",
                    "object-src 'none'",
                    "base-uri 'self'",
                ].join("; "),
            ];
        }
        callback({ responseHeaders });
    });
    // Restrict OS permissions to microphone (voice chat) and notifications only.
    ses.setPermissionRequestHandler((_wc, permission, callback) => {
        if (permission === "media" || permission === "notifications" || permission === "clipboard-read") {
            callback(true);
            return;
        }
        callback(false);
    });
}
function attachNavigationGuards(win) {
    const wc = win.webContents;
    // Allow Firebase OAuth popup only for trusted Google/Firebase origins; send all other links to OS browser.
    wc.setWindowOpenHandler(({ url }) => {
        try {
            const parsed = new URL(url);
            const isAuthPopup = parsed.protocol === "https:" &&
                (parsed.hostname === "accounts.google.com" ||
                    parsed.hostname.endsWith(".firebaseapp.com") ||
                    parsed.hostname.endsWith(".google.com"));
            if (isAuthPopup) {
                return {
                    action: "allow",
                    overrideBrowserWindowOptions: {
                        width: 520,
                        height: 680,
                        autoHideMenuBar: true,
                        webPreferences: {
                            contextIsolation: true,
                            nodeIntegration: false,
                            sandbox: true,
                        },
                    },
                };
            }
        }
        catch {
            // Deny invalid URLs
        }
        void openSafeExternalUrl(url);
        return { action: "deny" };
    });
    wc.on("will-navigate", (event, targetUrl) => {
        if (isTrustedRendererUrl(targetUrl))
            return;
        event.preventDefault();
        void openSafeExternalUrl(targetUrl);
    });
}
