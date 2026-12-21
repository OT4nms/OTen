import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Clock, Crown, RefreshCw, Sparkles } from "lucide-react";
import { api } from "../api/client";
import type { PricingConfig, PricingCurrency, QuotaState } from "../types";

interface PricingPanelProps {
  isAuthenticated: boolean;
  quota?: QuotaState;
  userId?: number;
  userEmail?: string;
  onRefreshSession?: () => Promise<void>;
  onAuthPrompt?: (mode: "login" | "register") => void;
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
      setError(err instanceof Error ? err.message : "Failed to load pricing.");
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
      <div className="flex-1 overflow-y-auto p-5 lg:p-8 bg-[var(--j-bg)]">
        <div className="max-w-5xl mx-auto space-y-6 animate-pulse">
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
    <div className="flex-1 overflow-y-auto p-5 lg:p-8 bg-[var(--j-bg)]">
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-[var(--j-text)] [text-wrap:balance]">
              OTen Plans &amp; Roadmap
            </h1>
            <p className="text-xs sm:text-sm text-[var(--j-text-dim)] leading-relaxed">
              OTen Standard is active for everyone with unlimited chat, unlimited tokens, unlimited photos, and
              unlimited PDF files. OTen Pro is coming soon.
            </p>
          </div>

          {isAuthenticated && (
            <button
              type="button"
              onClick={() => void handleRefreshPlan()}
              disabled={refreshingStatus}
              title="Refresh plan status"
              className="h-9 px-3 rounded-xl bg-[var(--j-surface)] border border-[var(--j-border)] text-xs font-medium text-[var(--j-text)] hover:bg-[var(--j-surface-hover)] inline-flex items-center gap-1.5 whitespace-nowrap"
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
          <div className="rounded-2xl bg-[var(--j-surface)] border border-[var(--j-border)] p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-0.5">
              <div className="text-xs font-semibold text-[var(--j-text)] flex flex-wrap items-center gap-2">
                <Sparkles className="w-3.5 h-3.5 text-white" />
                <span>Current Plan: OTen Standard (Unlimited)</span>
              </div>
              <div className="text-xs text-[var(--j-text-dim)] font-mono tabular-nums">
                Unlimited Chat · Unlimited Tokens · Unlimited Photos · Unlimited PDF &amp; Code Files
              </div>
            </div>
          </div>
        )}

        {/* Two Cards */}
        <div className="grid md:grid-cols-2 gap-5 items-stretch">
          {/* Standard OTen (Unlimited) */}
          <div className="rounded-2xl oten-panel border-2 border-white p-6 flex flex-col justify-between gap-6">
            <div className="space-y-4">
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-lg font-bold text-[var(--j-text)]">OTen Standard</h2>
                  <span className="px-2 py-0.5 rounded-md bg-white text-black text-[10px] font-bold uppercase tracking-wider">
                    Active
                  </span>
                </div>
                <p className="text-xs text-[var(--j-text-dim)]">Full unlimited access for everyone</p>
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

            </div>

            <div>
              {isAuthenticated ? (
                <div className="h-11 rounded-xl bg-white text-black text-xs font-semibold flex items-center justify-center">
                  Your Active Unlimited Plan
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => onAuthPrompt?.("register")}
                  className="w-full h-11 rounded-xl bg-white text-black text-xs font-semibold hover:bg-neutral-200"
                >
                  Start Free · Unlimited
                </button>
              )}
            </div>
          </div>

          {/* OTen Pro — Is Coming */}
          <div className="rounded-2xl bg-[var(--j-surface)] border border-[var(--j-border)] p-6 flex flex-col justify-between gap-6">
            <div className="space-y-4">
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-lg font-bold text-[var(--j-text)] inline-flex items-center gap-2">
                    <Crown className="w-4 h-4 text-white" />
                    <span>OTen Pro</span>
                  </h2>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-[var(--j-border-strong)] bg-[var(--j-bg)] text-[10px] font-mono font-bold uppercase tracking-wider text-[var(--j-text)]">
                    <Clock className="w-3 h-3" />
                    <span>Is Coming</span>
                  </span>
                </div>
                <p className="text-xs text-[var(--j-text-dim)]">OTen Pro is coming soon</p>
              </div>

              <div className="pt-2 border-t border-[var(--j-border)]">
                <div className="text-2xl font-bold font-display text-[var(--j-text)]">Is Coming</div>
                <p className="text-[11px] text-[var(--j-text-faint)] mt-1">
                  Currently unavailable while Standard remains unlimited for everyone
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

            <button
              type="button"
              disabled
              className="w-full h-11 rounded-xl border border-[var(--j-border)] bg-[var(--j-bg)] text-xs font-semibold text-[var(--j-text-faint)] cursor-not-allowed inline-flex items-center justify-center gap-2"
            >
              <Clock className="w-3.5 h-3.5" />
              <span>OTen Pro · Is Coming</span>
            </button>
          </div>

        </div>

      </div>
    </div>
  );
}
