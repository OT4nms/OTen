import React, { useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  ExternalLink,
  FolderOpen,
  GitBranch,
  Loader2,
  Mail,
  Music,
  Palette,
  RefreshCw,
  PlugZap,
  RotateCw,
  AlertCircle,
} from "lucide-react";
import { api, getExpectedBackendOrigin } from "../api/client";
import type { PluginActionCard, PluginProvider } from "../types";
import { connectGoogleWorkspace, subscribeWorkspaceAuth } from "../utils/workspaceAuth";

interface InlinePluginActionCardProps {
  card: PluginActionCard;
  onRetryPrompt?: (prompt: string) => void;
  onOpenPlugins?: () => void;
  onConnected?: (provider: PluginProvider) => void;
}

const PROVIDER_META: Record<
  PluginProvider,
  { label: string; icon: React.ComponentType<{ className?: string }>; isWorkspace: boolean }
> = {
  canva: { label: "Canva", icon: Palette, isWorkspace: false },
  gmail: { label: "Gmail", icon: Mail, isWorkspace: true },
  drive: { label: "Google Drive", icon: FolderOpen, isWorkspace: true },
  github: { label: "GitHub", icon: GitBranch, isWorkspace: false },
  spotify: { label: "Spotify", icon: Music, isWorkspace: false },
};

const PLUGINS_CHANGED_EVENT = "oten:plugins-changed";

// Lightweight short-lived cache so multiple inline cards in one thread share a single status fetch.
type PluginStatusMap = Record<
  "github" | "canva" | "spotify",
  { configured: boolean; connected: boolean; account_label: string | null; scope?: string | null; updated_at: string | null }
>;

let statusCache: { ts: number; data: PluginStatusMap } | null = null;
let statusInFlight: Promise<PluginStatusMap | null> | null = null;

async function fetchSharedPluginStatus(force = false): Promise<PluginStatusMap | null> {
  if (!force && statusCache && Date.now() - statusCache.ts < 8000) {
    return statusCache.data;
  }
  if (!force && statusInFlight) return statusInFlight;
  statusInFlight = api.plugins
    .getStatus()
    .then((res) => {
      statusCache = { ts: Date.now(), data: res.providers };
      return res.providers;
    })
    .catch(() => null)
    .finally(() => {
      statusInFlight = null;
    });
  return statusInFlight;
}

function broadcastPluginsChanged(provider: PluginProvider) {
  statusCache = null;
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(PLUGINS_CHANGED_EVENT, { detail: { provider } }));
  }
}

