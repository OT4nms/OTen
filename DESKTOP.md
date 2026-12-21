# OTen Desktop Application Guide

OTen Desktop packages the React + TypeScript UI into a real cross-platform Electron application connecting to your **Remote HTTPS Backend**, keeping all API keys (`GEMINI_API_KEY`, `ADMIN_PASSWORD`, SMTP credentials) strictly on the server.

## Supported Platforms & Installers
- **Windows:** `.exe` (NSIS installer with custom folder choice, Desktop & Start Menu shortcuts, uninstaller) and `.msi`
- **macOS:** `.dmg` (`arm64` Apple Silicon & `x64` Intel)
- **Linux:** `.AppImage` and `.deb`

## Architecture Overview
- `electron/main.ts` — Window lifecycle, privileged `app://oten` protocol (serves `dist/` with path-traversal confinement), single-instance lock, system tray, native menus, global shortcut (`Ctrl/Cmd + Shift + O`), and auto-updater.
- `electron/preload.ts` — Hardened `contextBridge` exposing a narrow `window.otenDesktop` API (`contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`).
- `electron/ipc/channels.ts` & `handlers.ts` — Strictly allowlisted IPC channels with sender-origin and payload validation.
- `electron/security.ts` — Session CSP, restricted OS permissions, navigation/popup lockdown, safe external link handling (`https:`, `http:`, `mailto:`).
- `electron/store.ts` — Desktop preferences and OS-keychain-encrypted session token storage via Electron `safeStorage`.
- `electron/updater.ts` — Automatic updates via `electron-updater` reading from GitHub Releases.
- `electron-builder.yml` — Cross-platform installer configuration.
- `.github/workflows/desktop-release.yml` — Automated free GitHub Actions matrix build for Windows, macOS, and Linux.

## Desktop Keyboard Shortcuts
- `Ctrl/Cmd + N` — New Chat
- `Ctrl/Cmd + ,` — Open Settings
- `Ctrl/Cmd + Shift + D` — Toggle Dark / Light Theme
- `Ctrl/Cmd + Shift + O` — Global shortcut to show/hide OTen Desktop

## Free Automated Builds (GitHub Actions — Recommended)
Building macOS `.dmg` and Windows `.exe`/`.msi` installers requires running on native OS runners. GitHub Actions provides these runners **free** for public repositories (and includes free minutes for private repos):

1. Push this repository to GitHub.
2. *(Optional)* In **Settings → Secrets and variables → Actions → Variables**, add `OTEN_BACKEND_URL` pointing to your deployed HTTPS backend URL (defaults to the current shared URL).
3. Update `version` in `package.json` (e.g. `1.0.0`), then push a version tag:
   ```bash
   git tag v1.0.0
   git push origin v1.0.0
   ```
4. GitHub Actions automatically builds:
   - `OTen-Setup-1.0.0-x64.exe` & `OTen-Setup-1.0.0-x64.msi`
   - `OTen-1.0.0-arm64.dmg` & `OTen-1.0.0-x64.dmg`
   - `OTen-1.0.0-x64.AppImage` & `OTen-1.0.0-x64.deb`
   - `latest*.yml` / `.blockmap` metadata for automatic updates
5. All installers appear automatically under **GitHub → Releases** for users to download and install.

You can also trigger a dry-run build anytime under **Actions → Build & Release Desktop Installers → Run workflow** to download installers as workflow artifacts without publishing a release.

## Note About Free Unsigned Installers
Because this setup is 100% free (no paid Apple Developer or Windows EV Code Signing certificates):
- **Windows:** SmartScreen may show *"Windows protected your PC"* on first launch → click **More info → Run anyway**.
- **macOS:** Gatekeeper may warn on first open → right-click `OTen.app` → **Open** (or allow in System Settings → Privacy & Security).
- **Linux:** Run `chmod +x OTen-*.AppImage && ./OTen-*.AppImage`, or install the `.deb` with `sudo dpkg -i OTen-*.deb`.

## Local Developer Build
```bash
npm install
npm run build
npm run build:electron
npm run desktop:dev
```
To test packaging locally for your current OS only:
```bash
npm run desktop:pack
```
*(Remember: never run Electron dev builds inside a headless cloud container without a display server — build/test the desktop window on your PC or via GitHub Actions.)*

## Configuring Backend Origin & Firebase Auth
- Inside the Desktop app under **Settings → OTen Desktop**, users or admins can set the **Remote HTTPS Backend URL**.
- If you host your backend on a custom domain, set `OTEN_ALLOWED_ORIGINS` (comma-separated) only if additional web origins are needed; `app://oten` is allowed automatically.
- All API keys (`GEMINI_API_KEY`, `ADMIN_NAME`, `ADMIN_PASSWORD`, SMTP) stay strictly on your backend server and are **never** bundled into desktop installers.

## Auto-Updates
Packaged desktop builds check GitHub Releases automatically on launch via `electron-updater` and download new versions in the background. Users see a **Restart & Update** button in the title bar and Settings once ready.

## Uninstalling
- **Windows:** Settings → Apps → Installed apps → **OTen AI Workspace** → Uninstall.
- **macOS:** Drag `OTen.app` from `/Applications` to Trash.
- **Linux:** `sudo apt remove oten` (for `.deb`) or delete the `.AppImage` file.
