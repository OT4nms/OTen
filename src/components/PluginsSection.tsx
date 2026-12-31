import { useCallback, useEffect, useRef, useState } from "react";
import {
  Check,
  ExternalLink,
  RefreshCw,
  Search,
  Send,
  Unlink,
  X,
} from "lucide-react";
import { api, getExpectedBackendOrigin } from "../api/client";
import {
  clearWorkspaceToken,
  connectGoogleWorkspace,
  getWorkspaceAccessToken,
  subscribeWorkspaceAuth,
} from "../utils/workspaceAuth";

type PluginProvider3P = "github" | "canva" | "spotify";
type ActiveDrawer = null | "gmail" | "drive" | "github" | "canva" | "spotify";

interface ProviderStatus {
  configured: boolean;
  connected: boolean;
  account_label: string | null;
  scope?: string | null;
  updated_at: string | null;
}

interface GithubRepoSummary {
  id: number;
  name: string;
  full_name: string;
  owner?: { login: string };
  html_url: string;
  private: boolean;
  description: string | null;
  default_branch?: string;
  language?: string | null;
  stargazers_count?: number;
  forks_count?: number;
  open_issues_count?: number;
  updated_at?: string;
}

interface PendingEmailConfirm {
  provider: "gmail";
  to: string;
  subject: string;
  body: string;
}