function sanitizeExternalUrl(raw?: string): string | null {
  if (!raw || typeof raw !== "string") return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export const InlinePluginActionCard: React.FC<InlinePluginActionCardProps> = ({
  card,
  onRetryPrompt,
  onOpenPlugins,
  onConnected,
}) => {
  const [busy, setBusy] = useState(false);
  const [connectedNow, setConnectedNow] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [unconfiguredNow, setUnconfiguredNow] = useState(card.kind === "unconfigured");
  const popupRef = useRef<Window | null>(null);
  const pollRef = useRef<number | null>(null);
  const retryTimersRef = useRef<number[]>([]);

  const meta = PROVIDER_META[card.provider] || PROVIDER_META.github;
  const Icon = meta.icon;
  const safeUrl = sanitizeExternalUrl(card.url);

  const clearTimers = () => {
    if (pollRef.current) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
    for (const id of retryTimersRef.current) {
      window.clearTimeout(id);
    }
    retryTimersRef.current = [];
  };

  useEffect(() => {
    setUnconfiguredNow(card.kind === "unconfigured");
  }, [card.kind]);

  // Live sync with actual connected state (so already-connected accounts never stay stuck on "Connect").
  useEffect(() => {
    if (card.kind === "result") return;
    let cancelled = false;

    if (meta.isWorkspace) {
      const unsub = subscribeWorkspaceAuth((st) => {
        if (cancelled) return;
        if (st.connected) {
          setConnectedNow(true);
          setErrorMsg(null);
        } else if (card.kind === "connect" || card.kind === "reconnect") {
          setConnectedNow(false);
        }
      });
      return () => {
        cancelled = true;
        unsub();
      };
    }

    const sync3P = async (force = false) => {
      const providers = await fetchSharedPluginStatus(force);
      if (cancelled || !providers) return;
      const info = providers[card.provider as "github" | "canva" | "spotify"];
      if (!info) return;
      if (!info.configured) {
        setUnconfiguredNow(true);
        setConnectedNow(false);
        return;
      }
      setUnconfiguredNow(false);
      const needsCanvaWrite = card.provider === "canva" && Boolean(card.missing_scope);
      const hasRequiredScope =
        !needsCanvaWrite || !info.scope || info.scope.split(/\s+/).includes("design:content:write");
      setConnectedNow(Boolean(info.connected && hasRequiredScope));
    };

    void sync3P(false);
    const onChanged = () => {
      void sync3P(true);
    };
    window.addEventListener(PLUGINS_CHANGED_EVENT, onChanged);
    return () => {
      cancelled = true;
      window.removeEventListener(PLUGINS_CHANGED_EVENT, onChanged);
    };
  }, [card.kind, card.missing_scope, card.provider, meta.isWorkspace]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const trustedOrigins = new Set<string>([window.location.origin]);
      const backendOrigin = getExpectedBackendOrigin();
      if (backendOrigin) trustedOrigins.add(backendOrigin);
      if (!trustedOrigins.has(event.origin)) return;
      // Allow message if it came from our popup OR if cross-origin navigation detached event.source while popup is active
      if (popupRef.current && event.source && event.source !== popupRef.current) return;
      const data = event.data as { type?: string; provider?: string; error?: string } | null;
      if (!data || typeof data !== "object") return;
      if (data.provider !== card.provider) return;

      if (data.type === "PLUGIN_OAUTH_SUCCESS") {
        clearTimers();
        popupRef.current = null;
        setBusy(false);
        setErrorMsg(null);
        setConnectedNow(true);
        broadcastPluginsChanged(card.provider);
        onConnected?.(card.provider);
      } else if (data.type === "PLUGIN_OAUTH_ERROR") {
        clearTimers();
        popupRef.current = null;
        setBusy(false);
        setErrorMsg(data.error || `Could not connect ${meta.label}.`);
      }
    };

    window.addEventListener("message", handleMessage);
    return () => {
      window.removeEventListener("message", handleMessage);
      clearTimers();
    };
  }, [card.provider, meta.label, onConnected]);

  const verify3PStatusWithRetry = () => {
    const delays = [0, 900, 2000];
    let done = false;
    delays.forEach((delay, idx) => {
      const t = window.setTimeout(async () => {
        if (done) return;
        const providers = await fetchSharedPluginStatus(true);
        const info = providers?.[card.provider as "github" | "canva" | "spotify"];
        const needsCanvaWrite = card.provider === "canva" && Boolean(card.missing_scope);
        const hasRequiredScope =
          !needsCanvaWrite || !info?.scope || info.scope.split(/\s+/).includes("design:content:write");
        if (info?.connected && hasRequiredScope) {
          done = true;
          setConnectedNow(true);
          setErrorMsg(null);
          setBusy(false);
          broadcastPluginsChanged(card.provider);
          onConnected?.(card.provider);
        } else if (idx === delays.length - 1) {
          setBusy(false);
        }
      }, delay);
      retryTimersRef.current.push(t);
    });
  };

  const handleConnectClick = async () => {
    setErrorMsg(null);
    setBusy(true);
    try {
      if (meta.isWorkspace) {
        await connectGoogleWorkspace();
        setConnectedNow(true);
        setBusy(false);
        broadcastPluginsChanged(card.provider);
        onConnected?.(card.provider);
        return;
      }

      const { url } = await api.plugins.getOAuthUrl(card.provider as "github" | "canva" | "spotify");
      const safeOAuthUrl = sanitizeExternalUrl(url);
      if (!safeOAuthUrl) {
        throw new Error(`Invalid OAuth URL returned for ${meta.label}.`);
      }

      const w = 520;
      const h = 680;
      const left = window.screenX + Math.max(0, (window.outerWidth - w) / 2);
      const top = window.screenY + Math.max(0, (window.outerHeight - h) / 2);
      const popup = window.open(
        safeOAuthUrl,
        `oten-oauth-${card.provider}`,
        `width=${w},height=${h},left=${left},top=${top},resizable=yes,scrollbars=yes`
      );
      if (!popup) {
        throw new Error("Popup was blocked by the browser. Please allow popups and try again.");
      }
      popupRef.current = popup;

      clearTimers();
      pollRef.current = window.setInterval(() => {
        if (popupRef.current && popupRef.current.closed) {
          if (pollRef.current) {
            window.clearInterval(pollRef.current);
            pollRef.current = null;
          }
          popupRef.current = null;
          verify3PStatusWithRetry();
        }
      }, 500);
    } catch (err) {
      const msg = err instanceof Error ? err.message : `Could not connect ${meta.label}.`;
      if (/not configured|missing|client_id|env/i.test(msg)) {
        setUnconfiguredNow(true);
      }
      setErrorMsg(msg);
      setBusy(false);
    }
  };

  if (card.kind === "result") {
    return (
      <div className="my-2 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--j-border)] bg-[var(--j-bg-elevated)] px-3.5 py-2.5 text-xs">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--j-border)] bg-[var(--j-bg-card)] text-[var(--j-text)]">
            <Icon className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="truncate font-semibold text-[var(--j-text)]">{card.title}</div>
            {card.description && (
              <div className="truncate text-[11px] text-[var(--j-text-muted)]">{card.description}</div>
            )}
          </div>
        </div>
        {safeUrl && (
          <a
            href={safeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[var(--j-accent)] px-3 py-1.5 text-[11px] font-semibold text-[var(--j-accent-fg)] transition hover:opacity-90"
          >
            <span>{card.action_label || `Open in ${meta.label}`}</span>
            <ExternalLink className="h-3 w-3" />
          </a>
        )}
      </div>
    );
  }

  return (
    <div className="my-2 rounded-xl border border-[var(--j-border)] bg-[var(--j-bg-elevated)] px-3.5 py-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--j-border)] bg-[var(--j-bg-card)] text-[var(--j-text)]">
            {connectedNow ? <CheckCircle2 className="h-4 w-4" /> : <Icon className="h-4 w-4" />}
          </div>
          <div className="min-w-0">
            <div className="font-semibold text-[var(--j-text)]">
              {connectedNow ? `${meta.label} connected & saved` : card.title}
            </div>
            <div className="text-[11px] leading-snug text-[var(--j-text-muted)]">
              {connectedNow
                ? `Your ${meta.label} access is saved. Retry to run your task now.`
                : card.description}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {connectedNow ? (
            card.retry_prompt && onRetryPrompt ? (
              <button
                type="button"
                onClick={() => onRetryPrompt(card.retry_prompt!)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--j-accent)] px-3 py-1.5 text-[11px] font-semibold text-[var(--j-accent-fg)] transition hover:opacity-90 cursor-pointer"
              >
                <RotateCw className="h-3 w-3" />
                <span>Retry task</span>
              </button>
            ) : null
          ) : unconfiguredNow ? (
            onOpenPlugins ? (
              <button
                type="button"
                onClick={onOpenPlugins}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--j-border-strong)] bg-[var(--j-bg-card)] px-3 py-1.5 text-[11px] font-semibold text-[var(--j-text)] transition hover:bg-[var(--j-bg-hover)] cursor-pointer"
              >
                <PlugZap className="h-3 w-3" />
                <span>Open Plugins</span>
              </button>
            ) : null
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleConnectClick()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--j-accent)] px-3 py-1.5 text-[11px] font-semibold text-[var(--j-accent-fg)] transition hover:opacity-90 disabled:opacity-60 cursor-pointer"
            >
              {busy ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : card.kind === "reconnect" ? (
                <RefreshCw className="h-3 w-3" />
              ) : (
                <PlugZap className="h-3 w-3" />
              )}
              <span>
                {busy
                  ? "Connecting..."
                  : card.action_label || (card.kind === "reconnect" ? `Reconnect ${meta.label}` : `Connect ${meta.label}`)}
              </span>
            </button>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="mt-2 flex items-center gap-1.5 rounded-lg border border-[var(--j-border)] bg-[var(--j-bg-card)] px-2.5 py-1.5 text-[11px] text-[var(--j-text-muted)]">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          <span className="min-w-0 break-words">{errorMsg}</span>
        </div>
      )}
    </div>
  );
};
