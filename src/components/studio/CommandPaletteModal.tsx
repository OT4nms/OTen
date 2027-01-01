import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Crown,
  FolderKanban,
  History,
  LayoutGrid,
  MessageSquare,
  Plug,
  Plus,
  Search,
  Settings,
  Shield,
  TerminalSquare,
  User as UserIcon,
  X,
} from "lucide-react";
import type { Conversation, NavTab, OtexProject } from "../../types";
import type { SettingsSectionId } from "../SettingsPanel";
import { OTEN_EASE } from "./MotionPrimitives";

interface CommandPaletteModalProps {
  open: boolean;
  onClose: () => void;
  onNavigate: (tab: NavTab) => void;
  onOpenSettingsSection: (section: SettingsSectionId) => void;
  onOpenProject: (projectId: number) => void;
  onOpenConversation: (conversationId: number) => void;
  onNewChat: () => void;
  isAdmin: boolean;
  onOpenAdmin: () => void;
  projects: OtexProject[];
  conversations: Conversation[];
}

interface PaletteEntry {
  id: string;
  group: "Actions" | "Navigation" | "Projects" | "Conversations";
  label: string;
  subtitle?: string;
  icon: typeof Search;
  shortcut?: string;
  action: () => void;
}

const NAV_ENTRIES: Array<{
  id: string;
  tab: NavTab;
  settingsSection?: SettingsSectionId;
  label: string;
  subtitle: string;
  icon: typeof Search;
}> = [
  { id: "home", tab: "home", label: "Studio", subtitle: "Command hub & overview", icon: LayoutGrid },
  { id: "chat", tab: "chat", label: "AI Chat", subtitle: "Streaming assistant & research", icon: MessageSquare },
  { id: "otex", tab: "otex", label: "OTEX Code", subtitle: "Multi-panel AI IDE", icon: TerminalSquare },
  { id: "projects", tab: "projects", label: "Projects", subtitle: "Saved Code & Pro workspaces", icon: FolderKanban },
  { id: "history", tab: "history", label: "History", subtitle: "Search all conversations", icon: History },
  { id: "settings", tab: "settings", settingsSection: "general", label: "Settings", subtitle: "Language, theme & privacy", icon: Settings },
  { id: "settings-profile", tab: "settings", settingsSection: "profile", label: "Settings · Profile", subtitle: "Account & identity", icon: UserIcon },
  { id: "settings-apps", tab: "settings", settingsSection: "apps", label: "Settings · Connected Apps", subtitle: "Workspace integrations", icon: Plug },
  { id: "settings-pricing", tab: "settings", settingsSection: "pricing", label: "Settings · Pricing", subtitle: "Workspace plans", icon: Crown },
];

