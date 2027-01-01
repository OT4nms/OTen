import { useCallback, useEffect, useRef, useState } from "react";
import {
  Calendar,
  Check,
  Crown,
  Lock,
  Mail,
  Pencil,
  RefreshCw,
  ShieldCheck,
  Unlink,
  User as UserIcon,
  X,
} from "lucide-react";
import { api } from "../api/client";
import { auth } from "../firebase";
import type { ConnectedAppSummary, UserPlan, UserProfile } from "../types";
import { updateCloudUserProfileName } from "../utils/cloudStore";
import { disconnectGoogleWorkspace, subscribeWorkspaceAuth } from "../utils/workspaceAuth";
import {
  CanvaIcon,
  GitHubIcon,
  GmailIcon,
  GoogleDriveIcon,
  SpotifyIcon,
} from "./PluginsSection";

interface ProfileSectionProps {
  fallbackUser: {
    name: string;
    email: string;
    plan?: UserPlan;
    created_at: string;
  };
  firebaseUid: string | null;
  firebaseCreatedAt: string | null;
  onProfileUpdated: (username: string) => void;
  onOpenPlugins: () => void;
  embedded?: boolean;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "OT";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function formatCreationDate(raw: string | null | undefined): string {
  if (!raw) return "Unavailable";
  const ms = Date.parse(raw);
  if (!Number.isFinite(ms)) return "Unavailable";
  return new Intl.DateTimeFormat(undefined, {
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(new Date(ms));
}

function formatShortDate(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const ms = Date.parse(raw);
  if (!Number.isFinite(ms)) return null;
  return new Intl.DateTimeFormat(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(new Date(ms));
}

function renderProviderIcon(provider: string) {
  switch (provider) {
    case "github":
      return <GitHubIcon className="w-5 h-5" />;
    case "canva":
      return <CanvaIcon className="w-5 h-5" />;
    case "spotify":
      return <SpotifyIcon className="w-5 h-5" />;
    case "gmail":
      return <GmailIcon className="w-5 h-5" />;
    case "drive":
      return <GoogleDriveIcon className="w-5 h-5" />;
    default:
      return <UserIcon className="w-5 h-5 text-[var(--j-text-dim)]" />;
  }
}

export function ProfileSection({
  fallbackUser,
  firebaseUid,
  firebaseCreatedAt,
  onProfileUpdated,
  onOpenPlugins,
  embedded = false,
}: ProfileSectionProps) {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [connectedApps, setConnectedApps] = useState<ConnectedAppSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: "success" | "info" | "error"; text: string } | null>(null);

  // Edit username state
  const [editing, setEditing] = useState(false);
  const editingRef = useRef(false);
  editingRef.current = editing;
  const [draftUsername, setDraftUsername] = useState("");
  const [savingName, setSavingName] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);

  // Live Google Workspace client-side token state (Gmail & Drive)
  const [wsConnected, setWsConnected] = useState(false);
  const [wsEmail, setWsEmail] = useState<string | null>(null);

  // Disconnect confirmation state
  const [confirmDisconnectKey, setConfirmDisconnectKey] = useState<string | null>(null);
  const [disconnectingKey, setDisconnectingKey] = useState<string | null>(null);

  useEffect(() => {
    return subscribeWorkspaceAuth((state) => {
      setWsConnected(state.connected);
      setWsEmail(state.email);
    });
  }, []);

  const loadProfile = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const data = await api.profile.get();
      setProfile(data.profile);
      setConnectedApps(Array.isArray(data.connected_apps) ? data.connected_apps : []);
      if (!editingRef.current) {
        setDraftUsername(data.profile.username);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load your profile.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadProfile(false);
  }, [loadProfile]);

  const displayedUsername = profile?.username || fallbackUser.name;
  const displayedEmail = profile?.email || fallbackUser.email;
  const displayedPlan: UserPlan = profile?.plan || fallbackUser.plan || "free";
  const isPro = displayedPlan === "pro";

  // Prefer the real Firebase Auth metadata.creationTime timestamp directly when signed in with Firebase.
  const liveFbCreation =
    auth.currentUser?.metadata?.creationTime || firebaseCreatedAt || profile?.firebase_created_at || null;
  const effectiveCreationDate = liveFbCreation || profile?.created_at || fallbackUser.created_at || null;
  const isFirebaseVerifiedTimestamp = Boolean(liveFbCreation);

  const handleStartEdit = () => {
    setDraftUsername(displayedUsername);
    setNameError(null);
    setNotice(null);
    setEditing(true);
  };

  const handleCancelEdit = () => {
    setEditing(false);
    setDraftUsername(displayedUsername);
    setNameError(null);
  };

  const handleSaveUsername = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = draftUsername.replace(/[\x00-\x1F\x7F]+/g, " ").replace(/\s+/g, " ").trim();
    if (cleaned.length < 2 || cleaned.length > 60) {
      setNameError("Username must be between 2 and 60 characters.");
      return;
    }
    setSavingName(true);
    setNameError(null);
    setNotice(null);
    try {
      const res = await api.profile.updateUsername(cleaned);
      setProfile(res.profile);
      setDraftUsername(res.profile.username);
      setEditing(false);
      onProfileUpdated(res.profile.username);
      if (firebaseUid) {
        await updateCloudUserProfileName(firebaseUid, res.profile.username).catch(() => {});
      }
      setNotice({ kind: "success", text: "Username updated." });
    } catch (err) {
      setNameError(err instanceof Error ? err.message : "Could not update username.");
    } finally {
      setSavingName(false);
    }
  };

