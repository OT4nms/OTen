import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Crown, RefreshCw, Sparkles, TerminalSquare } from "lucide-react";
import { api } from "../api/client";
import type { PricingConfig, PricingCurrency, QuotaState } from "../types";

interface PricingPanelProps {
  isAuthenticated: boolean;
  quota?: QuotaState;
  userId?: number;
  userEmail?: string;
  onRefreshSession?: () => Promise<void>;
  onAuthPrompt?: (mode: "login" | "register") => void;
  onOpenOtex?: () => void;
  embedded?: boolean;
}

function formatCurrency(amount: number, currency: PricingCurrency): string {
  const clean = Number.isInteger(amount) ? String(amount) : amount.toFixed(2);
  if (currency === "USD") return `$${clean}`;
  if (currency === "EUR") return `€${clean}`;
  return `${clean} MAD`;
}

export function PricingPanel({
  isAuthenticated,
  onRefreshSession,
  onAuthPrompt,
  onOpenOtex,
  embedded = false,
}: PricingPanelProps) {
  const [pricing, setPricing] = useState<PricingConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshingStatus, setRefreshingStatus] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const pRes = await api.getPricing();
      setPricing(pRes.pricing);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load plans.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleRefreshPlan = async () => {
    setRefreshingStatus(true);
    try {
      await loadData();
      if (onRefreshSession) await onRefreshSession();
    } finally {
      setRefreshingStatus(false);
    }
  };

  if (loading || !pricing) {
    return (
      <div className={embedded ? "bg-transparent" : "flex-1 overflow-y-auto p-5 lg:p-8 bg-[var(--j-bg)]"}>
        <div className={embedded ? "max-w-5xl space-y-6 animate-pulse" : "max-w-5xl mx-auto space-y-6 animate-pulse"}>
          <div className="h-8 w-64 rounded-lg bg-[var(--j-surface)] border border-[var(--j-border)]" />
          <div className="grid md:grid-cols-3 gap-6">
            <div className="h-80 rounded-2xl bg-[var(--j-surface)] border border-[var(--j-border)]" />
            <div className="h-80 rounded-2xl bg-[var(--j-surface)] border border-[var(--j-border)]" />
            <div className="h-80 rounded-2xl bg-[var(--j-surface)] border border-[var(--j-border)]" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={embedded ? "bg-transparent" : "flex-1 overflow-y-auto p-5 lg:p-8 bg-transparent"}>
      <div className={embedded ? "max-w-5xl space-y-6" : "max-w-5xl mx-auto space-y-6 oten-slow-rise"}>
        {/* Header */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            {embedded ? (
              <h2 className="font-display text-xl font-bold tracking-tight oten-silver-text [text-wrap:balance]">
                OTen Plans &amp; Access
              </h2>
            ) : (
              <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight oten-silver-text [text-wrap:balance]">
                OTen Plans &amp; Access
              </h1>
            )}
            <p className="text-xs sm:text-sm text-[var(--j-text-dim)] leading-relaxed">
              OTen Standard, OTen Pro, and OTEX Code are completely free and active for everyone with unlimited chat,
              tokens, photos, PDFs, Deep OSINT, and AI project engineering.
            </p>
          </div>

          {isAuthenticated && (
            <button
              type="button"
              onClick={() => void handleRefreshPlan()}
              disabled={refreshingStatus}
              title="Refresh plan status"
              className="h-9 px-3.5 rounded-xl oten-glass text-xs font-medium text-[var(--j-text)] hover:border-[var(--j-border-strong)] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshingStatus ? "animate-spin" : ""}`} />
              <span>Refresh</span>
            </button>
          )}
        </div>

        {error && (
          <div className="rounded-xl border border-red-500/35 bg-red-950/60 px-4 py-3 text-xs text-red-200">{error}</div>
        )}

        {/* Active Unlimited Strip */}
        {isAuthenticated && (
          <div className="rounded-2xl oten-glass p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="text-xs font-semibold text-[var(--j-text)] flex flex-wrap items-center gap-2">
                <Sparkles className="w-3.5 h-3.5 text-[var(--j-accent-text)]" />
                <span>Current Plan: OTen Pro + OTEX Code</span>
                <span className="font-normal text-[var(--j-text-faint)]">· Free &amp; Unlocked</span>
              </div>
              <div className="text-xs text-[var(--j-text-dim)] font-mono tabular-nums">
                Unlimited Chat · OTen Pro OSINT &amp; Memory · OTEX Code Studio · $0 / forever
              </div>
            </div>
          </div>
        )}

        {/* Three Cards */}
        <div className="grid md:grid-cols-3 gap-5 items-stretch">
          {/* Standard OTen (Free) */}
          <div className="rounded-2xl oten-glass oten-sheen p-6 flex flex-col justify-between gap-6">
            <div className="space-y-4">
              <div className="space-y-1">
                <div className="flex items-baseline justify-between gap-2">
                  <h2 className="font-display text-lg font-semibold text-[var(--j-text)]">OTen Standard</h2>
                  <span className="text-xs font-medium text-[var(--j-text-dim)]">
                    Active
                  </span>
                </div>
                <p className="text-xs text-[var(--j-text-dim)]">Full unlimited core chat &amp; documents</p>
              </div>

              <div className="pt-2 border-t border-[var(--j-border)]">
                <div className="flex items-baseline gap-1.5">
                  <span className="text-3xl font-bold font-mono tabular-nums text-[var(--j-text)]">
                    {formatCurrency(0, pricing.currency)}
                  </span>
                  <span className="text-xs text-[var(--j-text-dim)]">/ forever</span>
                </div>
                <p className="text-[11px] text-[var(--j-text-faint)] mt-1">
                  No subscription needed · includes offline PC Ollama mode
                </p>
              </div>

              <div className="space-y-2.5 text-xs text-[var(--j-text-dim)]">
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-[var(--j-text)] shrink-0 mt-0.5" />
                  <span>Unlimited multilingual chat &amp; voice input</span>
                </div>
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-[var(--j-text)] shrink-0 mt-0.5" />
                  <span>Unlimited PDF, code, and photo uploads</span>
                </div>
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-[var(--j-text)] shrink-0 mt-0.5" />
                  <span>OTen Fast mode &amp; offline local Ollama support</span>
                </div>
              </div>
            </div>

            <div>
              {isAuthenticated ? (
                <div className="h-11 rounded-xl border border-[var(--j-border-strong)] bg-[var(--j-bg)] text-[var(--j-text)] text-xs font-semibold flex items-center justify-center">
                  Included Free
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => onAuthPrompt?.("register")}
                  className="w-full h-11 rounded-xl bg-white text-black text-xs font-semibold hover:bg-neutral-200 cursor-pointer"
                >
                  Start Free · Unlimited
                </button>
              )}
            </div>
          </div>

          {/* OTEX Code — Free Engineering & Security Studio */}
          <div className="rounded-2xl oten-glass oten-sheen p-6 flex flex-col justify-between gap-6 transition-all duration-500">
            <div className="space-y-4">
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-lg font-bold text-[var(--j-text)] inline-flex items-center gap-2">
                    <TerminalSquare className="w-4 h-4 text-[var(--j-text)]" />
                    <span>OTEX Code</span>
                  </h2>
                  <span className="text-[11px] font-mono text-[var(--j-text-dim)]">
                    Free · Unlocked
                  </span>
                </div>
                <p className="text-xs text-[var(--j-text-dim)]">
                  Free AI coding &amp; vulnerability auditing workspace for all users
                </p>
              </div>

              <div className="pt-2 border-t border-[var(--j-border)]">
                <div className="flex items-baseline gap-1.5">
                  <span className="text-3xl font-bold font-mono tabular-nums text-[var(--j-text)]">
                    {formatCurrency(0, pricing.currency)}
                  </span>
                  <span className="text-xs text-[var(--j-text-dim)]">/ forever</span>
                </div>
                <p className="text-[11px] text-[var(--j-text-faint)] mt-1">
                  Free forever · unlocked automatically for every account
                </p>
              </div>

              <div className="space-y-2.5 text-xs text-[var(--j-text-dim)]">
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-[var(--j-text)] shrink-0 mt-0.5" />
                  <span>AI multi-file Project Creator &amp; saved workspace tree</span>
                </div>
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-[var(--j-text)] shrink-0 mt-0.5" />
                  <span>Pick exact file(s) &amp; upload local code for targeted edits</span>
                </div>
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-[var(--j-text)] shrink-0 mt-0.5" />
                  <span>Vulnerability Auditor (SQLi, XSS, IDOR, SSRF, secrets &amp; CWE)</span>
                </div>
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-[var(--j-text)] shrink-0 mt-0.5" />
                  <span>One-click Apply Patch, terminal runner &amp; ZIP export</span>
                </div>
              </div>
            </div>

            {isAuthenticated ? (
              <button
                type="button"
                onClick={onOpenOtex}
                className="w-full h-11 rounded-xl j-cta text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <TerminalSquare className="w-3.5 h-3.5" />
                <span>Open OTEX Code</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onAuthPrompt?.("register")}
                className="w-full h-11 rounded-xl j-cta text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <TerminalSquare className="w-3.5 h-3.5" />
                <span>Start Free with OTEX Code</span>
              </button>
            )}
          </div>

          {/* OTen Pro — Free for Everyone */}
          <div className="rounded-2xl oten-glass oten-sheen p-6 flex flex-col justify-between gap-6 transition-all duration-500">
            <div className="space-y-4">
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-lg font-bold text-[var(--j-text)] inline-flex items-center gap-2">
                    <Crown className="w-4 h-4 text-[var(--j-text)]" />
                    <span>OTen Pro</span>
                  </h2>
                  <span className="text-[11px] font-mono text-[var(--j-text-dim)]">
                    Free · Active
                  </span>
                </div>
                <p className="text-xs text-[var(--j-text-dim)]">Full Deep OSINT, Image Intelligence &amp; Long-Term Memory</p>
              </div>

              <div className="pt-2 border-t border-[var(--j-border)]">
                <div className="flex items-baseline gap-1.5">
                  <span className="text-3xl font-bold font-mono tabular-nums text-[var(--j-text)]">
                    {formatCurrency(0, pricing.currency)}
                  </span>
                  <span className="text-xs text-[var(--j-text-dim)]">/ forever</span>
                </div>
                <p className="text-[11px] text-[var(--j-text-faint)] mt-1">
                  Completely free and active for all signed-in users
                </p>
              </div>

              <div className="space-y-2.5 text-xs text-[var(--j-text-dim)]">
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-[var(--j-text)] shrink-0 mt-0.5" />
                  <span>Full Deep OSINT &amp; multi-source /deep Research reports</span>
                </div>
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-[var(--j-text)] shrink-0 mt-0.5" />
                  <span>Image Intelligence, visual OSINT &amp; embedded code/malware triage</span>
                </div>
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-[var(--j-text)] shrink-0 mt-0.5" />
                  <span>Source Code Inspector &amp; downloadable .zip project folder exports</span>
                </div>
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-[var(--j-text)] shrink-0 mt-0.5" />
                  <span>Interactive Mermaid Diagrams (flowcharts, architecture, ER &amp; sequence)</span>
                </div>
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-[var(--j-text)] shrink-0 mt-0.5" />
                  <span>Private Long-Term Memory across all conversations</span>
                </div>
              </div>
            </div>

            {isAuthenticated ? (
              <div className="h-11 rounded-xl border border-[var(--j-border-strong)] bg-[var(--j-surface)] text-[var(--j-text)] text-xs font-semibold flex items-center justify-center gap-2">
                <Crown className="w-3.5 h-3.5" />
                <span>OTen Pro · Active &amp; Free</span>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => onAuthPrompt?.("register")}
                className="w-full h-11 rounded-xl j-cta text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Crown className="w-3.5 h-3.5" />
                <span>Start Free with OTen Pro</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
