import { Cookie, ShieldCheck } from "lucide-react";
import type { CookieConsentChoice, CookieConsentStatus } from "../types";

interface CookieConsentBannerProps {
  status: CookieConsentStatus;
  busy?: boolean;
  onSelectChoice: (choice: CookieConsentChoice) => void;
  onOpenCookiePolicy?: () => void;
}

export function CookieConsentBanner({
  status,
  busy = false,
  onSelectChoice,
  onOpenCookiePolicy,
}: CookieConsentBannerProps) {
  if (status !== "unset") return null;

  return (
    <div
      role="dialog"
      aria-label="Cookie preferences"
      className="fixed bottom-4 inset-x-4 sm:inset-x-auto sm:end-4 sm:max-w-md z-50 rounded-2xl border border-[var(--j-border-strong)] bg-[var(--j-bg-sub)] shadow-2xl p-4 sm:p-5 space-y-3.5"
    >
      <div className="flex items-start gap-3">
        <div className="w-8 h-8 rounded-lg border border-[var(--j-border)] bg-[var(--j-surface)] flex items-center justify-center shrink-0 text-[var(--j-text)]">
          <Cookie className="w-4 h-4" />
        </div>
        <div className="min-w-0 space-y-1">
          <h2 className="font-display text-sm font-semibold text-[var(--j-text)]">
            Cookie &amp; Storage Preferences
          </h2>
          <p className="text-xs leading-relaxed text-[var(--j-text-dim)]">
            OTen uses <span className="font-medium text-[var(--j-text)]">essential cookies</span> to keep your login
            session and security protection active.{" "}
            <span className="font-medium text-[var(--j-text)]">Optional storage</span> remembers UI drafts, snow mode,
            and local offline snapshot caches.
          </p>
        </div>
      </div>

      <div className="rounded-xl border border-[var(--j-border)] bg-[var(--j-bg)] px-3 py-2 flex items-center gap-2 text-[11px] text-[var(--j-text-dim)]">
        <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
        <span>Essential authentication cookies always stay active so your account remains signed in safely.</span>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
        {onOpenCookiePolicy ? (
          <button
            type="button"
            onClick={onOpenCookiePolicy}
            className="text-[11px] font-medium text-[var(--j-text-dim)] hover:text-[var(--j-text)] underline underline-offset-2 cursor-pointer"
          >
            Cookie Policy
          </button>
        ) : (
          <span />
        )}

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => onSelectChoice("essential")}
            className="h-8 px-3 rounded-lg border border-[var(--j-border-strong)] bg-[var(--j-surface)] text-xs font-medium text-[var(--j-text)] hover:bg-[var(--j-surface-hover)] disabled:opacity-50 cursor-pointer"
          >
            Reject Optional
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => onSelectChoice("all")}
            className="h-8 px-3.5 rounded-lg bg-[var(--j-accent)] text-[var(--j-accent-fg)] text-xs font-semibold hover:bg-[var(--j-accent-hover)] disabled:opacity-50 cursor-pointer"
          >
            Accept All
          </button>
        </div>
      </div>
    </div>
  );
}