  const handleDisconnectServerApp = async (app: ConnectedAppSummary) => {
    setDisconnectingKey(app.provider);
    setNotice(null);
    try {
      const res = await api.plugins.disconnect(app.provider);
      setConfirmDisconnectKey(null);
      await loadProfile(true);
      if (res.revoked_remotely) {
        setNotice({
          kind: "success",
          text: `${app.name} was disconnected and its access token was revoked.`,
        });
      } else {
        setNotice({
          kind: "info",
          text: `${app.name} was disconnected from your OTen account.`,
        });
      }
    } catch (err) {
      setNotice({
        kind: "error",
        text: err instanceof Error ? err.message : `Failed to disconnect ${app.name}.`,
      });
    } finally {
      setDisconnectingKey(null);
    }
  };

  const handleDisconnectWorkspaceApp = async (key: "gmail" | "drive") => {
    setDisconnectingKey(key);
    setNotice(null);
    try {
      const res = await disconnectGoogleWorkspace();
      setConfirmDisconnectKey(null);
      setNotice({
        kind: res.revokedRemotely ? "success" : "info",
        text: res.revokedRemotely
          ? "Google Workspace apps (Gmail & Google Drive) were disconnected and access was revoked."
          : "Google Workspace apps (Gmail & Google Drive) were disconnected from this session.",
      });
    } finally {
      setDisconnectingKey(null);
    }
  };

  const allApps: Array<{
    key: string;
    name: string;
    connected: boolean;
    configured: boolean;
    accountLabel: string | null;
    scope: string | null;
    updatedAt: string | null;
    kind: "server" | "workspace";
    serverApp?: ConnectedAppSummary;
  }> = [
    ...connectedApps.map((app) => ({
      key: app.provider,
      name: app.name,
      connected: app.connected,
      configured: app.configured,
      accountLabel: app.account_label,
      scope: app.scope,
      updatedAt: app.updated_at,
      kind: "server" as const,
      serverApp: app,
    })),
    {
      key: "gmail",
      name: "Gmail",
      connected: wsConnected,
      configured: true,
      accountLabel: wsConnected ? wsEmail : null,
      scope: wsConnected ? "gmail.send" : null,
      updatedAt: null,
      kind: "workspace" as const,
    },
    {
      key: "drive",
      name: "Google Drive",
      connected: wsConnected,
      configured: true,
      accountLabel: wsConnected ? wsEmail : null,
      scope: wsConnected ? "drive.readonly" : null,
      updatedAt: null,
      kind: "workspace" as const,
    },
  ];

  const connectedCount = allApps.filter((a) => a.connected).length;

  return (
    <div className={embedded ? "bg-transparent" : "flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 bg-transparent oten-slow-fade"}>
      <div className={embedded ? "max-w-4xl space-y-6" : "max-w-3xl mx-auto space-y-6"}>
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            {embedded ? (
              <h2 className="font-display text-xl font-bold tracking-tight oten-silver-text">
                Profile
              </h2>
            ) : (
              <h1 className="font-display text-2xl font-bold tracking-tight oten-silver-text">
                Profile
              </h1>
            )}
            <p className="text-xs sm:text-sm text-[var(--j-text-dim)] mt-1">
              Manage your account identity and connected app permissions.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadProfile(true)}
            disabled={loading || refreshing}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg oten-glass text-xs font-medium text-[var(--j-text-dim)] hover:text-[var(--j-text)] transition-colors disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>
        </div>