function isSafeExternalUrl(raw?: string | null): boolean {
  if (!raw) return false;
  try {
    const u = new URL(raw);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

export function GmailIcon({ className = "w-5 h-5" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M2 6.75V18a1.5 1.5 0 0 0 1.5 1.5h2.75v-8.1L2 8.2V6.75z" />
      <path fill="#34A853" d="M22 6.75V18a1.5 1.5 0 0 1-1.5 1.5h-2.75v-8.1L22 8.2V6.75z" />
      <path fill="#FBBC05" d="M17.75 11.4V5.95L20.1 4.2A1.5 1.5 0 0 1 22 5.4V6.75l-4.25 4.65z" />
      <path fill="#EA4335" d="M6.25 11.4 12 15.65l5.75-4.25V5.95L12 10.2 6.25 5.95v5.45z" />
      <path fill="#C5221F" d="M2 6.75V5.4a1.5 1.5 0 0 1 1.9-1.2l2.35 1.75v5.45L2 6.75z" />
    </svg>
  );
}

export function GoogleDriveIcon({ className = "w-5 h-5" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#0066DA" d="M4.55 19.5 1.8 14.75l5.4-9.35 2.75 4.75-5.4 9.35z" />
      <path fill="#00AC47" d="M19.45 19.5H4.55l2.75-4.75h14.9l-2.75 4.75z" />
      <path fill="#EA4335" d="M19.45 19.5 22.2 14.75 19.45 10l-2.75 4.75 2.75 4.75z" />
      <path fill="#00832D" d="M4.55 19.5l2.75-4.75-2.75-4.75-2.75 4.75 2.75 4.75z" />
      <path fill="#2684FC" d="M12 5.4H6.5l5.5 9.35h5.5L12 5.4z" opacity="0.2" />
      <path fill="#FFBA00" d="M14.75 10.15 12 5.4l-2.75 4.75L12 14.75l2.75-4.6z" />
      <path fill="#FFBA00" d="M19.45 10 14.05 5.4H9.95l5.4 9.35H19.45L19.45 10z" />
    </svg>
  );
}

export function GitHubIcon({ className = "w-5 h-5" }: { className?: string }) {
  return (
    <svg className={`${className} text-[var(--j-text)]`} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 12 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0 0 22 12.017C22 6.484 17.522 2 12 2z"
      />
    </svg>
  );
}

export function CanvaIcon({ className = "w-5 h-5" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <defs>
        <linearGradient id="oten-canva-grad" x1="15%" y1="10%" x2="85%" y2="90%">
          <stop offset="0%" stopColor="#00C4CC" />
          <stop offset="55%" stopColor="#3B6BF0" />
          <stop offset="100%" stopColor="#7D2AE8" />
        </linearGradient>
      </defs>
      <circle cx="12" cy="12" r="10.2" fill="url(#oten-canva-grad)" />
      <path
        fill="#FFFFFF"
        d="M15.4 14.35c-.75 1.18-1.92 1.9-3.28 1.9-2.1 0-3.57-1.62-3.57-3.95 0-2.58 1.72-4.65 3.92-4.65 1.38 0 2.38.74 2.38 1.78 0 .74-.47 1.25-1.15 1.25-.48 0-.82-.25-.92-.68-.18.02-.34.1-.47.24-.82.86-1.37 2.15-1.37 3.38 0 1.03.52 1.7 1.35 1.7.72 0 1.36-.45 1.95-1.26.25-.34.72-.38 1.02-.1.28.27.32.72.14 1.39z"
      />
    </svg>
  );
}

export function SpotifyIcon({ className = "w-5 h-5" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="10.2" fill="#1DB954" />
      <path
        fill="#FFFFFF"
        d="M16.75 10.7c-2.75-1.63-7.28-1.78-9.9-.98a.82.82 0 0 1-.48-1.57c3.01-.91 8-.73 11.17 1.15a.82.82 0 0 1-.79 1.4zm-.1 2.48a.68.68 0 0 1-.94.23c-2.29-1.41-5.79-1.82-8.5-.99a.68.68 0 1 1-.4-1.3c3.1-.94 6.95-.49 9.61 1.14.32.19.42.61.23.92zm-.88 2.38a.55.55 0 0 1-.76.18c-2-1.22-4.53-1.5-7.5-.82a.55.55 0 0 1-.24-1.07c3.25-.74 6.04-.42 8.31.96.26.15.34.49.19.75z"
      />
    </svg>
  );
}

export function PluginsSection() {
  const [wsConnected, setWsConnected] = useState(false);
  const [wsEmail, setWsEmail] = useState<string | null>(null);
  const [wsExpired, setWsExpired] = useState(false);
  const [wsBusy, setWsBusy] = useState(false);

  const [statusMap, setStatusMap] = useState<Record<PluginProvider3P, ProviderStatus> | null>(null);
  const [callbackUrl, setCallbackUrl] = useState("");
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [connectingProvider, setConnectingProvider] = useState<PluginProvider3P | null>(null);
  const [notice, setNotice] = useState<{ text: string; tone: "ok" | "err" } | null>(null);
  const [activeDrawer, setActiveDrawer] = useState<ActiveDrawer>(null);

  // Email compose state (Gmail drawer)
  const [emailTo, setEmailTo] = useState("");
  const [emailSubject, setEmailSubject] = useState("");
  const [emailBody, setEmailBody] = useState("");
  const [pendingConfirm, setPendingConfirm] = useState<PendingEmailConfirm | null>(null);
  const [sendingEmail, setSendingEmail] = useState(false);

  // Drive state
  const [driveQuery, setDriveQuery] = useState("");
  const [driveFiles, setDriveFiles] = useState<
    Array<{ id: string; name: string; mimeType: string; modifiedTime?: string; webViewLink?: string }>
  >([]);
  const [driveBusy, setDriveBusy] = useState(false);

  // 3P live data states
  const [githubRepos, setGithubRepos] = useState<GithubRepoSummary[]>([]);
  const [selectedGithubRepo, setSelectedGithubRepo] = useState<GithubRepoSummary | null>(null);
  const [githubDetailTab, setGithubDetailTab] = useState<"info" | "branches" | "commits" | "issues">("info");
  const [githubDetailBusy, setGithubDetailBusy] = useState(false);
  const [githubRepoInfo, setGithubRepoInfo] = useState<{
    full_name: string;
    visibility: string;
    description: string | null;
    default_branch: string;
    language: string | null;
    stargazers_count: number;
    forks_count: number;
    open_issues_count: number;
    html_url: string;
  } | null>(null);
  const [githubBranches, setGithubBranches] = useState<Array<{ name: string; protected: boolean; commit_sha: string }>>([]);
  const [githubCommits, setGithubCommits] = useState<
    Array<{ sha: string; short_sha: string; message: string; author_name: string; date: string; html_url: string }>
  >([]);
  const [githubIssues, setGithubIssues] = useState<
    Array<{ id: number; number: number; title: string; state: string; comments: number; html_url: string }>
  >([]);
  const [canvaDesigns, setCanvaDesigns] = useState<
    Array<{ id: string; title: string; urls?: { view_url?: string; edit_url?: string } }>
  >([]);
  const [canvaTemplates, setCanvaTemplates] = useState<
    Array<{ id: string; title: string; view_url?: string; create_url?: string }>
  >([]);
  const [canvaTemplatesNote, setCanvaTemplatesNote] = useState<string | null>(null);
  const [canvaFolders, setCanvaFolders] = useState<
    Array<{ id: string; name: string; folder_url: string }>
  >([]);
  const [canvaFoldersNote, setCanvaFoldersNote] = useState<string | null>(null);
  const [canvaNewFolderName, setCanvaNewFolderName] = useState("");
  const [canvaCreatingFolder, setCanvaCreatingFolder] = useState(false);
  const [canvaNewTitle, setCanvaNewTitle] = useState("");
  const [canvaNewPreset, setCanvaNewPreset] = useState("instagram_post");
  const [canvaCreating, setCanvaCreating] = useState(false);
  const [canvaTab, setCanvaTab] = useState<"designs" | "folders" | "templates">("designs");
  const [spotifyTracks, setSpotifyTracks] = useState<
    Array<{ id: string; name: string; artist: string; album: string; played_at: string; url?: string }>
  >([]);
  const [drawerBusy, setDrawerBusy] = useState(false);

  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const flash = useCallback((text: string, tone: "ok" | "err" = "ok") => {
    setNotice({ text, tone });
    window.setTimeout(() => {
      setNotice((prev) => (prev?.text === text ? null : prev));
    }, 5000);
  }, []);

  const loadStatus = useCallback(async () => {
    setLoadingStatus(true);
    try {
      const res = await api.plugins.getStatus();
      setStatusMap(res.providers);
      setCallbackUrl(res.callback_url || `${window.location.origin}/api/plugins/oauth/callback`);
    } catch (err) {
      flash(err instanceof Error ? err.message : "Could not load plugins status.", "err");
    } finally {
      setLoadingStatus(false);
    }
  }, [flash]);

  useEffect(() => {
    const unsub = subscribeWorkspaceAuth((st) => {
      setWsConnected(st.connected);
      setWsEmail(st.email);
      setWsExpired(st.expired);
    });
    void loadStatus();
    return () => {
      unsub();
      stopPolling();
    };
  }, [loadStatus, stopPolling]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const trustedOrigins = new Set<string>([window.location.origin]);
      const backendOrigin = getExpectedBackendOrigin();
      if (backendOrigin) trustedOrigins.add(backendOrigin);
      if (!trustedOrigins.has(event.origin)) return;
      if (popupRef.current && event.source && event.source !== popupRef.current) return;
      if (event.data?.type === "PLUGIN_OAUTH_SUCCESS") {
        stopPolling();
        popupRef.current = null;
        setConnectingProvider(null);
        flash(`${String(event.data.provider || "Plugin").toUpperCase()} connected successfully.`, "ok");
        void loadStatus();
        window.dispatchEvent(new CustomEvent("oten:plugins-changed", { detail: { provider: event.data.provider } }));
      } else if (event.data?.type === "PLUGIN_OAUTH_ERROR") {
        stopPolling();
        popupRef.current = null;
        setConnectingProvider(null);
        flash(String(event.data.error || "Connection failed."), "err");
      }
    };
    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [flash, loadStatus, stopPolling]);

  const handleConnectGoogleWorkspace = async () => {
    setWsBusy(true);
    setNotice(null);
    try {
      const result = await connectGoogleWorkspace();
      window.dispatchEvent(new CustomEvent("oten:plugins-changed", { detail: { provider: "gmail" } }));
      flash(`Connected Gmail & Google Drive${result.email ? ` (${result.email})` : ""}.`, "ok");
    } catch (err) {
      flash(
        err instanceof Error
          ? err.message
          : "Google sign-in was cancelled or blocked. Please allow popups and try again.",
        "err"
      );
    } finally {
      setWsBusy(false);
    }
  };

  const handleConnect3P = async (provider: PluginProvider3P) => {
    setNotice(null);
    setConnectingProvider(provider);
    try {
      const { url } = await api.plugins.getOAuthUrl(provider);
      const popup = window.open(url, "oten_plugin_oauth", "width=600,height=720");
      if (!popup) {
        setConnectingProvider(null);
        flash("Please allow popups for this site to connect the plugin.", "err");
        return;
      }
      popupRef.current = popup;
      stopPolling();
      pollTimerRef.current = window.setInterval(() => {
        if (!popup.closed) return;
        stopPolling();
        popupRef.current = null;
        setConnectingProvider(null);
        void loadStatus().then(() => {
          window.dispatchEvent(new CustomEvent("oten:plugins-changed", { detail: { provider } }));
        });
        window.setTimeout(() => {
          void loadStatus().then(() => {
            window.dispatchEvent(new CustomEvent("oten:plugins-changed", { detail: { provider } }));
          });
        }, 1200);
      }, 500);
    } catch (err) {
      setConnectingProvider(null);
      flash(err instanceof Error ? err.message : "Could not start connection.", "err");
    }
  };

  const handleDisconnect3P = async (provider: PluginProvider3P) => {
    setConnectingProvider(provider);
    try {
      await api.plugins.disconnect(provider);
      if (activeDrawer === provider) setActiveDrawer(null);
      flash(`Disconnected ${provider}.`, "ok");
      await loadStatus();
      window.dispatchEvent(new CustomEvent("oten:plugins-changed", { detail: { provider } }));
    } catch (err) {
      flash(err instanceof Error ? err.message : "Failed to disconnect.", "err");
    } finally {
      setConnectingProvider(null);
    }
  };

  const fetchDriveFiles = async (query = driveQuery) => {
    const token = getWorkspaceAccessToken();
    if (!token) {
      flash("Connect Gmail & Google Drive first.", "err");
      return;
    }
    setDriveBusy(true);
    try {
      const res = await api.plugins.listDriveFiles(token, query);
      setDriveFiles(res.files || []);
    } catch (err) {
      flash(err instanceof Error ? err.message : "Failed to list Drive files.", "err");
    } finally {
      setDriveBusy(false);
    }
  };

  const loadGithubRepoTab = async (
    repoItem: GithubRepoSummary,
    tab: "info" | "branches" | "commits" | "issues"
  ) => {
    const owner = repoItem.owner?.login || repoItem.full_name.split("/")[0] || "";
    const repoName = repoItem.name;
    if (!owner || !repoName) return;
    setSelectedGithubRepo(repoItem);
    setGithubDetailTab(tab);
    setGithubDetailBusy(true);
    try {
      if (tab === "info") {
        const res = await api.plugins.getGithubRepoInfo(owner, repoName);
        setGithubRepoInfo(res.repo);
      } else if (tab === "branches") {
        const res = await api.plugins.listGithubBranches(owner, repoName);
        setGithubBranches(res.branches || []);
      } else if (tab === "commits") {
        const res = await api.plugins.listGithubCommits(owner, repoName, repoItem.default_branch);
        setGithubCommits(res.commits || []);
      } else {
        const res = await api.plugins.listGithubIssues(owner, repoName, "open");
        setGithubIssues(res.issues || []);
      }
    } catch (err) {
      flash(err instanceof Error ? err.message : `Could not load repository ${tab}.`, "err");
    } finally {
      setGithubDetailBusy(false);
    }
  };

  const open3PDrawer = async (provider: PluginProvider3P) => {
    if (activeDrawer === provider) {
      setActiveDrawer(null);
      return;
    }
    setActiveDrawer(provider);
    setDrawerBusy(true);
    if (provider === "github") {
      setSelectedGithubRepo(null);
    }
    try {
      if (provider === "github") {
        const res = await api.plugins.listGithubRepos();
        setGithubRepos(res.repos || []);
      } else if (provider === "canva") {
        setCanvaTab("designs");
        setCanvaTemplatesNote(null);
        setCanvaFoldersNote(null);
        const [desRes, fldRes, tplRes] = await Promise.allSettled([
          api.plugins.listCanvaDesigns(),
          api.plugins.listCanvaFolders("root"),
          api.plugins.listCanvaBrandTemplates(),
        ]);
        if (desRes.status === "fulfilled") {
          setCanvaDesigns(desRes.value.designs || []);
        } else {
          flash(desRes.reason instanceof Error ? desRes.reason.message : "Could not load Canva designs.", "err");
        }
        if (fldRes.status === "fulfilled") {
          setCanvaFolders(fldRes.value.folders || []);
        } else {
          setCanvaFolders([]);
          setCanvaFoldersNote(
            fldRes.reason instanceof Error
              ? fldRes.reason.message
              : "Enable folder:read & folder:write in Canva Developer Portal and click Update Access."
          );
        }
        if (tplRes.status === "fulfilled") {
          setCanvaTemplates(tplRes.value.templates || []);
          setCanvaTemplatesNote(tplRes.value.note || null);
        } else {
          setCanvaTemplates([]);
          setCanvaTemplatesNote(
            tplRes.reason instanceof Error
              ? tplRes.reason.message
              : "Brand Templates require Canva Pro/Enterprise and updated access."
          );
        }
      } else if (provider === "spotify") {
        const res = await api.plugins.getSpotifyRecent();
        setSpotifyTracks(res.tracks || []);
      }
    } catch (err) {
      flash(err instanceof Error ? err.message : `Could not fetch ${provider} data.`, "err");
    } finally {
      setDrawerBusy(false);
    }
  };

  const requestSendEmail = (provider: "gmail") => {
    const to = emailTo.trim();
    const subject = emailSubject.trim();
    const body = emailBody.trim();
    if (!to || !subject || !body) {
      flash("Please fill in recipient email, subject, and message body.", "err");
      return;
    }
    setPendingConfirm({ provider, to, subject, body });
  };

  const executeConfirmedSend = async () => {
    if (!pendingConfirm) return;
    setSendingEmail(true);
    try {
      const token = getWorkspaceAccessToken();
      if (!token) throw new Error("Gmail session expired. Please reconnect Gmail & Google Drive.");
      await api.plugins.sendGmail(token, {
        to: pendingConfirm.to,
        subject: pendingConfirm.subject,
        body: pendingConfirm.body,
      });
      flash(`Email sent via Gmail to ${pendingConfirm.to}.`, "ok");
      setEmailTo("");
      setEmailSubject("");
      setEmailBody("");
      setPendingConfirm(null);
    } catch (err) {
      flash(err instanceof Error ? err.message : "Failed to send email.", "err");
    } finally {
      setSendingEmail(false);
    }
  };

  const thirdPartyCards: Array<{
    id: PluginProvider3P;
    name: string;
    desc: string;
    envPrefix: string;
    icon: typeof GitHubIcon;
  }> = [
    {
      id: "github",
      name: "GitHub",
      desc: "Browse repositories and project metadata.",
      envPrefix: "GITHUB",
      icon: GitHubIcon,
    },
    {
      id: "canva",
      name: "Canva",
      desc: "Create editable designs, browse designs, and use Brand Templates.",
      envPrefix: "CANVA",
      icon: CanvaIcon,
    },
    {
      id: "spotify",
      name: "Spotify",
      desc: "Access your recently played tracks.",
      envPrefix: "SPOTIFY",
      icon: SpotifyIcon,
    },
  ];

  const unconfiguredList = statusMap
    ? thirdPartyCards.filter((c) => !statusMap[c.id]?.configured)
    : [];

  return (
    <div className="rounded-2xl oten-panel border border-[var(--j-border)] p-5 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-sm font-semibold text-[var(--j-text)]">Plugins &amp; Connected Apps</h2>
          <p className="text-xs text-[var(--j-text-dim)]">
            Connect Gmail, Google Drive, GitHub, Canva, and Spotify to your OTen workspace. Emails always ask for your confirmation before sending.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadStatus()}
          disabled={loadingStatus}
          className="h-8 px-2.5 rounded-lg border border-[var(--j-border)] bg-[var(--j-surface)] text-xs text-[var(--j-text-dim)] hover:text-[var(--j-text)] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loadingStatus ? "animate-spin" : ""}`} />
          <span>Refresh</span>
        </button>
      </div>

      {notice && (
        <div
          role="alert"
          className={`rounded-lg border px-3.5 py-2.5 text-xs flex items-center justify-between gap-3 ${
            notice.tone === "ok"
              ? "border-[var(--j-border-strong)] bg-[var(--j-surface)] text-[var(--j-text)]"
              : "border-red-500/35 bg-red-950/30 text-red-200"
          }`}
        >
          <span>{notice.text}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Google Workspace Group: Gmail + Google Drive */}
      <div className="grid sm:grid-cols-2 gap-3">
        {/* Gmail */}
        <div className="rounded-xl border border-[var(--j-border)] bg-[var(--j-bg-sub)] p-4 flex flex-col gap-3">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-lg border border-[var(--j-border)] bg-[var(--j-surface)] flex items-center justify-center shrink-0">
                <GmailIcon className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[var(--j-text)]">Gmail</div>
                <div className="text-[11px] text-[var(--j-text-dim)] truncate">
                  {wsConnected
                    ? `${wsEmail || "Connected"} · Saved`
                    : wsExpired
                      ? `Session expired (${wsEmail || "Google"}) · Reconnect`
                      : "Send emails with confirmation"}
                </div>
              </div>
            </div>
            {wsConnected && (
              <span className="text-[10px] font-medium text-[var(--j-text)] inline-flex items-center gap-1 shrink-0">
                <Check className="w-3 h-3" />
                <span>Connected</span>
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 mt-auto">
            {!wsConnected ? (
              <button
                type="button"
                disabled={wsBusy}
                onClick={() => void handleConnectGoogleWorkspace()}
                className="h-9 px-3 rounded-lg border border-[var(--j-border-strong)] bg-white text-[#1f1f1f] hover:bg-[#f2f2f2] text-xs font-medium inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
                  <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                  <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                  <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                  <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                </svg>
                <span>{wsBusy ? "Connecting..." : wsExpired ? "Reconnect Google" : "Sign in with Google"}</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setActiveDrawer(activeDrawer === "gmail" ? null : "gmail")}
                  className="h-8 px-3 rounded-lg bg-[var(--j-accent)] text-[var(--j-accent-fg)] text-xs font-semibold cursor-pointer"
                >
                  {activeDrawer === "gmail" ? "Hide Compose" : "Compose & Send"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    clearWorkspaceToken();
                    if (activeDrawer === "gmail" || activeDrawer === "drive") setActiveDrawer(null);
                  }}
                  className="h-8 px-2.5 rounded-lg border border-[var(--j-border)] text-xs text-[var(--j-text-dim)] hover:text-[var(--j-text)] inline-flex items-center gap-1 cursor-pointer"
                >
                  <Unlink className="w-3 h-3" />
                  <span>Disconnect</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Google Drive */}
        <div className="rounded-xl border border-[var(--j-border)] bg-[var(--j-bg-sub)] p-4 flex flex-col gap-3">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-lg border border-[var(--j-border)] bg-[var(--j-surface)] flex items-center justify-center shrink-0">
                <GoogleDriveIcon className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[var(--j-text)]">Google Drive</div>
                <div className="text-[11px] text-[var(--j-text-dim)] truncate">
                  {wsConnected ? wsEmail || "Connected" : "Search and read Drive files"}
                </div>
              </div>
            </div>
            {wsConnected && (
              <span className="text-[10px] font-medium text-[var(--j-text)] inline-flex items-center gap-1 shrink-0">
                <Check className="w-3 h-3" />
                <span>Connected</span>
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 mt-auto">
            {!wsConnected ? (
              <button
                type="button"
                disabled={wsBusy}
                onClick={() => void handleConnectGoogleWorkspace()}
                className="h-9 px-3 rounded-lg border border-[var(--j-border-strong)] bg-white text-[#1f1f1f] hover:bg-[#f2f2f2] text-xs font-medium inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
                  <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                  <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                  <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                  <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                </svg>
                <span>{wsBusy ? "Connecting..." : "Sign in with Google"}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  const next = activeDrawer === "drive" ? null : "drive";
                  setActiveDrawer(next);
                  if (next === "drive") void fetchDriveFiles("");
                }}
                className="h-8 px-3 rounded-lg bg-[var(--j-accent)] text-[var(--j-accent-fg)] text-xs font-semibold cursor-pointer"
              >
                {activeDrawer === "drive" ? "Hide Files" : "Browse Files"}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Third-Party OAuth Plugins Grid */}
      <div className="grid sm:grid-cols-2 gap-3">
        {thirdPartyCards.map((card) => {
          const Icon = card.icon;
          const st = statusMap?.[card.id];
          const busy = connectingProvider === card.id;
          return (
            <div
              key={card.id}
              className="rounded-xl border border-[var(--j-border)] bg-[var(--j-bg-sub)] p-4 flex flex-col gap-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-lg border border-[var(--j-border)] bg-[var(--j-surface)] flex items-center justify-center shrink-0">
                    <Icon className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[var(--j-text)]">{card.name}</div>
                    <div className="text-[11px] text-[var(--j-text-dim)] truncate">
                      {st?.connected ? st.account_label || "Connected" : card.desc}
                    </div>
                  </div>
                </div>
                {st?.connected ? (
                  <span className="text-[10px] font-medium text-[var(--j-text)] inline-flex items-center gap-1 shrink-0">
                    <Check className="w-3 h-3" />
                    <span>Connected</span>
                  </span>
                ) : !loadingStatus && !st?.configured ? (
                  <span className="text-[10px] font-mono text-[var(--j-text-faint)] shrink-0">Needs keys</span>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-2 mt-auto">
                {st?.connected ? (
                  <>
                    <button
                      type="button"
                      onClick={() => void open3PDrawer(card.id)}
                      className="h-8 px-3 rounded-lg bg-[var(--j-accent)] text-[var(--j-accent-fg)] text-xs font-semibold cursor-pointer"
                    >
                      {activeDrawer === card.id ? "Hide" : "Open"}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleDisconnect3P(card.id)}
                      className="h-8 px-2.5 rounded-lg border border-[var(--j-border)] text-xs text-[var(--j-text-dim)] hover:text-[var(--j-text)] inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <Unlink className="w-3 h-3" />
                      <span>Disconnect</span>
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={busy || loadingStatus}
                    onClick={() => void handleConnect3P(card.id)}
                    className="h-8 px-3 rounded-lg border border-[var(--j-border-strong)] bg-[var(--j-surface)] text-xs font-medium text-[var(--j-text)] hover:bg-[var(--j-surface-hover)] cursor-pointer disabled:opacity-50"
                  >
                    {busy ? "Connecting..." : `Connect ${card.name}`}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Inline Active Drawer */}
      {activeDrawer === "gmail" && wsConnected && (
        <div className="rounded-xl border border-[var(--j-border-strong)] bg-[var(--j-surface)] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-[var(--j-text)]">Send email via Gmail</h3>
            <button type="button" onClick={() => setActiveDrawer(null)} className="text-[var(--j-text-faint)] cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid sm:grid-cols-2 gap-2.5">
            <input
              type="email"
              value={emailTo}
              onChange={(e) => setEmailTo(e.target.value)}
              placeholder="Recipient (name@example.com)"
              className="h-9 rounded-lg border border-[var(--j-border)] bg-[var(--j-bg)] px-3 text-xs text-[var(--j-text)]"
            />
            <input
              type="text"
              value={emailSubject}
              onChange={(e) => setEmailSubject(e.target.value)}
              placeholder="Subject"
              className="h-9 rounded-lg border border-[var(--j-border)] bg-[var(--j-bg)] px-3 text-xs text-[var(--j-text)]"
            />
          </div>
          <textarea
            rows={4}
            value={emailBody}
            onChange={(e) => setEmailBody(e.target.value)}
            placeholder="Write your email message..."
            className="w-full rounded-lg border border-[var(--j-border)] bg-[var(--j-bg)] p-3 text-xs text-[var(--j-text)] resize-y"
          />
          <button
            type="button"
            onClick={() => requestSendEmail("gmail")}
            className="h-9 px-4 rounded-lg bg-[var(--j-accent)] text-[var(--j-accent-fg)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Review &amp; Send</span>
          </button>
        </div>
      )}

      {activeDrawer === "drive" && wsConnected && (
        <div className="rounded-xl border border-[var(--j-border-strong)] bg-[var(--j-surface)] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-[var(--j-text)]">Google Drive files</h3>
            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--j-text-faint)]" />
                <input
                  type="text"
                  value={driveQuery}
                  onChange={(e) => setDriveQuery(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && void fetchDriveFiles(driveQuery)}
                  placeholder="Search files..."
                  className="h-8 rounded-lg border border-[var(--j-border)] bg-[var(--j-bg)] pl-8 pr-3 text-xs text-[var(--j-text)]"
                />
              </div>
              <button
                type="button"
                onClick={() => void fetchDriveFiles(driveQuery)}
                disabled={driveBusy}
                className="h-8 px-3 rounded-lg bg-[var(--j-accent)] text-[var(--j-accent-fg)] text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {driveBusy ? "Loading..." : "Search"}
              </button>
            </div>
          </div>
          {driveFiles.length === 0 ? (
            <p className="text-xs text-[var(--j-text-dim)]">{driveBusy ? "Loading files..." : "No matching files found."}</p>
          ) : (
            <div className="divide-y divide-[var(--j-border)] max-h-60 overflow-y-auto">
              {driveFiles.map((f) => (
                <div key={f.id} className="py-2 flex items-center justify-between gap-3 text-xs">
                  <span className="truncate text-[var(--j-text)]">{f.name}</span>
                  {isSafeExternalUrl(f.webViewLink) && (
                    <a
                      href={f.webViewLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[var(--j-text-dim)] hover:text-[var(--j-text)] inline-flex items-center gap-1 shrink-0"
                    >
                      <span>Open</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeDrawer === "github" && statusMap?.github?.connected && (
        <div className="rounded-xl border border-[var(--j-border-strong)] bg-[var(--j-surface)] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-0.5">
              <h3 className="text-xs font-semibold text-[var(--j-text)]">
                {selectedGithubRepo ? selectedGithubRepo.full_name : "GitHub repositories"}
              </h3>
              {statusMap.github.scope && !selectedGithubRepo && (
                <div className="text-[10px] font-mono text-[var(--j-text-faint)]">
                  Scopes: {statusMap.github.scope}
                </div>
              )}
            </div>
            <div className="flex items-center gap-2">
              {selectedGithubRepo && (
                <button
                  type="button"
                  onClick={() => setSelectedGithubRepo(null)}
                  className="h-7 px-2.5 rounded-lg border border-[var(--j-border)] text-[11px] text-[var(--j-text-dim)] hover:text-[var(--j-text)] cursor-pointer"
                >
                  All repos
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  if (selectedGithubRepo) {
                    void loadGithubRepoTab(selectedGithubRepo, githubDetailTab);
                  } else {
                    setDrawerBusy(true);
                    void api.plugins
                      .listGithubRepos()
                      .then((res) => setGithubRepos(res.repos || []))
                      .catch((err) => flash(err instanceof Error ? err.message : "Could not refresh GitHub repos.", "err"))
                      .finally(() => setDrawerBusy(false));
                  }
                }}
                className="h-7 px-2 rounded-lg border border-[var(--j-border)] text-[11px] text-[var(--j-text-dim)] hover:text-[var(--j-text)] cursor-pointer"
              >
                Refresh
              </button>
              <button type="button" onClick={() => setActiveDrawer(null)} className="text-[var(--j-text-faint)] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {selectedGithubRepo ? (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-1.5 border-b border-[var(--j-border)] pb-2">
                {(["info", "branches", "commits", "issues"] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => void loadGithubRepoTab(selectedGithubRepo, tab)}
                    className={`h-7 px-2.5 rounded-lg text-[11px] font-medium capitalize cursor-pointer ${
                      githubDetailTab === tab
                        ? "bg-[var(--j-accent)] text-[var(--j-accent-fg)]"
                        : "border border-[var(--j-border)] text-[var(--j-text-dim)] hover:text-[var(--j-text)]"
                    }`}
                  >
                    {tab}
                  </button>
                ))}
              </div>

              {githubDetailBusy ? (
                <p className="text-xs text-[var(--j-text-dim)]">Loading {githubDetailTab}...</p>
              ) : githubDetailTab === "info" ? (
                githubRepoInfo ? (
                  <div className="space-y-2 text-xs">
                    {githubRepoInfo.description && (
                      <p className="text-[var(--j-text-dim)]">{githubRepoInfo.description}</p>
                    )}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                      <div className="rounded-lg border border-[var(--j-border)] bg-[var(--j-bg)] p-2">
                        <div className="text-[var(--j-text-faint)]">Visibility</div>
                        <div className="font-medium text-[var(--j-text)] capitalize">{githubRepoInfo.visibility}</div>
                      </div>
                      <div className="rounded-lg border border-[var(--j-border)] bg-[var(--j-bg)] p-2">
                        <div className="text-[var(--j-text-faint)]">Default branch</div>
                        <div className="font-mono text-[var(--j-text)] truncate">{githubRepoInfo.default_branch}</div>
                      </div>
                      <div className="rounded-lg border border-[var(--j-border)] bg-[var(--j-bg)] p-2">
                        <div className="text-[var(--j-text-faint)]">Stars / Forks</div>
                        <div className="font-medium text-[var(--j-text)]">
                          {githubRepoInfo.stargazers_count} / {githubRepoInfo.forks_count}
                        </div>
                      </div>
                      <div className="rounded-lg border border-[var(--j-border)] bg-[var(--j-bg)] p-2">
                        <div className="text-[var(--j-text-faint)]">Open issues</div>
                        <div className="font-medium text-[var(--j-text)]">{githubRepoInfo.open_issues_count}</div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-[var(--j-text-dim)]">No repository details available.</p>
                )
              ) : githubDetailTab === "branches" ? (
                githubBranches.length === 0 ? (
                  <p className="text-xs text-[var(--j-text-dim)]">No branches found.</p>
                ) : (
                  <div className="divide-y divide-[var(--j-border)] max-h-52 overflow-y-auto">
                    {githubBranches.map((b) => (
                      <div key={b.name} className="py-1.5 flex items-center justify-between gap-2 text-xs">
                        <span className="font-mono text-[var(--j-text)] truncate">{b.name}</span>
                        <span className="text-[11px] font-mono text-[var(--j-text-faint)] shrink-0">
                          {b.commit_sha.slice(0, 7)}{b.protected ? " · protected" : ""}
                        </span>
                      </div>
                    ))}
                  </div>
                )
              ) : githubDetailTab === "commits" ? (
                githubCommits.length === 0 ? (
                  <p className="text-xs text-[var(--j-text-dim)]">No commits found.</p>
                ) : (
                  <div className="divide-y divide-[var(--j-border)] max-h-52 overflow-y-auto">
                    {githubCommits.map((c) => (
                      <div key={c.sha} className="py-1.5 flex items-center justify-between gap-3 text-xs">
                        <div className="min-w-0">
                          <div className="text-[var(--j-text)] truncate">{c.message}</div>
                          <div className="text-[11px] text-[var(--j-text-dim)]">
                            <span className="font-mono">{c.short_sha}</span> · {c.author_name}
                          </div>
                        </div>
                        {isSafeExternalUrl(c.html_url) && (
                          <a
                            href={c.html_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[var(--j-text-dim)] hover:text-[var(--j-text)] shrink-0"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                      </div>
                    ))}
                  </div>
                )
              ) : githubIssues.length === 0 ? (
                <p className="text-xs text-[var(--j-text-dim)]">No open issues found.</p>
              ) : (
                <div className="divide-y divide-[var(--j-border)] max-h-52 overflow-y-auto">
                  {githubIssues.map((iss) => (
                    <div key={iss.id} className="py-1.5 flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <div className="text-[var(--j-text)] truncate">
                          #{iss.number} {iss.title}
                        </div>
                        <div className="text-[11px] text-[var(--j-text-dim)]">
                          {iss.state} · {iss.comments} comment(s)
                        </div>
                      </div>
                      {isSafeExternalUrl(iss.html_url) && (
                        <a
                          href={iss.html_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[var(--j-text-dim)] hover:text-[var(--j-text)] shrink-0"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : drawerBusy ? (
            <p className="text-xs text-[var(--j-text-dim)]">Loading repositories...</p>
          ) : githubRepos.length === 0 ? (
            <p className="text-xs text-[var(--j-text-dim)]">No repositories returned.</p>
          ) : (
            <div className="divide-y divide-[var(--j-border)] max-h-60 overflow-y-auto">
              {githubRepos.map((repo) => (
                <div key={repo.id} className="py-2 flex items-center justify-between gap-3 text-xs">
                  <button
                    type="button"
                    onClick={() => void loadGithubRepoTab(repo, "info")}
                    className="min-w-0 text-left flex-1 hover:opacity-80 cursor-pointer"
                  >
                    <div className="font-medium text-[var(--j-text)] truncate">
                      {repo.full_name}{" "}
                      <span className="text-[10px] font-normal text-[var(--j-text-faint)]">
                        {repo.private ? "· private" : "· public"}
                      </span>
                    </div>
                    {repo.description && <div className="text-[11px] text-[var(--j-text-dim)] truncate">{repo.description}</div>}
                  </button>
                  {isSafeExternalUrl(repo.html_url) && (
                    <a
                      href={repo.html_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[var(--j-text-dim)] hover:text-[var(--j-text)] shrink-0"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeDrawer === "canva" && statusMap?.canva?.connected && (
        <div className="rounded-xl border border-[var(--j-border-strong)] bg-[var(--j-surface)] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-[var(--j-text)]">Canva Studio &amp; Templates</h3>
            <div className="flex items-center gap-2">
              {Boolean(statusMap.canva.scope) &&
                (!String(statusMap.canva.scope || "").includes("design:content:write") ||
                  !String(statusMap.canva.scope || "").includes("folder:write")) && (
                  <button
                    type="button"
                    onClick={() => void handleConnect3P("canva")}
                    className="h-7 px-2.5 rounded-md border border-[var(--j-border-strong)] bg-[var(--j-bg-sub)] text-[11px] font-medium text-[var(--j-text)] hover:bg-[var(--j-surface-hover)] cursor-pointer"
                  >
                    Update Access
                  </button>
                )}
              <button type="button" onClick={() => setActiveDrawer(null)} className="text-[var(--j-text-faint)] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setCanvaCreating(true);
              try {
                const res = await api.plugins.createCanvaDesign({
                  title: canvaNewTitle.trim() || "OTen Design",
                  preset: canvaNewPreset,
                });
                const created = res.design;
                setCanvaDesigns((prev) => [
                  { id: created.id, title: created.title, urls: { edit_url: created.edit_url, view_url: created.view_url } },
                  ...prev,
                ]);
                setCanvaNewTitle("");
                flash(`Created Canva design "${created.title}".`, "ok");
              } catch (err) {
                flash(err instanceof Error ? err.message : "Could not create Canva design.", "err");
              } finally {
                setCanvaCreating(false);
              }
            }}
            className="flex flex-wrap items-center gap-2 rounded-lg border border-[var(--j-border)] bg-[var(--j-bg-sub)] p-2.5"
          >
            <input
              type="text"
              value={canvaNewTitle}
              onChange={(e) => setCanvaNewTitle(e.target.value)}
              placeholder="New design title (e.g. Summer Launch Poster)"
              className="flex-1 min-w-[160px] h-8 px-2.5 rounded-md border border-[var(--j-border)] bg-[var(--j-surface)] text-xs text-[var(--j-text)] outline-none focus:border-[var(--j-border-strong)]"
            />
            <select
              value={canvaNewPreset}
              onChange={(e) => setCanvaNewPreset(e.target.value)}
              className="h-8 px-2 rounded-md border border-[var(--j-border)] bg-[var(--j-surface)] text-xs text-[var(--j-text)] outline-none"
            >
              <option value="instagram_post">Instagram Post</option>
              <option value="instagram_story">Story / Reel</option>
              <option value="youtube_thumbnail">YouTube Thumbnail</option>
              <option value="poster">Poster / Flyer</option>
              <option value="presentation">Presentation</option>
              <option value="doc">Document</option>
              <option value="whiteboard">Whiteboard</option>
              <option value="banner">Banner</option>
              <option value="logo">Logo</option>
            </select>
            <button
              type="submit"
              disabled={canvaCreating}
              className="h-8 px-3 rounded-md bg-[var(--j-accent)] text-[var(--j-accent-fg)] text-xs font-semibold cursor-pointer disabled:opacity-60"
            >
              {canvaCreating ? "Creating..." : "Create Design"}
            </button>
          </form>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const name = canvaNewFolderName.trim();
              if (!name) return;
              setCanvaCreatingFolder(true);
              try {
                const res = await api.plugins.createCanvaFolder(name, "root");
                setCanvaFolders((prev) => [res.folder, ...prev]);
                setCanvaNewFolderName("");
                setCanvaFoldersNote(null);
                setCanvaTab("folders");
                flash(`Created Canva folder "${res.folder.name}".`, "ok");
              } catch (err) {
                flash(err instanceof Error ? err.message : "Could not create Canva folder.", "err");
              } finally {
                setCanvaCreatingFolder(false);
              }
            }}
            className="flex flex-wrap items-center gap-2 rounded-lg border border-[var(--j-border)] bg-[var(--j-bg-sub)] p-2.5"
          >
            <input
              type="text"
              value={canvaNewFolderName}
              onChange={(e) => setCanvaNewFolderName(e.target.value)}
              placeholder="New folder name (e.g. Client Assets)"
              className="flex-1 min-w-[160px] h-8 px-2.5 rounded-md border border-[var(--j-border)] bg-[var(--j-surface)] text-xs text-[var(--j-text)] outline-none focus:border-[var(--j-border-strong)]"
            />
            <button
              type="submit"
              disabled={canvaCreatingFolder || !canvaNewFolderName.trim()}
              className="h-8 px-3 rounded-md border border-[var(--j-border-strong)] bg-[var(--j-surface)] text-[var(--j-text)] text-xs font-semibold cursor-pointer hover:bg-[var(--j-surface-hover)] disabled:opacity-60"
            >
              {canvaCreatingFolder ? "Creating..." : "Create Folder"}
            </button>
          </form>

          <div className="flex items-center gap-2 border-b border-[var(--j-border)] pb-2">
            <button
              type="button"
              onClick={() => setCanvaTab("designs")}
              className={`h-7 px-2.5 rounded-md text-[11px] font-medium cursor-pointer ${
                canvaTab === "designs"
                  ? "bg-[var(--j-accent)] text-[var(--j-accent-fg)]"
                  : "text-[var(--j-text-dim)] hover:bg-[var(--j-surface-hover)]"
              }`}
            >
              Designs ({canvaDesigns.length})
            </button>
            <button
              type="button"
              onClick={() => setCanvaTab("folders")}
              className={`h-7 px-2.5 rounded-md text-[11px] font-medium cursor-pointer ${
                canvaTab === "folders"
                  ? "bg-[var(--j-accent)] text-[var(--j-accent-fg)]"
                  : "text-[var(--j-text-dim)] hover:bg-[var(--j-surface-hover)]"
              }`}
            >
              Folders ({canvaFolders.length})
            </button>
            <button
              type="button"
              onClick={() => setCanvaTab("templates")}
              className={`h-7 px-2.5 rounded-md text-[11px] font-medium cursor-pointer ${
                canvaTab === "templates"
                  ? "bg-[var(--j-accent)] text-[var(--j-accent-fg)]"
                  : "text-[var(--j-text-dim)] hover:bg-[var(--j-surface-hover)]"
              }`}
            >
              Brand Templates ({canvaTemplates.length})
            </button>
          </div>

          {drawerBusy ? (
            <p className="text-xs text-[var(--j-text-dim)]">Loading Canva data...</p>
          ) : canvaTab === "designs" ? (
            canvaDesigns.length === 0 ? (
              <p className="text-xs text-[var(--j-text-dim)]">No designs found yet. Create one above or ask OTen Pro.</p>
            ) : (
              <div className="divide-y divide-[var(--j-border)] max-h-60 overflow-y-auto">
                {canvaDesigns.map((d) => {
                  const link = d.urls?.edit_url || d.urls?.view_url;
                  return (
                    <div key={d.id} className="py-2 flex items-center justify-between gap-3 text-xs">
                      <span className="truncate text-[var(--j-text)]">{d.title}</span>
                      {isSafeExternalUrl(link) && (
                        <a
                          href={link}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] text-[var(--j-text-dim)] hover:text-[var(--j-text)] shrink-0"
                        >
                          <span>{d.urls?.edit_url ? "Edit" : "Open"}</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                  );
                })}
              </div>
            )
          ) : canvaTab === "folders" ? (
            canvaFolders.length === 0 ? (
              <p className="text-xs text-[var(--j-text-dim)]">
                {canvaFoldersNote ||
                  "No root folders found yet. Create one above or ask OTen Pro (requires folder:read & folder:write scopes)."}
              </p>
            ) : (
              <div className="divide-y divide-[var(--j-border)] max-h-60 overflow-y-auto">
                {canvaFolders.map((f) => (
                  <div key={f.id} className="py-2 flex items-center justify-between gap-3 text-xs">
                    <span className="truncate text-[var(--j-text)]">{f.name}</span>
                    {isSafeExternalUrl(f.folder_url) && (
                      <a
                        href={f.folder_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] text-[var(--j-text-dim)] hover:text-[var(--j-text)] shrink-0"
                      >
                        <span>Open in Canva</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                ))}
              </div>
            )
          ) : canvaTemplates.length === 0 ? (
            <p className="text-xs text-[var(--j-text-dim)]">
              {canvaTemplatesNote ||
                "No Brand Templates found. Brand Templates require Canva Pro/Enterprise — you can still create editable designs above."}
            </p>
          ) : (
            <div className="divide-y divide-[var(--j-border)] max-h-60 overflow-y-auto">
              {canvaTemplates.map((t) => {
                const link = t.create_url || t.view_url;
                return (
                  <div key={t.id} className="py-2 flex items-center justify-between gap-3 text-xs">
                    <span className="truncate text-[var(--j-text)]">{t.title}</span>
                    {isSafeExternalUrl(link) && (
                      <a
                        href={link}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] text-[var(--j-text-dim)] hover:text-[var(--j-text)] shrink-0"
                      >
                        <span>Use Template</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {activeDrawer === "spotify" && statusMap?.spotify?.connected && (
        <div className="rounded-xl border border-[var(--j-border-strong)] bg-[var(--j-surface)] p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-[var(--j-text)]">Spotify recently played</h3>
            <button type="button" onClick={() => setActiveDrawer(null)} className="text-[var(--j-text-faint)] cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
          {drawerBusy ? (
            <p className="text-xs text-[var(--j-text-dim)]">Loading tracks...</p>
          ) : spotifyTracks.length === 0 ? (
            <p className="text-xs text-[var(--j-text-dim)]">No recently played tracks.</p>
          ) : (
            <div className="divide-y divide-[var(--j-border)] max-h-60 overflow-y-auto">
              {spotifyTracks.map((t) => (
                <div key={t.id} className="py-2 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <div className="font-medium text-[var(--j-text)] truncate">{t.name}</div>
                    <div className="text-[11px] text-[var(--j-text-dim)] truncate">{t.artist}</div>
                  </div>
                  {isSafeExternalUrl(t.url) && (
                    <a
                      href={t.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[var(--j-text-dim)] hover:text-[var(--j-text)] shrink-0"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Setup hint when 3P credentials aren't configured yet */}
      {unconfiguredList.length > 0 && callbackUrl && (
        <div className="rounded-lg border border-[var(--j-border)] bg-[var(--j-bg-sub)] p-3 text-[11px] text-[var(--j-text-dim)] space-y-1">
          <div className="font-medium text-[var(--j-text)]">
            Callback URL for third-party plugins:
          </div>
          <div className="font-mono break-all text-[var(--j-text)]">{callbackUrl}</div>
          <div>
            Add Client ID &amp; Secret in Settings &gt; Secrets for:{" "}
            <span className="font-mono">
              {unconfiguredList.map((u) => `${u.envPrefix}_CLIENT_ID / ${u.envPrefix}_CLIENT_SECRET`).join(", ")}
            </span>
          </div>
        </div>
      )}

      {/* Mandatory Explicit Confirmation Modal Before Sending Any Email */}
      {pendingConfirm && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-[var(--j-border-strong)] bg-[var(--j-surface)] p-5 space-y-4 shadow-2xl">
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-[var(--j-text)]">
                Confirm sending email via Gmail?
              </h3>
              <p className="text-xs text-[var(--j-text-dim)]">
                Please review the recipient and message before OTen sends this email on your behalf.
              </p>
            </div>
            <div className="rounded-lg border border-[var(--j-border)] bg-[var(--j-bg)] p-3 space-y-1.5 text-xs">
              <div>
                <span className="text-[var(--j-text-faint)]">To: </span>
                <span className="font-mono text-[var(--j-text)]">{pendingConfirm.to}</span>
              </div>
              <div>
                <span className="text-[var(--j-text-faint)]">Subject: </span>
                <span className="text-[var(--j-text)] font-medium">{pendingConfirm.subject}</span>
              </div>
              <div className="pt-1.5 border-t border-[var(--j-border)] text-[var(--j-text-dim)] whitespace-pre-wrap max-h-40 overflow-y-auto">
                {pendingConfirm.body}
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={sendingEmail}
                onClick={() => setPendingConfirm(null)}
                className="h-9 px-3.5 rounded-lg border border-[var(--j-border)] text-xs font-medium text-[var(--j-text-dim)] hover:text-[var(--j-text)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={sendingEmail}
                onClick={() => void executeConfirmedSend()}
                className="h-9 px-4 rounded-lg bg-[var(--j-accent)] text-[var(--j-accent-fg)] text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                {sendingEmail ? "Sending..." : "Confirm & Send"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
