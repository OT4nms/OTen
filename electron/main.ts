import {
  BrowserWindow,
  app,
  globalShortcut,
  nativeImage,
  protocol,
  session,
} from "electron";
import fs from "fs";
import path from "path";
import { IPC_CHANNELS } from "./ipc/channels";
import { registerIpcHandlers } from "./ipc/handlers";
import { buildApplicationMenu } from "./menu";
import {
  OAUTH_PROTOCOL,
  extractDesktopOAuthCallbackUrl,
  handleDesktopOAuthCallbackUrl,
  isDesktopOAuthCallbackUrl,
} from "./oauth";
import {
  APP_HOST,
  APP_ORIGIN,
  APP_SCHEME,
  attachNavigationGuards,
  configureSessionSecurity,
} from "./security";
import { getDesktopSettings } from "./store";
import { createSystemTray, destroySystemTray } from "./tray";
import { checkForDesktopUpdates, initAutoUpdater } from "./updater";

// Must be called before app.whenReady() so app://oten acts like a secure origin.
protocol.registerSchemesAsPrivileged([
  {
    scheme: APP_SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
]);

const MIME_TYPES: Record<string, string> = {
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

let mainWindow: BrowserWindow | null = null;
let isQuitting = false;

function getDistDir(): string {
  return path.join(app.getAppPath(), "dist");
}

function registerAppProtocol(): void {
  const distDir = path.resolve(getDistDir());
  protocol.handle(APP_SCHEME, async (request) => {
    const parsed = new URL(request.url);
    if (parsed.hostname !== APP_HOST) {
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
    if (reqPath === "/") reqPath = "/index.html";
    const resolved = path.resolve(distDir, `.${reqPath}`);

    // Strictly confine file reads to dist/ to prevent path traversal.
    if (!resolved.startsWith(distDir + path.sep) && resolved !== distDir) {
      return new Response("Forbidden", { status: 403 });
    }

    let targetFile = resolved;
    if (!fs.existsSync(targetFile) || fs.statSync(targetFile).isDirectory()) {
      targetFile = path.join(distDir, "index.html");
    }

    const ext = path.extname(targetFile).toLowerCase();
    const contentType = MIME_TYPES[ext] || "application/octet-stream";
    const body = fs.readFileSync(targetFile);
    return new Response(body, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "X-Content-Type-Options": "nosniff",
      },
    });
  });
}

function resolveAppIconPath(): string {
  return app.isPackaged
    ? path.join(process.resourcesPath, "assets", "pwa-512x512.png")
    : path.join(app.getAppPath(), "public", "pwa-512x512.png");
}

function createMainWindow(): BrowserWindow {
  const settings = getDesktopSettings();
  const isMac = process.platform === "darwin";
  const icon = nativeImage.createFromPath(resolveAppIconPath());

  const win = new BrowserWindow({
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
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: true,
    },
  });

  attachNavigationGuards(win);

  win.once("ready-to-show", () => {
    win.show();
  });

  const syncMaximizedState = () => {
    if (!win.isDestroyed() && !win.webContents.isDestroyed()) {
      win.webContents.send(IPC_CHANNELS.WINDOW_MAXIMIZED_CHANGED, win.isMaximized());
    }
  };

  win.on("maximize", syncMaximizedState);
  win.on("unmaximize", syncMaximizedState);
  win.on("restore", syncMaximizedState);
  win.on("enter-full-screen", syncMaximizedState);
  win.on("leave-full-screen", syncMaximizedState);

  win.on("close", (event) => {
    const currentSettings = getDesktopSettings();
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
  if (devUrl && !app.isPackaged) {
    void win.loadURL(devUrl);
  } else {
    void win.loadURL(`${APP_ORIGIN}/`);
  }

  return win;
}

function quitApplication(): void {
  isQuitting = true;
  destroySystemTray();
  app.quit();
}

const singleInstance = app.requestSingleInstanceLock();
if (!singleInstance) {
  app.quit();
} else {
  app.setName("OTen");

  // Register custom oten:// deep link for desktop OAuth callbacks (Google, GitHub, Discord).
  if (app.isPackaged) {
    app.setAsDefaultProtocolClient(OAUTH_PROTOCOL);
  } else if (process.defaultApp && process.argv.length >= 2) {
    app.setAsDefaultProtocolClient(OAUTH_PROTOCOL, process.execPath, [path.resolve(process.argv[1])]);
  }

  app.on("open-url", (event, url) => {
    if (isDesktopOAuthCallbackUrl(url)) {
      event.preventDefault();
      void handleDesktopOAuthCallbackUrl(url, () => mainWindow);
    }
  });

  app.on("second-instance", (_event, commandLine) => {
    const callbackArg = extractDesktopOAuthCallbackUrl(commandLine);
    if (callbackArg) {
      void handleDesktopOAuthCallbackUrl(callbackArg, () => mainWindow);
    }
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });

  void app.whenReady().then(() => {
    const settings = getDesktopSettings();
    let backendOrigin = "";
    try {
      backendOrigin = new URL(settings.backendUrl).origin;
    } catch {
      backendOrigin = "";
    }

    configureSessionSecurity(session.defaultSession, backendOrigin);
    registerAppProtocol();
    registerIpcHandlers(() => mainWindow);

    mainWindow = createMainWindow();

    buildApplicationMenu(
      () => mainWindow,
      () => {
        void checkForDesktopUpdates(() => mainWindow);
      },
      quitApplication
    );

    createSystemTray(
      () => mainWindow,
      (action) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send(IPC_CHANNELS.MENU_ACTION, action);
        }
      },
      quitApplication
    );

    initAutoUpdater(() => mainWindow);

    try {
      globalShortcut.register("CommandOrControl+Shift+O", () => {
        if (!mainWindow || mainWindow.isDestroyed()) {
          mainWindow = createMainWindow();
          return;
        }
        if (mainWindow.isVisible() && mainWindow.isFocused()) {
          mainWindow.hide();
        } else {
          if (mainWindow.isMinimized()) mainWindow.restore();
          mainWindow.show();
          mainWindow.focus();
        }
      });
    } catch {
      // Ignore shortcut conflicts with other apps
    }

    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        mainWindow = createMainWindow();
      } else if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.show();
        mainWindow.focus();
      }
    });
  });

  app.on("before-quit", () => {
    isQuitting = true;
    globalShortcut.unregisterAll();
    destroySystemTray();
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") {
      app.quit();
    }
  });
}