        {/* Feedback Banner */}
        {error && (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-500 flex items-center justify-between gap-3">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => void loadProfile(true)}
              className="text-xs font-semibold underline cursor-pointer shrink-0"
            >
              Retry
            </button>
          </div>
        )}
        {notice && (
          <div
            className={`rounded-xl border px-4 py-3 text-sm flex items-center justify-between gap-3 ${
              notice.kind === "error"
                ? "border-red-500/30 bg-red-500/10 text-red-500"
                : notice.kind === "success"
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                  : "border-[var(--j-border)] bg-[var(--j-surface)] text-[var(--j-text-dim)]"
            }`}
          >
            <span>{notice.text}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              aria-label="Dismiss message"
              className="opacity-70 hover:opacity-100 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Profile Information Card */}
        <section className="rounded-2xl oten-glass-elevated overflow-hidden">
          <div className="px-5 py-4 border-b border-[var(--j-border)] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-12 h-12 rounded-full bg-[var(--j-accent-soft)] text-[var(--j-accent-text)] font-display text-base font-bold flex items-center justify-center shrink-0">
                {getInitials(displayedUsername)}
              </div>
              <div className="min-w-0">
                <h2 className="text-base font-semibold text-[var(--j-text)] truncate">
                  {displayedUsername}
                </h2>
                <p className="text-xs text-[var(--j-text-faint)] truncate">
                  {displayedEmail}
                </p>
              </div>
            </div>

            {!editing && (
              <button
                type="button"
                onClick={handleStartEdit}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--j-border)] bg-[var(--j-bg)] hover:bg-[var(--j-surface-hover)] text-xs font-medium text-[var(--j-text)] transition-colors cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>Edit Profile</span>
              </button>
            )}
          </div>

