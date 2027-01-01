import { FormEvent, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  FolderKanban,
  LayoutGrid,
  List,
  Loader2,
  MessageSquare,
  Pin,
  PinOff,
  Plus,
  Search,
  TerminalSquare,
  Trash2,
  X,
} from "lucide-react";
import { api } from "../../api/client";
import type { Conversation, OtexProject, OtexStack } from "../../types";
import bannerImg from "../../assets/images/studio_projects_banner_1798808920332.jpg";
import { GlassReveal, OTEN_EASE } from "./MotionPrimitives";

interface ProjectsWorkspaceProps {
  projects: OtexProject[];
  conversations: Conversation[];
  onRefreshProjects: () => Promise<void>;
  onOpenProject: (projectId: number) => void;
  onOpenConversation: (conversationId: number) => void;
  onDeleteConversation: (conversationId: number) => Promise<void>;
  onNewChat: () => void;
}

type SourceFilter = "all" | "code" | "pro";

const STACK_CHOICES: Array<{ id: OtexStack; label: string }> = [
  { id: "web", label: "Web App" },
  { id: "fullstack", label: "Fullstack" },
  { id: "api", label: "REST API" },
  { id: "python", label: "Python" },
  { id: "security", label: "Security Lab" },
  { id: "cli", label: "CLI Tool" },
];

