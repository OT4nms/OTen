import { FormEvent, KeyboardEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Ban,
  CheckCircle2,
  Cpu,
  CreditCard,
  Database,
  Eye,
  EyeOff,
  HeartPulse,
  History,
  Inbox,
  LayoutDashboard,
  Lock,
  LogOut,
  Mail,
  Maximize2,
  MessageSquare,
  Minimize2,
  RefreshCw,
  ScrollText,
  Search,
  Server,
  Shield,
  Terminal,
  Trash2,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { api } from "../api/client";
import { auth } from "../firebase";
import type {
  AdminActivityEntry,
  AdminOverview,
  AdminUserDetails,
  AdminUserMessage,
  AdminUserRecord,
  ErrorEventRecord,
  ErrorMonitoringSummary,
  ErrorSource,
  HealthComponentStatus,
  PricingConfig,
  PricingCurrency,
  SupportMessageRecord,
  SystemHealthReport,
  UpgradeRequestRecord,
} from "../types";
import {
  loadCloudConversationMessages,
  loadCloudRegisteredAccounts,
  loadCloudUserConversations,
  saveCloudAdminPortalAuth,
  saveCloudRegisteredAccounts,
} from "../utils/cloudStore";

export type AdminDashboardView =
  | "overview"
  | "health"
  | "errors"
  | "users"
  | "history"
  | "pricing"
  | "requests"
  | "support"
  | "logs"
  | "cli";

interface AdminTerminalModalProps {
  open: boolean;
  onClose: () => void;
  initialView?: AdminDashboardView;
  onStatusChange?: () => void;
}

interface CliLine {
  id: number;
  text: string;
  tone: "info" | "ok" | "warn" | "err" | "cmd" | "dim";
}

function getInitials(name: string, email: string): string {
  const src = (name || email || "U").trim();
  const parts = src.split(/[\s@._-]+/).filter(Boolean);
  if (parts.length === 0) return "U";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function formatCompact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

function formatDurationSeconds(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s % 60}s`;
  return `${s}s`;
}

function statusTextTone(status: HealthComponentStatus | "active" | "configured" | "ready" | "cooldown"): string {
  if (status === "healthy" || status === "active" || status === "ready") return "text-emerald-300";
  if (status === "configured") return "text-sky-300";
  if (status === "degraded" || status === "cooldown") return "text-amber-300";
  if (status === "unhealthy" || status === "unreachable") return "text-red-300";
  return "text-[var(--j-text-dim)]";
}

function isOwnerEmail(email: string | null | undefined): boolean {
  return String(email || "").trim().toLowerCase() === "popstare22@gmail.com";
}

const NAV_ITEMS: Array<{ id: AdminDashboardView; label: string; icon: typeof LayoutDashboard }> = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "health", label: "System Health", icon: HeartPulse },
  { id: "errors", label: "Error Monitor", icon: AlertTriangle },
  { id: "users", label: "Users", icon: Users },
  { id: "history", label: "History", icon: History },
  { id: "pricing", label: "Pricing", icon: CreditCard },
  { id: "requests", label: "Requests", icon: Inbox },
  { id: "support", label: "Support", icon: Mail },
  { id: "logs", label: "Activity Logs", icon: ScrollText },
  { id: "cli", label: "CLI", icon: Terminal },
];

export function AdminTerminalModal({
  open,
  onClose,
  initialView = "overview",
  onStatusChange,
}: AdminTerminalModalProps) {
  const [view, setView] = useState<AdminDashboardView>(initialView);
  const [maximized, setMaximized] = useState(false);

  // Auth state
  const [checkingAuth, setCheckingAuth] = useState(false);
  const [configured, setConfigured] = useState(true);
  const [envManaged, setEnvManaged] = useState(false);
  const [unlocked, setUnlocked] = useState(false);
  const [adminName, setAdminName] = useState<string | null>(null);
  const [authFormMode, setAuthFormMode] = useState<"login" | "setup" | "reset">("login");
  const [loginName, setLoginName] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [authError, setAuthError] = useState("");

  // Shared UI feedback
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; tone: "ok" | "err" | "warn" } | null>(null);

  // Data
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [usersList, setUsersList] = useState<AdminUserRecord[]>([]);
  const [activityLogs, setActivityLogs] = useState<AdminActivityEntry[]>([]);
  const [requests, setRequests] = useState<UpgradeRequestRecord[]>([]);
  const [supportMessages, setSupportMessages] = useState<SupportMessageRecord[]>([]);
  const [pricing, setPricing] = useState<PricingConfig | null>(null);
  const [healthReport, setHealthReport] = useState<SystemHealthReport | null>(null);
  const [loadingHealth, setLoadingHealth] = useState(false);
  const [probingAi, setProbingAi] = useState(false);
  const [errorEvents, setErrorEvents] = useState<ErrorEventRecord[]>([]);
  const [errorSummary, setErrorSummary] = useState<ErrorMonitoringSummary | null>(null);
  const [errorStatusFilter, setErrorStatusFilter] = useState<"all" | "open" | "resolved">("all");
  const [errorSourceFilter, setErrorSourceFilter] = useState<"all" | ErrorSource>("all");
  const [errorSearch, setErrorSearch] = useState("");
  const [expandedErrorId, setExpandedErrorId] = useState<number | null>(null);

  // Pricing form state
  const [pCurrency, setPCurrency] = useState<PricingCurrency>("USD");
  const [pMonthly, setPMonthly] = useState("9");
  const [pYearly, setPYearly] = useState("89");
  const [pLink, setPLink] = useState("");
  const [pNote, setPNote] = useState("");

  // Users filter & ban state
  const [userSearch, setUserSearch] = useState("");
  const [userFilter, setUserFilter] = useState<"all" | "active" | "banned">("all");
  const [banTargetId, setBanTargetId] = useState<number | null>(null);
  const [banReason, setBanReason] = useState("");

  // Logs filter
  const [logSearch, setLogSearch] = useState("");

  // History inspector
  const [inspectedUser, setInspectedUser] = useState<AdminUserDetails | null>(null);
  const [historySubTab, setHistorySubTab] = useState<"chats" | "activity">("chats");
  const [historyConvs, setHistoryConvs] = useState<
    Array<{
      key: string;
      source: "sqlite" | "cloud";
      sqliteId?: number;
      cloudDocId?: string;
      title: string;
      messageCount?: number;
      updatedAt: string;
    }>
  >([]);
  const [selectedConvKey, setSelectedConvKey] = useState<string | null>(null);
  const [selectedConvTitle, setSelectedConvTitle] = useState("");
  const [convMessages, setConvMessages] = useState<
    Array<{ id: string; role: string; content: string; timestamp: string }>
  >([]);
  const [loadingMessages, setLoadingMessages] = useState(false);

  // CLI tab
  const [cliLines, setCliLines] = useState<CliLine[]>([
    { id: 1, text: "OTen Admin CLI ready. Type 'help' to list commands.", tone: "dim" },
  ]);
  const [cliInput, setCliInput] = useState("");
  const [cliHistory, setCliHistory] = useState<string[]>([]);
  const [cliHistIdx, setCliHistIdx] = useState(-1);
  const cliCounterRef = useRef(2);
  const cliScrollRef = useRef<HTMLDivElement>(null);
  const initializedRef = useRef(false);

  const flash = useCallback((text: string, tone: "ok" | "err" | "warn" = "ok") => {
    setNotice({ text, tone });
    window.setTimeout(() => {
      setNotice((cur) => (cur?.text === text ? null : cur));
    }, 3500);
  }, []);

  const pushCli = useCallback((text: string, tone: CliLine["tone"] = "info") => {
    setCliLines((prev) => [...prev.slice(-250), { id: cliCounterRef.current++, text, tone }]);
  }, []);

  useEffect(() => {
    if (view === "cli" && cliScrollRef.current) {
      cliScrollRef.current.scrollTop = cliScrollRef.current.scrollHeight;
    }
  }, [cliLines, view]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const syncCloudQuietly = useCallback(async () => {
    try {
      if (!auth.currentUser) return;
      const cloudAccounts = await loadCloudRegisteredAccounts();
      const res = await api.adminConsole.syncCloudAccounts(cloudAccounts);
      if (res.accounts.length > 0) {
        await saveCloudRegisteredAccounts(res.accounts);
      }
    } catch {
      // Optional cloud sync
    }
  }, []);

  const loadHealthReport = useCallback(async (probeAi = false) => {
    if (probeAi) setProbingAi(true);
    else setLoadingHealth(true);
    try {
      const report = await api.adminConsole.getHealthDashboard(probeAi);
      setHealthReport(report);
      return report;
    } finally {
      setLoadingHealth(false);
      setProbingAi(false);
    }
  }, []);

  const loadErrorMonitorData = useCallback(
    async (overrides?: { status?: "all" | "open" | "resolved"; source?: "all" | ErrorSource; q?: string }) => {
      const res = await api.adminConsole.listErrors({
        status: overrides?.status ?? errorStatusFilter,
        source: overrides?.source ?? errorSourceFilter,
        q: overrides?.q ?? errorSearch,
      });
      setErrorEvents(res.errors);
      setErrorSummary(res.summary);
      return res;
    },
    [errorSearch, errorSourceFilter, errorStatusFilter]
  );

  const loadOverviewData = useCallback(async () => {
    const [ov, uRes, lRes, rRes, sRes, errRes] = await Promise.all([
      api.adminConsole.getOverview(),
      api.adminConsole.listUsers("", "all"),
      api.adminConsole.getActivity(),
      api.adminConsole.getUpgradeRequests(),
      api.adminConsole.getSupportMessages().catch(() => ({ messages: [] as SupportMessageRecord[] })),
      api.adminConsole.listErrors({ status: "all" }).catch(() => ({
        errors: [] as ErrorEventRecord[],
        summary: null as ErrorMonitoringSummary | null,
      })),
    ]);
    setOverview(ov);
    setUsersList(uRes.users);
    setActivityLogs(lRes.logs);
    setRequests(rRes.requests);
    setSupportMessages(sRes.messages);
    if (errRes.summary) {
      setErrorSummary(errRes.summary);
      setErrorEvents(errRes.errors);
    }
    return uRes.users;
  }, []);

  const loadPricingData = useCallback(async () => {
    const { pricing: p } = await api.adminConsole.getPricing();
    setPricing(p);
    setPCurrency(p.currency);
    setPMonthly(String(p.price_monthly));
    setPYearly(String(p.price_yearly));
    setPLink(p.payment_link || "");
    setPNote(p.billing_note || "");
  }, []);

  const loadUsers = useCallback(
    async (syncFirst = false) => {
      if (syncFirst) await syncCloudQuietly();
      const res = await api.adminConsole.listUsers("", "all");
      setUsersList(res.users);
      return res.users;
    },
    [syncCloudQuietly]
  );

  const checkStatus = useCallback(async () => {
    setCheckingAuth(true);
    setAuthError("");
    try {
      const fbToken = await auth.currentUser?.getIdToken().catch(() => "");
      const st = await api.adminConsole.getAuthStatus(fbToken || undefined);
      setConfigured(st.configured);
      setEnvManaged(st.env_managed);
      setUnlocked(st.unlocked);
      setAdminName(st.admin_name);
      if (!st.configured) {
        setAuthFormMode("setup");
      } else {
        setAuthFormMode("login");
        if (st.configured_admin_name && !loginName) {
          setLoginName(st.configured_admin_name);
        }
      }
      if (st.unlocked) {
        await syncCloudQuietly();
        await Promise.all([loadOverviewData(), loadPricingData()]).catch(() => {});
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Could not connect to Admin API.");
    } finally {
      setCheckingAuth(false);
    }
  }, [loadOverviewData, loadPricingData, loginName, syncCloudQuietly]);

  useEffect(() => {
    if (!open || initializedRef.current) return;
    initializedRef.current = true;
    void checkStatus();
  }, [open, checkStatus]);

  const loadMessagesForConv = async (
    conv: {
      key: string;
      source: "sqlite" | "cloud";
      sqliteId?: number;
      cloudDocId?: string;
      title: string;
    },
    targetUid?: string
  ) => {
    setSelectedConvKey(conv.key);
    setSelectedConvTitle(conv.title);
    setHistorySubTab("chats");
    setLoadingMessages(true);
    try {
      if (conv.source === "sqlite" && conv.sqliteId) {
        const m = await api.adminConsole.getConversationMessages(conv.sqliteId);
        setConvMessages(
          m.messages.map((msg: AdminUserMessage) => ({
            id: `sql_${msg.id}`,
            role: msg.role,
            content: msg.content,
            timestamp: msg.timestamp,
          }))
        );
      } else if (conv.source === "cloud" && conv.cloudDocId && targetUid) {
        const cm = await loadCloudConversationMessages(targetUid, conv.cloudDocId);
        setConvMessages(
          cm.map((msg) => ({
            id: `cloud_${msg.id}`,
            role: msg.role,
            content: msg.content,
            timestamp: msg.timestamp,
          }))
        );
      } else {
        setConvMessages([]);
      }
    } catch (err) {
      flash(err instanceof Error ? err.message : "Failed to load messages.", "err");
    } finally {
      setLoadingMessages(false);
    }
  };

  const openUserHistory = useCallback(
    async (userId: number) => {
      setBusy(true);
      try {
        const details = await api.adminConsole.getUserDetails(userId);
        setInspectedUser(details);
        setHistorySubTab("chats");
        setView("history");

        const merged: Array<{
          key: string;
          source: "sqlite" | "cloud";
          sqliteId?: number;
          cloudDocId?: string;
          title: string;
          messageCount?: number;
          updatedAt: string;
        }> = details.conversations.map((c) => ({
          key: `sql_${c.id}`,
          source: "sqlite" as const,
          sqliteId: c.id,
          title: c.title,
          messageCount: c.message_count,
          updatedAt: c.updated_at,
        }));

        const targetUid = String(details.user.firebase_uid || "").trim();
        if (targetUid && auth.currentUser) {
          try {
            const cloudList = await loadCloudUserConversations(targetUid);
            const existingNumericIds = new Set(details.conversations.map((c) => c.id));
            for (const cc of cloudList) {
              const parsedNum = Number(cc.docId.replace(/^conv_/, ""));
              if (parsedNum && existingNumericIds.has(parsedNum)) continue;
              merged.push({
                key: `cloud_${cc.docId}`,
                source: "cloud",
                cloudDocId: cc.docId,
                title: cc.title,
                updatedAt: cc.updatedAt,
              });
            }
          } catch {
            // Keep real SQLite history if Firestore read fails
          }
        }

        setHistoryConvs(merged);
        if (merged.length > 0) {
          await loadMessagesForConv(merged[0], targetUid);
        } else {
          setSelectedConvKey(null);
          setSelectedConvTitle("");
          setConvMessages([]);
        }
      } catch (err) {
        flash(err instanceof Error ? err.message : "Failed to load user history.", "err");
      } finally {
        setBusy(false);
      }
    },
    [flash]
  );

  const openMyHistory = useCallback(async () => {
    const list = usersList.length > 0 ? usersList : await loadUsers(true);
    const target = list.find((u) => isOwnerEmail(u.email)) ?? list[0];
    if (target) {
      await openUserHistory(target.id);
    } else {
      setView("history");
    }
  }, [loadUsers, openUserHistory, usersList]);

  useEffect(() => {
    if (!open || !unlocked) return;
    if (initialView === "history") {
      void openMyHistory();
    } else {
      setView(initialView);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialView, unlocked]);

  const handleAuthSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const cleanName = loginName.trim();
    if (cleanName.length < 2) {
      setAuthError("Admin name must be at least 2 characters.");
      return;
    }
    if (!loginPassword) {
      setAuthError("Please enter your admin password.");
      return;
    }

    setBusy(true);
    setAuthError("");
    try {
      const fbToken = await auth.currentUser?.getIdToken().catch(() => "");
      if (authFormMode === "setup") {
        const res = await api.adminConsole.setup(cleanName, loginPassword);
        if (res.password_hash) {
          await saveCloudAdminPortalAuth(res.admin_name, res.password_hash).catch(() => {});
        }
        setConfigured(true);
        setUnlocked(true);
        setAdminName(res.admin_name);
      } else if (authFormMode === "reset") {
        const res = await api.adminConsole.reset(cleanName, loginPassword);
        if (res.password_hash) {
          await saveCloudAdminPortalAuth(res.admin_name, res.password_hash).catch(() => {});
        }
        setConfigured(true);
        setUnlocked(true);
        setAdminName(res.admin_name);
      } else {
        const res = await api.adminConsole.login(cleanName, loginPassword, fbToken || undefined);
        setUnlocked(true);
        setAdminName(res.admin_name);
      }
      setLoginPassword("");
      setAuthFormMode("login");
      setView(initialView === "history" ? "overview" : initialView);
      onStatusChange?.();
      await syncCloudQuietly();
      await Promise.all([loadOverviewData(), loadPricingData()]).catch(() => {});
      flash("Admin dashboard unlocked.", "ok");
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleLock = async () => {
    setBusy(true);
    try {
      await api.adminConsole.logout();
      setUnlocked(false);
      setAdminName(null);
      setOverview(null);
      setAuthFormMode("login");
      onStatusChange?.();
    } finally {
      setBusy(false);
    }
  };

  const handleRefreshAll = async () => {
    setBusy(true);
    try {
      await syncCloudQuietly();
      await Promise.all([
        loadOverviewData(),
        loadPricingData(),
        view === "health" ? loadHealthReport(false) : Promise.resolve(),
        view === "errors" ? loadErrorMonitorData() : Promise.resolve(),
      ]);
      flash("Dashboard refreshed.", "ok");
    } catch (err) {
      flash(err instanceof Error ? err.message : "Refresh failed.", "err");
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!open || !unlocked) return;
    if (view === "health" && !healthReport && !loadingHealth) {
      void loadHealthReport(false).catch(() => {});
    } else if (view === "errors") {
      void loadErrorMonitorData().catch(() => {});
    }
  }, [open, unlocked, view, healthReport, loadingHealth, loadHealthReport, loadErrorMonitorData]);

  const handleToggleErrorResolved = async (ev: ErrorEventRecord) => {
    const nextResolved = Number(ev.is_resolved) !== 1;
    setBusy(true);
    try {
      await api.adminConsole.resolveError(ev.id, nextResolved);
      await loadErrorMonitorData();
      flash(`Error #${ev.id} marked ${nextResolved ? "resolved" : "open"}.`, "ok");
    } catch (err) {
      flash(err instanceof Error ? err.message : "Failed to update error status.", "err");
    } finally {
      setBusy(false);
    }
  };

  const handleClearResolvedErrors = async () => {
    setBusy(true);
    try {
      const res = await api.adminConsole.clearErrors("resolved");
      await loadErrorMonitorData();
      flash(`Cleared ${res.deleted} resolved error signature(s).`, "ok");
    } catch (err) {
      flash(err instanceof Error ? err.message : "Failed to clear errors.", "err");
    } finally {
      setBusy(false);
    }
  };

  const handleToggleBan = async (userId: number, email: string, ban: boolean, reason = "") => {
    setBusy(true);
    try {
      await api.adminConsole.setUserBan(userId, ban, reason);
      await syncCloudQuietly();
      await loadOverviewData();
      if (inspectedUser && inspectedUser.user.id === userId) {
        const refreshed = await api.adminConsole.getUserDetails(userId);
        setInspectedUser(refreshed);
      }
      setBanTargetId(null);
      setBanReason("");
      flash(ban ? `Banned ${email}` : `Unbanned ${email}`, ban ? "warn" : "ok");
    } catch (err) {
      flash(err instanceof Error ? err.message : "Ban update failed.", "err");
    } finally {
      setBusy(false);
    }
  };

  const handleTogglePlan = async (user: AdminUserRecord) => {
    const nextPlan = user.plan === "pro" ? "free" : "pro";
    setBusy(true);
    try {
      await api.adminConsole.setUserPlan(user.id, nextPlan);
      await syncCloudQuietly();
      await loadOverviewData();
      if (inspectedUser && inspectedUser.user.id === user.id) {
        const refreshed = await api.adminConsole.getUserDetails(user.id);
        setInspectedUser(refreshed);
      }
      flash(`${user.email} switched to ${nextPlan.toUpperCase()}.`, "ok");
    } catch (err) {
      flash(err instanceof Error ? err.message : "Plan update failed.", "err");
    } finally {
      setBusy(false);
    }
  };

  const handleToggleOtexCode = async (user: AdminUserRecord) => {
    const currentlyUnlocked = Boolean(user.otex_code_unlocked) || user.plan === "pro" || user.role === "admin";
    const nextUnlocked = !currentlyUnlocked;
    setBusy(true);
    try {
      await api.adminConsole.setUserOtexCode(user.id, nextUnlocked);
      await loadOverviewData();
      if (inspectedUser && inspectedUser.user.id === user.id) {
        const refreshed = await api.adminConsole.getUserDetails(user.id);
        setInspectedUser(refreshed);
      }
      flash(`OTEX Code ${nextUnlocked ? "unlocked" : "locked"} for ${user.email}.`, "ok");
    } catch (err) {
      flash(err instanceof Error ? err.message : "OTEX Code update failed.", "err");
    } finally {
      setBusy(false);
    }
  };

  const handleKickSessions = async (userId: number, email: string) => {
    setBusy(true);
    try {
      await api.adminConsole.revokeUserSessions(userId);
      flash(`Active sessions revoked for ${email}.`, "ok");
    } catch (err) {
      flash(err instanceof Error ? err.message : "Failed to revoke sessions.", "err");
    } finally {
      setBusy(false);
    }
  };

  const handleSavePricing = async (e: FormEvent) => {
    e.preventDefault();
    const mo = Number(pMonthly);
    const yr = Number(pYearly);
    if (!Number.isFinite(mo) || mo <= 0 || !Number.isFinite(yr) || yr <= 0) {
      flash("Monthly and yearly prices must be positive numbers.", "err");
      return;
    }
    setBusy(true);
    try {
      const updated = await api.adminConsole.updatePricing({
        currency: pCurrency,
        price_monthly: mo,
        price_yearly: yr,
        payment_link: pLink.trim(),
        game_studio_price_monthly: pricing?.game_studio_price_monthly ?? 15,
        game_studio_payment_link: pricing?.game_studio_payment_link ?? "",
        billing_note: pNote.trim(),
      });
      setPricing(updated.pricing);
      flash("Pricing configuration saved.", "ok");
    } catch (err) {
      flash(err instanceof Error ? err.message : "Failed to save pricing.", "err");
    } finally {
      setBusy(false);
    }
  };

  const handleResolveRequest = async (id: number, action: "approve" | "reject") => {
    setBusy(true);
    try {
      await api.adminConsole.resolveUpgradeRequest(id, action, "");
      await loadOverviewData();
      flash(`Request #${id} ${action}d.`, "ok");
    } catch (err) {
      flash(err instanceof Error ? err.message : "Failed to update request.", "err");
    } finally {
      setBusy(false);
    }
  };

  const handleToggleSupportStatus = async (msg: SupportMessageRecord) => {
    const nextStatus = msg.status === "open" ? "resolved" : "open";
    setBusy(true);
    try {
      await api.adminConsole.setSupportMessageStatus(msg.id, nextStatus);
      await loadOverviewData();
      flash(`Message #${msg.id} marked ${nextStatus}.`, "ok");
    } catch (err) {
      flash(err instanceof Error ? err.message : "Failed to update message.", "err");
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteSupportMessage = async (id: number) => {
    setBusy(true);
    try {
      await api.adminConsole.deleteSupportMessage(id);
      await loadOverviewData();
      flash(`Message #${id} deleted.`, "ok");
    } catch (err) {
      flash(err instanceof Error ? err.message : "Failed to delete message.", "err");
    } finally {
      setBusy(false);
    }
  };

  const handleCliSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const raw = cliInput.trim();
    if (!raw || busy) return;
    setCliInput("");
    setCliHistory((prev) => [raw, ...prev.filter((x) => x !== raw)].slice(0, 30));
    setCliHistIdx(-1);
    pushCli(`> ${raw}`, "cmd");

    const [cmdRaw, ...args] = raw.split(/\s+/);
    const cmd = cmdRaw.toLowerCase();

    if (cmd === "clear" || cmd === "cls") {
      setCliLines([]);
      return;
    }
    if (cmd === "help") {
      pushCli("stats · users · ban <email> [reason] · unban <email> · plan <email> <free|pro> · logs · clear · lock", "dim");
      return;
    }
    if (cmd === "lock" || cmd === "logout") {
      await handleLock();
      return;
    }

    setBusy(true);
    try {
      if (cmd === "stats") {
        const ov = await api.adminConsole.getOverview();
        setOverview(ov);
        pushCli(`Users: ${ov.total_users} (${ov.active_users} active, ${ov.banned_users} banned) · Chats: ${ov.total_conversations} · Messages: ${ov.total_messages}`, "ok");
      } else if (cmd === "users") {
        const rows = await loadUsers(true);
        rows.forEach((u) => pushCli(`#${u.id}  ${u.email}  ${u.plan.toUpperCase()}  ${u.is_banned ? "BANNED" : "active"}`, u.is_banned ? "err" : "info"));
      } else if (cmd === "ban" && args[0]) {
        const rows = usersList.length ? usersList : await loadUsers(true);
        const target = rows.find((u) => u.email.toLowerCase() === args[0].toLowerCase() || String(u.id) === args[0]);
        if (!target) {
          pushCli(`User '${args[0]}' not found.`, "err");
        } else {
          await handleToggleBan(target.id, target.email, true, args.slice(1).join(" "));
          pushCli(`Banned ${target.email}.`, "warn");
        }
      } else if (cmd === "unban" && args[0]) {
        const rows = usersList.length ? usersList : await loadUsers(true);
        const target = rows.find((u) => u.email.toLowerCase() === args[0].toLowerCase() || String(u.id) === args[0]);
        if (!target) {
          pushCli(`User '${args[0]}' not found.`, "err");
        } else {
          await handleToggleBan(target.id, target.email, false);
          pushCli(`Unbanned ${target.email}.`, "ok");
        }
      } else if (cmd === "plan" && args[0] && (args[1] === "free" || args[1] === "pro")) {
        const rows = usersList.length ? usersList : await loadUsers(true);
        const target = rows.find((u) => u.email.toLowerCase() === args[0].toLowerCase() || String(u.id) === args[0]);
        if (!target) {
          pushCli(`User '${args[0]}' not found.`, "err");
        } else {
          await api.adminConsole.setUserPlan(target.id, args[1]);
          await loadOverviewData();
          pushCli(`Updated ${target.email} -> ${args[1].toUpperCase()}.`, "ok");
        }
      } else if (cmd === "logs") {
        const res = await api.adminConsole.getActivity();
        setActivityLogs(res.logs);
        res.logs.slice(0, 15).forEach((l) => pushCli(`${l.timestamp}  [${l.status}]  ${l.action}  ${l.target}`, "dim"));
      } else {
        pushCli(`Unknown command '${cmd}'. Type 'help'.`, "err");
      }
    } catch (err) {
      pushCli(err instanceof Error ? err.message : "Command failed.", "err");
    } finally {
      setBusy(false);
    }
  };

  const handleCliKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowUp" && cliHistory.length > 0) {
      e.preventDefault();
      const next = Math.min(cliHistory.length - 1, cliHistIdx + 1);
      setCliHistIdx(next);
      setCliInput(cliHistory[next] || "");
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      if (cliHistIdx <= 0) {
        setCliHistIdx(-1);
        setCliInput("");
      } else {
        const next = cliHistIdx - 1;
        setCliHistIdx(next);
        setCliInput(cliHistory[next] || "");
      }
    }
  };

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return usersList.filter((u) => {
      if (userFilter === "active" && Number(u.is_banned) === 1) return false;
      if (userFilter === "banned" && Number(u.is_banned) !== 1) return false;
      if (!q) return true;
      return u.email.toLowerCase().includes(q) || u.name.toLowerCase().includes(q) || String(u.id) === q;
    });
  }, [usersList, userSearch, userFilter]);

  const filteredLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    if (!q) return activityLogs;
    return activityLogs.filter(
      (l) =>
        l.action.toLowerCase().includes(q) ||
        l.actor.toLowerCase().includes(q) ||
        l.target.toLowerCase().includes(q) ||
        l.status.toLowerCase().includes(q)
    );
  }, [activityLogs, logSearch]);

  const pendingRequestCount = useMemo(
    () => requests.filter((r) => r.status === "pending").length,
    [requests]
  );

  const openSupportCount = useMemo(
    () => supportMessages.filter((m) => m.status === "open").length,
    [supportMessages]
  );

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xs p-0 sm:p-5"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`flex flex-col bg-[var(--j-bg)] border border-[var(--j-border-strong)] shadow-2xl overflow-hidden transition-all ${
          maximized
            ? "w-full h-full rounded-none"
            : "w-full max-w-6xl h-full sm:h-[86vh] sm:max-h-[820px] sm:rounded-2xl"
        }`}
      >
        {/* Top Bar */}
        <header className="h-14 px-4 sm:px-5 border-b border-[var(--j-border)] bg-[var(--j-bg-sub)] flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Shield className="w-4 h-4 text-[var(--j-text)] shrink-0" />
            <span className="font-display text-sm font-semibold text-[var(--j-text)] whitespace-nowrap">
              OTen Admin Dashboard
            </span>
            <span className="hidden sm:inline text-xs text-[var(--j-text-faint)] whitespace-nowrap">
              · {unlocked ? adminName || "Owner" : "Locked"}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {unlocked && (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleRefreshAll()}
                  title="Refresh data"
                  aria-label="Refresh data"
                  className="h-8 w-8 rounded-lg border border-[var(--j-border)] bg-[var(--j-surface)] text-[var(--j-text-dim)] hover:text-[var(--j-text)] hover:bg-[var(--j-surface-hover)] inline-flex items-center justify-center disabled:opacity-40 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${busy ? "animate-spin" : ""}`} />
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleLock()}
                  className="h-8 px-2.5 rounded-lg border border-[var(--j-border)] bg-[var(--j-surface)] text-xs font-medium text-[var(--j-text-dim)] hover:text-[var(--j-text)] hover:bg-[var(--j-surface-hover)] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Lock</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => setMaximized((m) => !m)}
              aria-label="Toggle fullscreen"
              className="h-8 w-8 rounded-lg text-[var(--j-text-dim)] hover:text-[var(--j-text)] hover:bg-[var(--j-surface-hover)] inline-flex items-center justify-center cursor-pointer"
            >
              {maximized ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close dashboard"
              className="h-8 w-8 rounded-lg text-[var(--j-text-dim)] hover:text-[var(--j-text)] hover:bg-[var(--j-surface-hover)] inline-flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Global Notice */}
        {notice && (
          <div
            className={`px-5 py-2 text-xs border-b border-[var(--j-border)] shrink-0 ${
              notice.tone === "err"
                ? "bg-red-950/60 text-red-200"
                : notice.tone === "warn"
                  ? "bg-amber-950/50 text-amber-200"
                  : "bg-emerald-950/50 text-emerald-200"
            }`}
          >
            {notice.text}
          </div>
        )}

        {/* Locked Auth Screen */}
        {!unlocked ? (
          <div className="flex-1 flex items-center justify-center p-6 overflow-y-auto">
            <div className="w-full max-w-sm rounded-2xl bg-[var(--j-surface)] border border-[var(--j-border)] p-6 space-y-5">
              <div className="space-y-2 text-center">
                <div className="w-11 h-11 rounded-xl bg-[var(--j-bg)] border border-[var(--j-border-strong)] flex items-center justify-center mx-auto">
                  <Lock className="w-5 h-5 text-[var(--j-text)]" />
                </div>
                <h2 className="font-display text-lg font-semibold text-[var(--j-text)]">
                  {authFormMode === "setup"
                    ? "Create Admin Login"
                    : authFormMode === "reset"
                      ? "Reset Admin Credentials"
                      : "Unlock Admin Dashboard"}
                </h2>
                <p className="text-xs text-[var(--j-text-dim)] leading-relaxed">
                  {authFormMode === "setup"
                    ? "Set up your private Admin Name and Password to protect this dashboard."
                    : authFormMode === "reset"
                      ? "Choose a new Admin Name and Password for your owner account."
                      : "Owner-only access. Hidden from all regular users."}
                </p>
              </div>

              {checkingAuth ? (
                <div className="py-6 text-center text-xs text-[var(--j-text-dim)]">Checking admin status...</div>
              ) : (
                <form onSubmit={handleAuthSubmit} className="space-y-3.5">
                  <div className="space-y-1">
                    <label htmlFor="admin-name-input" className="text-xs font-medium text-[var(--j-text-dim)] block">
                      Admin Name
                    </label>
                    <input
                      id="admin-name-input"
                      type="text"
                      value={loginName}
                      onChange={(e) => setLoginName(e.target.value)}
                      autoComplete="username"
                      autoFocus
                      placeholder="e.g. otman"
                      className="w-full h-10 px-3 rounded-xl bg-[var(--j-bg)] border border-[var(--j-border)] text-sm text-[var(--j-text)] placeholder:text-[var(--j-text-faint)] focus-visible:outline-none focus-visible:border-[var(--j-border-strong)]"
                    />
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="admin-pass-input" className="text-xs font-medium text-[var(--j-text-dim)] block">
                      Password
                    </label>
                    <div className="relative">
                      <input
                        id="admin-pass-input"
                        type={showPassword ? "text" : "password"}
                        value={loginPassword}
                        onChange={(e) => setLoginPassword(e.target.value)}
                        autoComplete={authFormMode === "login" ? "current-password" : "new-password"}
                        placeholder="Enter password"
                        className="w-full h-10 pl-3 pr-10 rounded-xl bg-[var(--j-bg)] border border-[var(--j-border)] text-sm text-[var(--j-text)] placeholder:text-[var(--j-text-faint)] focus-visible:outline-none focus-visible:border-[var(--j-border-strong)]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? "Hide password" : "Show password"}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--j-text-faint)] hover:text-[var(--j-text)] cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  {authError && (
                    <div className="rounded-xl bg-red-950/50 border border-red-500/30 px-3 py-2 text-xs text-red-200">
                      {authError}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full h-10 rounded-xl bg-white text-black text-xs font-semibold hover:bg-neutral-200 disabled:opacity-40 cursor-pointer"
                  >
                    {busy
                      ? "Verifying..."
                      : authFormMode === "setup"
                        ? "Save & Unlock"
                        : authFormMode === "reset"
                          ? "Update & Unlock"
                          : "Unlock Dashboard"}
                  </button>

                  {!envManaged && configured && (
                    <div className="pt-1 text-center">
                      <button
                        type="button"
                        onClick={() => {
                          setAuthError("");
                          setAuthFormMode((m) => (m === "reset" ? "login" : "reset"));
                        }}
                        className="text-xs text-[var(--j-text-dim)] hover:text-[var(--j-text)] underline underline-offset-2 cursor-pointer"
                      >
                        {authFormMode === "reset" ? "Back to sign in" : "Forgot login? Reset credentials"}
                      </button>
                    </div>
                  )}
                </form>
              )}
            </div>
          </div>
        ) : (
          /* Unlocked Modern SaaS Layout */
          <div className="flex-1 flex flex-col md:flex-row min-h-0 overflow-hidden">
            {/* Sidebar Navigation */}
            <aside className="md:w-52 shrink-0 border-b md:border-b-0 md:border-e border-[var(--j-border)] bg-[var(--j-bg-sub)] p-2.5 md:p-3 flex md:flex-col gap-1 overflow-x-auto md:overflow-y-auto">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = view === item.id;
                const count =
                  item.id === "users"
                    ? usersList.length
                    : item.id === "errors" && (errorSummary?.open_count || 0) > 0
                      ? errorSummary?.open_count || 0
                      : item.id === "requests" && pendingRequestCount > 0
                        ? pendingRequestCount
                        : item.id === "support" && openSupportCount > 0
                          ? openSupportCount
                          : null;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      if (item.id === "history" && !inspectedUser) {
                        void openMyHistory();
                      } else {
                        setView(item.id);
                      }
                    }}
                    className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      active
                        ? "bg-white text-black font-semibold"
                        : "text-[var(--j-text-dim)] hover:text-[var(--j-text)] hover:bg-[var(--j-surface-hover)]"
                    }`}
                  >
                    <span className="inline-flex items-center gap-2">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{item.label}</span>
                    </span>
                    {count !== null && (
                      <span
                        className={`text-[11px] font-mono tabular-nums ${
                          active ? "text-black/70" : "text-[var(--j-text-faint)]"
                        }`}
                      >
                        {count}
                      </span>
                    )}
                  </button>
                );
              })}
            </aside>

            {/* Main Viewport */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 min-w-0">
              {view === "overview" && (
                <div className="space-y-6 max-w-5xl">
                  <div className="flex flex-wrap items-end justify-between gap-3">
                    <div>
                      <h2 className="font-display text-lg font-semibold text-[var(--j-text)]">Overview</h2>
                      <p className="text-xs text-[var(--j-text-dim)] mt-0.5">
                        Live summary of accounts, chats, and daily usage.
                      </p>
                    </div>
                  </div>

                  {/* 6 KPI Cards */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                    {[
                      { label: "Total Users", value: overview?.total_users ?? 0 },
                      { label: "Active Users", value: overview?.active_users ?? 0 },
                      { label: "Pro Users", value: overview?.pro_users ?? 0 },
                      { label: "Banned", value: overview?.banned_users ?? 0 },
                      { label: "Chats", value: overview?.total_conversations ?? 0 },
                      { label: "Messages", value: overview?.total_messages ?? 0 },
                    ].map((stat) => (
                      <div
                        key={stat.label}
                        className="rounded-xl border border-[var(--j-border)] bg-[var(--j-surface)] p-4 space-y-1"
                      >
                        <div className="text-[11px] text-[var(--j-text-dim)] truncate">{stat.label}</div>
                        <div className="text-2xl font-semibold font-mono tabular-nums text-[var(--j-text)]">
                          {stat.value}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Today's Usage Strip */}
                  <div className="rounded-xl border border-[var(--j-border)] bg-[var(--j-surface)] p-4 flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[var(--j-text)]">
                      <Activity className="w-4 h-4 text-[var(--j-text-dim)]" />
                      <span>Today&apos;s Usage</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-mono tabular-nums">
                      <div>
                        <span className="text-[var(--j-text-faint)] me-1.5">Requests</span>
                        <span className="text-[var(--j-text)] font-semibold">{overview?.today_requests ?? 0}</span>
                      </div>
                      <div>
                        <span className="text-[var(--j-text-faint)] me-1.5">Tokens</span>
                        <span className="text-[var(--j-text)] font-semibold">
                          {formatCompact(overview?.today_tokens ?? 0)}
                        </span>
                      </div>
                      <div>
                        <span className="text-[var(--j-text-faint)] me-1.5">Images</span>
                        <span className="text-[var(--j-text)] font-semibold">{overview?.today_images ?? 0}</span>
                      </div>
                      <div>
                        <span className="text-[var(--j-text-faint)] me-1.5">Daily Limit</span>
                        <span className="text-[var(--j-text)] font-semibold">
                          {overview && overview.daily_limit >= 99999 ? "Unlimited" : overview?.daily_limit ?? 0}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Two-Column Recent Users & Activity */}
                  <div className="grid lg:grid-cols-2 gap-4 items-start">
                    {/* Recent Users */}
                    <div className="rounded-xl border border-[var(--j-border)] bg-[var(--j-surface)] overflow-hidden">
                      <div className="px-4 py-3 border-b border-[var(--j-border)] flex items-center justify-between">
                        <h3 className="text-xs font-semibold text-[var(--j-text)]">Recent Accounts</h3>
                        <button
                          type="button"
                          onClick={() => setView("users")}
                          className="text-[11px] text-[var(--j-text-dim)] hover:text-[var(--j-text)] cursor-pointer"
                        >
                          View all
                        </button>
                      </div>
                      <div className="divide-y divide-[var(--j-border)]">
                        {usersList.length === 0 ? (
                          <div className="p-6 text-center text-xs text-[var(--j-text-faint)]">No accounts yet.</div>
                        ) : (
                          usersList.slice(0, 5).map((u) => {
                            const isBanned = Number(u.is_banned) === 1;
                            return (
                              <div key={u.id} className="px-4 py-3 flex items-center justify-between gap-3">
                                <div className="flex items-center gap-3 min-w-0">
                                  <div className="w-8 h-8 rounded-full bg-[var(--j-bg)] border border-[var(--j-border)] text-[11px] font-semibold text-[var(--j-text)] flex items-center justify-center shrink-0">
                                    {getInitials(u.name, u.email)}
                                  </div>
                                  <div className="min-w-0">
                                    <div className="text-xs font-medium text-[var(--j-text)] truncate">{u.name}</div>
                                    <div className="text-[11px] text-[var(--j-text-dim)] truncate">
                                      {u.email} · {u.plan.toUpperCase()}
                                      {isBanned ? " · Banned" : ""}
                                    </div>
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => void openUserHistory(u.id)}
                                  className="h-7 px-2.5 rounded-lg border border-[var(--j-border)] bg-[var(--j-bg)] text-[11px] font-medium text-[var(--j-text-dim)] hover:text-[var(--j-text)] whitespace-nowrap cursor-pointer shrink-0"
                                >
                                  Inspect
                                </button>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>

                    {/* Recent Activity */}
                    <div className="rounded-xl border border-[var(--j-border)] bg-[var(--j-surface)] overflow-hidden">
                      <div className="px-4 py-3 border-b border-[var(--j-border)] flex items-center justify-between">
                        <h3 className="text-xs font-semibold text-[var(--j-text)]">Recent Activity</h3>
                        <button
                          type="button"
                          onClick={() => setView("logs")}
                          className="text-[11px] text-[var(--j-text-dim)] hover:text-[var(--j-text)] cursor-pointer"
                        >
                          View all
                        </button>
                      </div>
                      <div className="divide-y divide-[var(--j-border)]">
                        {activityLogs.length === 0 ? (
                          <div className="p-6 text-center text-xs text-[var(--j-text-faint)]">No activity yet.</div>
                        ) : (
                          activityLogs.slice(0, 6).map((l) => (
                            <div key={l.id} className="px-4 py-2.5 flex items-center justify-between gap-3">
                              <div className="min-w-0">
                                <div className="text-xs text-[var(--j-text)] truncate">{l.action}</div>
                                <div className="text-[11px] text-[var(--j-text-faint)] truncate">
                                  {l.actor} · {l.target}
                                </div>
                              </div>
                              <span className="text-[11px] font-mono text-[var(--j-text-dim)] shrink-0">
                                {l.status}
                              </span>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {view === "health" && (
                <div className="space-y-5 max-w-5xl">
                  <div className="flex flex-wrap items-end justify-between gap-3">
                    <div>
                      <h2 className="font-display text-lg font-semibold text-[var(--j-text)]">System Health</h2>
                      <p className="text-xs text-[var(--j-text-dim)] mt-0.5">
                        Live availability, latency, database integrity, AI cooldowns, workers, and recent snapshots.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={loadingHealth || probingAi}
                        onClick={() => void loadHealthReport(false)}
                        className="h-8 px-3 rounded-lg border border-[var(--j-border)] bg-[var(--j-surface)] text-xs font-medium text-[var(--j-text)] hover:bg-[var(--j-surface-hover)] inline-flex items-center gap-1.5 disabled:opacity-45 cursor-pointer"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${loadingHealth ? "animate-spin" : ""}`} />
                        <span>Refresh Checks</span>
                      </button>
                      <button
                        type="button"
                        disabled={loadingHealth || probingAi}
                        onClick={() =>
                          void loadHealthReport(true)
                            .then(() => flash("Live AI health probe finished.", "ok"))
                            .catch((err) => flash(err instanceof Error ? err.message : "Probe failed.", "err"))
                        }
                        className="h-8 px-3 rounded-lg bg-white text-black text-xs font-semibold hover:bg-neutral-200 inline-flex items-center gap-1.5 disabled:opacity-45 cursor-pointer"
                      >
                        <Cpu className="w-3.5 h-3.5" />
                        <span>{probingAi ? "Probing AI..." : "Run Live AI Probe"}</span>
                      </button>
                    </div>
                  </div>

                  {!healthReport ? (
                    <div className="rounded-xl border border-[var(--j-border)] bg-[var(--j-surface)] p-8 text-center text-xs text-[var(--j-text-dim)]">
                      {loadingHealth ? "Running system health checks..." : "Click Refresh Checks to run live system diagnostics."}
                    </div>
                  ) : (
                    <>
                      {/* Overall Rollup Strip */}
                      <div className="rounded-xl border border-[var(--j-border)] bg-[var(--j-surface)] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3 text-xs">
                          <span className="text-[var(--j-text-dim)]">Overall Status</span>
                          <span className={`font-mono font-semibold uppercase ${statusTextTone(healthReport.overall_status)}`}>
                            {healthReport.overall_status}
                          </span>
                          <span className="text-[var(--j-text-faint)]">·</span>
                          <span className="font-mono tabular-nums text-[var(--j-text-faint)]">
                            Checked {healthReport.checked_at}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-4 text-xs font-mono tabular-nums text-[var(--j-text-dim)]">
                          <span>Uptime {formatDurationSeconds(healthReport.backend.uptime_seconds)}</span>
                          <span>Node {healthReport.backend.node_version}</span>
                          <span>RSS {healthReport.backend.memory_rss_mb} MB</span>
                        </div>
                      </div>

                      {/* 4 Core Subsystems Grid */}
                      <div className="grid md:grid-cols-2 gap-3">
                        {/* Backend & API */}
                        <div className="rounded-xl border border-[var(--j-border)] bg-[var(--j-surface)] p-4 space-y-2.5">
                          <div className="flex items-center justify-between">
                            <span className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--j-text)]">
                              <Server className="w-3.5 h-3.5 text-[var(--j-text-dim)]" />
                              <span>Backend &amp; API</span>
                            </span>
                            <span className={`text-[11px] font-mono uppercase ${statusTextTone(healthReport.backend.status)}`}>
                              {healthReport.backend.status}
                            </span>
                          </div>
                          <div className="grid grid-cols-3 gap-2 text-xs font-mono tabular-nums pt-1">
                            <div>
                              <div className="text-[11px] text-[var(--j-text-faint)]">Avg / P95</div>
                              <div className="text-[var(--j-text)]">
                                {healthReport.backend.api_metrics.avg_latency_ms}ms / {healthReport.backend.api_metrics.p95_latency_ms}ms
                              </div>
                            </div>
                            <div>
                              <div className="text-[11px] text-[var(--j-text-faint)]">Requests</div>
                              <div className="text-[var(--j-text)]">
                                {healthReport.backend.api_metrics.total_requests_since_boot}
                              </div>
                            </div>
                            <div>
                              <div className="text-[11px] text-[var(--j-text-faint)]">5xx Errors</div>
                              <div className={healthReport.backend.api_metrics.window_errors_5xx > 0 ? "text-red-300" : "text-[var(--j-text)]"}>
                                {healthReport.backend.api_metrics.total_5xx_since_boot}
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* Database & Persistence */}
                        <div className="rounded-xl border border-[var(--j-border)] bg-[var(--j-surface)] p-4 space-y-2.5">
                          <div className="flex items-center justify-between">
                            <span className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--j-text)]">
                              <Database className="w-3.5 h-3.5 text-[var(--j-text-dim)]" />
                              <span>SQLite Database</span>
                            </span>
                            <span className={`text-[11px] font-mono uppercase ${statusTextTone(healthReport.database.status)}`}>
                              {healthReport.database.status}
                            </span>
                          </div>
                          <div className="grid grid-cols-3 gap-2 text-xs font-mono tabular-nums pt-1">
                            <div>
                              <div className="text-[11px] text-[var(--j-text-faint)]">Latency / Mode</div>
                              <div className="text-[var(--j-text)]">
                                {healthReport.database.latency_ms}ms · {healthReport.database.journal_mode.toUpperCase()}
                              </div>
                            </div>
                            <div>
                              <div className="text-[11px] text-[var(--j-text-faint)]">Size</div>
                              <div className="text-[var(--j-text)]">{healthReport.database.db_size_mb} MB</div>
                            </div>
                            <div>
                              <div className="text-[11px] text-[var(--j-text-faint)]">Projects / Files</div>
                              <div className="text-[var(--j-text)]">
                                {healthReport.database.counts.otex_projects} / {healthReport.database.counts.otex_files}
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* AI Engine & Model Availability */}
                        <div className="rounded-xl border border-[var(--j-border)] bg-[var(--j-surface)] p-4 space-y-2.5">
                          <div className="flex items-center justify-between">
                            <span className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--j-text)]">
                              <Cpu className="w-3.5 h-3.5 text-[var(--j-text-dim)]" />
                              <span>AI Engine &amp; Models</span>
                            </span>
                            <span className={`text-[11px] font-mono uppercase ${statusTextTone(healthReport.ai.status)}`}>
                              {healthReport.ai.status}
                            </span>
                          </div>
                          <div className="text-[11px] font-mono text-[var(--j-text-dim)] flex flex-wrap items-center gap-x-2">
                            <span>Key: {healthReport.ai.key_configured ? healthReport.ai.key_source : "Missing"}</span>
                            <span>·</span>
                            <span>Default: {healthReport.ai.default_model}</span>
                            {healthReport.ai.live_probe.executed && (
                              <>
                                <span>·</span>
                                <span className={healthReport.ai.live_probe.ok ? "text-emerald-300" : "text-red-300"}>
                                  Probe: {healthReport.ai.live_probe.ok ? `OK (${healthReport.ai.live_probe.latency_ms}ms)` : healthReport.ai.live_probe.error || "Failed"}
                                </span>
                              </>
                            )}
                          </div>
                          <div className="divide-y divide-[var(--j-border)] border-t border-[var(--j-border)] pt-1">
                            {healthReport.ai.models.map((m) => (
                              <div key={m.id} className="py-1.5 flex items-center justify-between text-xs font-mono">
                                <span className="text-[var(--j-text)]">{m.id}</span>
                                <span className={statusTextTone(m.status)}>
                                  {m.status === "cooldown"
                                    ? `COOLDOWN (${m.cooldown_remaining_sec}s)`
                                    : m.status.toUpperCase()}
                                </span>
                              </div>
                            ))}
                            <div className="py-1.5 flex items-center justify-between text-xs font-mono">
                              <span className="text-[var(--j-text-dim)]">Ollama Local</span>
                              <span className="text-[var(--j-text-faint)] truncate max-w-[210px]">
                                {healthReport.ai.ollama.reachable ? `ONLINE · ${healthReport.ai.ollama.detail}` : "Offline"}
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Firebase & Workers */}
                        <div className="rounded-xl border border-[var(--j-border)] bg-[var(--j-surface)] p-4 space-y-3">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold text-[var(--j-text)]">Firebase &amp; Background Workers</span>
                            <span className={`text-[11px] font-mono uppercase ${statusTextTone(healthReport.firebase.status)}`}>
                              {healthReport.firebase.status}
                            </span>
                          </div>
                          <div className="text-[11px] font-mono text-[var(--j-text-dim)] truncate">
                            {healthReport.firebase.project_id ? `${healthReport.firebase.project_id} · ` : ""}
                            {healthReport.firebase.detail}
                            {healthReport.firebase.latency_ms !== null ? ` (${healthReport.firebase.latency_ms}ms)` : ""}
                          </div>
                          <div className="grid grid-cols-3 gap-2 text-xs font-mono tabular-nums border-t border-[var(--j-border)] pt-2.5">
                            <div>
                              <div className="text-[11px] text-[var(--j-text-faint)]">Active Builds</div>
                              <div className="text-[var(--j-text)]">
                                {healthReport.workers.active_build_runs} ({healthReport.workers.failed_resumable_builds} resumable)
                              </div>
                            </div>
                            <div>
                              <div className="text-[11px] text-[var(--j-text-faint)]">Terminal PIDs</div>
                              <div className="text-[var(--j-text)]">{healthReport.workers.active_terminal_processes}</div>
                            </div>
                            <div>
                              <div className="text-[11px] text-[var(--j-text-faint)]">Sandbox Disk</div>
                              <div className="text-[var(--j-text)]">
                                {healthReport.workers.sandbox_mb} MB ({healthReport.workers.sandbox_files})
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Integrations / Plugins Status */}
                      <div className="rounded-xl border border-[var(--j-border)] bg-[var(--j-surface)] overflow-hidden">
                        <div className="px-4 py-3 border-b border-[var(--j-border)] flex items-center justify-between">
                          <h3 className="text-xs font-semibold text-[var(--j-text)]">Integrations &amp; Providers</h3>
                          <span className="text-[11px] font-mono text-[var(--j-text-faint)]">
                            Open errors: {healthReport.errors.open_count} ({healthReport.errors.critical_open_count} critical)
                          </span>
                        </div>
                        <div className="overflow-x-auto">
                          <table className="w-full text-left border-collapse text-xs">
                            <thead>
                              <tr className="border-b border-[var(--j-border)] text-[11px] text-[var(--j-text-faint)]">
                                <th className="py-2 px-4 font-medium">Integration</th>
                                <th className="py-2 px-3 font-medium">Status</th>
                                <th className="py-2 px-4 font-medium text-right">Connected Accounts</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[var(--j-border)]">
                              {healthReport.plugins.providers.map((p) => (
                                <tr key={p.id}>
                                  <td className="py-2 px-4 text-[var(--j-text)]">{p.label}</td>
                                  <td className={`py-2 px-3 font-mono uppercase ${statusTextTone(p.status)}`}>{p.status}</td>
                                  <td className="py-2 px-4 text-right font-mono tabular-nums text-[var(--j-text-dim)]">
                                    {p.connected_users}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>

                      {/* Service Health History */}
                      <div className="rounded-xl border border-[var(--j-border)] bg-[var(--j-surface)] overflow-hidden">
                        <div className="px-4 py-3 border-b border-[var(--j-border)] flex items-center justify-between">
                          <h3 className="text-xs font-semibold text-[var(--j-text)]">Health Check History</h3>
                          <span className="text-[11px] font-mono text-[var(--j-text-faint)]">Last {healthReport.history.length} probes</span>
                        </div>
                        <div className="overflow-x-auto">
                          <table className="w-full text-left border-collapse text-xs">
                            <thead>
                              <tr className="border-b border-[var(--j-border)] text-[11px] text-[var(--j-text-faint)]">
                                <th className="py-2 px-4 font-medium">Checked At</th>
                                <th className="py-2 px-3 font-medium">Overall</th>
                                <th className="py-2 px-3 font-medium">API P95</th>
                                <th className="py-2 px-3 font-medium">DB Latency</th>
                                <th className="py-2 px-3 font-medium">AI</th>
                                <th className="py-2 px-4 font-medium text-right">Open Errors</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[var(--j-border)] font-mono tabular-nums">
                              {healthReport.history.map((h) => (
                                <tr key={h.id}>
                                  <td className="py-2 px-4 text-[var(--j-text-dim)] whitespace-nowrap">{h.checked_at}</td>
                                  <td className={`py-2 px-3 uppercase ${statusTextTone(h.overall_status as HealthComponentStatus)}`}>
                                    {h.overall_status}
                                  </td>
                                  <td className="py-2 px-3 text-[var(--j-text)]">{h.api_p95_ms}ms</td>
                                  <td className="py-2 px-3 text-[var(--j-text)]">{h.db_latency_ms}ms</td>
                                  <td className={`py-2 px-3 uppercase ${statusTextTone(h.ai_status as HealthComponentStatus)}`}>
                                    {h.ai_status}
                                  </td>
                                  <td className="py-2 px-4 text-right text-[var(--j-text)]">{h.open_errors}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              )}

              {view === "errors" && (
                <div className="space-y-4 max-w-5xl">
                  <div className="flex flex-wrap items-end justify-between gap-3">
                    <div>
                      <h2 className="font-display text-lg font-semibold text-[var(--j-text)]">Error Monitor</h2>
                      <p className="text-xs text-[var(--j-text-dim)] mt-0.5">
                        Redacted runtime failures, recurring error signatures, and client crash reports.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleClearResolvedErrors()}
                      className="h-8 px-3 rounded-lg border border-[var(--j-border)] bg-[var(--j-surface)] text-xs font-medium text-[var(--j-text-dim)] hover:text-[var(--j-text)] disabled:opacity-45 cursor-pointer"
                    >
                      Clear Resolved
                    </button>
                  </div>

                  {/* Summary Metrics */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {[
                      { label: "Open Signatures", value: errorSummary?.open_count ?? 0 },
                      { label: "Recurring (>=2x)", value: errorSummary?.recurring_count ?? 0 },
                      { label: "Critical Open", value: errorSummary?.critical_open_count ?? 0 },
                      { label: "Seen Last 24h", value: errorSummary?.last_24h_count ?? 0 },
                    ].map((card) => (
                      <div key={card.label} className="rounded-xl border border-[var(--j-border)] bg-[var(--j-surface)] p-3.5 space-y-1">
                        <div className="text-[11px] text-[var(--j-text-dim)]">{card.label}</div>
                        <div className="text-xl font-semibold font-mono tabular-nums text-[var(--j-text)]">{card.value}</div>
                      </div>
                    ))}
                  </div>

                  {/* Filters */}
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative flex-1 min-w-[200px]">
                      <Search className="w-3.5 h-3.5 text-[var(--j-text-faint)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={errorSearch}
                        onChange={(e) => {
                          const val = e.target.value;
                          setErrorSearch(val);
                          void loadErrorMonitorData({ q: val }).catch(() => {});
                        }}
                        placeholder="Search error message, component, route..."
                        className="w-full h-9 pl-8 pr-3 rounded-xl bg-[var(--j-surface)] border border-[var(--j-border)] text-xs text-[var(--j-text)] placeholder:text-[var(--j-text-faint)] focus-visible:outline-none focus-visible:border-[var(--j-border-strong)]"
                      />
                    </div>
                    <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--j-surface)] border border-[var(--j-border)]">
                      {(["all", "open", "resolved"] as const).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => {
                            setErrorStatusFilter(st);
                            void loadErrorMonitorData({ status: st }).catch(() => {});
                          }}
                          className={`px-2.5 py-1 rounded-lg text-xs font-medium capitalize cursor-pointer ${
                            errorStatusFilter === st
                              ? "bg-white text-black font-semibold"
                              : "text-[var(--j-text-dim)] hover:text-[var(--j-text)]"
                          }`}
                        >
                          {st}
                        </button>
                      ))}
                    </div>
                    <select
                      value={errorSourceFilter}
                      onChange={(e) => {
                        const src = e.target.value as "all" | ErrorSource;
                        setErrorSourceFilter(src);
                        void loadErrorMonitorData({ source: src }).catch(() => {});
                      }}
                      className="h-9 px-3 rounded-xl bg-[var(--j-surface)] border border-[var(--j-border)] text-xs text-[var(--j-text)]"
                    >
                      <option value="all">All sources</option>
                      <option value="backend">Backend</option>
                      <option value="frontend">Frontend</option>
                      <option value="ai">AI</option>
                      <option value="worker">Worker</option>
                    </select>
                  </div>

                  {/* Error List */}
                  <div className="rounded-xl border border-[var(--j-border)] bg-[var(--j-surface)] divide-y divide-[var(--j-border)] overflow-hidden">
                    {errorEvents.length === 0 ? (
                      <div className="p-8 text-center text-xs text-[var(--j-text-faint)]">
                        No captured errors match your filters.
                      </div>
                    ) : (
                      errorEvents.map((ev) => {
                        const resolved = Number(ev.is_resolved) === 1;
                        const expanded = expandedErrorId === ev.id;
                        return (
                          <div key={ev.id} className="p-4 space-y-2">
                            <div className="flex flex-wrap items-start justify-between gap-3">
                              <div className="min-w-0 space-y-1 flex-1">
                                <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                                  <span
                                    className={
                                      ev.severity === "critical"
                                        ? "text-red-300 font-semibold uppercase"
                                        : ev.severity === "warning"
                                          ? "text-amber-300 uppercase"
                                          : "text-rose-300 uppercase"
                                    }
                                  >
                                    {ev.severity}
                                  </span>
                                  <span className="text-[var(--j-text-faint)]">·</span>
                                  <span className="text-[var(--j-text)]">{ev.component}</span>
                                  <span className="text-[var(--j-text-faint)]">·</span>
                                  <span className="text-[var(--j-text-dim)]">{ev.source}</span>
                                  {ev.occurrence_count >= 2 && (
                                    <>
                                      <span className="text-[var(--j-text-faint)]">·</span>
                                      <span className="text-amber-300 font-semibold tabular-nums">
                                        {ev.occurrence_count}x recurring
                                      </span>
                                    </>
                                  )}
                                  {resolved && (
                                    <>
                                      <span className="text-[var(--j-text-faint)]">·</span>
                                      <span className="text-emerald-300">Resolved</span>
                                    </>
                                  )}
                                </div>
                                <div className="text-xs text-[var(--j-text)] break-words font-medium">{ev.message}</div>
                                <div className="text-[11px] font-mono text-[var(--j-text-faint)] flex flex-wrap items-center gap-x-2">
                                  <span>{ev.last_seen_at}</span>
                                  {ev.route && (
                                    <>
                                      <span>·</span>
                                      <span>
                                        {ev.method ? `${ev.method} ` : ""}
                                        {ev.route}
                                        {ev.status_code ? ` (${ev.status_code})` : ""}
                                      </span>
                                    </>
                                  )}
                                  {ev.last_request_id && (
                                    <>
                                      <span>·</span>
                                      <span>req:{ev.last_request_id}</span>
                                    </>
                                  )}
                                </div>
                              </div>

                              <div className="flex items-center gap-1.5 shrink-0">
                                {ev.stack && (
                                  <button
                                    type="button"
                                    onClick={() => setExpandedErrorId(expanded ? null : ev.id)}
                                    className="h-8 px-2.5 rounded-lg border border-[var(--j-border)] bg-[var(--j-bg)] text-xs text-[var(--j-text-dim)] hover:text-[var(--j-text)] cursor-pointer"
                                  >
                                    {expanded ? "Hide Stack" : "Stack"}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleToggleErrorResolved(ev)}
                                  className="h-8 px-2.5 rounded-lg border border-[var(--j-border)] bg-[var(--j-bg)] text-xs font-medium text-[var(--j-text)] hover:bg-[var(--j-surface-hover)] disabled:opacity-45 cursor-pointer"
                                >
                                  {resolved ? "Reopen" : "Resolve"}
                                </button>
                              </div>
                            </div>

                            {expanded && ev.stack && (
                              <pre className="rounded-lg border border-[var(--j-border)] bg-[var(--j-bg)] p-3 text-[11px] font-mono text-[var(--j-text-dim)] overflow-x-auto whitespace-pre-wrap leading-relaxed">
                                {ev.stack}
                              </pre>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}

              {view === "users" && (
                <div className="space-y-4 max-w-5xl">
                  <div className="flex flex-wrap items-end justify-between gap-3">
                    <div>
                      <h2 className="font-display text-lg font-semibold text-[var(--j-text)]">Users</h2>
                      <p className="text-xs text-[var(--j-text-dim)] mt-0.5">
                        Manage plans, inspect chat history, revoke sessions, or ban accounts.
                      </p>
                    </div>
                  </div>

                  {/* Toolbar */}
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative flex-1 min-w-[200px]">
                      <Search className="w-3.5 h-3.5 text-[var(--j-text-faint)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={userSearch}
                        onChange={(e) => setUserSearch(e.target.value)}
                        placeholder="Search by name, email, or ID..."
                        className="w-full h-9 pl-8 pr-3 rounded-xl bg-[var(--j-surface)] border border-[var(--j-border)] text-xs text-[var(--j-text)] placeholder:text-[var(--j-text-faint)] focus-visible:outline-none focus-visible:border-[var(--j-border-strong)]"
                      />
                    </div>
                    <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--j-surface)] border border-[var(--j-border)]">
                      {(["all", "active", "banned"] as const).map((f) => (
                        <button
                          key={f}
                          type="button"
                          onClick={() => setUserFilter(f)}
                          className={`px-3 py-1 rounded-lg text-xs font-medium capitalize transition-colors cursor-pointer ${
                            userFilter === f
                              ? "bg-white text-black font-semibold"
                              : "text-[var(--j-text-dim)] hover:text-[var(--j-text)]"
                          }`}
                        >
                          {f}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* User Rows */}
                  <div className="rounded-xl border border-[var(--j-border)] bg-[var(--j-surface)] divide-y divide-[var(--j-border)] overflow-hidden">
                    {filteredUsers.length === 0 ? (
                      <div className="p-8 text-center text-xs text-[var(--j-text-faint)]">
                        No users match your search.
                      </div>
                    ) : (
                      filteredUsers.map((u) => {
                        const isBanned = Number(u.is_banned) === 1;
                        const isOwnerRow = isOwnerEmail(u.email);
                        const showBanInput = banTargetId === u.id;
                        return (
                          <div key={u.id} className={`p-4 space-y-3 ${isBanned ? "bg-red-950/15" : ""}`}>
                            <div className="flex flex-wrap items-center justify-between gap-3">
                              <div className="flex items-center gap-3 min-w-0">
                                <div className="w-9 h-9 rounded-full bg-[var(--j-bg)] border border-[var(--j-border)] text-xs font-semibold text-[var(--j-text)] flex items-center justify-center shrink-0">
                                  {getInitials(u.name, u.email)}
                                </div>
                                <div className="min-w-0 space-y-0.5">
                                  <div className="flex flex-wrap items-center gap-2 text-xs">
                                    <span className="font-semibold text-[var(--j-text)] truncate">{u.name}</span>
                                    <span className="text-[var(--j-text-dim)] truncate">{u.email}</span>
                                    <span className="text-[11px] font-mono text-[var(--j-text-faint)]">#{u.id}</span>
                                  </div>
                                  <div className="text-[11px] text-[var(--j-text-faint)] font-mono tabular-nums flex flex-wrap items-center gap-x-2">
                                    <span>{u.auth_provider || "email"}</span>
                                    <span>·</span>
                                    <span>{u.plan.toUpperCase()}</span>
                                    <span>·</span>
                                    <span className={isBanned ? "text-red-300 font-semibold" : "text-emerald-300"}>
                                      {isBanned ? "Banned" : "Active"}
                                    </span>
                                    <span>·</span>
                                    <span>{u.conversations_count} chats</span>
                                    <span>·</span>
                                    <span>{u.messages_count} msgs</span>
                                    {isOwnerRow && (
                                      <>
                                        <span>·</span>
                                        <span className="text-[var(--j-text)]">Owner</span>
                                      </>
                                    )}
                                  </div>
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void openUserHistory(u.id)}
                                  className="h-8 px-2.5 rounded-lg border border-[var(--j-border)] bg-[var(--j-bg)] text-xs font-medium text-[var(--j-text)] hover:bg-[var(--j-surface-hover)] inline-flex items-center gap-1.5 cursor-pointer"
                                >
                                  <History className="w-3.5 h-3.5" />
                                  <span>History</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleTogglePlan(u)}
                                  className="h-8 px-2.5 rounded-lg border border-[var(--j-border)] bg-[var(--j-bg)] text-xs font-medium text-[var(--j-text-dim)] hover:text-[var(--j-text)] hover:bg-[var(--j-surface-hover)] cursor-pointer"
                                >
                                  {u.plan === "pro" ? "Set Free" : "Set Pro"}
                                </button>
                                <button
                                  type="button"
                                  disabled={busy || isOwnerRow}
                                  onClick={() => void handleToggleOtexCode(u)}
                                  className="h-8 px-2.5 rounded-lg border border-[var(--j-border)] bg-[var(--j-bg)] text-xs font-medium text-[var(--j-text-dim)] hover:text-[var(--j-text)] hover:bg-[var(--j-surface-hover)] disabled:opacity-50 cursor-pointer"
                                >
                                  {Boolean(u.otex_code_unlocked) || isOwnerRow ? "Lock OTEX" : "Unlock OTEX"}
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleKickSessions(u.id, u.email)}
                                  className="h-8 px-2.5 rounded-lg border border-[var(--j-border)] bg-[var(--j-bg)] text-xs font-medium text-[var(--j-text-dim)] hover:text-[var(--j-text)] hover:bg-[var(--j-surface-hover)] cursor-pointer"
                                >
                                  Revoke
                                </button>
                                {isBanned ? (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void handleToggleBan(u.id, u.email, false)}
                                    className="h-8 px-2.5 rounded-lg bg-emerald-600/20 border border-emerald-500/40 text-xs font-medium text-emerald-200 hover:bg-emerald-600/30 inline-flex items-center gap-1.5 cursor-pointer"
                                  >
                                    <UserCheck className="w-3.5 h-3.5" />
                                    <span>Unban</span>
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={busy || isOwnerRow}
                                    onClick={() => {
                                      setBanTargetId(showBanInput ? null : u.id);
                                      setBanReason("");
                                    }}
                                    className="h-8 px-2.5 rounded-lg bg-red-600/15 border border-red-500/35 text-xs font-medium text-red-200 hover:bg-red-600/25 inline-flex items-center gap-1.5 disabled:opacity-35 cursor-pointer"
                                  >
                                    <Ban className="w-3.5 h-3.5" />
                                    <span>Ban</span>
                                  </button>
                                )}
                              </div>
                            </div>

                            {showBanInput && (
                              <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-[var(--j-border)]">
                                <input
                                  type="text"
                                  value={banReason}
                                  onChange={(e) => setBanReason(e.target.value)}
                                  placeholder="Reason for ban (optional)..."
                                  className="flex-1 min-w-[200px] h-8 px-3 rounded-lg bg-[var(--j-bg)] border border-red-500/40 text-xs text-[var(--j-text)] placeholder:text-[var(--j-text-faint)] focus-visible:outline-none"
                                />
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleToggleBan(u.id, u.email, true, banReason.trim())}
                                  className="h-8 px-3 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-500 cursor-pointer"
                                >
                                  Confirm Ban
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setBanTargetId(null)}
                                  className="h-8 px-3 rounded-lg bg-[var(--j-bg)] border border-[var(--j-border)] text-xs text-[var(--j-text-dim)] hover:text-[var(--j-text)] cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}

              {view === "history" && (
                <div className="space-y-4 max-w-5xl">
                  {!inspectedUser ? (
                    <div className="rounded-xl border border-[var(--j-border)] bg-[var(--j-surface)] p-10 text-center space-y-3">
                      <p className="text-xs text-[var(--j-text-dim)]">Select a user to inspect conversations and logs.</p>
                      <button
                        type="button"
                        onClick={() => setView("users")}
                        className="h-9 px-4 rounded-xl bg-white text-black text-xs font-semibold cursor-pointer"
                      >
                        Browse Users
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="rounded-xl border border-[var(--j-border)] bg-[var(--j-surface)] p-4 flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-[var(--j-text)]">
                            <span>{inspectedUser.user.name}</span>
                            <span className="text-xs font-normal text-[var(--j-text-dim)] break-all">
                              {inspectedUser.user.email}
                            </span>
                          </div>
                          <div className="text-[11px] font-mono text-[var(--j-text-faint)]">
                            #{inspectedUser.user.id} · {(inspectedUser.user.plan || "free").toUpperCase()} ·{" "}
                            {Number(inspectedUser.user.is_banned) === 1 ? "Banned" : "Active"} · Created{" "}
                            {inspectedUser.user.created_at}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setView("users")}
                          className="h-8 px-3 rounded-lg border border-[var(--j-border)] bg-[var(--j-bg)] text-xs font-medium text-[var(--j-text-dim)] hover:text-[var(--j-text)] cursor-pointer"
                        >
                          All Users
                        </button>
                      </div>

                      <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--j-surface)] border border-[var(--j-border)] w-fit">
                        <button
                          type="button"
                          onClick={() => setHistorySubTab("chats")}
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                            historySubTab === "chats"
                              ? "bg-white text-black font-semibold"
                              : "text-[var(--j-text-dim)] hover:text-[var(--j-text)]"
                          }`}
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          <span>Chats ({historyConvs.length})</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setHistorySubTab("activity")}
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                            historySubTab === "activity"
                              ? "bg-white text-black font-semibold"
                              : "text-[var(--j-text-dim)] hover:text-[var(--j-text)]"
                          }`}
                        >
                          <ScrollText className="w-3.5 h-3.5" />
                          <span>Activity ({inspectedUser.activity_logs.length})</span>
                        </button>
                      </div>

                      {historySubTab === "chats" ? (
                        <div className="grid md:grid-cols-12 gap-3 min-h-[380px]">
                          <div className="md:col-span-4 rounded-xl border border-[var(--j-border)] bg-[var(--j-surface)] p-2 space-y-1 max-h-[460px] overflow-y-auto">
                            {historyConvs.length === 0 ? (
                              <div className="p-4 text-xs text-[var(--j-text-faint)]">No conversations yet.</div>
                            ) : (
                              historyConvs.map((c) => (
                                <button
                                  key={c.key}
                                  type="button"
                                  onClick={() => void loadMessagesForConv(c, inspectedUser.user.firebase_uid)}
                                  className={`w-full text-left p-2.5 rounded-lg text-xs transition-colors cursor-pointer ${
                                    selectedConvKey === c.key
                                      ? "bg-white text-black font-medium"
                                      : "text-[var(--j-text-dim)] hover:bg-[var(--j-surface-hover)] hover:text-[var(--j-text)]"
                                  }`}
                                >
                                  <div className="truncate">{c.title}</div>
                                  <div
                                    className={`text-[11px] font-mono mt-0.5 ${
                                      selectedConvKey === c.key ? "text-black/60" : "text-[var(--j-text-faint)]"
                                    }`}
                                  >
                                    {typeof c.messageCount === "number" ? `${c.messageCount} msgs` : c.source}
                                  </div>
                                </button>
                              ))
                            )}
                          </div>

                          <div className="md:col-span-8 rounded-xl border border-[var(--j-border)] bg-[var(--j-surface)] p-4 space-y-3 max-h-[460px] overflow-y-auto">
                            {selectedConvTitle && (
                              <div className="text-xs font-semibold text-[var(--j-text)] pb-2 border-b border-[var(--j-border)] truncate">
                                {selectedConvTitle}
                              </div>
                            )}
                            {loadingMessages ? (
                              <div className="py-8 text-center text-xs text-[var(--j-text-faint)]">
                                Loading messages...
                              </div>
                            ) : convMessages.length === 0 ? (
                              <div className="py-8 text-center text-xs text-[var(--j-text-faint)]">
                                No messages in this conversation.
                              </div>
                            ) : (
                              convMessages.map((m) => (
                                <div
                                  key={m.id}
                                  className={`rounded-xl p-3 border text-xs space-y-1 ${
                                    m.role === "user"
                                      ? "bg-[var(--j-bg)] border-[var(--j-border-strong)] text-[var(--j-text)]"
                                      : "bg-[var(--j-bg-sub)] border-[var(--j-border)] text-[var(--j-text-dim)]"
                                  }`}
                                >
                                  <div className="flex items-center justify-between text-[11px] font-mono text-[var(--j-text-faint)]">
                                    <span className="capitalize text-[var(--j-text)]">{m.role}</span>
                                    <span>{m.timestamp}</span>
                                  </div>
                                  <div className="whitespace-pre-wrap break-words leading-relaxed">{m.content}</div>
                                </div>
                              ))
                            )}
                          </div>
                        </div>
                      ) : (
                        <div className="rounded-xl border border-[var(--j-border)] bg-[var(--j-surface)] divide-y divide-[var(--j-border)] max-h-[460px] overflow-y-auto">
                          {inspectedUser.activity_logs.length === 0 ? (
                            <div className="p-6 text-center text-xs text-[var(--j-text-faint)]">
                              No activity recorded for this account.
                            </div>
                          ) : (
                            inspectedUser.activity_logs.map((l) => (
                              <div key={l.id} className="px-4 py-3 text-xs space-y-0.5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="font-medium text-[var(--j-text)]">{l.action}</span>
                                  <span className="text-[11px] font-mono text-[var(--j-text-faint)]">
                                    {l.status} · {l.timestamp}
                                  </span>
                                </div>
                                <div className="text-[11px] text-[var(--j-text-dim)] truncate">{l.target}</div>
                              </div>
                            ))
                          )}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {view === "pricing" && (
                <div className="space-y-4 max-w-2xl">
                  <div>
                    <h2 className="font-display text-lg font-semibold text-[var(--j-text)]">Pricing Configuration</h2>
                    <p className="text-xs text-[var(--j-text-dim)] mt-0.5">
                      Update plan currency, pricing, and checkout link displayed in OTen.
                    </p>
                  </div>

                  <form
                    onSubmit={handleSavePricing}
                    className="rounded-xl border border-[var(--j-border)] bg-[var(--j-surface)] p-5 space-y-4"
                  >
                    <div className="grid sm:grid-cols-3 gap-3">
                      <div className="space-y-1">
                        <label htmlFor="p-cur" className="text-xs text-[var(--j-text-dim)] block">
                          Currency
                        </label>
                        <select
                          id="p-cur"
                          value={pCurrency}
                          onChange={(e) => setPCurrency(e.target.value as PricingCurrency)}
                          className="w-full h-9 px-3 rounded-lg bg-[var(--j-bg)] border border-[var(--j-border)] text-xs text-[var(--j-text)]"
                        >
                          <option value="USD">USD ($)</option>
                          <option value="EUR">EUR (€)</option>
                          <option value="MAD">MAD</option>
                        </select>
                      </div>
                      <div className="space-y-1">
                        <label htmlFor="p-mo" className="text-xs text-[var(--j-text-dim)] block">
                          Pro Monthly
                        </label>
                        <input
                          id="p-mo"
                          type="number"
                          step="0.01"
                          value={pMonthly}
                          onChange={(e) => setPMonthly(e.target.value)}
                          className="w-full h-9 px-3 rounded-lg bg-[var(--j-bg)] border border-[var(--j-border)] text-xs font-mono tabular-nums text-[var(--j-text)]"
                        />
                      </div>
                      <div className="space-y-1">
                        <label htmlFor="p-yr" className="text-xs text-[var(--j-text-dim)] block">
                          Pro Yearly
                        </label>
                        <input
                          id="p-yr"
                          type="number"
                          step="0.01"
                          value={pYearly}
                          onChange={(e) => setPYearly(e.target.value)}
                          className="w-full h-9 px-3 rounded-lg bg-[var(--j-bg)] border border-[var(--j-border)] text-xs font-mono tabular-nums text-[var(--j-text)]"
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label htmlFor="p-link" className="text-xs text-[var(--j-text-dim)] block">
                        Checkout Payment Link (optional)
                      </label>
                      <input
                        id="p-link"
                        type="url"
                        value={pLink}
                        onChange={(e) => setPLink(e.target.value)}
                        placeholder="https://..."
                        className="w-full h-9 px-3 rounded-lg bg-[var(--j-bg)] border border-[var(--j-border)] text-xs text-[var(--j-text)] placeholder:text-[var(--j-text-faint)]"
                      />
                    </div>

                    <div className="space-y-1">
                      <label htmlFor="p-note" className="text-xs text-[var(--j-text-dim)] block">
                        Billing Note (optional)
                      </label>
                      <input
                        id="p-note"
                        type="text"
                        value={pNote}
                        onChange={(e) => setPNote(e.target.value)}
                        placeholder="Shown on the Pricing page"
                        className="w-full h-9 px-3 rounded-lg bg-[var(--j-bg)] border border-[var(--j-border)] text-xs text-[var(--j-text)] placeholder:text-[var(--j-text-faint)]"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={busy}
                      className="h-9 px-4 rounded-xl bg-white text-black text-xs font-semibold hover:bg-neutral-200 disabled:opacity-40 cursor-pointer"
                    >
                      Save Pricing
                    </button>
                  </form>
                </div>
              )}

              {view === "requests" && (
                <div className="space-y-4 max-w-5xl">
                  <div>
                    <h2 className="font-display text-lg font-semibold text-[var(--j-text)]">Upgrade Requests</h2>
                    <p className="text-xs text-[var(--j-text-dim)] mt-0.5">
                      Review and approve or reject manual upgrade requests.
                    </p>
                  </div>

                  <div className="rounded-xl border border-[var(--j-border)] bg-[var(--j-surface)] divide-y divide-[var(--j-border)] overflow-hidden">
                    {requests.length === 0 ? (
                      <div className="p-8 text-center text-xs text-[var(--j-text-faint)]">
                        No upgrade requests submitted yet.
                      </div>
                    ) : (
                      requests.map((r) => (
                        <div key={r.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                          <div className="min-w-0 space-y-0.5">
                            <div className="text-xs font-medium text-[var(--j-text)] truncate">
                              {r.user_email || `User #${r.user_id}`}
                              <span className="text-[var(--j-text-faint)] font-normal">
                                {" "}
                                · {(r.product || "pro").toUpperCase()} · {r.billing_cycle} · {r.status}
                              </span>
                            </div>
                            {r.note && <div className="text-[11px] text-[var(--j-text-dim)]">{r.note}</div>}
                          </div>

                          {r.status === "pending" && (
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleResolveRequest(r.id, "approve")}
                                className="h-8 px-3 rounded-lg bg-white text-black text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>Approve</span>
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleResolveRequest(r.id, "reject")}
                                className="h-8 px-3 rounded-lg border border-[var(--j-border)] bg-[var(--j-bg)] text-xs text-[var(--j-text-dim)] hover:text-red-300 cursor-pointer"
                              >
                                Reject
                              </button>
                            </div>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {view === "support" && (
                <div className="space-y-4 max-w-4xl">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="font-display text-lg font-semibold text-[var(--j-text)]">Support Inbox</h2>
                      <p className="text-xs text-[var(--j-text-dim)] mt-0.5">
                        Messages submitted through the Contact / Support form (private to your owner account).
                      </p>
                    </div>
                    <span className="text-xs font-mono text-[var(--j-text-dim)]">
                      {openSupportCount} open · {supportMessages.length} total
                    </span>
                  </div>

                  <div className="space-y-3">
                    {supportMessages.length === 0 ? (
                      <div className="rounded-xl border border-[var(--j-border)] bg-[var(--j-surface)] p-8 text-center text-xs text-[var(--j-text-faint)]">
                        No support messages yet.
                      </div>
                    ) : (
                      supportMessages.map((msg) => (
                        <div
                          key={msg.id}
                          className="rounded-xl border border-[var(--j-border)] bg-[var(--j-surface)] p-4 space-y-2.5"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-xs font-semibold text-[var(--j-text)]">{msg.subject}</span>
                                <span
                                  className={`px-2 py-0.5 rounded text-[10px] font-mono uppercase tracking-wider ${
                                    msg.status === "open"
                                      ? "bg-amber-500/15 text-amber-300 border border-amber-500/30"
                                      : "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                                  }`}
                                >
                                  {msg.status}
                                </span>
                                <span className="text-[11px] font-mono text-[var(--j-text-faint)]">#{msg.id}</span>
                              </div>
                              <div className="text-[11px] text-[var(--j-text-dim)]">
                                From <span className="text-[var(--j-text)] font-medium">{msg.name}</span>{" "}
                                &lt;<span className="font-mono select-all">{msg.email}</span>&gt; · {msg.created_at}
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleToggleSupportStatus(msg)}
                                className="h-8 px-3 rounded-lg border border-[var(--j-border)] bg-[var(--j-bg)] text-xs font-medium text-[var(--j-text)] hover:bg-[var(--j-surface-hover)] disabled:opacity-50 cursor-pointer"
                              >
                                {msg.status === "open" ? "Mark Resolved" : "Reopen"}
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleDeleteSupportMessage(msg.id)}
                                aria-label="Delete support message"
                                className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20 disabled:opacity-50 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          <div className="rounded-lg border border-[var(--j-border)] bg-[var(--j-bg)] px-3.5 py-2.5 text-xs text-[var(--j-text)] whitespace-pre-wrap leading-relaxed">
                            {msg.message}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {view === "logs" && (
                <div className="space-y-4 max-w-5xl">
                  <div>
                    <h2 className="font-display text-lg font-semibold text-[var(--j-text)]">Activity Logs</h2>
                    <p className="text-xs text-[var(--j-text-dim)] mt-0.5">
                      Recent authentication, moderation, and system events.
                    </p>
                  </div>

                  <div className="relative max-w-sm">
                    <Search className="w-3.5 h-3.5 text-[var(--j-text-faint)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={logSearch}
                      onChange={(e) => setLogSearch(e.target.value)}
                      placeholder="Filter logs..."
                      className="w-full h-9 pl-8 pr-3 rounded-xl bg-[var(--j-surface)] border border-[var(--j-border)] text-xs text-[var(--j-text)] placeholder:text-[var(--j-text-faint)] focus-visible:outline-none focus-visible:border-[var(--j-border-strong)]"
                    />
                  </div>

                  <div className="rounded-xl border border-[var(--j-border)] bg-[var(--j-surface)] overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-[var(--j-border)] text-[11px] text-[var(--j-text-faint)]">
                          <th className="py-2.5 px-4 font-medium">Time</th>
                          <th className="py-2.5 px-3 font-medium">Status</th>
                          <th className="py-2.5 px-3 font-medium">Actor</th>
                          <th className="py-2.5 px-3 font-medium">Action</th>
                          <th className="py-2.5 px-4 font-medium">Target</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--j-border)]">
                        {filteredLogs.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="py-8 text-center text-[var(--j-text-faint)]">
                              No logs recorded yet.
                            </td>
                          </tr>
                        ) : (
                          filteredLogs.map((l) => (
                            <tr key={l.id} className="hover:bg-[var(--j-surface-hover)]/40">
                              <td className="py-2.5 px-4 font-mono tabular-nums text-[var(--j-text-faint)] whitespace-nowrap">
                                {l.timestamp}
                              </td>
                              <td className="py-2.5 px-3 font-mono text-[var(--j-text)] whitespace-nowrap">
                                {l.status}
                              </td>
                              <td className="py-2.5 px-3 text-[var(--j-text-dim)] whitespace-nowrap">{l.actor}</td>
                              <td className="py-2.5 px-3 text-[var(--j-text)] whitespace-nowrap">{l.action}</td>
                              <td className="py-2.5 px-4 text-[var(--j-text-dim)] truncate max-w-[260px]">
                                {l.target}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {view === "cli" && (
                <div className="h-full min-h-[420px] flex flex-col rounded-xl border border-[var(--j-border)] bg-[var(--j-bg-sub)] overflow-hidden">
                  <div
                    ref={cliScrollRef}
                    className="flex-1 overflow-y-auto p-4 font-mono text-xs space-y-1 leading-relaxed"
                  >
                    {cliLines.map((l) => (
                      <div
                        key={l.id}
                        className={`whitespace-pre-wrap break-words ${
                          l.tone === "ok"
                            ? "text-emerald-400"
                            : l.tone === "warn"
                              ? "text-amber-300"
                              : l.tone === "err"
                                ? "text-red-400"
                                : l.tone === "cmd"
                                  ? "text-white font-semibold"
                                  : l.tone === "dim"
                                    ? "text-[var(--j-text-faint)]"
                                    : "text-[var(--j-text-dim)]"
                        }`}
                      >
                        {l.text}
                      </div>
                    ))}
                  </div>
                  <form
                    onSubmit={handleCliSubmit}
                    className="px-4 py-3 border-t border-[var(--j-border)] bg-[var(--j-surface)] flex items-center gap-2 shrink-0"
                  >
                    <span className="font-mono text-xs text-[var(--j-text-faint)] select-none">&gt;</span>
                    <input
                      type="text"
                      value={cliInput}
                      onChange={(e) => setCliInput(e.target.value)}
                      onKeyDown={handleCliKeyDown}
                      disabled={busy}
                      autoComplete="off"
                      spellCheck={false}
                      placeholder="Type 'help', 'stats', 'users', 'ban email@...'..."
                      className="flex-1 bg-transparent font-mono text-xs text-[var(--j-text)] placeholder:text-[var(--j-text-faint)] focus:outline-none"
                    />
                  </form>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
