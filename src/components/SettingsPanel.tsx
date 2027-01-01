import { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Bot,
  Check,
  Clock,
  Cookie,
  CreditCard,
  Crown,
  FileX2,
  Globe,
  History,
  LayoutDashboard,
  Lock,
  LogOut,
  Monitor,
  Plug,
  RefreshCw,
  ScrollText,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Snowflake,
  Trash2,
  User as UserIcon,
  UserX,
  Users,
  Volume2,
  VolumeX,
} from "lucide-react";
import { api } from "../api/client";
import { auth } from "../firebase";
import type { AdminDashboardView } from "./AdminTerminalModal";
import { LEGAL_PAGES, LegalModal, SUPPORT_EMAIL, type LegalPageId } from "./LegalModal";
import { PluginsSection } from "./PluginsSection";
import { PricingPanel } from "./PricingPanel";
import { ProfileSection } from "./ProfileSection";
import { OTEN_EASE } from "./studio/MotionPrimitives";
import type {
  AdminOverview,
  AppSettings,
  AuditLogEntry,
  CookieConsentChoice,
  CookieConsentState,
  ModelOption,
  QuotaState,
  ThemeId,
  UserPlan,
} from "../types";
import type {
  DesktopAppInfoState,
  DesktopSettingsState,
  DesktopUpdateStateView,
} from "../hooks/useDesktop";
import { getUiCopy, LANGUAGE_OPTIONS } from "../utils/i18n";

export type SettingsSectionId =
  | "general"
  | "profile"
  | "apps"
  | "pricing"
  | "privacy"
  | "desktop"
  | "admin";

interface SettingsPanelProps {
  currentUserId: number;
  isAdmin: boolean;
  settings: AppSettings;
  models: ModelOption[];
  keyConfigured: boolean;
  keySource: string;
  auditLogs: AuditLogEntry[];
  onRefreshAuditLogs: () => Promise<void>;
  onSettingsUpdated: () => Promise<void>;
  onTriggerBackupSync: () => Promise<void>;
  onDataCleared?: (scope: "chats" | "files", mode?: "wipe-all" | "retention") => Promise<void>;
  onAccountDeleted?: () => Promise<void>;
  onOpenAdminTerminal?: (view?: AdminDashboardView) => void;
  adminRefreshKey?: number;
  theme?: ThemeId;
  onSelectTheme?: (theme: "charcoal" | "light") => void;
  snowEnabled?: boolean;
  onToggleSnow?: () => void;
  isDesktop?: boolean;
  desktopInfo?: DesktopAppInfoState | null;
  desktopSettings?: DesktopSettingsState | null;
  desktopUpdateState?: DesktopUpdateStateView;
  onUpdateDesktopSettings?: (patch: Partial<DesktopSettingsState>) => Promise<DesktopSettingsState | null>;
  onCheckDesktopUpdates?: () => Promise<DesktopUpdateStateView | null>;
  onInstallDesktopUpdate?: () => Promise<boolean>;
  cookieConsent?: CookieConsentState;
  onUpdateCookieConsent?: (choice: CookieConsentChoice) => Promise<void> | void;
  activeSection?: SettingsSectionId;
  onSelectSection?: (section: SettingsSectionId) => void;
  userProfile: {
    name: string;
    email: string;
    plan?: UserPlan;
    created_at: string;
  };
  quota: QuotaState;
  firebaseUid: string | null;
  firebaseCreatedAt: string | null;
  onProfileUpdated: (username: string) => void;
  onRefreshSession?: () => Promise<void>;
  onOpenOtex?: () => void;
}

interface PrivacySummary {
  conversation_count: number;
  message_count: number;
  document_count: number;
  active_sessions: number;
  data_retention_days: number;
  ephemeral_uploads: boolean;
  is_owner: boolean;
}

const RETENTION_OPTIONS = [
  { value: 0, label: "Manual" },
  { value: 7, label: "7 Days" },
  { value: 30, label: "30 Days" },
  { value: 90, label: "90 Days" },
];