function formatSize(bytes = 0): string {
  if (bytes >= 1_048_576) return `${(bytes / 1_048_576).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

interface UnifiedProjectEntry {
  key: string;
  kind: "code" | "pro";
  id: number;
  title: string;
  subtitle: string;
  description: string;
  isPinned: boolean;
  updatedAtMs: number;
  rawProject?: OtexProject;
}

export function ProjectsWorkspace({
  projects,
  conversations,
  onRefreshProjects,
  onOpenProject,
  onOpenConversation,
  onDeleteConversation,
  onNewChat,
}: ProjectsWorkspaceProps) {
  const [search, setSearch] = useState("");
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>("all");
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newStack, setNewStack] = useState<OtexStack>("web");
  const [creating, setCreating] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const items = useMemo<UnifiedProjectEntry[]>(() => {
    const codeEntries: UnifiedProjectEntry[] = projects.map((p) => ({
      key: `code-${p.id}`,
      kind: "code",
      id: p.id,
      title: p.name,
      subtitle: `OTEX Code · ${p.stack} · ${p.file_count ?? 0} files · ${formatSize(p.total_bytes)}`,
      description: p.description || "Saved OTEX Code workspace ready to edit, preview, or export.",
      isPinned: Boolean(p.is_pinned),
      updatedAtMs: Date.parse(p.updated_at || p.created_at) || 0,
      rawProject: p,
    }));

    const proEntries: UnifiedProjectEntry[] = conversations.map((c) => ({
      key: `pro-${c.id}`,
      kind: "pro",
      id: c.id,
      title: c.title || "Untitled conversation",
      subtitle: `OTen Pro · ${new Date(c.updated_at || c.created_at).toLocaleDateString()}`,
      description: "Saved AI Chat session and research context.",
      isPinned: false,
      updatedAtMs: Date.parse(c.updated_at || c.created_at) || 0,
    }));

    const q = search.trim().toLowerCase();
    return [...codeEntries, ...proEntries]
      .filter((entry) => {
        if (sourceFilter !== "all" && entry.kind !== sourceFilter) return false;
        if (!q) return true;
        return (
          entry.title.toLowerCase().includes(q) ||
          entry.subtitle.toLowerCase().includes(q) ||
          entry.description.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
        return b.updatedAtMs - a.updatedAtMs;
      });
  }, [conversations, projects, search, sourceFilter]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (newName.trim().length < 2) {
      setError("Enter a project name of at least 2 characters.");
      return;
    }
    setCreating(true);
    setError(null);
    try {
      const res = await api.otex.createProject({
        name: newName.trim(),
        description: newDesc.trim(),
        stack: newStack,
        include_starter: true,
      });
      await onRefreshProjects();
      setCreateOpen(false);
      setNewName("");
      setNewDesc("");
      onOpenProject(res.project.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create project.");
    } finally {
      setCreating(false);
    }
  };

  const handleTogglePin = async (entry: UnifiedProjectEntry) => {
    if (!entry.rawProject) return;
    setBusyKey(entry.key);
    try {
      await api.otex.updateProject(entry.id, { is_pinned: !entry.isPinned });
      await onRefreshProjects();
    } finally {
      setBusyKey(null);
    }
  };

  const handleDelete = async (entry: UnifiedProjectEntry) => {
    setBusyKey(entry.key);
    try {
      if (entry.kind === "code") {
        await api.otex.deleteProject(entry.id);
        await onRefreshProjects();
      } else {
        await onDeleteConversation(entry.id);
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleOpen = (entry: UnifiedProjectEntry) => {
    if (entry.kind === "code") onOpenProject(entry.id);
    else onOpenConversation(entry.id);
  };

  return (
    <div className="flex-1 overflow-y-auto px-4 sm:px-6 lg:px-8 py-5 pb-12">
      <div className="max-w-[1220px] mx-auto space-y-6">
        {/* Banner */}
        <GlassReveal>
          <section className="relative rounded-3xl overflow-hidden border border-[var(--j-border-strong)] p-6 sm:p-8 flex flex-col sm:flex-row sm:items-end justify-between gap-5 min-h-[168px]">
            <img
              src={bannerImg}
              alt=""
              aria-hidden="true"
              className="absolute inset-0 w-full h-full object-cover opacity-55"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-r from-[#383b38]/95 via-[#3e413e]/80 to-[#484b48]/45"
            />
            <div className="relative z-10 space-y-1.5">
              <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight oten-silver-text">
                Projects
              </h1>
              <p className="text-sm text-slate-300/85 max-w-lg">
                Every OTEX Code project and saved OTen Pro session stays organized here.
              </p>
            </div>
            <div className="relative z-10 flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onNewChat}
                className="h-10 px-4 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-medium text-white inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>New Chat</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setCreateOpen(true);
                }}
                className="j-cta h-10 px-4 rounded-xl bg-white text-black text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>New Code Project</span>
              </button>
            </div>
          </section>
        </GlassReveal>

        {/* Controls Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 rounded-xl oten-glass self-start">
            {(
              [
                { id: "all", label: `All (${projects.length + conversations.length})` },
                { id: "code", label: `OTEX Code (${projects.length})` },
                { id: "pro", label: `OTen Pro (${conversations.length})` },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setSourceFilter(f.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  sourceFilter === f.id
                    ? "bg-white text-black"
                    : "text-[var(--j-text-dim)] hover:text-[var(--j-text)]"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <div className="relative flex-1 sm:w-64">
              <Search className="w-3.5 h-3.5 text-[var(--j-text-faint)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search saved work..."
                className="w-full h-9 pl-8 pr-3 rounded-xl oten-glass text-xs text-[var(--j-text)] placeholder:text-[var(--j-text-faint)] outline-none"
              />
            </div>
            <div className="flex items-center p-1 rounded-xl oten-glass shrink-0">
              <button
                type="button"
                onClick={() => setViewMode("grid")}
                aria-label="Grid view"
                className={`w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer ${
                  viewMode === "grid"
                    ? "bg-[var(--j-surface-active)] text-[var(--j-text)]"
                    : "text-[var(--j-text-faint)] hover:text-[var(--j-text)]"
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode("list")}
                aria-label="List view"
                className={`w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer ${
                  viewMode === "list"
                    ? "bg-[var(--j-surface-active)] text-[var(--j-text)]"
                    : "text-[var(--j-text-faint)] hover:text-[var(--j-text)]"
                }`}
              >
                <List className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Projects List / Grid */}
        {items.length === 0 ? (
          <div className="rounded-2xl oten-glass p-12 text-center space-y-3">
            <FolderKanban className="w-8 h-8 text-[var(--j-text-faint)] mx-auto" />
            <div className="text-sm font-medium text-[var(--j-text)]">No saved projects yet</div>
            <p className="text-xs text-[var(--j-text-faint)]">
              Start an OTEX Code project or an OTen Pro chat and it will stay saved here automatically.
            </p>
          </div>
        ) : viewMode === "grid" ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {items.map((entry) => (
              <div
                key={entry.key}
                className="rounded-2xl oten-glass oten-sheen p-5 flex flex-col justify-between gap-5 hover:border-[var(--j-border-strong)] transition-all"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[11px] font-mono text-[var(--j-text-faint)] truncate">
                        {entry.subtitle}
                      </div>
                      <h2 className="font-display text-base font-semibold text-[var(--j-text)] mt-1 truncate">
                        {entry.title}
                      </h2>
                    </div>
                    {entry.kind === "code" && (
                      <button
                        type="button"
                        disabled={busyKey === entry.key}
                        onClick={() => void handleTogglePin(entry)}
                        title={entry.isPinned ? "Unpin project" : "Pin project"}
                        className="w-7 h-7 rounded-lg flex items-center justify-center text-[var(--j-text-faint)] hover:text-[var(--j-text)] hover:bg-[var(--j-surface-hover)] shrink-0 cursor-pointer"
                      >
                        {entry.isPinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
                      </button>
                    )}
                  </div>
                  <p className="text-xs text-[var(--j-text-dim)] line-clamp-2 min-h-[2.25rem] leading-relaxed">
                    {entry.description}
                  </p>
                </div>

                <div className="flex items-center justify-between gap-2 pt-3 border-t border-[var(--j-border)]">
                  <button
                    type="button"
                    onClick={() => handleOpen(entry)}
                    className="h-9 px-3.5 rounded-xl bg-[var(--j-surface-active)] border border-[var(--j-border-strong)] hover:bg-white hover:text-black text-xs font-medium text-[var(--j-text)] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    {entry.kind === "code" ? (
                      <>
                        <TerminalSquare className="w-3.5 h-3.5" />
                        <span>Open in Code</span>
                      </>
                    ) : (
                      <>
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>Open in Pro</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={busyKey === entry.key}
                    onClick={() => void handleDelete(entry)}
                    title="Delete"
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--j-text-faint)] hover:text-red-400 hover:bg-red-500/10 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-2xl oten-glass overflow-hidden divide-y divide-[var(--j-border)]">
            {items.map((entry) => (
              <div
                key={entry.key}
                className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 hover:bg-[var(--j-surface-hover)] transition-colors"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-sm font-medium text-[var(--j-text)] truncate">
                    {entry.isPinned && <Pin className="w-3 h-3 text-[var(--j-text-dim)] shrink-0" />}
                    {entry.kind === "code" ? (
                      <TerminalSquare className="w-3.5 h-3.5 text-[var(--j-text-dim)] shrink-0" />
                    ) : (
                      <MessageSquare className="w-3.5 h-3.5 text-[var(--j-text-dim)] shrink-0" />
                    )}
                    <span className="truncate">{entry.title}</span>
                  </div>
                  <div className="text-[11px] font-mono text-[var(--j-text-faint)] mt-0.5 tabular-nums truncate">
                    {entry.subtitle}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleOpen(entry)}
                    className="h-8 px-3 rounded-lg bg-[var(--j-surface-active)] border border-[var(--j-border-strong)] text-xs font-medium text-[var(--j-text)] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>Open</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyKey === entry.key}
                    onClick={() => void handleDelete(entry)}
                    title="Delete"
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--j-text-faint)] hover:text-red-400 hover:bg-red-500/10 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Create Project Modal */}
      <AnimatePresence>
        {createOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md"
            onClick={() => !creating && setCreateOpen(false)}
          >
            <motion.form
              onSubmit={handleCreate}
              onClick={(e) => e.stopPropagation()}
              initial={{ opacity: 0, y: 12, scale: 0.96, filter: "blur(6px)" }}
              animate={{ opacity: 1, y: 0, scale: 1, filter: "blur(0px)" }}
              exit={{ opacity: 0, y: 8, scale: 0.97 }}
              transition={{ duration: 0.34, ease: OTEN_EASE }}
              className="w-full max-w-md rounded-2xl oten-glass-elevated p-6 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-semibold text-[var(--j-text)]">Create Code Project</h2>
                <button
                  type="button"
                  disabled={creating}
                  onClick={() => setCreateOpen(false)}
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-[var(--j-text-faint)] hover:text-[var(--j-text)] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {error && (
                <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-400">
                  {error}
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block text-xs text-[var(--j-text-dim)]" htmlFor="v2-project-name">
                  Project name
                </label>
                <input
                  id="v2-project-name"
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g. Portfolio Studio"
                  className="w-full h-10 px-3.5 rounded-xl bg-[var(--j-bg)] border border-[var(--j-border)] text-sm text-[var(--j-text)] outline-none"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs text-[var(--j-text-dim)]" htmlFor="v2-project-stack">
                  Stack
                </label>
                <select
                  id="v2-project-stack"
                  value={newStack}
                  onChange={(e) => setNewStack(e.target.value as OtexStack)}
                  className="w-full h-10 px-3 rounded-xl bg-[var(--j-bg)] border border-[var(--j-border)] text-sm text-[var(--j-text)] outline-none"
                >
                  {STACK_CHOICES.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs text-[var(--j-text-dim)]" htmlFor="v2-project-desc">
                  Description (optional)
                </label>
                <textarea
                  id="v2-project-desc"
                  rows={2}
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="Short goal or architecture summary..."
                  className="w-full p-3 rounded-xl bg-[var(--j-bg)] border border-[var(--j-border)] text-sm text-[var(--j-text)] outline-none resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={creating}
                  onClick={() => setCreateOpen(false)}
                  className="h-9 px-4 rounded-xl border border-[var(--j-border)] text-xs font-medium text-[var(--j-text-dim)] hover:text-[var(--j-text)] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="j-cta h-9 px-4 rounded-xl bg-white text-black text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {creating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Create &amp; Open</span>
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
