"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.IPC_CHANNELS = void 0;
exports.IPC_CHANNELS = {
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
