import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowUpRight, History, MessageSquare, RefreshCw, Search, TerminalSquare, Trash2 } from "lucide-react";
import { api } from "../../api/client";
import type { Conversation, OtexConversation } from "../../types";
import { GlassReveal } from "./MotionPrimitives";

interface HistoryArchiveProps {
  conversations: Conversation[];
  onRefreshConversations: () => Promise<void>;
  onOpenConversation: (conversationId: number) => void;
  onDeleteConversation: (conversationId: number) => Promise<void>;
  onOpenOtexProject: (projectId: number | null) => void;
  onOtexProjectsChanged?: () => void;
}

type HistoryFilter = "all" | "chat" | "otex";

interface UnifiedHistoryItem {
  key: string;
  kind: "chat" | "otex";
  id: number;
  title: string;
  meta: string;
  updatedAtMs: number;
  projectId: number | null;
}

export function HistoryArchive({
  conversations,
  onRefreshConversations,
  onOpenConversation,
  onDeleteConversation,
  onOpenOtexProject,
  onOtexProjectsChanged,
}: HistoryArchiveProps) {
  const [otexConvs, setOtexConvs] = useState<OtexConversation[]>([]);
  const [filter, setFilter] = useState<HistoryFilter>("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const refreshAll = useCallback(async () => {
    setLoading(true);
    try {
      const [, otexRes] = await Promise.all([
        onRefreshConversations(),
        api.otex.listConversations().catch(() => ({ conversations: [] as OtexConversation[] })),
      ]);
      setOtexConvs(otexRes.conversations);
    } finally {
      setLoading(false);
    }
  }, [onRefreshConversations]);

  useEffect(() => {
    void api.otex
      .listConversations()
      .then((res) => setOtexConvs(res.conversations))
      .catch(() => {});
  }, []);

  const items = useMemo<UnifiedHistoryItem[]>(() => {
    const chatItems: UnifiedHistoryItem[] = conversations.map((c) => ({
      key: `chat-${c.id}`,
      kind: "chat",
      id: c.id,
      title: c.title || "Untitled conversation",
      meta: `AI Chat · ${new Date(c.updated_at || c.created_at).toLocaleString()}`,
      updatedAtMs: Date.parse(c.updated_at || c.created_at) || 0,
      projectId: null,
    }));

    const codeItems: UnifiedHistoryItem[] = otexConvs.map((c) => ({
      key: `otex-${c.id}`,
      kind: "otex",
      id: c.id,
      title: c.title || "OTEX Code session",
      meta: `OTEX Code${c.project_name ? ` · ${c.project_name}` : ""} · ${c.message_count} msg`,
      updatedAtMs: Date.parse(c.updated_at || c.created_at) || 0,
      projectId: c.project_id,
    }));

    const q = search.trim().toLowerCase();
    return [...chatItems, ...codeItems]
      .filter((item) => {
        if (filter !== "all" && item.kind !== filter) return false;
        if (!q) return true;
        return item.title.toLowerCase().includes(q) || item.meta.toLowerCase().includes(q);
      })
      .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  }, [conversations, filter, otexConvs, search]);

  const handleDelete = async (item: UnifiedHistoryItem) => {
    setBusyKey(item.key);
    try {
      if (item.kind === "chat") {
        await onDeleteConversation(item.id);
      } else {
        const delRes = await api.otex.deleteConversation(item.id);
        setOtexConvs((prev) => prev.filter((c) => c.id !== item.id));
        if (delRes.deleted_project_ids?.length) {
          onOtexProjectsChanged?.();
        }
      }
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto px-4 sm:px-6 lg:px-8 py-5 pb-12">
      <div className="max-w-[1040px] mx-auto space-y-5">
        <GlassReveal>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1.5">
              <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight oten-silver-text">
                History Archive
              </h1>
              <p className="text-sm text-[var(--j-text-dim)]">
                Search and resume every AI Chat thread and OTEX Code engineering session.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void refreshAll()}
              disabled={loading}
              className="h-9 px-3 rounded-xl oten-glass text-xs font-medium text-[var(--j-text-dim)] hover:text-[var(--j-text)] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              <span>Refresh</span>
            </button>
          </div>
        </GlassReveal>

        {/* Filters */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 rounded-xl oten-glass self-start">
            {(
              [
                { id: "all", label: `All (${conversations.length + otexConvs.length})` },
                { id: "chat", label: `AI Chat (${conversations.length})` },
                { id: "otex", label: `OTEX Code (${otexConvs.length})` },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                  filter === f.id
                    ? "bg-white text-black"
                    : "text-[var(--j-text-dim)] hover:text-[var(--j-text)]"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="relative sm:w-72">
            <Search className="w-3.5 h-3.5 text-[var(--j-text-faint)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search titles or projects..."
              className="w-full h-9 pl-8 pr-3 rounded-xl oten-glass text-xs text-[var(--j-text)] placeholder:text-[var(--j-text-faint)] outline-none"
            />
          </div>
        </div>

        {/* List */}
        <div className="rounded-2xl oten-glass-elevated overflow-hidden divide-y divide-[var(--j-border)]">
          {items.length === 0 ? (
            <div className="py-14 text-center space-y-2">
              <History className="w-7 h-7 text-[var(--j-text-faint)] mx-auto" />
              <div className="text-sm font-medium text-[var(--j-text)]">No conversations found</div>
              <p className="text-xs text-[var(--j-text-faint)]">
                Start a chat or coding session to build your searchable archive.
              </p>
            </div>
          ) : (
            items.map((item) => (
              <div
                key={item.key}
                className="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-[var(--j-surface-hover)] transition-colors"
              >
                <button
                  type="button"
                  onClick={() =>
                    item.kind === "chat"
                      ? onOpenConversation(item.id)
                      : onOpenOtexProject(item.projectId)
                  }
                  className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer group"
                >
                  {item.kind === "chat" ? (
                    <MessageSquare className="w-4 h-4 text-[var(--j-text-dim)] shrink-0" />
                  ) : (
                    <TerminalSquare className="w-4 h-4 text-[var(--j-text-dim)] shrink-0" />
                  )}
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-[var(--j-text)] truncate group-hover:translate-x-0.5 transition-transform">
                      {item.title}
                    </div>
                    <div className="text-[11px] text-[var(--j-text-faint)] truncate tabular-nums">
                      {item.meta}
                    </div>
                  </div>
                </button>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      item.kind === "chat"
                        ? onOpenConversation(item.id)
                        : onOpenOtexProject(item.projectId)
                    }
                    title="Open"
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--j-text-faint)] hover:text-[var(--j-text)] hover:bg-[var(--j-surface-hover)] cursor-pointer"
                  >
                    <ArrowUpRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={busyKey === item.key}
                    onClick={() => void handleDelete(item)}
                    title="Delete"
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--j-text-faint)] hover:text-red-400 hover:bg-red-500/10 cursor-pointer disabled:opacity-40"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
