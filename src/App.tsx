import { useCallback, useEffect, useState } from "react";
import { onAuthStateChanged, signOut, type User as FirebaseUser } from "firebase/auth";
import { AnimatePresence, motion } from "motion/react";
import {
  Bell,
  ExternalLink,
  FolderKanban,
  Globe,
  History,
  LayoutGrid,
  LogOut,
  Menu,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  Shield,
  Snowflake,
  TerminalSquare,
  X,
} from "lucide-react";
import { api, setApiBaseUrl, setAuthToken, setUnauthorizedHandler } from "./api/client";
import { clearWorkspaceToken } from "./utils/workspaceAuth";
import { AdminTerminalModal, type AdminDashboardView } from "./components/AdminTerminalModal";
import { AuthScreen } from "./components/AuthScreen";
import { ChatPanel } from "./components/ChatPanel";
import { CookieConsentBanner } from "./components/CookieConsentBanner";
import { LegalModal } from "./components/LegalModal";
import { OfflineIndicator } from "./components/OfflineIndicator";
import { OtexCodePanel } from "./components/OtexCodePanel";
import { PublicWebsite } from "./components/PublicWebsite";
import { SettingsPanel, type SettingsSectionId } from "./components/SettingsPanel";
import { SnowfallOverlay } from "./components/SnowfallOverlay";
import { TitleBar } from "./components/TitleBar";
import { CommandPaletteModal } from "./components/studio/CommandPaletteModal";
import { HistoryArchive } from "./components/studio/HistoryArchive";
import {
  AmbientVolumetricLayer,
  OTEN_EASE,
  OTEN_SLOW_EASE,
  OTenLogoMark,
  StudioPage,
} from "./components/studio/MotionPrimitives";
import { NotificationsPopover } from "./components/studio/NotificationsPopover";
import { ProjectsWorkspace } from "./components/studio/ProjectsWorkspace";
import { StudioHome } from "./components/studio/StudioHome";
import { useDesktop } from "./hooks/useDesktop";
import { auth } from "./firebase";
import type {
  AppSettings,
  AuditLogEntry,
  AuthUser,
  Conversation,
  CookieConsentChoice,
  CookieConsentState,
  ModelOption,
  NavTab,
  OtexProject,
  QuotaState,
  UploadedDocument,
} from "./types";
import {
  clearCloudConversationMessages,
  deleteAllCloudConversations,
  deleteCloudConversation,
  ensureCloudUserProfile,
  loadCloudWorkspaceSnapshot,
  reconcileCloudConversations,
  resetCloudSyncCache,
  syncWorkspaceSnapshotToCloud,
} from "./utils/cloudStore";
import {
  getEffectiveCookieConsent,
  hasOptionalCookieConsent,
  pruneOptionalBrowserStorage,
  readCookieConsentFromDocument,
  setCookieConsentChoiceLocally,
} from "./utils/cookieConsent";
import { getUiCopy } from "./utils/i18n";
import { applyDocumentTheme } from "./utils/themes";
import {
  clearWorkspaceSnapshotFromBrowser,
  getDeletedConvTombstones,
  loadUiState,
  loadWorkspaceSnapshotFromBrowser,
  recordDeletedConvTombstone,
  recordHistoryClearedTombstone,
  saveUiState,
  saveWorkspaceSnapshotToBrowser,
  scrubDeletedFromSnapshot,
} from "./utils/workspaceSync";

const PRIMARY_NAV: Array<{ id: NavTab; icon: typeof MessageSquare }> = [
  { id: "home", icon: LayoutGrid },
  { id: "chat", icon: MessageSquare },
  { id: "otex", icon: TerminalSquare },
  { id: "projects", icon: FolderKanban },
  { id: "history", icon: History },
];

const SYSTEM_NAV: Array<{ id: NavTab; icon: typeof MessageSquare }> = [
  { id: "settings", icon: Settings },
];

const ALL_NAV = [...PRIMARY_NAV, ...SYSTEM_NAV];
const VALID_TABS = new Set<string>(ALL_NAV.map((n) => n.id));

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "OT";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

const DEFAULT_QUOTA: QuotaState = {
  plan: "pro",
  game_studio_unlocked: false,
  otex_code_unlocked: true,
  daily_used: 0,
  daily_limit: 999999,
  tokens_used: 0,
  tokens_limit: 999999999,
  images_used: 0,
  images_limit: 999999,
};