export function CommandPaletteModal({
  open,
  onClose,
  onNavigate,
  onOpenSettingsSection,
  onOpenProject,
  onOpenConversation,
  onNewChat,
  isAdmin,
  onOpenAdmin,
  projects,
  conversations,
}: CommandPaletteModalProps) {
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery("");
      setSelectedIndex(0);
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const entries = useMemo<PaletteEntry[]>(() => {
    const base: PaletteEntry[] = [
      {
        id: "action-new-chat",
        group: "Actions",
        label: "New AI Chat",
        subtitle: "Start a fresh conversation",
        icon: Plus,
        action: () => {
          onClose();
          onNewChat();
        },
      },
      {
        id: "action-new-project",
        group: "Actions",
        label: "Browse & Create Projects",
        subtitle: "Open Projects Workspace",
        icon: FolderKanban,
        action: () => {
          onClose();
          onNavigate("projects");
        },
      },
    ];

    if (isAdmin) {
      base.push({
        id: "action-admin",
        group: "Actions",
        label: "Admin Console",
        subtitle: "System health, users & logs",
        icon: Shield,
        shortcut: "⌘⇧A",
        action: () => {
          onClose();
          onOpenAdmin();
        },
      });
    }

    NAV_ENTRIES.forEach((item) => {
      base.push({
        id: `nav-${item.id}`,
        group: "Navigation",
        label: item.label,
        subtitle: item.subtitle,
        icon: item.icon,
        action: () => {
          onClose();
          if (item.settingsSection) {
            onOpenSettingsSection(item.settingsSection);
          } else {
            onNavigate(item.tab);
          }
        },
      });
    });

    projects.slice(0, 12).forEach((proj) => {
      base.push({
        id: `proj-${proj.id}`,
        group: "Projects",
        label: proj.name,
        subtitle: `${proj.stack} · ${proj.file_count ?? 0} files`,
        icon: TerminalSquare,
        action: () => {
          onClose();
          onOpenProject(proj.id);
        },
      });
    });

    conversations.slice(0, 12).forEach((conv) => {
      base.push({
        id: `conv-${conv.id}`,
        group: "Conversations",
        label: conv.title || "Untitled chat",
        subtitle: new Date(conv.updated_at || conv.created_at).toLocaleDateString(),
        icon: MessageSquare,
        action: () => {
          onClose();
          onOpenConversation(conv.id);
        },
      });
    });

    const trimmed = query.trim().toLowerCase();
    if (!trimmed) return base;
    return base.filter(
      (e) =>
        e.label.toLowerCase().includes(trimmed) ||
        (e.subtitle?.toLowerCase().includes(trimmed) ?? false) ||
        e.group.toLowerCase().includes(trimmed)
    );
  }, [
    conversations,
    isAdmin,
    onClose,
    onNavigate,
    onNewChat,
    onOpenAdmin,
    onOpenConversation,
    onOpenProject,
    onOpenSettingsSection,
    projects,
    query,
  ]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setSelectedIndex((prev) => (entries.length ? (prev + 1) % entries.length : 0));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setSelectedIndex((prev) => (entries.length ? (prev - 1 + entries.length) % entries.length : 0));
      } else if (e.key === "Enter" && entries[selectedIndex]) {
        e.preventDefault();
        entries[selectedIndex].action();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [entries, onClose, open, selectedIndex]);

  const grouped = useMemo(() => {
    const map = new Map<PaletteEntry["group"], PaletteEntry[]>();
    for (const item of entries) {
      const list = map.get(item.group) || [];
      list.push(item);
      map.set(item.group, list);
    }
    return Array.from(map.entries());
  }, [entries]);

  let flatCursor = 0;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25 }}
          className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4 bg-black/70 backdrop-blur-md"
          onClick={onClose}
          role="dialog"
          aria-modal="true"
          aria-label="Command palette"
        >
          <motion.div
            initial={{ opacity: 0, y: -14, scale: 0.97, filter: "blur(8px)" }}
            animate={{ opacity: 1, y: 0, scale: 1, filter: "blur(0px)" }}
            exit={{ opacity: 0, y: -10, scale: 0.975, filter: "blur(6px)" }}
            transition={{ duration: 0.34, ease: OTEN_EASE }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl rounded-2xl oten-glass-elevated overflow-hidden"
          >
            {/* Search Input */}
            <div className="flex items-center gap-3 px-4 h-13 border-b border-[var(--j-border)]">
              <Search className="w-4 h-4 text-[var(--j-text-dim)] shrink-0" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Jump to a screen, project, chat, or action..."
                className="flex-1 bg-transparent text-sm text-[var(--j-text)] placeholder:text-[var(--j-text-faint)] outline-none border-none shadow-none focus-visible:shadow-none"
              />
              <button
                type="button"
                onClick={onClose}
                aria-label="Close command palette"
                className="w-7 h-7 rounded-lg flex items-center justify-center text-[var(--j-text-faint)] hover:text-[var(--j-text)] hover:bg-[var(--j-surface-hover)] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Results */}
            <div className="max-h-[58vh] overflow-y-auto p-2 space-y-2.5">
              {grouped.length === 0 ? (
                <div className="py-10 text-center text-xs text-[var(--j-text-faint)]">
                  No matches for &ldquo;{query}&rdquo;
                </div>
              ) : (
                grouped.map(([groupName, groupItems]) => (
                  <div key={groupName} className="space-y-0.5">
                    <div className="px-3 py-1 text-[11px] font-medium text-[var(--j-text-faint)]">
                      {groupName}
                    </div>
                    {groupItems.map((entry) => {
                      const idx = flatCursor++;
                      const active = idx === selectedIndex;
                      const Icon = entry.icon;
                      return (
                        <button
                          key={entry.id}
                          type="button"
                          onMouseEnter={() => setSelectedIndex(idx)}
                          onClick={entry.action}
                          className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-left transition-colors cursor-pointer ${
                            active
                              ? "bg-[var(--j-surface-active)] text-[var(--j-text)]"
                              : "text-[var(--j-text-dim)] hover:text-[var(--j-text)]"
                          }`}
                        >
                          <span className="flex items-center gap-3 min-w-0">
                            <Icon className="w-4 h-4 shrink-0" />
                            <span className="min-w-0">
                              <span className="block text-[13px] font-medium text-[var(--j-text)] truncate">
                                {entry.label}
                              </span>
                              {entry.subtitle && (
                                <span className="block text-[11px] text-[var(--j-text-faint)] truncate">
                                  {entry.subtitle}
                                </span>
                              )}
                            </span>
                          </span>
                          {entry.shortcut && (
                            <span className="font-mono text-[10px] text-[var(--j-text-faint)] shrink-0">
                              {entry.shortcut}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                ))
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