          <div className="divide-y divide-[var(--j-border)]">
            {/* Username Row */}
            <div className="px-5 py-4">
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--j-text-faint)]">
                  <UserIcon className="w-3.5 h-3.5" />
                  <span>Username</span>
                </span>
              </div>
              {editing ? (
                <form onSubmit={handleSaveUsername} className="space-y-2.5">
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={draftUsername}
                      onChange={(e) => setDraftUsername(e.target.value)}
                      maxLength={60}
                      autoFocus
                      placeholder="Enter your username"
                      className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-[var(--j-border)] bg-[var(--j-bg)] text-sm text-[var(--j-text)] focus:outline-none focus:ring-2 focus:ring-[var(--j-accent)]/40"
                    />
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="submit"
                        disabled={savingName}
                        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-[var(--j-accent)] text-white text-xs font-semibold hover:opacity-90 disabled:opacity-50 transition-opacity cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>{savingName ? "Saving..." : "Save"}</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleCancelEdit}
                        disabled={savingName}
                        className="inline-flex items-center justify-center px-3 py-2 rounded-lg border border-[var(--j-border)] bg-[var(--j-bg)] hover:bg-[var(--j-surface-hover)] text-xs font-medium text-[var(--j-text-dim)] cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                  {nameError && <p className="text-xs text-red-500">{nameError}</p>}
                  <p className="text-[11px] text-[var(--j-text-faint)]">
                    2–60 characters. Email address and account creation date are protected.
                  </p>
                </form>
              ) : (
                <p className="text-sm font-medium text-[var(--j-text)]">{displayedUsername}</p>
              )}
            </div>

            {/* Email Address Row (Protected) */}
            <div className="px-5 py-4 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--j-text-faint)] mb-1">
                  <Mail className="w-3.5 h-3.5" />
                  <span>Email Address</span>
                </div>
                <p className="text-sm font-medium text-[var(--j-text)] truncate">{displayedEmail}</p>
              </div>
              <span
                className="inline-flex items-center gap-1 text-[11px] text-[var(--j-text-faint)] shrink-0"
                title="Email address is protected and cannot be edited here"
              >
                <Lock className="w-3 h-3" />
                <span className="hidden sm:inline">Protected</span>
              </span>
            </div>

            {/* Account Creation Date Row (Protected) */}
            <div className="px-5 py-4 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--j-text-faint)] mb-1">
                  <Calendar className="w-3.5 h-3.5" />
                  <span>Account Created</span>
                </div>
                <p className="text-sm font-medium text-[var(--j-text)]">
                  {loading ? "Loading..." : formatCreationDate(effectiveCreationDate)}
                </p>
                {!loading && isFirebaseVerifiedTimestamp && (
                  <p className="text-[11px] text-[var(--j-text-faint)] mt-0.5">
                    Verified via Firebase Authentication
                  </p>
                )}
              </div>
              <span
                className="inline-flex items-center gap-1 text-[11px] text-[var(--j-text-faint)] shrink-0"
                title="Creation timestamp is read-only"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Verified</span>
              </span>
            </div>
          </div>
        </section>

        {/* Connected Apps Card */}
        <section className="rounded-2xl border border-[var(--j-border)] bg-[var(--j-surface)] overflow-hidden">
          <div className="px-5 py-4 border-b border-[var(--j-border)] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[var(--j-text)]">Connected Apps</h2>
              <p className="text-xs text-[var(--j-text-faint)] mt-0.5">
                {loading
                  ? "Checking connected integrations..."
                  : `${connectedCount} of ${allApps.length} connected`}
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenPlugins}
              className="text-xs font-medium text-[var(--j-accent-text)] hover:underline cursor-pointer"
            >
              Manage Plugins
            </button>
          </div>

          <div className="divide-y divide-[var(--j-border)]">
            {loading ? (
              <div className="px-5 py-8 text-center text-sm text-[var(--j-text-faint)]">
                Loading connected apps...
              </div>
            ) : (
              allApps.map((app) => {
                const isConfirming = confirmDisconnectKey === app.key;
                const isBusy = disconnectingKey === app.key;
                const connectedDate = formatShortDate(app.updatedAt);

                return (
                  <div
                    key={app.key}
                    className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-xl border border-[var(--j-border)] bg-[var(--j-bg)] flex items-center justify-center shrink-0">
                        {renderProviderIcon(app.key)}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-semibold text-[var(--j-text)]">{app.name}</span>
                          <span
                            className={`inline-flex items-center gap-1.5 text-[11px] font-medium ${
                              app.connected
                                ? "text-emerald-600 dark:text-emerald-400"
                                : "text-[var(--j-text-faint)]"
                            }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                app.connected ? "bg-emerald-500" : "bg-[var(--j-border)]"
                              }`}
                            />
                            {app.connected
                              ? "Connected"
                              : app.configured
                                ? "Not connected"
                                : "Not configured"}
                          </span>
                        </div>
                        <p className="text-xs text-[var(--j-text-faint)] truncate mt-0.5">
                          {app.connected
                            ? [
                                app.accountLabel || (app.kind === "workspace" ? "Active Google session" : "Authorized"),
                                connectedDate ? `Updated ${connectedDate}` : null,
                              ]
                                .filter(Boolean)
                                .join(" · ")
                            : app.kind === "workspace"
                              ? "Connect via Plugins to grant session access"
                              : app.configured
                                ? "Connect from Plugins when needed"
                                : "Server OAuth credentials not configured"}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 sm:justify-end">
                      {app.connected ? (
                        isConfirming ? (
                          <>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => {
                                if (app.kind === "server" && app.serverApp) {
                                  void handleDisconnectServerApp(app.serverApp);
                                } else if (app.key === "gmail" || app.key === "drive") {
                                  void handleDisconnectWorkspaceApp(app.key);
                                }
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                            >
                              {isBusy ? "Revoking..." : "Confirm"}
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setConfirmDisconnectKey(null)}
                              className="px-2.5 py-1.5 rounded-lg border border-[var(--j-border)] bg-[var(--j-bg)] text-xs font-medium text-[var(--j-text-dim)] hover:text-[var(--j-text)] cursor-pointer"
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDisconnectKey(app.key)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-500/30 bg-red-500/5 hover:bg-red-500/15 text-xs font-medium text-red-600 dark:text-red-400 transition-colors cursor-pointer"
                          >
                            <Unlink className="w-3.5 h-3.5" />
                            <span>Disconnect</span>
                          </button>
                        )
                      ) : (
                        <button
                          type="button"
                          onClick={onOpenPlugins}
                          className="px-3 py-1.5 rounded-lg border border-[var(--j-border)] bg-[var(--j-bg)] hover:bg-[var(--j-surface-hover)] text-xs font-medium text-[var(--j-text-dim)] hover:text-[var(--j-text)] transition-colors cursor-pointer"
                        >
                          {app.configured ? "Connect" : "Configure"}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Bottom Account Status Badge */}
        <footer className="rounded-xl border border-[var(--j-border)] bg-[var(--j-surface)] px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                isPro
                  ? "bg-[var(--j-accent-soft)] text-[var(--j-accent-text)]"
                  : "bg-[var(--j-bg)] text-[var(--j-text-faint)] border border-[var(--j-border)]"
              }`}
            >
              <Crown className="w-3.5 h-3.5" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[var(--j-text)]">Account Status</div>
              <div className="text-[11px] text-[var(--j-text-faint)]">
                {isPro ? "OTen Pro plan active" : "OTen Free plan active"}
              </div>
            </div>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold shrink-0 border ${
              isPro
                ? "border-[var(--j-accent)]/30 bg-[var(--j-accent-soft)] text-[var(--j-accent-text)]"
                : "border-[var(--j-border)] bg-[var(--j-bg)] text-[var(--j-text-dim)]"
            }`}
          >
            {isPro ? "Pro" : "Free"}
          </span>
        </footer>
      </div>
    </div>
  );
}