export default function App() {
  const initialUi = loadUiState();
  const [authChecked, setAuthChecked] = useState(false);
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [firebaseUid, setFirebaseUid] = useState<string | null>(null);
  const [firebaseCreatedAt, setFirebaseCreatedAt] = useState<string | null>(null);
  const [quota, setQuota] = useState<QuotaState>(DEFAULT_QUOTA);

  const rawInitialTab = initialUi.activeTab as string | undefined;
  const initialSettingsSection: SettingsSectionId =
    rawInitialTab === "profile"
      ? "profile"
      : rawInitialTab === "plugins"
        ? "apps"
        : rawInitialTab === "plans"
          ? "pricing"
          : "general";
  const initialTab: NavTab =
    rawInitialTab && VALID_TABS.has(rawInitialTab)
      ? (rawInitialTab as NavTab)
      : rawInitialTab === "profile" || rawInitialTab === "plugins" || rawInitialTab === "plans"
        ? "settings"
        : "home";
  const [activeTab, setActiveTab] = useState<NavTab>(initialTab);
  const [settingsSection, setSettingsSection] = useState<SettingsSectionId>(initialSettingsSection);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [otexExternalProjectId, setOtexExternalProjectId] = useState<number | null>(null);
  const [chatDraftPrompt, setChatDraftPrompt] = useState<string | null>(null);
  const [otexDraftPrompt, setOtexDraftPrompt] = useState<string | null>(null);
  const [otexProjects, setOtexProjects] = useState<OtexProject[]>([]);

  const desktop = useDesktop();
  const [webAuthMode, setWebAuthMode] = useState<"login" | "register" | null>(() => {
    if (typeof window === "undefined") return null;
    if (window.otenDesktop) return "login";
    const authParam = new URLSearchParams(window.location.search).get("auth");
    if (authParam === "login" || authParam === "register") return authParam;
    return null;
  });
  const [showWebsite, setShowWebsite] = useState<boolean>(() => {
    if (typeof window === "undefined" || window.otenDesktop) return false;
    return new URLSearchParams(window.location.search).get("view") === "site";
  });
  const theme: "charcoal" = "charcoal";
  const [cookieConsent, setCookieConsent] = useState<CookieConsentState>(() => ({
    status: readCookieConsentFromDocument(),
    updated_at: null,
  }));
  const [cookieConsentBusy, setCookieConsentBusy] = useState(false);
  const [cookiePolicyModalOpen, setCookiePolicyModalOpen] = useState(false);

  const [snowEnabled, setSnowEnabled] = useState<boolean>(() => {
    try {
      return hasOptionalCookieConsent() && window.localStorage.getItem("oten_snow_active") === "true";
    } catch {
      return false;
    }
  });

  const handleToggleSnow = useCallback(() => {
    setSnowEnabled((prev) => {
      const next = !prev;
      if (hasOptionalCookieConsent(cookieConsent.status)) {
        try {
          window.localStorage.setItem("oten_snow_active", String(next));
        } catch {
          // Ignore storage errors
        }
      }
      return next;
    });
  }, [cookieConsent.status]);

  const handleUpdateCookieConsent = useCallback(async (choice: CookieConsentChoice) => {
    setCookieConsentBusy(true);
    setCookieConsentChoiceLocally(choice);
    setCookieConsent({ status: choice, updated_at: new Date().toISOString() });
    if (choice === "essential") {
      pruneOptionalBrowserStorage();
      setSnowEnabled(false);
    }
    try {
      const saved = await api.privacy.setCookieConsent(choice);
      setCookieConsent({ status: saved.status, updated_at: saved.updated_at });
    } catch {
      // Cookie preference already applied locally
    } finally {
      setCookieConsentBusy(false);
    }
  }, []);

  const [aiOnline, setAiOnline] = useState(false);
  const [emailVerificationConfigured, setEmailVerificationConfigured] = useState(true);
  const [hasUsers, setHasUsers] = useState(true);
  const [keySource, setKeySource] = useState("Checking...");
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<number | null>(
    initialUi.activeConversationId ?? null
  );
  const [documents, setDocuments] = useState<UploadedDocument[]>([]);
  const [settings, setSettings] = useState<AppSettings>({
    ai_model: "oten-pro",
    default_language: initialUi.defaultLanguage || "auto",
    tts_enabled: false,
    theme: "charcoal",
  });
  const [models, setModels] = useState<ModelOption[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [adminTerminalOpen, setAdminTerminalOpen] = useState(false);
  const [adminInitialView, setAdminInitialView] = useState<AdminDashboardView>("overview");
  const [adminRefreshKey, setAdminRefreshKey] = useState(0);

  const isOwnerAdmin = Boolean(currentUser && currentUser.role === "admin");

  const openAdminConsole = useCallback((view: AdminDashboardView = "overview") => {
    setAdminInitialView(view);
    setAdminTerminalOpen(true);
  }, []);

  const uiCopy = getUiCopy(settings.default_language);

  useEffect(() => {
    applyDocumentTheme(theme);
    saveUiState({ theme, defaultLanguage: settings.default_language });
  }, [theme, settings.default_language]);

  // Global keyboard shortcuts (Cmd/Ctrl+K Command Palette, Cmd/Ctrl+Shift+A Admin, Cmd/Ctrl+, Settings)
  useEffect(() => {
    const onShortcut = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k" && currentUser) {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key === ",") {
        e.preventDefault();
        setActiveTab("settings");
        return;
      }
      if (isOwnerAdmin && (e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "a") {
        e.preventDefault();
        setAdminInitialView("overview");
        setAdminTerminalOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onShortcut);
    return () => window.removeEventListener("keydown", onShortcut);
  }, [currentUser, isOwnerAdmin]);

  const refreshOtexProjects = useCallback(async () => {
    try {
      const res = await api.otex.listProjects();
      setOtexProjects(res.projects || []);
    } catch {
      // Leave existing list intact on transient errors
    }
  }, []);

  const refreshHealthAndSettings = useCallback(async () => {
    const [h, s] = await Promise.all([api.getHealth(), api.getSettings()]);
    setAiOnline(h.ai_online);
    setEmailVerificationConfigured(h.email_verification_configured ?? true);
    setHasUsers(h.has_users ?? true);
    setKeySource(h.key_source);
    setSettings({ ...s.settings, theme });
    setModels(s.models);
  }, [theme]);

  const refreshSessionQuota = useCallback(async () => {
    const me = await api.getMe();
    if (me.user) setCurrentUser(me.user);
    setQuota({
      plan: me.plan || "pro",
      game_studio_unlocked: Boolean(me.game_studio_unlocked ?? me.user?.game_studio_unlocked),
      otex_code_unlocked: Boolean(me.otex_code_unlocked ?? me.user?.otex_code_unlocked ?? true),
      daily_limit: me.daily_limit ?? 999999,
      daily_used: me.daily_used ?? 0,
      tokens_used: me.tokens_used ?? 0,
      tokens_limit: me.tokens_limit ?? 999999999,
      images_used: me.images_used ?? 0,
      images_limit: me.images_limit ?? 999999,
    });
  }, []);

  const refreshConversations = useCallback(async () => {
    const res = await api.listConversations();
    setConversations(res.conversations);
    setActiveConversationId((prev) => {
      if (prev && res.conversations.some((c) => c.id === prev)) return prev;
      return res.conversations[0]?.id ?? null;
    });
    return res.conversations;
  }, []);

  const refreshDocuments = useCallback(async () => {
    const res = await api.listFiles();
    setDocuments(res.files);
  }, []);

  const refreshAuditLogs = useCallback(async () => {
    const res = await api.listAuditLogs();
    setAuditLogs(res.logs);
  }, []);

  const refreshAllWorkspace = useCallback(async () => {
    await Promise.all([
      refreshHealthAndSettings(),
      refreshConversations(),
      refreshDocuments(),
      refreshAuditLogs(),
      refreshOtexProjects(),
    ]);
  }, [
    refreshHealthAndSettings,
    refreshConversations,
    refreshDocuments,
    refreshAuditLogs,
    refreshOtexProjects,
  ]);

  useEffect(() => {
    const bridge = window.otenDesktop;
    if (!bridge) return;
    return bridge.onMenuAction((action) => {
      if (action === "open-settings") setActiveTab("settings");
      else if (action === "check-updates") {
        void desktop.checkForUpdates();
        setActiveTab("settings");
      } else if (action === "new-chat") {
        setActiveTab("chat");
        if (currentUser) {
          void api
            .createConversation("New Chat")
            .then((res) => {
              setActiveConversationId(res.conversation.id);
              void refreshConversations();
            })
            .catch(() => {});
        }
      }
    });
  }, [currentUser, desktop.checkForUpdates, refreshConversations]);

  const triggerWorkspaceSync = useCallback(async () => {
    if (!currentUser) return;
    try {
      const snap = scrubDeletedFromSnapshot(await api.exportWorkspace(), currentUser.id);
      if (hasOptionalCookieConsent(cookieConsent.status)) {
        await saveWorkspaceSnapshotToBrowser(snap, currentUser.id);
      }
      if (firebaseUid) {
        await syncWorkspaceSnapshotToCloud(firebaseUid, snap);
      }
    } catch {
      // Best-effort snapshot sync
    }
  }, [currentUser, firebaseUid, cookieConsent.status]);

  const handleCloudConversationDeleted = useCallback(
    async (id: number) => {
      if (!currentUser) return;
      try {
        recordDeletedConvTombstone(currentUser.id, id);
        if (firebaseUid) {
          await deleteCloudConversation(firebaseUid, id).catch(() => {});
        }
        const snap = scrubDeletedFromSnapshot(await api.exportWorkspace(), currentUser.id, [id]);
        if (hasOptionalCookieConsent(cookieConsent.status)) {
          await saveWorkspaceSnapshotToBrowser(snap, currentUser.id);
        }
        if (firebaseUid) {
          await syncWorkspaceSnapshotToCloud(firebaseUid, snap);
        }
      } catch {
        // Best-effort sync
      }
    },
    [currentUser, firebaseUid, cookieConsent.status]
  );

  const handleAllConversationsCleared = useCallback(async () => {
    if (!currentUser) return;
    try {
      const prevIds = conversations.map((c) => c.id);
      recordHistoryClearedTombstone(currentUser.id, prevIds);
      setConversations([]);
      setActiveConversationId(null);
      await clearWorkspaceSnapshotFromBrowser(currentUser.id);
      if (firebaseUid) {
        await deleteAllCloudConversations(firebaseUid).catch(() => {});
      }
      const snap = scrubDeletedFromSnapshot(await api.exportWorkspace(), currentUser.id, prevIds);
      if (hasOptionalCookieConsent(cookieConsent.status)) {
        await saveWorkspaceSnapshotToBrowser(snap, currentUser.id);
      }
    } catch {
      // Best-effort sync
    }
  }, [currentUser, firebaseUid, conversations, cookieConsent.status]);

  const handleCloudConversationCleared = useCallback(
    async (id: number) => {
      if (!currentUser) return;
      try {
        if (firebaseUid) {
          await clearCloudConversationMessages(firebaseUid, id).catch(() => {});
        }
        const snap = await api.exportWorkspace();
        await saveWorkspaceSnapshotToBrowser(snap, currentUser.id);
        if (firebaseUid) {
          await syncWorkspaceSnapshotToCloud(firebaseUid, snap);
        }
      } catch {
        // Best-effort sync
      }
    },
    [currentUser, firebaseUid]
  );

  const handleQuotaUpdated = useCallback((next: Partial<QuotaState>) => {
    setQuota((prev) => ({
      plan: next.plan ?? prev.plan,
      game_studio_unlocked:
        typeof next.game_studio_unlocked === "boolean" ? next.game_studio_unlocked : prev.game_studio_unlocked,
      otex_code_unlocked:
        typeof next.otex_code_unlocked === "boolean" ? next.otex_code_unlocked : prev.otex_code_unlocked,
      daily_used: typeof next.daily_used === "number" ? next.daily_used : prev.daily_used,
      daily_limit: typeof next.daily_limit === "number" ? next.daily_limit : prev.daily_limit,
      tokens_used: typeof next.tokens_used === "number" ? next.tokens_used : prev.tokens_used,
      tokens_limit: typeof next.tokens_limit === "number" ? next.tokens_limit : prev.tokens_limit,
      images_used: typeof next.images_used === "number" ? next.images_used : prev.images_used,
      images_limit: typeof next.images_limit === "number" ? next.images_limit : prev.images_limit,
    }));
  }, []);

  // Auth Bootstrap
  useEffect(() => {
    setUnauthorizedHandler(() => {
      setAuthToken(null);
      if (window.otenDesktop) {
        void window.otenDesktop.clearAuthToken().catch(() => {});
      }
      setCurrentUser(null);
    });
    let active = true;

    const waitForFirebaseAuth = () =>
      new Promise<FirebaseUser | null>((resolve) => {
        let settled = false;
        const timer = window.setTimeout(() => {
          if (!settled) {
            settled = true;
            resolve(auth.currentUser);
          }
        }, 2500);
        const unsub = onAuthStateChanged(auth, (fbUser) => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timer);
          unsub();
          resolve(fbUser);
        });
      });

    const bootstrapSession = async () => {
      if (window.otenDesktop) {
        try {
          const ds = await window.otenDesktop.getSettings();
          if (ds.backendUrl) setApiBaseUrl(ds.backendUrl);
          applyDocumentTheme("charcoal");
          const savedToken = await window.otenDesktop.loadAuthToken();
          if (savedToken) setAuthToken(savedToken);
        } catch {
          // Continue with defaults
        }
      }
      const fbUser = await waitForFirebaseAuth();
      if (!active) return;

      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          if (fbUser) {
            await ensureCloudUserProfile(fbUser).catch(() => null);
            const idToken = await fbUser.getIdToken();
            const fbCreationTime = fbUser.metadata?.creationTime || null;
            const [session, h] = await Promise.all([
              api.loginWithFirebaseToken(idToken, fbCreationTime),
              api.getHealth(),
            ]);
            if (!active) return;
            setAuthToken(session.token);
            if (window.otenDesktop && session.token) {
              void window.otenDesktop.saveAuthToken(session.token).catch(() => {});
            }
            setFirebaseUid(fbUser.uid);
            setFirebaseCreatedAt(fbCreationTime);
            setCurrentUser(session.user);
            if (session.cookie_consent) {
              const eff = getEffectiveCookieConsent(session.cookie_consent.status);
              setCookieConsent({ status: eff, updated_at: session.cookie_consent.updated_at });
            }
            setQuota({
              plan: session.plan || session.user.plan || "pro",
              game_studio_unlocked: Boolean(
                session.game_studio_unlocked ?? session.user?.game_studio_unlocked
              ),
              otex_code_unlocked: Boolean(
                session.otex_code_unlocked ?? session.user?.otex_code_unlocked ?? true
              ),
              daily_limit: session.daily_limit ?? 999999,
              daily_used: session.daily_used ?? 0,
              tokens_used: session.tokens_used ?? 0,
              tokens_limit: session.tokens_limit ?? 999999999,
              images_used: session.images_used ?? 0,
              images_limit: session.images_limit ?? 999999,
            });
            setAiOnline(h.ai_online);
            setEmailVerificationConfigured(h.email_verification_configured ?? true);
            setHasUsers(true);
            setKeySource(h.key_source);
            setAuthChecked(true);
            return;
          }

          const [me, h] = await Promise.all([api.getMe(), api.getHealth()]);
          if (!active) return;
          if (!me.user) {
            setAuthToken(null);
            if (window.otenDesktop) {
              void window.otenDesktop.clearAuthToken().catch(() => {});
            }
          }
          setCurrentUser(me.user);
          if (me.cookie_consent) {
            const eff = getEffectiveCookieConsent(me.cookie_consent.status);
            setCookieConsent({ status: eff, updated_at: me.cookie_consent.updated_at });
          }
          setQuota({
            plan: me.plan || "pro",
            game_studio_unlocked: Boolean(me.game_studio_unlocked ?? me.user?.game_studio_unlocked),
            otex_code_unlocked: Boolean(me.otex_code_unlocked ?? me.user?.otex_code_unlocked ?? true),
            daily_limit: me.daily_limit ?? 999999,
            daily_used: me.daily_used ?? 0,
            tokens_used: me.tokens_used ?? 0,
            tokens_limit: me.tokens_limit ?? 999999999,
            images_used: me.images_used ?? 0,
            images_limit: me.images_limit ?? 999999,
          });
          setAiOnline(h.ai_online);
          setEmailVerificationConfigured(h.email_verification_configured ?? true);
          setHasUsers(me.has_users ?? h.has_users ?? true);
          setKeySource(h.key_source);
          setAuthChecked(true);
          return;
        } catch {
          if (attempt === 0) {
            await new Promise((r) => setTimeout(r, 450));
          }
        }
      }
      if (active) setAuthChecked(true);
    };
    void bootstrapSession();
    return () => {
      active = false;
      setUnauthorizedHandler(null);
    };
  }, []);

  // Load workspace data once signed in
  useEffect(() => {
    if (!currentUser) return;
    let active = true;
    (async () => {
      try {
        const [, convList, serverSnap, , , serverConsent] = await Promise.all([
          refreshHealthAndSettings(),
          refreshConversations(),
          api.exportWorkspace().catch(() => null),
          refreshDocuments(),
          refreshAuditLogs(),
          api.privacy.getCookieConsent().catch(() => null),
          refreshOtexProjects(),
        ]);
        if (!active) return;
        if (serverConsent && (serverConsent.status === "all" || serverConsent.status === "essential")) {
          const eff = getEffectiveCookieConsent(serverConsent.status);
          setCookieConsent({ status: eff, updated_at: serverConsent.updated_at });
        }

        let serverHasMessages = false;
        if (convList.length > 0) {
          const msgRes = await api.getMessages(convList[0].id).catch(() => ({ messages: [] }));
          serverHasMessages = msgRes.messages.length > 0;
        }

        const localTombstones = getDeletedConvTombstones(currentUser.id);
        const serverHasDeletedHistory = Boolean(
          serverSnap?.has_deleted_history ||
            serverSnap?.workspace_cleared_at ||
            (serverSnap?.deleted_conversation_ids && serverSnap.deleted_conversation_ids.length > 0)
        );
        const localHasCleared = Boolean(localTombstones.clearedAt);

        const serverLooksFresh =
          !serverHasDeletedHistory &&
          !localHasCleared &&
          convList.length <= 1 &&
          !serverHasMessages;

        let snapshotToRestore = null;
        if (serverLooksFresh && firebaseUid) {
          snapshotToRestore = await loadCloudWorkspaceSnapshot(firebaseUid).catch(() => null);
        }
        if (serverLooksFresh && !snapshotToRestore) {
          snapshotToRestore = await loadWorkspaceSnapshotFromBrowser(currentUser.id);
        }
        if (snapshotToRestore) {
          snapshotToRestore = scrubDeletedFromSnapshot(
            snapshotToRestore,
            currentUser.id,
            serverSnap?.deleted_conversation_ids || []
          );
        }
        if (
          serverLooksFresh &&
          snapshotToRestore &&
          (snapshotToRestore.messages.length > 0 || snapshotToRestore.conversations.length > 1)
        ) {
          const restored = await api.restoreWorkspace(snapshotToRestore, "auto");
          if (restored.restored && active) {
            await refreshAllWorkspace();
          }
        } else if (active) {
          await triggerWorkspaceSync();
        }
      } catch {
        // Errors surfaced per-panel
      }
    })();
    return () => {
      active = false;
    };
  }, [
    currentUser,
    firebaseUid,
    refreshHealthAndSettings,
    refreshConversations,
    refreshDocuments,
    refreshAuditLogs,
    refreshOtexProjects,
    refreshAllWorkspace,
    triggerWorkspaceSync,
  ]);

  useEffect(() => {
    saveUiState({ activeTab, activeConversationId });
  }, [activeTab, activeConversationId]);

  const openSettingsSection = useCallback(
    (section: SettingsSectionId) => {
      setSettingsSection(section);
      setActiveTab("settings");
      setMobileMenuOpen(false);
      refreshAuditLogs().catch(() => {});
      if (section === "pricing") refreshSessionQuota().catch(() => {});
    },
    [refreshAuditLogs, refreshSessionQuota]
  );

  useEffect(() => {
    if (!currentUser) return;
    const params = new URLSearchParams(window.location.search);
    const provider = params.get("payment_provider");
    const sessionId = params.get("session_id");
    const paypalOrderId = params.get("token");
    if (!provider) return;

    let active = true;
    (async () => {
      try {
        if (provider === "stripe" && sessionId) {
          await api.verifyStripeSession(sessionId);
          if (!active) return;
          await refreshSessionQuota();
          openSettingsSection("pricing");
        } else if (provider === "paypal" && paypalOrderId) {
          await api.capturePayPalOrder(paypalOrderId);
          if (!active) return;
          await refreshSessionQuota();
          openSettingsSection("pricing");
        }
      } catch {
        if (active) openSettingsSection("pricing");
      } finally {
        window.history.replaceState({}, "", window.location.pathname);
      }
    })();
    return () => {
      active = false;
    };
  }, [currentUser, openSettingsSection, refreshSessionQuota]);

  useEffect(() => {
    if (!currentUser) return;
    const syncNow = () => {
      triggerWorkspaceSync().catch(() => {});
    };
    const handleVisibility = () => {
      if (document.visibilityState === "hidden") syncNow();
    };
    const intervalId = window.setInterval(syncNow, 30_000);
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("pagehide", syncNow);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("pagehide", syncNow);
    };
  }, [currentUser, triggerWorkspaceSync]);

  const handleSelectTab = useCallback(
    (tab: NavTab) => {
      setActiveTab(tab);
      setMobileMenuOpen(false);
      if (tab === "settings") refreshAuditLogs().catch(() => {});
      if (tab === "projects" || tab === "home") refreshOtexProjects().catch(() => {});
    },
    [refreshAuditLogs, refreshOtexProjects]
  );

  const handleOpenProjectInIde = useCallback((projectId: number | null) => {
    if (projectId && projectId > 0) setOtexExternalProjectId(projectId);
    setActiveTab("otex");
    setMobileMenuOpen(false);
  }, []);

  const handleOpenConversationInChat = useCallback((conversationId: number) => {
    setActiveConversationId(conversationId);
    setActiveTab("chat");
    setMobileMenuOpen(false);
  }, []);

  const handleCreateNewChat = useCallback(async () => {
    setActiveTab("chat");
    setMobileMenuOpen(false);
    try {
      const res = await api.createConversation("New Chat");
      setActiveConversationId(res.conversation.id);
      await refreshConversations();
    } catch {
      // Handled inside ChatPanel
    }
  }, [refreshConversations]);

  const handleAuthenticated = (
    payload: {
      token: string;
      user: AuthUser;
      firebaseUid?: string;
    } & QuotaState
  ) => {
    setAuthToken(payload.token);
    if (window.otenDesktop && payload.token) {
      void window.otenDesktop.saveAuthToken(payload.token).catch(() => {});
    }
    if (payload.firebaseUid) setFirebaseUid(payload.firebaseUid);
    setCurrentUser(payload.user);
    setActiveTab("home");
    setQuota({
      plan: payload.plan || payload.user.plan || "pro",
      game_studio_unlocked: Boolean(payload.game_studio_unlocked ?? payload.user.game_studio_unlocked),
      otex_code_unlocked: Boolean(payload.otex_code_unlocked ?? payload.user.otex_code_unlocked ?? true),
      daily_limit: payload.daily_limit,
      daily_used: payload.daily_used,
      tokens_used: payload.tokens_used,
      tokens_limit: payload.tokens_limit,
      images_used: payload.images_used,
      images_limit: payload.images_limit,
    });
  };

  const handleLogout = async () => {
    const signingOutUserId = currentUser?.id;
    resetCloudSyncCache(firebaseUid);
    if (signingOutUserId) {
      await clearWorkspaceSnapshotFromBrowser(signingOutUserId).catch(() => {});
    }
    if (window.otenDesktop) {
      void window.otenDesktop.clearAuthToken().catch(() => {});
    }
    clearWorkspaceToken(true);
    await signOut(auth).catch(() => {});
    await api.logout().catch(() => {});
    setFirebaseUid(null);
    setFirebaseCreatedAt(null);
    setAuthToken(null);
    setCurrentUser(null);
    setConversations([]);
    setOtexProjects([]);
    setActiveConversationId(null);
    setDocuments([]);
    setAuditLogs([]);
    setMobileMenuOpen(false);
  };

  const handleOpenWebAuth = useCallback((mode: "login" | "register") => {
    setWebAuthMode(mode);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  const desktopTitleBar = desktop.isDesktop ? (
    <TitleBar
      platform={desktop.info?.platform}
      isMaximized={desktop.isMaximized}
      updateState={desktop.updateState}
      onMinimize={() => void desktop.minimizeWindow()}
      onToggleMaximize={() => void desktop.toggleMaximizeWindow()}
      onClose={() => void desktop.closeWindow()}
      onInstallUpdate={() => void desktop.installUpdate()}
    />
  ) : null;

  if (!authChecked) {
    return (
      <div className="h-screen bg-[var(--j-bg)] text-[var(--j-text)] flex flex-col overflow-hidden relative">
        <AmbientVolumetricLayer />
        {desktopTitleBar}
        <div className="relative z-10 flex-1 min-h-0 flex flex-col items-center justify-center gap-6 oten-slow-fade">
          <div className="oten-ready-icon-stage">
            <span aria-hidden="true" className="oten-ready-ring-outer" />
            <span aria-hidden="true" className="oten-ready-ring-inner" />
            <img
              src="/assets/oten-logo.png"
              alt="OTen"
              className="relative z-10 w-16 h-16 object-contain dark:brightness-100 brightness-0 drop-shadow-[0_0_24px_rgba(226,232,240,0.42)]"
            />
          </div>
          <div className="flex flex-col items-center gap-1.5">
            <span className="font-display text-xl font-semibold tracking-tight oten-silver-text">OTen Studio</span>
            <span className="text-xs text-[var(--j-text-faint)]">Initializing dark liquid glass workspace</span>
          </div>
        </div>
      </div>
    );
  }

  const cookieBannerAndModal = !desktop.isDesktop ? (
    <>
      <CookieConsentBanner
        status={cookieConsent.status}
        busy={cookieConsentBusy}
        onSelectChoice={(choice) => void handleUpdateCookieConsent(choice)}
        onOpenCookiePolicy={() => setCookiePolicyModalOpen(true)}
      />
      <LegalModal
        open={cookiePolicyModalOpen}
        initialPage="cookies"
        onClose={() => setCookiePolicyModalOpen(false)}
      />
    </>
  ) : null;

  if (!currentUser) {
    if (!desktop.isDesktop && webAuthMode === null) {
      return (
        <>
          <SnowfallOverlay enabled={snowEnabled} />
          <PublicWebsite
            aiOnline={aiOnline}
            theme={theme}
            snowEnabled={snowEnabled}
            onToggleSnow={handleToggleSnow}
            onOpenAuth={handleOpenWebAuth}
          />
          {cookieBannerAndModal}
          <OfflineIndicator />
        </>
      );
    }

    if (desktop.isDesktop) {
      return (
        <div className="h-screen bg-[var(--j-bg)] text-[var(--j-text)] flex flex-col overflow-hidden relative">
          <AmbientVolumetricLayer />
          {desktopTitleBar}
          <SnowfallOverlay enabled={snowEnabled} />
          <AuthScreen
            aiOnline={aiOnline}
            emailVerificationConfigured={emailVerificationConfigured}
            hasUsers={hasUsers}
            dailyLimit={quota.daily_limit}
            initialMode={webAuthMode ?? "register"}
            snowEnabled={snowEnabled}
            embeddedDesktop={true}
            onToggleSnow={handleToggleSnow}
            onAuthenticated={(payload) => {
              setWebAuthMode(null);
              handleAuthenticated(payload);
            }}
          />
          <OfflineIndicator />
        </div>
      );
    }

    return (
      <>
        <SnowfallOverlay enabled={snowEnabled} />
        <AuthScreen
          aiOnline={aiOnline}
          emailVerificationConfigured={emailVerificationConfigured}
          hasUsers={hasUsers}
          dailyLimit={quota.daily_limit}
          initialMode={webAuthMode ?? "register"}
          snowEnabled={snowEnabled}
          onToggleSnow={handleToggleSnow}
          onBackToSite={() => setWebAuthMode(null)}
          onAuthenticated={(payload) => {
            setWebAuthMode(null);
            handleAuthenticated(payload);
          }}
        />
        {cookieBannerAndModal}
        <OfflineIndicator />
      </>
    );
  }

  if (!desktop.isDesktop && showWebsite) {
    return (
      <>
        <SnowfallOverlay enabled={snowEnabled} />
        <PublicWebsite
          aiOnline={aiOnline}
          isAuthenticated={true}
          userName={currentUser.name}
          userEmail={currentUser.email}
          userPlan={quota.plan}
          theme={theme}
          snowEnabled={snowEnabled}
          onToggleSnow={handleToggleSnow}
          onOpenAuth={(mode) => {
            setShowWebsite(false);
            handleOpenWebAuth(mode);
          }}
          onOpenWorkspace={() => setShowWebsite(false)}
          onLogout={async () => {
            setShowWebsite(false);
            await handleLogout();
          }}
        />
        {cookieBannerAndModal}
        <OfflineIndicator />
      </>
    );
  }

  const activeNavLabel = uiCopy.nav[activeTab] ?? uiCopy.nav.home;
  const ActiveTabIcon = ALL_NAV.find((n) => n.id === activeTab)?.icon ?? LayoutGrid;
  const shellDir = settings.default_language === "arabic" ? "rtl" : "ltr";

  const renderNavGroup = (items: typeof PRIMARY_NAV, label: string, scope: string) => (
    <div className="space-y-0.5">
      {!sidebarCollapsed && (
        <div className="px-3 pb-1 pt-2 text-[11px] font-medium text-[var(--j-text-faint)]">{label}</div>
      )}
      {items.map((item) => {
        const Icon = item.icon;
        const active = activeTab === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => handleSelectTab(item.id)}
            title={sidebarCollapsed ? uiCopy.nav[item.id] : undefined}
            className={`relative w-full flex items-center rounded-xl text-[13px] whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              sidebarCollapsed ? "justify-center px-0 py-2.5" : "gap-2.5 px-3 py-2"
            } ${
              active
                ? "text-[var(--j-text)] font-medium"
                : "text-[var(--j-text-dim)] hover:text-[var(--j-text)] hover:bg-[var(--j-surface-hover)]"
            }`}
          >
            {active && (
              <motion.span
                layoutId={`oten-v2-dock-${scope}`}
                transition={{ duration: 0.36, ease: OTEN_SLOW_EASE }}
                className="absolute inset-0 rounded-xl bg-[var(--j-surface-active)] border border-[var(--j-border-strong)] shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]"
              />
            )}
            <Icon className="w-4 h-4 shrink-0 relative z-10" />
            {!sidebarCollapsed && <span className="truncate relative z-10">{uiCopy.nav[item.id]}</span>}
          </button>
        );
      })}
    </div>
  );

  const dockContent = (
    <div className="flex flex-col h-full">
      {/* Brand Lockup */}
      <div
        className={`h-14 border-b border-[var(--j-border)] flex items-center shrink-0 ${
          sidebarCollapsed ? "justify-center px-2" : "justify-between px-4 gap-2"
        }`}
      >
        <button
          type="button"
          onClick={() => handleSelectTab("home")}
          className="flex items-center gap-2.5 min-w-0 cursor-pointer group"
          title="OTen Studio"
        >
          <OTenLogoMark size={28} />
          {!sidebarCollapsed && (
            <span className="font-display text-[16px] font-semibold tracking-tight oten-silver-text whitespace-nowrap">
              OTen
            </span>
          )}
        </button>
        {!sidebarCollapsed && (
          <button
            type="button"
            onClick={() => setSidebarCollapsed(true)}
            title="Collapse dock"
            aria-label="Collapse dock"
            className="hidden md:flex w-7 h-7 rounded-lg items-center justify-center text-[var(--j-text-faint)] hover:text-[var(--j-text)] hover:bg-[var(--j-surface-hover)] shrink-0 cursor-pointer"
          >
            <PanelLeftClose className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Navigation Groups */}
      <nav className="p-2.5 flex-1 overflow-y-auto space-y-3">
        {renderNavGroup(PRIMARY_NAV, "Workspace", "primary")}
        <div className="border-t border-[var(--j-border)] pt-2">
          {renderNavGroup(SYSTEM_NAV, "Studio", "primary")}
        </div>

        {sidebarCollapsed && (
          <button
            type="button"
            onClick={() => setSidebarCollapsed(false)}
            title="Expand dock"
            aria-label="Expand dock"
            className="hidden md:flex w-full justify-center py-2 mt-2 rounded-lg text-[var(--j-text-faint)] hover:text-[var(--j-text)] hover:bg-[var(--j-surface-hover)] cursor-pointer"
          >
            <PanelLeftOpen className="w-4 h-4" />
          </button>
        )}
      </nav>

      {/* Bottom Utilities & Account */}
      <div className="p-2.5 border-t border-[var(--j-border)] shrink-0 space-y-1">
        {!desktop.isDesktop && (
          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              setShowWebsite(true);
            }}
            title="OTen Website"
            className={`w-full flex items-center rounded-lg text-xs text-[var(--j-text-dim)] hover:text-[var(--j-text)] hover:bg-[var(--j-surface-hover)] transition-colors cursor-pointer ${
              sidebarCollapsed ? "justify-center py-2" : "justify-between px-2.5 py-1.5"
            }`}
          >
            <span className="inline-flex items-center gap-2 min-w-0">
              <Globe className="w-3.5 h-3.5 shrink-0" />
              {!sidebarCollapsed && <span className="truncate">Website</span>}
            </span>
            {!sidebarCollapsed && <ExternalLink className="w-3 h-3 shrink-0 opacity-60" />}
          </button>
        )}

        <a
          href="https://discord.gg/NwC38kt4mu"
          target="_blank"
          rel="noopener noreferrer"
          title="Discord Community"
          className={`w-full flex items-center rounded-lg text-xs text-[var(--j-text-dim)] hover:text-[var(--j-text)] hover:bg-[var(--j-surface-hover)] transition-colors ${
            sidebarCollapsed ? "justify-center py-2" : "justify-between px-2.5 py-1.5"
          }`}
        >
          <span className="inline-flex items-center gap-2 min-w-0">
            <svg className="w-3.5 h-3.5 fill-current shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.061 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028ZM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418Zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418Z" />
            </svg>
            {!sidebarCollapsed && <span className="truncate">Discord</span>}
          </span>
          {!sidebarCollapsed && <ExternalLink className="w-3 h-3 shrink-0 opacity-60" />}
        </a>

        <div
          className={`pt-2 mt-1 border-t border-[var(--j-border)] flex items-center ${
            sidebarCollapsed ? "justify-center" : "justify-between gap-2 px-1"
          }`}
        >
          <button
            type="button"
            onClick={() => openSettingsSection("profile")}
            title={sidebarCollapsed ? `${currentUser.name} — Profile` : "Open Profile in Settings"}
            className={`flex items-center gap-2.5 min-w-0 text-start rounded-xl transition-colors hover:bg-[var(--j-surface-hover)] cursor-pointer ${
              sidebarCollapsed ? "p-1" : "flex-1 px-1.5 py-1 -ms-1"
            }`}
          >
            <div className="w-7 h-7 rounded-full bg-[var(--j-accent-soft)] border border-[var(--j-border-strong)] text-[var(--j-accent-text)] text-[11px] font-semibold flex items-center justify-center shrink-0">
              {getInitials(currentUser.name)}
            </div>
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[var(--j-text)] truncate">{currentUser.name}</div>
                <div className="text-[11px] text-[var(--j-text-faint)] truncate">{currentUser.email}</div>
              </div>
            )}
          </button>

          {!sidebarCollapsed && (
            <button
              type="button"
              onClick={handleLogout}
              title="Sign out"
              className="w-7 h-7 rounded-lg flex items-center justify-center text-[var(--j-text-faint)] hover:text-red-400 hover:bg-red-500/10 shrink-0 cursor-pointer"
              aria-label="Sign out"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div dir={shellDir} className="h-screen bg-[var(--j-canvas)] oten-ambient text-[var(--j-text)] flex flex-col overflow-hidden relative">
      <AmbientVolumetricLayer />
      {desktopTitleBar}
      <SnowfallOverlay enabled={snowEnabled} />

      <div className="relative z-10 flex-1 min-h-0 flex p-2 sm:p-2.5 gap-2 sm:gap-2.5 overflow-hidden">
        {/* Desktop Floating Glass Dock */}
        <motion.aside
          animate={{ width: sidebarCollapsed ? 68 : 228 }}
          transition={{ duration: 0.42, ease: OTEN_EASE }}
          className="hidden md:flex flex-col shrink-0 rounded-2xl oten-dock overflow-hidden"
        >
          {dockContent}
        </motion.aside>

        {/* Mobile Floating Drawer */}
        <AnimatePresence>
          {mobileMenuOpen && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25 }}
              className="fixed inset-0 z-40 flex md:hidden p-2 bg-black/65 backdrop-blur-md"
              onClick={() => setMobileMenuOpen(false)}
            >
              <motion.div
                initial={{ x: -24, opacity: 0 }}
                animate={{ x: 0, opacity: 1 }}
                exit={{ x: -24, opacity: 0 }}
                transition={{ duration: 0.34, ease: OTEN_EASE }}
                onClick={(e) => e.stopPropagation()}
                className="w-64 rounded-2xl oten-dock h-full overflow-hidden"
              >
                {dockContent}
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Right Column: Floating Command Bar + Floating Stage Frame */}
        <div className="flex-1 flex flex-col min-w-0 min-h-0 gap-2 sm:gap-2.5">
          {/* Floating Liquid Glass Command Header */}
          <header className="h-12 shrink-0 rounded-2xl oten-command-bar px-3 sm:px-4 flex items-center justify-between gap-3 relative z-20">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen((v) => !v)}
                className="md:hidden w-8 h-8 flex items-center justify-center rounded-lg border border-[var(--j-border)] bg-[var(--j-surface)] text-[var(--j-text)] shrink-0 cursor-pointer"
                aria-label="Toggle navigation"
              >
                {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
              </button>
              <div className="flex items-center gap-2 min-w-0 text-xs">
                <span className="hidden sm:inline text-[var(--j-text-faint)] font-medium">OTen</span>
                <span className="hidden sm:inline text-[var(--j-text-faint)]">/</span>
                <ActiveTabIcon className="w-3.5 h-3.5 text-[var(--j-accent-text)] shrink-0" />
                <span className="font-display text-sm font-semibold text-[var(--j-text)] whitespace-nowrap">
                  {activeNavLabel}
                </span>
              </div>
            </div>

            {/* Center Quick Command Palette Trigger */}
            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              className="hidden sm:flex items-center justify-between gap-4 h-8 px-3 rounded-xl bg-[var(--j-surface)] hover:bg-[var(--j-surface-hover)] border border-[var(--j-border)] text-xs text-[var(--j-text-faint)] hover:text-[var(--j-text-dim)] transition-colors w-64 lg:w-80 cursor-pointer"
            >
              <span className="inline-flex items-center gap-2 truncate">
                <Search className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Search projects, chats, commands...</span>
              </span>
              <span className="font-mono text-[10px] shrink-0">⌘K</span>
            </button>

            {/* Right Actions */}
            <div className="flex items-center gap-1.5 shrink-0 relative">
              <button
                type="button"
                onClick={() => setCommandOpen(true)}
                aria-label="Open command palette"
                className="sm:hidden w-8 h-8 rounded-lg flex items-center justify-center text-[var(--j-text-dim)] hover:text-[var(--j-text)] hover:bg-[var(--j-surface-hover)] cursor-pointer"
              >
                <Search className="w-4 h-4" />
              </button>

              {isOwnerAdmin && (
                <button
                  type="button"
                  onClick={() => openAdminConsole("overview")}
                  title="Admin Console (⌘⇧A)"
                  aria-label="Open admin console"
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--j-text-dim)] hover:text-[var(--j-text)] hover:bg-[var(--j-surface-hover)] cursor-pointer"
                >
                  <Shield className="w-4 h-4" />
                </button>
              )}

              <button
                type="button"
                onClick={() => setNotifOpen((v) => !v)}
                aria-label="Workspace activity"
                className={`w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer transition-colors ${
                  notifOpen
                    ? "bg-[var(--j-surface-active)] text-[var(--j-text)]"
                    : "text-[var(--j-text-dim)] hover:text-[var(--j-text)] hover:bg-[var(--j-surface-hover)]"
                }`}
              >
                <Bell className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={handleToggleSnow}
                title={snowEnabled ? "Disable ambient snow" : "Enable ambient snow"}
                aria-pressed={snowEnabled}
                className={`w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer transition-colors ${
                  snowEnabled
                    ? "bg-[var(--j-accent-soft)] text-[var(--j-accent-text)]"
                    : "text-[var(--j-text-dim)] hover:text-[var(--j-text)] hover:bg-[var(--j-surface-hover)]"
                }`}
              >
                <Snowflake className="w-4 h-4" />
              </button>

              <NotificationsPopover
                open={notifOpen}
                onClose={() => setNotifOpen(false)}
                aiOnline={aiOnline}
                projects={otexProjects}
                conversations={conversations}
                isAdmin={isOwnerAdmin}
                onNavigate={handleSelectTab}
                onOpenAdmin={() => openAdminConsole("overview")}
              />
            </div>
          </header>

          {/* Main Spatial Viewport Frame */}
          <main className="flex-1 flex flex-col min-h-0 min-w-0 rounded-2xl oten-stage-frame overflow-hidden">
            <AnimatePresence mode="wait">
              {activeTab === "home" && (
                <StudioPage key="page-home" keyId="home">
                  <StudioHome
                    user={currentUser}
                    conversations={conversations}
                    projects={otexProjects}
                    aiOnline={aiOnline}
                    onNavigate={handleSelectTab}
                    onOpenProject={handleOpenProjectInIde}
                    onOpenConversation={handleOpenConversationInChat}
                    onQuickPromptChat={(prompt) => {
                      setChatDraftPrompt(prompt);
                      setActiveTab("chat");
                    }}
                    onQuickPromptCode={(prompt) => {
                      setOtexDraftPrompt(prompt);
                      setActiveTab("otex");
                    }}
                  />
                </StudioPage>
              )}

              {activeTab === "chat" && (
                <StudioPage key="page-chat" keyId="chat">
                  <ChatPanel
                    conversations={conversations}
                    activeConversationId={activeConversationId}
                    onSelectConversation={setActiveConversationId}
                    onRefreshConversations={async () => {
                      await refreshConversations();
                    }}
                    documents={documents}
                    onRefreshDocuments={refreshDocuments}
                    defaultLanguage={settings.default_language}
                    defaultTts={settings.tts_enabled}
                    activeModel={settings.ai_model}
                    isOwner={isOwnerAdmin}
                    thinkingLevel={settings.thinking_level || "auto"}
                    onSettingsUpdated={refreshHealthAndSettings}
                    userPlan={quota.plan}
                    onWorkspaceMutated={triggerWorkspaceSync}
                    onConversationCleared={handleCloudConversationCleared}
                    onConversationDeleted={handleCloudConversationDeleted}
                    onAllConversationsCleared={handleAllConversationsCleared}
                    onQuotaUpdated={handleQuotaUpdated}
                    onOpenPlugins={() => openSettingsSection("apps")}
                    initialDraftPrompt={chatDraftPrompt}
                    onConsumeDraftPrompt={() => setChatDraftPrompt(null)}
                  />
                </StudioPage>
              )}

              {activeTab === "otex" && (
                <StudioPage key="page-otex" keyId="otex">
                  <OtexCodePanel
                    onOpenPlans={() => openSettingsSection("pricing")}
                    onOpenPlugins={() => openSettingsSection("apps")}
                    onRefreshSession={refreshSessionQuota}
                    externalProjectId={otexExternalProjectId}
                    onConsumeExternalProject={() => setOtexExternalProjectId(null)}
                    initialDraftPrompt={otexDraftPrompt}
                    onConsumeDraftPrompt={() => setOtexDraftPrompt(null)}
                    onProjectsChanged={() => {
                      void refreshOtexProjects();
                    }}
                  />
                </StudioPage>
              )}

              {activeTab === "projects" && (
                <StudioPage key="page-projects" keyId="projects">
                  <ProjectsWorkspace
                    projects={otexProjects}
                    conversations={conversations}
                    onRefreshProjects={refreshOtexProjects}
                    onOpenProject={(projectId) => handleOpenProjectInIde(projectId)}
                    onOpenConversation={handleOpenConversationInChat}
                    onDeleteConversation={async (id) => {
                      await api.deleteConversation(id);
                      await handleCloudConversationDeleted(id);
                      await refreshConversations();
                    }}
                    onNewChat={() => void handleCreateNewChat()}
                  />
                </StudioPage>
              )}

              {activeTab === "history" && (
                <StudioPage key="page-history" keyId="history">
                  <HistoryArchive
                    conversations={conversations}
                    onRefreshConversations={async () => {
                      await refreshConversations();
                    }}
                    onOpenConversation={handleOpenConversationInChat}
                    onDeleteConversation={async (id) => {
                      await api.deleteConversation(id);
                      await handleCloudConversationDeleted(id);
                      await refreshConversations();
                    }}
                    onOpenOtexProject={handleOpenProjectInIde}
                    onOtexProjectsChanged={() => {
                      void refreshOtexProjects();
                    }}
                  />
                </StudioPage>
              )}

              {activeTab === "settings" && (
                <StudioPage key="page-settings" keyId="settings">
                  <SettingsPanel
                    currentUserId={currentUser.id}
                    isAdmin={isOwnerAdmin}
                    settings={settings}
                    models={models}
                    keyConfigured={aiOnline}
                    keySource={keySource}
                    auditLogs={auditLogs}
                    onRefreshAuditLogs={refreshAuditLogs}
                    onSettingsUpdated={refreshHealthAndSettings}
                    onTriggerBackupSync={triggerWorkspaceSync}
                    onDataCleared={async (scope, mode) => {
                      if (scope === "chats") {
                        const prevIds = conversations.map((c) => c.id);
                        const latestConvs = await refreshConversations();
                        if (mode === "wipe-all") {
                          recordHistoryClearedTombstone(currentUser.id, prevIds);
                          await clearWorkspaceSnapshotFromBrowser(currentUser.id);
                          if (firebaseUid) {
                            await deleteAllCloudConversations(firebaseUid).catch(() => {});
                          }
                        } else if (firebaseUid) {
                          await reconcileCloudConversations(
                            firebaseUid,
                            latestConvs.map((c) => c.id)
                          ).catch(() => {});
                        }
                      } else {
                        await refreshDocuments();
                      }
                      await triggerWorkspaceSync();
                    }}
                    onAccountDeleted={async () => {
                      resetCloudSyncCache(firebaseUid);
                      if (window.otenDesktop) {
                        void window.otenDesktop.clearAuthToken().catch(() => {});
                      }
                      await clearWorkspaceSnapshotFromBrowser(currentUser.id);
                      await signOut(auth).catch(() => {});
                      setFirebaseUid(null);
                      setAuthToken(null);
                      setCurrentUser(null);
                      setConversations([]);
                      setOtexProjects([]);
                      setActiveConversationId(null);
                      setDocuments([]);
                      setAuditLogs([]);
                      setMobileMenuOpen(false);
                    }}
                    onOpenAdminTerminal={(view) => openAdminConsole(view || "overview")}
                    adminRefreshKey={adminRefreshKey}
                    theme={theme}
                    snowEnabled={snowEnabled}
                    onToggleSnow={handleToggleSnow}
                    isDesktop={desktop.isDesktop}
                    desktopInfo={desktop.info}
                    desktopSettings={desktop.settings}
                    desktopUpdateState={desktop.updateState}
                    onUpdateDesktopSettings={desktop.updateDesktopSettings}
                    onCheckDesktopUpdates={desktop.checkForUpdates}
                    onInstallDesktopUpdate={desktop.installUpdate}
                    cookieConsent={cookieConsent}
                    onUpdateCookieConsent={handleUpdateCookieConsent}
                    activeSection={settingsSection}
                    onSelectSection={(section) => {
                      setSettingsSection(section);
                      if (section === "pricing") refreshSessionQuota().catch(() => {});
                    }}
                    userProfile={{
                      name: currentUser.name,
                      email: currentUser.email,
                      plan: quota.plan,
                      created_at: currentUser.created_at,
                    }}
                    quota={quota}
                    firebaseUid={firebaseUid}
                    firebaseCreatedAt={firebaseCreatedAt}
                    onProfileUpdated={(updatedName) => {
                      setCurrentUser((prev) => (prev ? { ...prev, name: updatedName } : prev));
                    }}
                    onRefreshSession={refreshSessionQuota}
                    onOpenOtex={() => handleSelectTab("otex")}
                  />
                </StudioPage>
              )}
            </AnimatePresence>
          </main>
        </div>
      </div>

      {/* Global Command Palette (Cmd/Ctrl+K) */}
      <CommandPaletteModal
        open={commandOpen}
        onClose={() => setCommandOpen(false)}
        onNavigate={handleSelectTab}
        onOpenSettingsSection={openSettingsSection}
        onOpenProject={(id) => handleOpenProjectInIde(id)}
        onOpenConversation={handleOpenConversationInChat}
        onNewChat={() => void handleCreateNewChat()}
        isAdmin={isOwnerAdmin}
        onOpenAdmin={() => openAdminConsole("overview")}
        projects={otexProjects}
        conversations={conversations}
      />

      {cookieBannerAndModal}
      <OfflineIndicator />
      {isOwnerAdmin && (
        <AdminTerminalModal
          open={adminTerminalOpen}
          initialView={adminInitialView}
          onStatusChange={() => setAdminRefreshKey((k) => k + 1)}
          onClose={() => {
            setAdminTerminalOpen(false);
            setAdminRefreshKey((k) => k + 1);
          }}
        />
      )}
    </div>
  );
}
