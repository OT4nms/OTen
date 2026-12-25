"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.OAUTH_PROTOCOL = void 0;
exports.isDesktopOAuthCallbackUrl = isDesktopOAuthCallbackUrl;
exports.extractDesktopOAuthCallbackUrl = extractDesktopOAuthCallbackUrl;
exports.cancelDesktopOAuth = cancelDesktopOAuth;
exports.startDesktopOAuth = startDesktopOAuth;
exports.handleDesktopOAuthCallbackUrl = handleDesktopOAuthCallbackUrl;
const crypto_1 = __importDefault(require("crypto"));
const channels_1 = require("./ipc/channels");
const security_1 = require("./security");
const store_1 = require("./store");
exports.OAUTH_PROTOCOL = "oten";
const PENDING_TIMEOUT_MS = 10 * 60 * 1000;
let pendingFlow = null;
function base64Url(buf) {
    return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
function timingSafeHexEqual(a, b) {
    const bufA = Buffer.from(a, "utf8");
    const bufB = Buffer.from(b, "utf8");
    if (bufA.length !== bufB.length)
        return false;
    return crypto_1.default.timingSafeEqual(bufA, bufB);
}
function clearPendingFlow() {
    if (pendingFlow) {
        clearTimeout(pendingFlow.timer);
        pendingFlow = null;
    }
}
function emitResult(getWindow, result) {
    const win = getWindow();
    if (win && !win.isDestroyed()) {
        if (win.isMinimized())
            win.restore();
        win.show();
        win.focus();
        win.webContents.send(channels_1.IPC_CHANNELS.AUTH_OAUTH_RESULT, result);
    }
}
function isDesktopOAuthCallbackUrl(rawUrl) {
    try {
        const cleaned = rawUrl.trim().replace(/^["']+|["']+$/g, "");
        const parsed = new URL(cleaned);
        return (parsed.protocol === `${exports.OAUTH_PROTOCOL}:` &&
            parsed.hostname === "auth" &&
            (parsed.pathname === "/callback" || parsed.pathname === "/callback/"));
    }
    catch {
        return false;
    }
}
function extractDesktopOAuthCallbackUrl(args) {
    for (const rawArg of args) {
        if (typeof rawArg !== "string")
            continue;
        const cleaned = rawArg.trim().replace(/^["']+|["']+$/g, "");
        if (isDesktopOAuthCallbackUrl(cleaned)) {
            return cleaned;
        }
    }
    return null;
}
function formatOAuthErrorMessage(rawError) {
    const trimmed = rawError.trim().slice(0, 240);
    if (/^(access_denied|cancelled|canceled|user_cancelled|user_canceled)$/i.test(trimmed)) {
        return "Sign-in was cancelled.";
    }
    return trimmed || "Sign-in failed. Please try again.";
}
function cancelDesktopOAuth(getWindow) {
    if (!pendingFlow)
        return false;
    const provider = pendingFlow.provider;
    clearPendingFlow();
    emitResult(getWindow, {
        ok: false,
        provider,
        error: "Sign-in was cancelled.",
    });
    return true;
}
async function startDesktopOAuth(rawProvider, getWindow) {
    if (rawProvider !== "google" && rawProvider !== "github" && rawProvider !== "discord") {
        return { started: false, error: "Unsupported sign-in provider." };
    }
    const provider = rawProvider;
    const settings = (0, store_1.getDesktopSettings)();
    if (!(0, security_1.isValidBackendUrl)(settings.backendUrl)) {
        return { started: false, error: "Configured backend URL must use HTTPS (or localhost for dev)." };
    }
    clearPendingFlow();
    const desktopState = crypto_1.default.randomBytes(32).toString("hex");
    const codeVerifier = base64Url(crypto_1.default.randomBytes(32));
    const codeChallenge = base64Url(crypto_1.default.createHash("sha256").update(codeVerifier).digest());
    const startUrl = new URL("/api/auth/desktop/start", settings.backendUrl);
    startUrl.searchParams.set("provider", provider);
    startUrl.searchParams.set("challenge", codeChallenge);
    startUrl.searchParams.set("desktop_state", desktopState);
    const timer = setTimeout(() => {
        if (pendingFlow && pendingFlow.desktopState === desktopState) {
            const expiredProvider = pendingFlow.provider;
            clearPendingFlow();
            emitResult(getWindow, {
                ok: false,
                provider: expiredProvider,
                error: "Sign-in timed out. Please try again.",
            });
        }
    }, PENDING_TIMEOUT_MS);
    pendingFlow = {
        provider,
        desktopState,
        codeVerifier,
        backendUrl: settings.backendUrl,
        expiresAt: Date.now() + PENDING_TIMEOUT_MS,
        timer,
    };
    try {
        const opened = await (0, security_1.openSafeExternalUrl)(startUrl.toString());
        if (!opened) {
            clearPendingFlow();
            return { started: false, error: "Could not open your default browser to sign in." };
        }
        return { started: true };
    }
    catch {
        clearPendingFlow();
        return { started: false, error: "Could not launch your default browser to sign in." };
    }
}
async function handleDesktopOAuthCallbackUrl(rawUrl, getWindow) {
    const cleaned = rawUrl.trim().replace(/^["']+|["']+$/g, "");
    if (!isDesktopOAuthCallbackUrl(cleaned))
        return false;
    const active = pendingFlow;
    if (!active || active.expiresAt <= Date.now()) {
        clearPendingFlow();
        return true;
    }
    let parsed;
    try {
        parsed = new URL(cleaned);
    }
    catch {
        return true;
    }
    const incomingState = parsed.searchParams.get("desktop_state") || "";
    const errorMsg = parsed.searchParams.get("error") || "";
    const ticket = parsed.searchParams.get("ticket") || "";
    // Validate desktop_state in constant time before consuming the flow so stray links cannot abort login.
    if (!incomingState || !timingSafeHexEqual(incomingState, active.desktopState)) {
        return true;
    }
    clearPendingFlow();
    if (errorMsg) {
        emitResult(getWindow, {
            ok: false,
            provider: active.provider,
            error: formatOAuthErrorMessage(errorMsg),
        });
        return true;
    }
    if (!ticket || ticket.length < 32 || ticket.length > 256) {
        emitResult(getWindow, {
            ok: false,
            provider: active.provider,
            error: "Invalid sign-in callback ticket. Please try again.",
        });
        return true;
    }
    try {
        const exchangeUrl = new URL("/api/auth/desktop/exchange", active.backendUrl);
        const res = await fetch(exchangeUrl.toString(), {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "X-Requested-With": "XMLHttpRequest",
            },
            body: JSON.stringify({
                ticket,
                code_verifier: active.codeVerifier,
            }),
        });
        const data = (await res.json().catch(() => ({})));
        if (!res.ok || !data.token || !data.user) {
            emitResult(getWindow, {
                ok: false,
                provider: active.provider,
                error: data.error || "Could not finish sign-in. Please try again.",
            });
            return true;
        }
        (0, store_1.saveSecureAuthToken)(data.token);
        emitResult(getWindow, {
            ok: true,
            provider: active.provider,
            token: data.token,
            user: data.user,
            plan: data.plan,
            game_studio_unlocked: data.game_studio_unlocked,
            daily_limit: data.daily_limit,
            daily_used: data.daily_used,
            tokens_used: data.tokens_used,
            tokens_limit: data.tokens_limit,
            images_used: data.images_used,
            images_limit: data.images_limit,
        });
    }
    catch (err) {
        emitResult(getWindow, {
            ok: false,
            provider: active.provider,
            error: err instanceof Error ? err.message : "Network error completing sign-in.",
        });
    }
    return true;
}
