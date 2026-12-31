import { useEffect, useState } from "react";
import { Check, Download, ExternalLink, Monitor, Smartphone, X } from "lucide-react";
import { usePWAInstall } from "../hooks/usePWAInstall";

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  useEffect(() => {
    if (!showGuide) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowGuide(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showGuide]);

  if (isInstalled) {
    return null;
  }

  const inIframe = typeof window !== "undefined" && window.self !== window.top;
  const currentUrl = typeof window !== "undefined" ? window.location.origin : "/";

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (!accepted) {
        setShowGuide(true);
      }
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 bg-[var(--j-surface)] border border-[var(--j-border-strong)] text-[var(--j-text)] text-xs font-medium hover:bg-[var(--j-surface-hover)] whitespace-nowrap shrink-0 cursor-pointer transition-colors"
      >
        <Download className="w-3.5 h-3.5 text-[var(--j-accent-text)]" />
        <span>{isIOS ? "Install on iOS" : "Install OTen"}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-[var(--j-bg)] border border-[var(--j-border-strong)] p-5 shadow-2xl space-y-4 text-left"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src="/pwa-192x192.png"
                  alt="OTen"
                  className="w-9 h-9 rounded-lg border border-[var(--j-border)] object-cover shrink-0"
                />
                <div className="min-w-0">
                  <h3 className="font-display text-sm font-semibold text-[var(--j-text)]">
                    Install OTen Desktop &amp; Mobile
                  </h3>
                  <p className="text-[11px] text-[var(--j-text-faint)]">
                    Standalone app window · Desktop icon &amp; Taskbar pin
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="w-7 h-7 rounded-lg flex items-center justify-center border border-[var(--j-border)] bg-[var(--j-surface)] text-[var(--j-text-dim)] hover:text-[var(--j-text)] cursor-pointer shrink-0"
                aria-label="Close install guide"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {inIframe && (
              <div className="rounded-xl border border-[var(--j-border-strong)] bg-[var(--j-surface)] p-3.5 space-y-2.5 text-xs text-[var(--j-text-dim)] leading-relaxed">
                <p>
                  You are viewing OTen inside an embedded preview frame, where browsers block direct desktop install.
                  Open OTen in its own browser tab to install it onto your Desktop.
                </p>
                <a
                  href={currentUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-8 inline-flex items-center gap-1.5 px-3 rounded-lg bg-white text-black text-xs font-semibold hover:bg-neutral-200 transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open in New Tab</span>
                </a>
              </div>
            )}

            <div className="space-y-2.5 text-xs text-[var(--j-text-dim)] leading-relaxed">
              <div className="rounded-xl border border-[var(--j-border)] bg-[var(--j-surface)] p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-semibold text-[var(--j-text)]">
                    <Monitor className="w-3.5 h-3.5" />
                    <span>Windows Desktop App (Chrome / Edge)</span>
                  </div>
                  <span className="text-[10px] font-mono uppercase tracking-wide text-emerald-400">Instant</span>
                </div>
                <p>
                  Click the <strong className="text-[var(--j-text)]">Install OTen</strong> icon in the address bar
                  (right side), or open the browser menu (<strong className="text-[var(--j-text)]">⋮</strong>) &rarr;{" "}
                  <strong className="text-[var(--j-text)]">Cast, save, and share</strong> &rarr;{" "}
                  <strong className="text-[var(--j-text)]">Install OTen</strong>.
                </p>
                <ul className="space-y-1 pt-0.5 text-[11px] text-[var(--j-text-dim)]">
                  <li className="flex items-center gap-1.5">
                    <Check className="w-3 h-3 text-emerald-400 shrink-0" />
                    <span>Creates a real Desktop shortcut &amp; Start Menu icon</span>
                  </li>
                  <li className="flex items-center gap-1.5">
                    <Check className="w-3 h-3 text-emerald-400 shrink-0" />
                    <span>Opens in its own window with no browser toolbar</span>
                  </li>
                </ul>
              </div>

              <div className="rounded-xl border border-[var(--j-border)] bg-[var(--j-surface)] p-3.5 space-y-1.5">
                <div className="flex items-center gap-1.5 font-semibold text-[var(--j-text)]">
                  <Smartphone className="w-3.5 h-3.5" />
                  <span>{isIOS ? "iPhone / iPad (Safari)" : "Phone (Android & iPhone)"}</span>
                </div>
                {isIOS ? (
                  <p>
                    Tap <strong className="text-[var(--j-text)]">Share</strong> in Safari &rarr;{" "}
                    <strong className="text-[var(--j-text)]">Add to Home Screen</strong>.
                  </p>
                ) : (
                  <p>
                    <strong className="text-[var(--j-text)]">Android:</strong> Chrome menu (
                    <strong className="text-[var(--j-text)]">⋮</strong>) &rarr;{" "}
                    <strong className="text-[var(--j-text)]">Install app</strong>.{" "}
                    <strong className="text-[var(--j-text)]">iPhone:</strong> Safari{" "}
                    <strong className="text-[var(--j-text)]">Share</strong> &rarr;{" "}
                    <strong className="text-[var(--j-text)]">Add to Home Screen</strong>.
                  </p>
                )}
              </div>
            </div>

            {isInstallable && (
              <button
                type="button"
                onClick={() => void handleClick()}
                className="w-full h-9 rounded-lg bg-white text-black text-xs font-semibold hover:bg-neutral-200 inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Install Now</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className={`w-full h-9 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                isInstallable
                  ? "border border-[var(--j-border)] bg-[var(--j-surface)] text-[var(--j-text-dim)] hover:text-[var(--j-text)]"
                  : "bg-white text-black hover:bg-neutral-200"
              }`}
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}