export function SettingsPanel({
  currentUserId,
  isAdmin,
  settings,
  onSettingsUpdated,
  onDataCleared,
  onAccountDeleted,
  onOpenAdminTerminal,
  adminRefreshKey = 0,
  theme = "charcoal",
  onSelectTheme,
  snowEnabled = false,
  onToggleSnow,
  isDesktop = false,
  desktopInfo = null,
  desktopSettings = null,
  desktopUpdateState = { status: "idle" },
  onUpdateDesktopSettings,
  onCheckDesktopUpdates,
  onInstallDesktopUpdate,
  cookieConsent = { status: "unset", updated_at: null },
  onUpdateCookieConsent,
  activeSection: controlledSection,
  onSelectSection,
  userProfile,
  quota,
  firebaseUid,
  firebaseCreatedAt,
  onProfileUpdated,
  onRefreshSession,
  onOpenOtex,
}: SettingsPanelProps) {
  const copy = getUiCopy(settings.default_language);

  const [internalSection, setInternalSection] = useState<SettingsSectionId>(controlledSection || "general");
  useEffect(() => {
    if (controlledSection) setInternalSection(controlledSection);
  }, [controlledSection]);

  const sections = useMemo(() => {
    const base: Array<{
      id: SettingsSectionId;
      label: string;
      description: string;
      icon: typeof SlidersHorizontal;
    }> = [
      {
        id: "general",
        label: "General",
        description: "Language, theme, snow & voice",
        icon: SlidersHorizontal,
      },
      {
        id: "profile",
        label: "Profile",
        description: "Identity & account details",
        icon: UserIcon,
      },
      {
        id: "apps",
        label: "Connected Apps",
        description: "External workspace plugins",
        icon: Plug,
      },
      {
        id: "pricing",
        label: "Pricing & Plans",
        description: "OTen Standard, Pro & Code",
        icon: Crown,
      },
      {
        id: "privacy",
        label: "Privacy & Data",
        description: "Retention, sessions & security",
        icon: ShieldCheck,
      },
    ];
    if (isDesktop && desktopSettings && onUpdateDesktopSettings) {
      base.push({
        id: "desktop",
        label: "Desktop App",
        description: "Tray, startup & updates",
        icon: Monitor,
      });
    }
    if (isAdmin && onOpenAdminTerminal) {
      base.push({
        id: "admin",
        label: "Admin Console",
        description: "Owner controls & live stats",
        icon: Shield,
      });
    }
    return base;
  }, [desktopSettings, isAdmin, isDesktop, onOpenAdminTerminal, onUpdateDesktopSettings]);

  const resolvedSection: SettingsSectionId = sections.some((s) => s.id === (controlledSection ?? internalSection))
    ? (controlledSection ?? internalSection)
    : "general";

  const handleChangeSection = useCallback(
    (next: SettingsSectionId) => {
      setInternalSection(next);
      onSelectSection?.(next);
    },
    [onSelectSection]
  );

  const [privacySummary, setPrivacySummary] = useState<PrivacySummary | null>(null);
  const [privacyBusy, setPrivacyBusy] = useState<string | null>(null);
  const [privacyNotice, setPrivacyNotice] = useState<{ text: string; tone: "ok" | "err" } | null>(null);
  const [confirmAction, setConfirmAction] = useState<"chats" | "files" | "account" | null>(null);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");

  const [legalOpen, setLegalOpen] = useState(false);
  const [legalPage, setLegalPage] = useState<LegalPageId>("privacy");

  const [adminUnlocked, setAdminUnlocked] = useState(false);
  const [adminName, setAdminName] = useState<string | null>(null);
  const [adminOverview, setAdminOverview] = useState<AdminOverview | null>(null);
  const [adminLoading, setAdminLoading] = useState(false);
  const [adminError, setAdminError] = useState("");
  const [backendDraft, setBackendDraft] = useState(desktopSettings?.backendUrl || "");
  const [backendSavedMsg, setBackendSavedMsg] = useState("");
  const [quickBusy, setQuickBusy] = useState<"lang" | "tts" | null>(null);
  const [quickNotice, setQuickNotice] = useState<string | null>(null);

  useEffect(() => {
    if (desktopSettings?.backendUrl) {
      setBackendDraft(desktopSettings.backendUrl);
    }
  }, [desktopSettings?.backendUrl]);

  const openLegal = (id: LegalPageId) => {
    setLegalPage(id);
    setLegalOpen(true);
  };

  const flashPrivacy = useCallback((text: string, tone: "ok" | "err" = "ok") => {
    setPrivacyNotice({ text, tone });
    window.setTimeout(() => {
      setPrivacyNotice((prev) => (prev?.text === text ? null : prev));
    }, 3200);
  }, []);

  const loadPrivacySummary = useCallback(async () => {
    try {
      const s = await api.privacy.getSummary();
      setPrivacySummary(s);
    } catch {
      setPrivacySummary(null);
    }
  }, []);

  useEffect(() => {
    void loadPrivacySummary();
  }, [loadPrivacySummary]);

  const handleUpdatePreferences = async (patch: {
    data_retention_days?: number;
    ephemeral_uploads?: boolean;
  }) => {
    setPrivacyBusy("prefs");
    try {
      const res = await api.privacy.updatePreferences(patch);
      setPrivacySummary((prev) =>
        prev
          ? {
              ...prev,
              data_retention_days: res.data_retention_days,
              ephemeral_uploads: res.ephemeral_uploads,
            }
          : prev
      );
      await loadPrivacySummary();
      await onDataCleared?.("chats", "retention");
      await onDataCleared?.("files", "retention");
      flashPrivacy("Privacy preference saved.");
    } catch (err) {
      flashPrivacy(err instanceof Error ? err.message : "Failed to save preference.", "err");
    } finally {
      setPrivacyBusy(null);
    }
  };

  const handleRevokeOtherSessions = async () => {
    setPrivacyBusy("sessions");
    try {
      const res = await api.privacy.revokeOtherSessions();
      await loadPrivacySummary();
      flashPrivacy(
        res.revoked_count > 0
          ? `Signed out ${res.revoked_count} other active session${res.revoked_count === 1 ? "" : "s"}.`
          : "No other active sessions found."
      );
    } catch (err) {
      flashPrivacy(err instanceof Error ? err.message : "Failed to revoke sessions.", "err");
    } finally {
      setPrivacyBusy(null);
    }
  };

  const handleConfirmDelete = async (scope: "chats" | "files") => {
    setPrivacyBusy(scope);
    try {
      if (scope === "chats") {
        const res = await api.privacy.deleteAllConversations();
        await onDataCleared?.("chats", "wipe-all");
        flashPrivacy(`Deleted ${res.deleted_conversations} conversation${res.deleted_conversations === 1 ? "" : "s"}.`);
      } else {
        const res = await api.privacy.deleteAllFiles();
        await onDataCleared?.("files", "wipe-all");
        flashPrivacy(`Deleted ${res.deleted_files} uploaded file${res.deleted_files === 1 ? "" : "s"}.`);
      }
      setConfirmAction(null);
      await loadPrivacySummary();
    } catch (err) {
      flashPrivacy(err instanceof Error ? err.message : "Failed to delete data.", "err");
    } finally {
      setPrivacyBusy(null);
    }
  };

  const handleDeleteAccount = async () => {
    if (deleteConfirmText.trim().toUpperCase() !== "DELETE") {
      flashPrivacy("Please type DELETE to confirm account deletion.", "err");
      return;
    }
    setPrivacyBusy("account");
    try {
      await api.privacy.deleteAccount("DELETE");
      setConfirmAction(null);
      setDeleteConfirmText("");
      await onAccountDeleted?.();
    } catch (err) {
      flashPrivacy(err instanceof Error ? err.message : "Failed to delete account.", "err");
      setPrivacyBusy(null);
    }
  };

  const loadAdminStatus = useCallback(async () => {
    if (!isAdmin) return;
    setAdminLoading(true);
    setAdminError("");
    try {
      const fbToken = await auth.currentUser?.getIdToken().catch(() => "");
      const st = await api.adminConsole.getAuthStatus(fbToken || undefined);
      setAdminUnlocked(st.unlocked);
      setAdminName(st.admin_name);
      if (st.unlocked) {
        const ov = await api.adminConsole.getOverview();
        setAdminOverview(ov);
      } else {
        setAdminOverview(null);
      }
    } catch (err) {
      setAdminUnlocked(false);
      setAdminOverview(null);
      setAdminError(err instanceof Error ? err.message : "Could not check admin status.");
    } finally {
      setAdminLoading(false);
    }
  }, [isAdmin]);

  const handleLockAdmin = async () => {
    if (!isAdmin) return;
    setAdminLoading(true);
    try {
      await api.adminConsole.logout();
      setAdminUnlocked(false);
      setAdminName(null);
      setAdminOverview(null);
    } finally {
      setAdminLoading(false);
    }
  };

  useEffect(() => {
    if (!isAdmin) return;
    void loadAdminStatus();
  }, [isAdmin, adminRefreshKey, loadAdminStatus]);

  const activeRetention = privacySummary?.data_retention_days ?? 0;
  const ephemeralUploads = Boolean(privacySummary?.ephemeral_uploads);
  const isOwnerAccount = isAdmin || Boolean(privacySummary?.is_owner);

  return (
    <div className="flex-1 min-h-0 flex flex-col md:flex-row bg-transparent overflow-hidden oten-slow-fade">
      {/* Left Category Navigation Rail */}
      <aside className="md:w-64 shrink-0 border-b md:border-b-0 md:border-r border-[var(--j-border)] bg-[var(--j-bg-sub)]/40 p-3.5 sm:p-4 flex flex-col gap-3.5">
        <div className="px-1.5">
          <h1 className="font-display text-xl font-bold tracking-tight oten-silver-text">
            {copy.settings.title}
          </h1>
          <p className="text-[11px] text-[var(--j-text-faint)] mt-0.5 leading-relaxed">
            Each workspace area organized separately.
          </p>
        </div>

        {/* Category Tabs (Horizontal scroll on mobile, vertical list on md+) */}
        <nav
          aria-label="Settings sections"
          className="flex md:flex-col gap-1 overflow-x-auto md:overflow-x-visible pb-1 md:pb-0 no-scrollbar"
        >
          {sections.map((section) => {
            const Icon = section.icon;
            const active = resolvedSection === section.id;
            return (
              <button
                key={section.id}
                type="button"
                onClick={() => handleChangeSection(section.id)}
                className={`relative flex items-center gap-3 px-3 py-2.5 rounded-xl text-start transition-colors shrink-0 md:w-full cursor-pointer ${
                  active
                    ? "text-[var(--j-text)]"
                    : "text-[var(--j-text-dim)] hover:text-[var(--j-text)] hover:bg-[var(--j-surface-hover)]"
                }`}
              >
                {active && (
                  <motion.div
                    layoutId="settings-section-active"
                    transition={{ type: "spring", stiffness: 360, damping: 32 }}
                    className="absolute inset-0 rounded-xl bg-[var(--j-surface-active)] border border-[var(--j-border-strong)]"
                  />
                )}
                <Icon
                  className={`relative z-10 w-4 h-4 shrink-0 ${
                    active ? "text-[var(--j-accent-text)]" : ""
                  }`}
                />
                <span className="relative z-10 min-w-0">
                  <span className="block text-xs font-semibold whitespace-nowrap">{section.label}</span>
                  <span className="hidden md:block text-[11px] text-[var(--j-text-faint)] truncate">
                    {section.description}
                  </span>
                </span>
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Right Dedicated Content Stage */}
      <div className="flex-1 min-w-0 overflow-y-auto p-5 lg:p-8">
        <div className="max-w-5xl mx-auto">
          <AnimatePresence mode="wait">
            {resolvedSection === "general" && (
              <motion.div
                key="settings-general"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.22, ease: OTEN_EASE }}
                className="max-w-3xl space-y-6"
              >
                <div>
                  <h2 className="font-display text-xl font-bold tracking-tight oten-silver-text">
                    General Preferences
                  </h2>
                  <p className="text-xs sm:text-sm text-[var(--j-text-dim)] mt-1 leading-relaxed">
                    {copy.settings.subtitle}
                  </p>
                </div>

                {/* Language, Appearance, Ambient Snow, Voice Readout */}
                <div className="rounded-2xl oten-glass-elevated p-5 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="text-sm font-semibold text-[var(--j-text)]">Workspace Experience</div>
                      <div className="text-xs text-[var(--j-text-dim)]">
                        Customize language, ambient snow, and voice output.
                      </div>
                    </div>
                    {quickNotice && (
                      <span className="text-[11px] font-medium text-emerald-400">{quickNotice}</span>
                    )}
                  </div>

                  <div className="grid sm:grid-cols-3 gap-3">
                    {/* Interface Language */}
                    <div className="rounded-xl border border-[var(--j-border)] bg-[var(--j-bg)] p-3.5 space-y-2">
                      <div className="text-xs font-semibold text-[var(--j-text)] flex items-center gap-1.5">
                        <Globe className="w-3.5 h-3.5 text-[var(--j-accent-text)]" />
                        <span>Interface Language</span>
                      </div>
                      <select
                        aria-label="Interface Language"
                        disabled={quickBusy === "lang"}
                        value={settings.default_language}
                        onChange={async (e) => {
                          const nextLang = e.target.value as typeof settings.default_language;
                          setQuickBusy("lang");
                          setQuickNotice(null);
                          try {
                            await api.updateSettings({ default_language: nextLang });
                            await onSettingsUpdated();
                            setQuickNotice("Language updated");
                          } catch {
                            setQuickNotice("Could not update language");
                          } finally {
                            setQuickBusy(null);
                          }
                        }}
                        className="w-full h-9 rounded-lg border border-[var(--j-border)] bg-[var(--j-surface)] px-2.5 text-xs font-medium text-[var(--j-text)] outline-none focus:border-[var(--j-border-strong)] disabled:opacity-60 cursor-pointer"
                      >
                        {LANGUAGE_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Ambient Snow */}
                    <div className="rounded-xl border border-[var(--j-border)] bg-[var(--j-bg)] p-3.5 space-y-2">
                      <div className="text-xs font-semibold text-[var(--j-text)] flex items-center gap-1.5">
                        <Snowflake className="w-3.5 h-3.5 text-[var(--j-accent-text)]" />
                        <span>Ambient Snow</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onToggleSnow?.()}
                        aria-pressed={snowEnabled}
                        className={`w-full h-9 px-3 rounded-lg border text-xs font-medium flex items-center justify-between cursor-pointer transition-colors ${
                          snowEnabled
                            ? "bg-[var(--j-accent)] text-[var(--j-accent-fg)] border-[var(--j-accent)]"
                            : "bg-[var(--j-surface)] text-[var(--j-text-dim)] border-[var(--j-border)] hover:text-[var(--j-text)]"
                        }`}
                      >
                        <span>{snowEnabled ? "Enabled" : "Off"}</span>
                        <span className="font-mono text-[11px]">Toggle</span>
                      </button>
                    </div>

                    {/* Voice Readout */}
                    <div className="rounded-xl border border-[var(--j-border)] bg-[var(--j-bg)] p-3.5 space-y-2">
                      <div className="text-xs font-semibold text-[var(--j-text)] flex items-center gap-1.5">
                        {settings.tts_enabled ? (
                          <Volume2 className="w-3.5 h-3.5 text-[var(--j-accent-text)]" />
                        ) : (
                          <VolumeX className="w-3.5 h-3.5 text-[var(--j-accent-text)]" />
                        )}
                        <span>Voice Readout</span>
                      </div>
                      <button
                        type="button"
                        disabled={quickBusy === "tts"}
                        aria-pressed={settings.tts_enabled}
                        onClick={async () => {
                          const nextTts = !settings.tts_enabled;
                          setQuickBusy("tts");
                          setQuickNotice(null);
                          try {
                            await api.updateSettings({ tts_enabled: nextTts });
                            await onSettingsUpdated();
                            setQuickNotice(nextTts ? "Voice readout enabled" : "Voice readout off");
                          } catch {
                            setQuickNotice("Could not update voice setting");
                          } finally {
                            setQuickBusy(null);
                          }
                        }}
                        className={`w-full h-9 px-3 rounded-lg border text-xs font-medium flex items-center justify-between cursor-pointer transition-colors disabled:opacity-60 ${
                          settings.tts_enabled
                            ? "bg-[var(--j-accent)] text-[var(--j-accent-fg)] border-[var(--j-accent)]"
                            : "bg-[var(--j-surface)] text-[var(--j-text-dim)] border-[var(--j-border)] hover:text-[var(--j-text)]"
                        }`}
                      >
                        <span>{settings.tts_enabled ? "Voice Readout On" : "Voice Readout Off"}</span>
                        <span className="font-mono text-[11px]">Toggle</span>
                      </button>
                    </div>
                  </div>

                  <div className="text-[11px] text-[var(--j-text-faint)]">
                    Theme shortcut: Ctrl/Cmd + Shift + D. Language &amp; voice preferences sync with your account.
                  </div>
                </div>

                {/* Legal & Support */}
                <div className="rounded-2xl oten-panel border border-[var(--j-border)] p-4 sm:p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--j-text)]">
                      <Lock className="w-3.5 h-3.5 text-[var(--j-accent-text)]" />
                      <span>Legal &amp; Support</span>
                    </div>
                    <a
                      href={`mailto:${SUPPORT_EMAIL}`}
                      className="text-[11px] font-mono text-[var(--j-text-dim)] hover:text-[var(--j-text)] underline underline-offset-2"
                    >
                      {SUPPORT_EMAIL}
                    </a>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {LEGAL_PAGES.map((item) => {
                      const Icon = item.icon;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => openLegal(item.id)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--j-border)] bg-[var(--j-bg)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--j-text-dim)] hover:text-[var(--j-text)] hover:bg-[var(--j-surface-hover)] hover:border-[var(--j-border-strong)] transition-colors whitespace-nowrap cursor-pointer"
                        >
                          <Icon className="w-3 h-3 shrink-0" />
                          <span>{item.shortLabel}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </motion.div>
            )}

            {resolvedSection === "profile" && (
              <motion.div
                key="settings-profile"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.22, ease: OTEN_EASE }}
              >
                <ProfileSection
                  embedded
                  fallbackUser={userProfile}
                  firebaseUid={firebaseUid}
                  firebaseCreatedAt={firebaseCreatedAt}
                  onProfileUpdated={onProfileUpdated}
                  onOpenPlugins={() => handleChangeSection("apps")}
                />
              </motion.div>
            )}

            {resolvedSection === "apps" && (
              <motion.div
                key="settings-apps"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.22, ease: OTEN_EASE }}
                className="max-w-4xl"
              >
                <PluginsSection embedded />
              </motion.div>
            )}

            {resolvedSection === "pricing" && (
              <motion.div
                key="settings-pricing"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.22, ease: OTEN_EASE }}
              >
                <PricingPanel
                  embedded
                  isAuthenticated={true}
                  quota={quota}
                  userId={currentUserId}
                  userEmail={userProfile.email}
                  onRefreshSession={onRefreshSession}
                  onOpenOtex={onOpenOtex}
                />
              </motion.div>
            )}

            {resolvedSection === "privacy" && (
              <motion.div
                key="settings-privacy"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.22, ease: OTEN_EASE }}
                className="max-w-4xl space-y-6"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="font-display text-xl font-bold tracking-tight oten-silver-text">
                      Privacy &amp; Data
                    </h2>
                    <p className="text-xs sm:text-sm text-[var(--j-text-dim)] mt-1">
                      Control your chats, retention period, uploaded files, active sessions, and account deletion.
                    </p>
                  </div>
                  {privacyNotice && (
                    <span
                      className={`inline-flex items-center gap-1 text-xs font-medium ${
                        privacyNotice.tone === "ok" ? "text-emerald-400" : "text-rose-400"
                      }`}
                    >
                      {privacyNotice.tone === "ok" && <Check className="w-3.5 h-3.5" />}
                      {privacyNotice.text}
                    </span>
                  )}
                </div>

                {/* Account Data Summary */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {[
                    { label: "Conversations", value: privacySummary?.conversation_count ?? "—" },
                    { label: "Messages", value: privacySummary?.message_count ?? "—" },
                    { label: "Uploaded Files", value: privacySummary?.document_count ?? "—" },
                    { label: "Active Sessions", value: privacySummary?.active_sessions ?? "—" },
                  ].map((item) => (
                    <div
                      key={item.label}
                      className="rounded-xl border border-[var(--j-border)] bg-[var(--j-surface)] px-3.5 py-2.5 space-y-0.5"
                    >
                      <div className="text-[11px] text-[var(--j-text-faint)] truncate">{item.label}</div>
                      <div className="text-lg font-semibold font-mono tabular-nums text-[var(--j-text)]">
                        {item.value}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Automatic Cleanup & Ephemeral Uploads */}
                <div className="divide-y divide-[var(--j-border)] rounded-2xl oten-glass-elevated overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--j-text)]">
                        <Clock className="w-3.5 h-3.5 text-[var(--j-text-dim)]" />
                        <span>Automatic Data Cleanup</span>
                      </div>
                      <div className="text-[11px] text-[var(--j-text-dim)] mt-0.5">
                        Automatically delete chats and uploaded files older than the selected period.
                      </div>
                    </div>
                    <div className="flex items-center gap-1 bg-[var(--j-bg)] p-1 rounded-lg border border-[var(--j-border)] shrink-0">
                      {RETENTION_OPTIONS.map((opt) => {
                        const selected = activeRetention === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            disabled={privacyBusy !== null}
                            onClick={() => void handleUpdatePreferences({ data_retention_days: opt.value })}
                            className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap ${
                              selected
                                ? "bg-white text-black"
                                : "text-[var(--j-text-dim)] hover:text-[var(--j-text)]"
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[var(--j-text)]">Temporary File Uploads (24h)</div>
                      <div className="text-[11px] text-[var(--j-text-dim)] mt-0.5">
                        Avoid storing uploaded files permanently — auto-delete files 24 hours after upload.
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={ephemeralUploads}
                      disabled={privacyBusy !== null}
                      onClick={() => void handleUpdatePreferences({ ephemeral_uploads: !ephemeralUploads })}
                      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors cursor-pointer disabled:opacity-50 ${
                        ephemeralUploads
                          ? "bg-white border-white"
                          : "bg-[var(--j-bg)] border-[var(--j-border-strong)]"
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 rounded-full transition-transform ${
                          ephemeralUploads ? "translate-x-6 bg-black" : "translate-x-1 bg-[var(--j-text-dim)]"
                        }`}
                      />
                    </button>
                  </div>

                  {onUpdateCookieConsent && (
                    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--j-text)]">
                          <Cookie className="w-3.5 h-3.5 text-[var(--j-text-dim)]" />
                          <span>Cookie Consent</span>
                          <span className="text-[11px] font-normal text-[var(--j-text-faint)]">
                            ·{" "}
                            {cookieConsent.status === "all"
                              ? "All cookies accepted"
                              : cookieConsent.status === "essential"
                                ? "Essential cookies only"
                                : "Not set"}
                          </span>
                        </div>
                        <div className="text-[11px] text-[var(--j-text-dim)] mt-0.5">
                          Essential login &amp; security cookies stay active. Optional cookies cover UI drafts, snow toggle, and local snapshot caching.{" "}
                          <button
                            type="button"
                            onClick={() => openLegal("cookies")}
                            className="text-[var(--j-text)] underline underline-offset-2 cursor-pointer"
                          >
                            Cookie Policy
                          </button>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 bg-[var(--j-bg)] p-1 rounded-lg border border-[var(--j-border)] shrink-0">
                        <button
                          type="button"
                          disabled={privacyBusy !== null}
                          onClick={async () => {
                            setPrivacyBusy("cookies");
                            try {
                              await onUpdateCookieConsent("essential");
                              flashPrivacy("Saved: Essential cookies only.");
                            } catch (err) {
                              flashPrivacy(err instanceof Error ? err.message : "Failed to save preference.", "err");
                            } finally {
                              setPrivacyBusy(null);
                            }
                          }}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap ${
                            cookieConsent.status === "essential"
                              ? "bg-[var(--j-accent)] text-[var(--j-accent-fg)]"
                              : "text-[var(--j-text-dim)] hover:text-[var(--j-text)]"
                          }`}
                        >
                          Essential Only
                        </button>
                        <button
                          type="button"
                          disabled={privacyBusy !== null}
                          onClick={async () => {
                            setPrivacyBusy("cookies");
                            try {
                              await onUpdateCookieConsent("all");
                              flashPrivacy("Saved: All cookies accepted.");
                            } catch (err) {
                              flashPrivacy(err instanceof Error ? err.message : "Failed to save preference.", "err");
                            } finally {
                              setPrivacyBusy(null);
                            }
                          }}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap ${
                            cookieConsent.status === "all"
                              ? "bg-[var(--j-accent)] text-[var(--j-accent-fg)]"
                              : "text-[var(--j-text-dim)] hover:text-[var(--j-text)]"
                          }`}
                        >
                          Accept All
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Data Controls */}
                <div className="divide-y divide-[var(--j-border)] rounded-2xl oten-panel border border-[var(--j-border)] overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[var(--j-text)]">Sign Out Other Sessions</div>
                      <div className="text-[11px] text-[var(--j-text-dim)]">
                        Keep this device signed in and revoke access on all other browsers/devices.
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={privacyBusy !== null}
                      onClick={() => void handleRevokeOtherSessions()}
                      className="h-8 inline-flex items-center gap-1.5 px-3 rounded-lg border border-[var(--j-border)] bg-[var(--j-surface)] text-xs font-medium text-[var(--j-text)] hover:bg-[var(--j-surface-hover)] disabled:opacity-50 whitespace-nowrap cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>{privacyBusy === "sessions" ? "Revoking..." : "Sign Out Others"}</span>
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[var(--j-text)]">Delete All Conversations</div>
                      <div className="text-[11px] text-[var(--j-text-dim)]">
                        Permanently remove all your saved chats and messages from this account.
                      </div>
                    </div>
                    {confirmAction === "chats" ? (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={privacyBusy !== null}
                          onClick={() => setConfirmAction(null)}
                          className="h-8 px-2.5 rounded-lg border border-[var(--j-border)] bg-[var(--j-surface)] text-xs text-[var(--j-text-dim)] hover:text-[var(--j-text)] cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={privacyBusy !== null}
                          onClick={() => void handleConfirmDelete("chats")}
                          className="h-8 px-3 rounded-lg bg-rose-600 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50 cursor-pointer"
                        >
                          {privacyBusy === "chats" ? "Deleting..." : "Confirm Delete"}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={privacyBusy !== null}
                        onClick={() => setConfirmAction("chats")}
                        className="h-8 inline-flex items-center gap-1.5 px-3 rounded-lg border border-rose-500/30 bg-rose-500/10 text-xs font-medium text-rose-300 hover:bg-rose-500/20 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete Chats</span>
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[var(--j-text)]">Delete All Uploaded Files</div>
                      <div className="text-[11px] text-[var(--j-text-dim)]">
                        Permanently remove all documents and images you uploaded.
                      </div>
                    </div>
                    {confirmAction === "files" ? (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={privacyBusy !== null}
                          onClick={() => setConfirmAction(null)}
                          className="h-8 px-2.5 rounded-lg border border-[var(--j-border)] bg-[var(--j-surface)] text-xs text-[var(--j-text-dim)] hover:text-[var(--j-text)] cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={privacyBusy !== null}
                          onClick={() => void handleConfirmDelete("files")}
                          className="h-8 px-3 rounded-lg bg-rose-600 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50 cursor-pointer"
                        >
                          {privacyBusy === "files" ? "Deleting..." : "Confirm Delete"}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={privacyBusy !== null || (privacySummary?.document_count ?? 0) === 0}
                        onClick={() => setConfirmAction("files")}
                        className="h-8 inline-flex items-center gap-1.5 px-3 rounded-lg border border-rose-500/30 bg-rose-500/10 text-xs font-medium text-rose-300 hover:bg-rose-500/20 disabled:opacity-40 whitespace-nowrap cursor-pointer"
                      >
                        <FileX2 className="w-3.5 h-3.5" />
                        <span>Delete Files</span>
                      </button>
                    )}
                  </div>

                  {!isOwnerAccount && (
                    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-rose-300">Delete Account</div>
                        <div className="text-[11px] text-[var(--j-text-dim)]">
                          Permanently erase your account and all associated data. This cannot be undone.
                        </div>
                      </div>
                      {confirmAction === "account" ? (
                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          <input
                            type="text"
                            value={deleteConfirmText}
                            onChange={(e) => setDeleteConfirmText(e.target.value)}
                            placeholder="Type DELETE"
                            className="h-8 w-28 rounded-lg border border-rose-500/40 bg-[var(--j-surface)] px-2.5 text-xs text-[var(--j-text)] placeholder:text-[var(--j-text-faint)] outline-none focus:border-rose-400"
                          />
                          <button
                            type="button"
                            disabled={privacyBusy !== null}
                            onClick={() => {
                              setConfirmAction(null);
                              setDeleteConfirmText("");
                            }}
                            className="h-8 px-2.5 rounded-lg border border-[var(--j-border)] bg-[var(--j-surface)] text-xs text-[var(--j-text-dim)] hover:text-[var(--j-text)] cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={privacyBusy !== null || deleteConfirmText.trim().toUpperCase() !== "DELETE"}
                            onClick={() => void handleDeleteAccount()}
                            className="h-8 px-3 rounded-lg bg-rose-600 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-40 cursor-pointer"
                          >
                            {privacyBusy === "account" ? "Deleting..." : "Confirm"}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={privacyBusy !== null}
                          onClick={() => setConfirmAction("account")}
                          className="h-8 inline-flex items-center gap-1.5 px-3 rounded-lg border border-rose-500/40 bg-rose-500/10 text-xs font-medium text-rose-300 hover:bg-rose-500/20 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                        >
                          <UserX className="w-3.5 h-3.5" />
                          <span>Delete Account</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* AI Privacy & Platform Security Guarantees */}
                <div className="rounded-2xl oten-panel border border-[var(--j-border)] p-5 space-y-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-sm font-semibold text-[var(--j-text)]">
                      <Bot className="w-4 h-4 text-[var(--j-accent-text)]" />
                      <span>AI Privacy &amp; Platform Security</span>
                    </div>
                    <p className="text-xs text-[var(--j-text-dim)]">
                      Built-in safeguards active automatically across every account.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="rounded-xl border border-[var(--j-border)] bg-[var(--j-bg)] p-4 space-y-2.5">
                      <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--j-text-dim)]">
                        AI Privacy
                      </div>
                      <ul className="space-y-2 text-xs text-[var(--j-text-dim)]">
                        {[
                          "Private chats are not used for model training",
                          "System instructions & developer prompts stay server-side",
                          "API keys are never exposed to your browser",
                          "Conversations are strictly isolated per user (no public profiles)",
                          "Uploaded files respect your retention & 24h cleanup settings",
                        ].map((item) => (
                          <li key={item} className="flex items-start gap-2">
                            <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="rounded-xl border border-[var(--j-border)] bg-[var(--j-bg)] p-4 space-y-2.5">
                      <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--j-text-dim)]">
                        Security Controls
                      </div>
                      <ul className="space-y-2 text-xs text-[var(--j-text-dim)]">
                        {[
                          "HTTPS / HSTS & security headers enforced",
                          "Salted scrypt password hashing & expiring sessions",
                          "Rate limiting & brute-force sign-in protection",
                          "CSRF origin checks, XSS-safe rendering & parameterized SQL",
                          "Strict file upload extension & path confinement checks",
                        ].map((item) => (
                          <li key={item} className="flex items-start gap-2">
                            <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}

            {resolvedSection === "desktop" && isDesktop && desktopSettings && onUpdateDesktopSettings && (
              <motion.div
                key="settings-desktop"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.22, ease: OTEN_EASE }}
                className="max-w-3xl space-y-6"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="font-display text-xl font-bold tracking-tight oten-silver-text">
                        OTen Desktop
                      </h2>
                      {desktopInfo && (
                        <span className="text-[11px] font-mono text-[var(--j-text-faint)]">
                          v{desktopInfo.version} · {desktopInfo.platform}
                          {desktopInfo.installerType && desktopInfo.installerType !== "dev"
                            ? ` · ${desktopInfo.installerType.toUpperCase()}`
                            : ""}
                        </span>
                      )}
                    </div>
                    <p className="text-xs sm:text-sm text-[var(--j-text-dim)] mt-1">
                      Native window behavior, notifications, remote backend URL, and{" "}
                      {desktopInfo?.updateMode === "manual"
                        ? "manual updates (use the .exe NSIS installer for automatic updates)."
                        : "automatic updates."}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {desktopUpdateState.status === "downloaded" &&
                    desktopUpdateState.updateMode !== "manual" ? (
                      <button
                        type="button"
                        onClick={() => void onInstallDesktopUpdate?.()}
                        className="h-8 px-3 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-500 cursor-pointer"
                      >
                        Restart &amp; Update
                      </button>
                    ) : desktopUpdateState.status === "available" &&
                      desktopUpdateState.updateMode === "manual" &&
                      desktopUpdateState.releaseUrl ? (
                      <button
                        type="button"
                        onClick={() => void window.otenDesktop?.openExternal(desktopUpdateState.releaseUrl!)}
                        className="h-8 px-3 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-500 cursor-pointer"
                      >
                        Download Update
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={desktopUpdateState.status === "checking" || desktopUpdateState.status === "downloading"}
                        onClick={() => void onCheckDesktopUpdates?.()}
                        className="h-8 px-3 rounded-lg border border-[var(--j-border)] bg-[var(--j-surface)] text-xs font-medium text-[var(--j-text)] hover:bg-[var(--j-surface-hover)] disabled:opacity-50 cursor-pointer"
                      >
                        {desktopUpdateState.status === "checking" ? "Checking..." : "Check for Updates"}
                      </button>
                    )}
                  </div>
                </div>

                {desktopUpdateState.message && (
                  <p className="text-xs text-[var(--j-text-dim)]">{desktopUpdateState.message}</p>
                )}

                <div className="divide-y divide-[var(--j-border)] rounded-2xl oten-glass-elevated overflow-hidden">
                  {(
                    [
                      {
                        key: "notificationsEnabled",
                        title: "Desktop Notifications",
                        desc: "Notify when an AI response finishes while OTen is in the background.",
                        value: desktopSettings.notificationsEnabled,
                      },
                      {
                        key: "minimizeToTray",
                        title: "Minimize to System Tray",
                        desc: "Keep OTen running in the tray when closing the window (Ctrl/Cmd + Shift + O to toggle).",
                        value: desktopSettings.minimizeToTray,
                      },
                      {
                        key: "launchAtLogin",
                        title: "Launch at Login",
                        desc: "Start OTen automatically when you sign in to your computer.",
                        value: desktopSettings.launchAtLogin,
                      },
                    ] as const
                  ).map((item) => (
                    <div key={item.key} className="flex items-center justify-between gap-3 px-4 py-3.5">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[var(--j-text)]">{item.title}</div>
                        <div className="text-[11px] text-[var(--j-text-dim)]">{item.desc}</div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={item.value}
                        onClick={() => void onUpdateDesktopSettings({ [item.key]: !item.value })}
                        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
                          item.value
                            ? "bg-[var(--j-accent)] border-[var(--j-accent)]"
                            : "bg-[var(--j-surface)] border-[var(--j-border-strong)]"
                        }`}
                      >
                        <span
                          className={`inline-block h-4 w-4 rounded-full transition-transform ${
                            item.value ? "translate-x-6 bg-[var(--j-accent-fg)]" : "translate-x-1 bg-[var(--j-text-dim)]"
                          }`}
                        />
                      </button>
                    </div>
                  ))}

                  <div className="px-4 py-3.5 space-y-2">
                    <div>
                      <div className="text-xs font-semibold text-[var(--j-text)]">Remote HTTPS Backend URL</div>
                      <div className="text-[11px] text-[var(--j-text-dim)]">
                        All AI calls, API keys, and privacy rules remain protected on this server.
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="url"
                        value={backendDraft}
                        onChange={(e) => setBackendDraft(e.target.value)}
                        placeholder="https://..."
                        className="flex-1 min-w-[220px] h-8 rounded-lg border border-[var(--j-border)] bg-[var(--j-surface)] px-2.5 text-xs font-mono text-[var(--j-text)] outline-none focus:border-[var(--j-border-strong)]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          void onUpdateDesktopSettings({ backendUrl: backendDraft }).then((res) => {
                            if (res) {
                              setBackendSavedMsg("Saved. Restart OTen Desktop to apply a new backend URL.");
                              window.setTimeout(() => setBackendSavedMsg(""), 4000);
                            }
                          });
                        }}
                        className="h-8 px-3 rounded-lg bg-[var(--j-accent)] text-[var(--j-accent-fg)] text-xs font-semibold hover:bg-[var(--j-accent-hover)] cursor-pointer"
                      >
                        Save URL
                      </button>
                    </div>
                    {backendSavedMsg && <p className="text-[11px] text-emerald-400">{backendSavedMsg}</p>}
                  </div>
                </div>
              </motion.div>
            )}

            {resolvedSection === "admin" && isAdmin && onOpenAdminTerminal && (
              <motion.div
                key="settings-admin"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.22, ease: OTEN_EASE }}
                className="max-w-4xl space-y-6"
              >
                <div>
                  <h2 className="font-display text-xl font-bold tracking-tight oten-silver-text">
                    Admin Console
                  </h2>
                  <p className="text-xs sm:text-sm text-[var(--j-text-dim)] mt-1">
                    Owner only · hidden from all regular users.
                  </p>
                </div>

                <div className="rounded-2xl oten-glass-elevated p-5 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 text-sm font-semibold text-[var(--j-text)]">
                        <Shield className="w-4 h-4 text-[var(--j-accent-text)]" />
                        <span>{adminUnlocked ? `Unlocked as ${adminName || "Admin"}` : "Admin Console Locked"}</span>
                      </div>
                      <p className="text-xs text-[var(--j-text-dim)]">
                        {adminUnlocked
                          ? "Shortcut: Ctrl + Shift + A"
                          : "Locked with Admin Name & Password. Only your owner account can view or unlock this panel."}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {adminUnlocked ? (
                        <>
                          <button
                            type="button"
                            disabled={adminLoading}
                            onClick={() => void loadAdminStatus()}
                            title="Refresh overview"
                            aria-label="Refresh overview"
                            className="h-9 w-9 inline-flex items-center justify-center rounded-xl border border-[var(--j-border)] bg-[var(--j-surface)] text-[var(--j-text-dim)] hover:text-[var(--j-text)] hover:bg-[var(--j-surface-hover)] disabled:opacity-40 cursor-pointer"
                          >
                            <RefreshCw className={`w-3.5 h-3.5 ${adminLoading ? "animate-spin" : ""}`} />
                          </button>
                          <button
                            type="button"
                            disabled={adminLoading}
                            onClick={() => void handleLockAdmin()}
                            className="h-9 inline-flex items-center gap-1.5 px-3 rounded-xl border border-[var(--j-border)] bg-[var(--j-surface)] text-xs font-medium text-amber-300 hover:bg-amber-500/15 whitespace-nowrap cursor-pointer"
                          >
                            <LogOut className="w-3.5 h-3.5" />
                            <span>Lock</span>
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onOpenAdminTerminal("overview")}
                          className="j-cta h-9 inline-flex items-center gap-1.5 px-4 rounded-xl bg-[var(--j-accent)] text-[var(--j-accent-fg)] text-xs font-semibold hover:bg-[var(--j-accent-hover)] whitespace-nowrap cursor-pointer"
                        >
                          <Lock className="w-3.5 h-3.5" />
                          <span>Unlock Admin Dashboard</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {adminError && <p className="text-xs text-rose-400">{adminError}</p>}

                  {adminUnlocked && (
                    <>
                      {adminOverview ? (
                        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                          {[
                            { label: "Total Users", value: adminOverview.total_users },
                            { label: "Active", value: adminOverview.active_users },
                            { label: "Banned", value: adminOverview.banned_users },
                            { label: "Chats", value: adminOverview.total_conversations },
                            { label: "Messages", value: adminOverview.total_messages },
                            { label: "Today", value: adminOverview.today_requests },
                          ].map((item) => (
                            <div
                              key={item.label}
                              className="rounded-xl border border-[var(--j-border)] bg-[var(--j-bg)] px-3 py-2.5 space-y-0.5"
                            >
                              <div className="text-[11px] text-[var(--j-text-faint)] truncate">{item.label}</div>
                              <div className="text-lg font-semibold font-mono tabular-nums text-[var(--j-text)]">
                                {item.value}
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="text-xs text-[var(--j-text-faint)] py-1">Loading live stats...</div>
                      )}

                      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--j-border)]">
                        <button
                          type="button"
                          onClick={() => onOpenAdminTerminal("overview")}
                          className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-xl bg-white text-black text-xs font-semibold hover:bg-neutral-200 whitespace-nowrap cursor-pointer"
                        >
                          <LayoutDashboard className="w-3.5 h-3.5" />
                          <span>Open Dashboard</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenAdminTerminal("users")}
                          className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-xl border border-[var(--j-border)] bg-[var(--j-surface)] text-xs font-medium text-[var(--j-text)] hover:bg-[var(--j-surface-hover)] whitespace-nowrap cursor-pointer"
                        >
                          <Users className="w-3.5 h-3.5" />
                          <span>Users</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenAdminTerminal("history")}
                          className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-xl border border-[var(--j-border)] bg-[var(--j-surface)] text-xs font-medium text-[var(--j-text)] hover:bg-[var(--j-surface-hover)] whitespace-nowrap cursor-pointer"
                        >
                          <History className="w-3.5 h-3.5" />
                          <span>History</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenAdminTerminal("pricing")}
                          className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-xl border border-[var(--j-border)] bg-[var(--j-surface)] text-xs font-medium text-[var(--j-text)] hover:bg-[var(--j-surface-hover)] whitespace-nowrap cursor-pointer"
                        >
                          <CreditCard className="w-3.5 h-3.5" />
                          <span>Pricing</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenAdminTerminal("logs")}
                          className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-xl border border-[var(--j-border)] bg-[var(--j-surface)] text-xs font-medium text-[var(--j-text)] hover:bg-[var(--j-surface-hover)] whitespace-nowrap cursor-pointer"
                        >
                          <ScrollText className="w-3.5 h-3.5" />
                          <span>Logs</span>
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      <LegalModal open={legalOpen} initialPage={legalPage} onClose={() => setLegalOpen(false)} />
    </div>
  );
}
