import { Download, Minus, Moon, Sun, X } from "lucide-react";
import type { DesktopUpdateStateView } from "../hooks/useDesktop";
import type { ThemeId } from "../types";

interface TitleBarProps {
  platform?: string;
  isMaximized: boolean;
  theme: ThemeId;
  updateState: DesktopUpdateStateView;
  onToggleTheme: () => void;
  onMinimize: () => void;
  onToggleMaximize: () => void;
  onClose: () => void;
  onInstallUpdate: () => void;
}

function RestoreWindowIcon() {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 12 12"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.25"
      aria-hidden="true"
    >
      <path d="M3.5 3.5V2h6.5v6.5H8.5" />
      <rect x="2" y="3.5" width="6.5" height="6.5" rx="0.5" />
    </svg>
  );
}

function MaximizeWindowIcon() {
  return (
    <svg
      width="11"
      height="11"
      viewBox="0 0 12 12"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.25"
      aria-hidden="true"
    >
      <rect x="1.5" y="1.5" width="9" height="9" rx="0.75" />
    </svg>
  );
}

export function TitleBar({
  platform,
  isMaximized,
  theme,
  updateState,
  onToggleTheme,
  onMinimize,
  onToggleMaximize,
  onClose,
  onInstallUpdate,
}: TitleBarProps) {
  const isMac = platform === "darwin";

  return (
    <div
      role="banner"
      className={`oten-drag h-10 shrink-0 select-none border-b border-[var(--j-border)] bg-[var(--j-bg-sub)]/95 backdrop-blur-md flex items-center justify-between gap-2 relative z-50 ${
        isMac ? "ps-20 pe-3" : "ps-3.5 pe-0"
      }`}
    >
      {/* Left Brand Area */}
      <div className="flex items-center gap-2.5 min-w-0 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <img
            src="/assets/oten-logo-transparent.png"
            alt="OTen"
            draggable={false}
            className="w-4 h-4 object-contain shrink-0 drop-shadow-[0_0_6px_rgba(255,255,255,0.18)]"
          />
          <span className="font-display text-xs font-bold tracking-tight text-[var(--j-text)] whitespace-nowrap">
            OTen
          </span>
          <span className="text-[9px] font-mono font-medium uppercase tracking-[0.14em] text-[var(--j-text-faint)] whitespace-nowrap">
            Desktop
          </span>
        </div>

        {updateState.status === "downloaded" && (
          <button
            type="button"
            onClick={onInstallUpdate}
            className="oten-no-drag hover:!translate-y-0 active:!scale-100 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[var(--j-surface-active)] border border-[var(--j-border-strong)] text-[10px] font-semibold text-[var(--j-text)] hover:bg-[var(--j-surface-hover)] cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3 h-3 shrink-0" />
            <span>Restart &amp; Update{updateState.version ? ` (${updateState.version})` : ""}</span>
          </button>
        )}
      </div>

      {/* Dedicated Draggable Center Region (double-click toggles maximize/restore) */}
      <div
        className="oten-drag flex-1 h-full min-w-4"
        onDoubleClick={isMac ? undefined : onToggleMaximize}
        aria-hidden="true"
      />

      {/* Right Action & Window Control Cluster */}
      <div className="oten-no-drag flex items-center h-full shrink-0">
        <button
          type="button"
          onClick={onToggleTheme}
          title={theme === "light" ? "Switch to Dark theme" : "Switch to Light theme"}
          aria-label="Toggle theme"
          className="oten-no-drag hover:!translate-y-0 active:!scale-100 h-7 w-7 mr-1 rounded-md flex items-center justify-center text-[var(--j-text-dim)] hover:text-[var(--j-text)] hover:bg-[var(--j-surface-hover)] cursor-pointer transition-colors"
        >
          {theme === "light" ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
        </button>

        {!isMac && (
          <>
            <span className="h-4 w-px bg-[var(--j-border)] mr-0.5 shrink-0" aria-hidden="true" />
            <button
              type="button"
              onClick={onMinimize}
              title="Minimize"
              aria-label="Minimize window"
              className="oten-no-drag hover:!translate-y-0 active:!scale-100 h-full w-11 flex items-center justify-center text-[var(--j-text-dim)] hover:text-[var(--j-text)] hover:bg-[var(--j-surface-hover)] active:bg-[var(--j-surface-active)] cursor-pointer transition-colors"
            >
              <Minus className="w-3.5 h-3.5" strokeWidth={1.6} />
            </button>
            <button
              type="button"
              onClick={onToggleMaximize}
              title={isMaximized ? "Restore" : "Maximize"}
              aria-label={isMaximized ? "Restore window" : "Maximize window"}
              className="oten-no-drag hover:!translate-y-0 active:!scale-100 h-full w-11 flex items-center justify-center text-[var(--j-text-dim)] hover:text-[var(--j-text)] hover:bg-[var(--j-surface-hover)] active:bg-[var(--j-surface-active)] cursor-pointer transition-colors"
            >
              {isMaximized ? <RestoreWindowIcon /> : <MaximizeWindowIcon />}
            </button>
            <button
              type="button"
              onClick={onClose}
              title="Close"
              aria-label="Close window"
              className="oten-no-drag hover:!translate-y-0 active:!scale-100 h-full w-11 flex items-center justify-center text-[var(--j-text-dim)] hover:text-white hover:bg-rose-600 active:bg-rose-700 cursor-pointer transition-colors"
            >
              <X className="w-4 h-4" strokeWidth={1.6} />
            </button>
          </>
        )}
      </div>
    </div>
  );
}
