import { useCallback, useEffect, useState } from "react";
import { onAuthStateChanged, signOut, type User as FirebaseUser } from "firebase/auth";
import {
  Crown,
  ExternalLink,
  Globe,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plug,
  Settings,
  ShieldCheck,
  Snowflake,
  Sun,
  TerminalSquare,
  User as UserIcon,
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
import { PrivateVaultPanel } from "./features/vault/PrivateVaultPanel";
import { PluginsSection } from "./components/PluginsSection";
import { PricingPanel } from "./components/PricingPanel";
import { ProfileSection } from "./components/ProfileSection";
import { PublicWebsite } from "./components/PublicWebsite";
import { PWAInstallButton } from "./components/PWAInstallButton";
import { SettingsPanel } from "./components/SettingsPanel";
import { SnowfallOverlay } from "./components/SnowfallOverlay";
import { TitleBar } from "./components/TitleBar";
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
import { applyDocumentTheme, resolveThemeId } from "./utils/themes";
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

const NAV_ICONS: Array<{ id: NavTab; icon: typeof MessageSquare }> = [
  { id: "chat", icon: MessageSquare },
  { id: "otex", icon: TerminalSquare },
  { id: "vault", icon: ShieldCheck },
  { id: "plans", icon: Crown },
  { id: "plugins", icon: Plug },
  { id: "profile", icon: UserIcon },
  { id: "settings", icon: Settings },
];

const VALID_TABS = new Set<string>(NAV_ICONS.map((n) => n.id));

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "OT";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function OTenLogoMark() {
  return (
    <img
      src="/assets/oten-logo-transparent.png"
      alt="OTen"
      className="w-6 h-6 object-contain select-none shrink-0 dark:brightness-100 brightness-0"
    />
  );
}

function formatCompactCount(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${Math.round(value / 1_000)}k`;
  return String(value);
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

  const initialTab: NavTab =
    initialUi.activeTab && VALID_TABS.has(initialUi.activeTab as string) ? (initialUi.activeTab as NavTab) : "chat";
  const [activeTab, setActiveTab] = useState<NavTab>(initialTab);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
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
  const [theme, setTheme] = useState<"charcoal" | "light">(() =>
    resolveThemeId(initialUi.theme) === "light" ? "light" : "charcoal"
  );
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

  const handleSelectTheme = useCallback((next: "charcoal" | "light") => {
    setTheme(next);
    applyDocumentTheme(next);
    saveUiState({ theme: next });
    if (window.otenDesktop) {
      void window.otenDesktop.updateSettings({ theme: next }).catch(() => {});
    }
  }, []);

  const handleToggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === "light" ? "charcoal" : "light";
      applyDocumentTheme(next);
      saveUiState({ theme: next });
      if (window.otenDesktop) {
        void window.otenDesktop.updateSettings({ theme: next }).catch(() => {});
      }
      return next;
    });
  }, []);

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
      // Cookie preference already applied locally even if offline or unauthenticated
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
    if (!isOwnerAdmin) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "a") {
        e.preventDefault();
        setAdminInitialView("overview");
        setAdminTerminalOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOwnerAdmin]);

  useEffect(() => {
    applyDocumentTheme(theme);
    saveUiState({ theme, defaultLanguage: settings.default_language });
  }, [theme, settings.default_language]);

  useEffect(() => {
    const bridge = window.otenDesktop;
    if (!bridge) return;
    return bridge.onMenuAction((action) => {
      if (action === "open-settings") {
        setActiveTab("settings");
      } else if (action === "toggle-theme") {
        handleToggleTheme();
      } else if (action === "check-updates") {
        void desktop.checkForUpdates();
        setActiveTab("settings");
      } else if (action === "new-chat") {
        setActiveTab("chat");
        if (currentUser) {
          void api.createConversation("New Chat").then((res) => {
            setActiveConversationId(res.conversation.id);
            void refreshConversations();
          }).catch(() => {});
        }
      }
    });
  }, [currentUser, handleToggleTheme, desktop.checkForUpdates]);

  useEffect(() => {
    const onShortcut = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "d") {
        e.preventDefault();
        handleToggleTheme();
      }
      if ((e.ctrlKey || e.metaKey) && e.key === ",") {
        e.preventDefault();
        setActiveTab("settings");
      }
    };
    window.addEventListener("keydown", onShortcut);
    return () => window.removeEventListener("keydown", onShortcut);
  }, [handleToggleTheme]);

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

  const handleCloudConversationDeleted = useCallback(async (id: number) => {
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
  }, [currentUser, firebaseUid, cookieConsent.status]);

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

  const handleCloudConversationCleared = useCallback(async (id: number) => {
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
  }, [currentUser, firebaseUid]);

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
    if (me.user) {
      setCurrentUser(me.user);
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
    ]);
  }, [
    refreshHealthAndSettings,
    refreshConversations,
    refreshDocuments,
    refreshAuditLogs,
  ]);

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
          if (ds.theme === "light" || ds.theme === "charcoal") {
            setTheme(ds.theme);
            applyDocumentTheme(ds.theme);
          }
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
          (snapshotToRestore.messages.length > 0 ||
            snapshotToRestore.conversations.length > 1)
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
    refreshAllWorkspace,
    triggerWorkspaceSync,
  ]);

  useEffect(() => {
    saveUiState({ activeTab, activeConversationId });
  }, [activeTab, activeConversationId]);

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
          setActiveTab("plans");
        } else if (provider === "paypal" && paypalOrderId) {
          await api.capturePayPalOrder(paypalOrderId);
          if (!active) return;
          await refreshSessionQuota();
          setActiveTab("plans");
        }
      } catch {
        if (active) setActiveTab("plans");
      } finally {
        window.history.replaceState({}, "", window.location.pathname);
      }
    })();
    return () => {
      active = false;
    };
  }, [currentUser, refreshSessionQuota]);

  useEffect(() => {
    if (!currentUser) return;
    const syncNow = () => {
      triggerWorkspaceSync().catch(() => {});
    };
    const handleVisibility = () => {
      if (document.visibilityState === "hidden") {
        syncNow();
      }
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

  const handleSelectTab = (tab: NavTab) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
    if (tab === "settings") refreshAuditLogs().catch(() => {});
    if (tab === "plans") refreshSessionQuota().catch(() => {});
  };

  const handleAuthenticated = (payload: {
    token: string;
    user: AuthUser;
    firebaseUid?: string;
  } & QuotaState) => {
    setAuthToken(payload.token);
    if (window.otenDesktop && payload.token) {
      void window.otenDesktop.saveAuthToken(payload.token).catch(() => {});
    }
    if (payload.firebaseUid) setFirebaseUid(payload.firebaseUid);
    setCurrentUser(payload.user);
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
      theme={theme}
      updateState={desktop.updateState}
      onToggleTheme={handleToggleTheme}
      onMinimize={() => void desktop.minimizeWindow()}
      onToggleMaximize={() => void desktop.toggleMaximizeWindow()}
      onClose={() => void desktop.closeWindow()}
      onInstallUpdate={() => void desktop.installUpdate()}
    />
  ) : null;

  if (!authChecked) {
    return (
      <div className="h-screen bg-[var(--j-bg)] oten-ambient text-[var(--j-text)] flex flex-col overflow-hidden">
        {desktopTitleBar}
        <div className="flex-1 min-h-0 flex flex-col items-center justify-center gap-3 text-sm text-[var(--j-text-dim)]">
          <img src="/assets/oten-logo-transparent.png" alt="OTen" className="w-14 h-14 object-contain animate-pulse" />
          <span className="font-display tracking-tight">Loading OTen...</span>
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
            onToggleTheme={handleToggleTheme}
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
        <div className="h-screen bg-[var(--j-bg)] oten-ambient text-[var(--j-text)] flex flex-col overflow-hidden">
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

  const activeNavLabel = uiCopy.nav[activeTab] ?? uiCopy.nav.chat;
  const ActiveTabIcon = NAV_ICONS.find((n) => n.id === activeTab)?.icon ?? MessageSquare;
  const shellDir = settings.default_language === "arabic" ? "rtl" : "ltr";

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[var(--j-bg-sub)]">
      {/* Brand Header */}
      <div
        className={`h-12 border-b border-[var(--j-border)] flex items-center shrink-0 ${
          sidebarCollapsed ? "justify-center px-2" : "justify-between px-3.5 gap-2"
        }`}
      >
        <button
          type="button"
          onClick={() => handleSelectTab("chat")}
          className="flex items-center gap-2 min-w-0 cursor-pointer"
          title="OTen"
        >
          <OTenLogoMark />
          {!sidebarCollapsed && (
            <span className="font-display text-sm font-bold tracking-tight text-[var(--j-text)] whitespace-nowrap">
              OTen
            </span>
          )}
        </button>
        {!sidebarCollapsed && (
          <button
            type="button"
            onClick={() => setSidebarCollapsed(true)}
            title="Collapse sidebar"
            aria-label="Collapse sidebar"
            className="hidden md:flex w-7 h-7 rounded-md items-center justify-center text-[var(--j-text-faint)] hover:text-[var(--j-text)] hover:bg-[var(--j-surface-hover)] shrink-0 cursor-pointer"
          >
            <PanelLeftClose className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Primary Navigation */}
      <nav className="p-2.5 space-y-0.5 flex-1 overflow-y-auto">
        {!sidebarCollapsed && (
          <div className="px-2.5 pb-1.5 pt-1 text-[11px] font-medium text-[var(--j-text-faint)]">
            Workspace
          </div>
        )}
        {NAV_ICONS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelectTab(item.id)}
              title={sidebarCollapsed ? uiCopy.nav[item.id] : undefined}
              className={`w-full flex items-center rounded-lg text-[13px] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                sidebarCollapsed ? "justify-center px-0 py-2" : "gap-2.5 px-2.5 py-2"
              } ${
                active
                  ? "bg-[var(--j-accent-soft)] text-[var(--j-accent-text)] font-semibold"
                  : "text-[var(--j-text-dim)] hover:bg-[var(--j-surface-hover)] hover:text-[var(--j-text)]"
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              {!sidebarCollapsed && <span className="truncate">{uiCopy.nav[item.id]}</span>}
            </button>
          );
        })}

        {sidebarCollapsed && (
          <button
            type="button"
            onClick={() => setSidebarCollapsed(false)}
            title="Expand sidebar"
            aria-label="Expand sidebar"
            className="hidden md:flex w-full justify-center py-2 mt-2 rounded-lg text-[var(--j-text-faint)] hover:text-[var(--j-text)] hover:bg-[var(--j-surface-hover)] cursor-pointer"
          >
            <PanelLeftOpen className="w-4 h-4" />
          </button>
        )}
      </nav>

      {/* Quiet Utility Links + Account Row */}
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

        <div className={`pt-2 mt-1 border-t border-[var(--j-border)] flex items-center ${sidebarCollapsed ? "justify-center" : "justify-between gap-2 px-1"}`}>
          <button
            type="button"
            onClick={() => handleSelectTab("profile")}
            title={sidebarCollapsed ? `${currentUser.name} — View Profile` : "View Profile"}
            className={`flex items-center gap-2 min-w-0 text-start rounded-lg transition-colors hover:bg-[var(--j-surface-hover)] cursor-pointer ${
              sidebarCollapsed ? "p-1" : "flex-1 px-1.5 py-1 -ms-1"
            }`}
          >
            <div
              className="w-7 h-7 rounded-full bg-[var(--j-accent-soft)] text-[var(--j-accent-text)] text-[11px] font-semibold flex items-center justify-center shrink-0"
            >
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
              className="w-7 h-7 rounded-md flex items-center justify-center text-[var(--j-text-faint)] hover:text-red-500 hover:bg-red-500/10 shrink-0 cursor-pointer"
              aria-label="Sign out"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );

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
          onToggleTheme={handleToggleTheme}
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

  return (
    <div dir={shellDir} className="h-screen bg-[var(--j-bg)] text-[var(--j-text)] flex flex-col overflow-hidden">
      {desktop.isDesktop && (
        <TitleBar
          platform={desktop.info?.platform}
          isMaximized={desktop.isMaximized}
          theme={theme}
          updateState={desktop.updateState}
          onToggleTheme={handleToggleTheme}
          onMinimize={() => void desktop.minimizeWindow()}
          onToggleMaximize={() => void desktop.toggleMaximizeWindow()}
          onClose={() => void desktop.closeWindow()}
          onInstallUpdate={() => void desktop.installUpdate()}
        />
      )}
      <div className="flex-1 min-h-0 flex overflow-hidden">
      <SnowfallOverlay enabled={snowEnabled} />
      {/* Desktop Sidebar */}
      <aside
        className={`hidden md:block shrink-0 border-e border-[var(--j-border)] transition-[width] duration-150 ${
          sidebarCollapsed ? "w-[60px]" : "w-[224px]"
        }`}
      >
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 flex md:hidden">
          <div className="w-64 border-e border-[var(--j-border)] h-full shadow-2xl">{sidebarContent}</div>
          <div className="flex-1 bg-black/60 backdrop-blur-xs" onClick={() => setMobileMenuOpen(false)} />
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        {/* Clean Breadcrumb Top Header */}
        <header className="h-12 shrink-0 border-b border-[var(--j-border)] px-3 sm:px-5 flex items-center justify-between gap-4 bg-[var(--j-bg)]">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="md:hidden w-8 h-8 flex items-center justify-center rounded-lg border border-[var(--j-border)] text-[var(--j-text)] shrink-0"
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

          <div className="flex items-center gap-2 text-xs text-[var(--j-text-dim)] shrink-0">
            <button
              type="button"
              onClick={() => handleSelectTab("plans")}
              className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium text-[var(--j-text-dim)] hover:text-[var(--j-text)] whitespace-nowrap cursor-pointer px-2 py-1 rounded-md hover:bg-[var(--j-surface-hover)]"
            >
              <span>{quota.plan === "pro" ? "OTen Pro" : "OTen Standard"}</span>
            </button>
            <span className="hidden">
              {quota.daily_used}/{quota.daily_limit} msg · {formatCompactCount(quota.tokens_used)}/
              {formatCompactCount(quota.tokens_limit)} tok · {quota.images_used}/{quota.images_limit} vis ·{" "}
              {settings.ai_model} · {aiOnline ? uiCopy.aiReady : uiCopy.serverSetupNeeded}
            </span>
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
            <button
              type="button"
              onClick={handleToggleTheme}
              title={theme === "light" ? "Switch to Dark theme" : "Switch to Light theme"}
              aria-label="Toggle theme"
              className="w-8 h-8 rounded-lg text-[var(--j-text-dim)] hover:text-[var(--j-text)] hover:bg-[var(--j-surface-hover)] flex items-center justify-center cursor-pointer"
            >
              {theme === "light" ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>
            {!desktop.isDesktop && <PWAInstallButton />}
          </div>
        </header>

        {/* Active View */}
        <main className="flex-1 flex flex-col min-h-0">
          {activeTab === "chat" && (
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
              onOpenPlugins={() => handleSelectTab("plugins")}
            />
          )}

          {activeTab === "otex" && (
            <OtexCodePanel
              onOpenPlans={() => handleSelectTab("plans")}
              onOpenPlugins={() => handleSelectTab("plugins")}
              onRefreshSession={refreshSessionQuota}
            />
          )}

          {activeTab === "vault" && (
            <PrivateVaultPanel currentUser={currentUser} />
          )}

          {activeTab === "plans" && (
            <PricingPanel
              isAuthenticated={true}
              quota={quota}
              userId={currentUser.id}
              userEmail={currentUser.email}
              onRefreshSession={refreshSessionQuota}
              onOpenOtex={() => handleSelectTab("otex")}
            />
          )}

          {activeTab === "plugins" && (
            <div className="flex-1 overflow-y-auto p-5 lg:p-8 bg-[var(--j-bg)]">
              <div className="max-w-4xl mx-auto">
                <PluginsSection />
              </div>
            </div>
          )}

          {activeTab === "profile" && (
            <ProfileSection
              fallbackUser={{
                name: currentUser.name,
                email: currentUser.email,
                plan: quota.plan,
                created_at: currentUser.created_at,
              }}
              firebaseUid={firebaseUid}
              firebaseCreatedAt={firebaseCreatedAt}
              onProfileUpdated={(updatedName) => {
                setCurrentUser((prev) => (prev ? { ...prev, name: updatedName } : prev));
              }}
              onOpenPlugins={() => handleSelectTab("plugins")}
            />
          )}

          {activeTab === "settings" && (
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
                setActiveConversationId(null);
                setDocuments([]);
                setAuditLogs([]);
                setMobileMenuOpen(false);
              }}
              onOpenAdminTerminal={(view) => openAdminConsole(view || "overview")}
              adminRefreshKey={adminRefreshKey}
              theme={theme}
              onSelectTheme={handleSelectTheme}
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
            />
          )}
        </main>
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
      </div>
    </div>
  );
}
