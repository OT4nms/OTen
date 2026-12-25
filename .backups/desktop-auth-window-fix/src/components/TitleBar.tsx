import { Download, Minus, Moon, Square, Sun, X } from "lucide-react";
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
      className={`oten-drag h-9 shrink-0 select-none border-b border-[var(--j-border)] bg-[var(--j-bg-sub)] flex items-center justify-between gap-2 ${
        isMac ? "ps-20 pe-3" : "ps-3 pe-0"
      }`}
    >
      <div className="flex items-center gap-2 min-w-0">
        <img
          src="/assets/oten-logo-transparent.png"
          alt="OTen"
          className="w-4 h-4 object-contain shrink-0"
        />
        <span className="text-[11px] font-semibold tracking-tight text-[var(--j-text)] truncate">
          OTen Desktop
        </span>
        {updateState.status === "downloaded" && (
          <button
            type="button"
            onClick={onInstallUpdate}
            className="oten-no-drag inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/35 text-[10px] font-medium text-emerald-400 hover:bg-emerald-500/25 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3 h-3" />
            <span>Restart &amp; Update{updateState.version ? ` (${updateState.version})` : ""}</span>
          </button>
        )}
      </div>

      <div className="oten-no-drag flex items-center h-full shrink-0">
        <button
          type="button"
          onClick={onToggleTheme}
          title={theme === "light" ? "Switch to Dark theme" : "Switch to Light theme"}
          aria-label="Toggle theme"
          className="h-7 w-7 mr-1 rounded-md flex items-center justify-center text-[var(--j-text-dim)] hover:text-[var(--j-text)] hover:bg-[var(--j-surface-hover)] cursor-pointer"
        >
          {theme === "light" ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
        </button>

        {!isMac && (
          <>
            <button
              type="button"
              onClick={onMinimize}
              aria-label="Minimize window"
              className="h-full w-11 flex items-center justify-center text-[var(--j-text-dim)] hover:text-[var(--j-text)] hover:bg-[var(--j-surface-hover)] cursor-pointer"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onToggleMaximize}
              aria-label={isMaximized ? "Restore window" : "Maximize window"}
              className="h-full w-11 flex items-center justify-center text-[var(--j-text-dim)] hover:text-[var(--j-text)] hover:bg-[var(--j-surface-hover)] cursor-pointer"
            >
              <Square className={isMaximized ? "w-2.5 h-2.5" : "w-3 h-3"} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close window"
              className="h-full w-11 flex items-center justify-center text-[var(--j-text-dim)] hover:text-white hover:bg-rose-600 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </>
        )}
      </div>
    </div>
  );
}
