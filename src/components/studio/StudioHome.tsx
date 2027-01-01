import { FormEvent, useState } from "react";
import { motion } from "motion/react";
import {
  ArrowRight,
  ArrowUpRight,
  FolderKanban,
  MessageSquare,
  Pin,
  Plus,
  TerminalSquare,
} from "lucide-react";
import type {
  AuthUser,
  Conversation,
  NavTab,
  OtexProject,
} from "../../types";
import { SessionsHeatmap } from "../SessionsHeatmap";
import studioBackdropImg from "../../assets/images/studio_command_backdrop_1798808919380.jpg";
import { GlassReveal, OTEN_SLOW_EASE, OTenLogoMark } from "./MotionPrimitives";

interface StudioHomeProps {
  user: AuthUser;
  conversations: Conversation[];
  projects: OtexProject[];
  aiOnline: boolean;
  onNavigate: (tab: NavTab) => void;
  onOpenProject: (projectId: number) => void;
  onOpenConversation: (conversationId: number) => void;
  onQuickPromptChat: (prompt: string) => void;
  onQuickPromptCode: (prompt: string) => void;
}

function getGreeting(): string {
  const hr = new Date().getHours();
  if (hr < 12) return "Good morning";
  if (hr < 18) return "Good afternoon";
  return "Good evening";
}

function formatRelative(raw: string | undefined): string {
  if (!raw) return "Recently";
  const ms = Date.parse(raw);
  if (!Number.isFinite(ms)) return "Recently";
  const diffMin = Math.floor((Date.now() - ms) / 60000);
  if (diffMin < 1) return "Just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(ms).toLocaleDateString();
}

export function StudioHome({
  user,
  conversations,
  projects,
  aiOnline,
  onNavigate,
  onOpenProject,
  onOpenConversation,
  onQuickPromptChat,
  onQuickPromptCode,
}: StudioHomeProps) {
  const [omniMode, setOmniMode] = useState<"chat" | "otex">("chat");
  const [omniPrompt, setOmniPrompt] = useState("");

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const text = omniPrompt.trim();
    if (!text) return;
    if (omniMode === "otex") onQuickPromptCode(text);
    else onQuickPromptChat(text);
    setOmniPrompt("");
  };

  const firstName = user.name.trim().split(/\s+/)[0] || "Creator";
  const topProjects = [...projects]
    .sort((a, b) => Number(Boolean(b.is_pinned)) - Number(Boolean(a.is_pinned)))
    .slice(0, 5);
  const recentChats = conversations.slice(0, 5);

  return (
    <div className="flex-1 overflow-y-auto px-4 sm:px-6 lg:px-8 py-5 pb-12">
      <div className="max-w-[1220px] mx-auto space-y-6">
        {/* Hero Command Stage */}
        <GlassReveal>
          <section className="relative rounded-3xl overflow-hidden border border-[var(--j-border-strong)] min-h-[270px] flex flex-col justify-between p-6 sm:p-9 shadow-[0_32px_84px_-32px_rgba(0,0,0,0.95)]">
            <img
              src={studioBackdropImg}
              alt=""
              aria-hidden="true"
              className="absolute inset-0 w-full h-full object-cover opacity-70 scale-105"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-[#383b38]/95 via-[#3d403d]/75 to-[#464946]/45"
            />

            <div className="relative z-10 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <OTenLogoMark size={34} />
                <div className="text-xs text-slate-300/90 font-medium">
                  {aiOnline ? "OTen Studio" : "OTen Studio · Setup needed"}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate("projects")}
                className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium text-slate-200 hover:text-white transition-colors whitespace-nowrap cursor-pointer"
              >
                <span>Open Projects</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="relative z-10 mt-8 space-y-5 max-w-3xl">
              <div className="space-y-1.5">
                <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight oten-silver-text text-balance">
                  {getGreeting()}, {firstName}
                </h1>
                <p className="text-sm text-slate-300/85">
                  Start a conversation, launch an OTEX Code build, or resume where you left off.
                </p>
              </div>

              {/* Omni-Prompt Floating Glass Bar */}
              <form
                onSubmit={handleSubmit}
                className="rounded-2xl bg-[#383b38]/75 backdrop-blur-2xl border border-white/20 p-2 flex flex-col sm:flex-row sm:items-center gap-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]"
              >
                <div className="flex items-center gap-1 p-1 rounded-xl bg-white/[0.05] shrink-0 self-start sm:self-auto">
                  <button
                    type="button"
                    onClick={() => setOmniMode("chat")}
                    className={`relative px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      omniMode === "chat" ? "text-black" : "text-slate-300 hover:text-white"
                    }`}
                  >
                    {omniMode === "chat" && (
                      <motion.span
                        layoutId="home-omni-pill"
                        transition={{ duration: 0.32, ease: OTEN_SLOW_EASE }}
                        className="absolute inset-0 rounded-lg bg-white"
                      />
                    )}
                    <span className="relative z-10">AI Chat</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setOmniMode("otex")}
                    className={`relative px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      omniMode === "otex" ? "text-black" : "text-slate-300 hover:text-white"
                    }`}
                  >
                    {omniMode === "otex" && (
                      <motion.span
                        layoutId="home-omni-pill"
                        transition={{ duration: 0.32, ease: OTEN_SLOW_EASE }}
                        className="absolute inset-0 rounded-lg bg-white"
                      />
                    )}
                    <span className="relative z-10">OTEX Code</span>
                  </button>
                </div>

                <input
                  type="text"
                  value={omniPrompt}
                  onChange={(e) => setOmniPrompt(e.target.value)}
                  placeholder={
                    omniMode === "chat"
                      ? "Ask anything, research deeply, or plan architecture..."
                      : "Describe an app or feature to build in OTEX Code..."
                  }
                  className="flex-1 min-w-0 bg-transparent px-3 py-2 text-sm text-white placeholder:text-slate-400 outline-none shadow-none focus-visible:shadow-none"
                />

                <button
                  type="submit"
                  className="j-cta shrink-0 h-10 px-4 rounded-xl bg-white text-black text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <span>{omniMode === "chat" ? "Ask" : "Build"}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </form>
            </div>
          </section>
        </GlassReveal>

        {/* Two-Column Balanced Workspace Panels */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
          {/* Recent OTEX Projects */}
          <GlassReveal delay={0.08} className="flex flex-col">
            <section className="flex-1 rounded-2xl oten-glass p-5 flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="font-display text-base font-semibold text-[var(--j-text)] flex items-center gap-2">
                    <FolderKanban className="w-4 h-4 text-[var(--j-text-dim)]" />
                    <span>Recent Projects</span>
                  </h2>
                  <button
                    type="button"
                    onClick={() => onNavigate("projects")}
                    className="text-xs text-[var(--j-text-dim)] hover:text-[var(--j-text)] whitespace-nowrap cursor-pointer"
                  >
                    View all
                  </button>
                </div>

                {topProjects.length === 0 ? (
                  <div className="py-10 text-center space-y-3">
                    <p className="text-xs text-[var(--j-text-faint)]">
                      No OTEX Code projects yet. Create one to start coding.
                    </p>
                    <button
                      type="button"
                      onClick={() => onNavigate("projects")}
                      className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-[var(--j-surface-active)] border border-[var(--j-border-strong)] text-xs font-medium text-[var(--j-text)] cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Create Project</span>
                    </button>
                  </div>
                ) : (
                  <div className="divide-y divide-[var(--j-border)]">
                    {topProjects.map((proj) => (
                      <button
                        key={proj.id}
                        type="button"
                        onClick={() => onOpenProject(proj.id)}
                        className="w-full py-3 first:pt-1 last:pb-1 flex items-center justify-between gap-3 text-left group cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-[13px] font-medium text-[var(--j-text)] group-hover:translate-x-0.5 transition-transform truncate">
                            {Boolean(proj.is_pinned) && (
                              <Pin className="w-3 h-3 text-[var(--j-text-dim)] shrink-0" />
                            )}
                            <span className="truncate">{proj.name}</span>
                          </div>
                          <div className="text-[11px] text-[var(--j-text-faint)] mt-0.5">
                            {proj.stack} · {proj.file_count ?? 0} files · {formatRelative(proj.updated_at)}
                          </div>
                        </div>
                        <TerminalSquare className="w-3.5 h-3.5 text-[var(--j-text-faint)] group-hover:text-[var(--j-text)] shrink-0 transition-colors" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </GlassReveal>

          {/* Recent Conversations */}
          <GlassReveal delay={0.12} className="flex flex-col">
            <section className="flex-1 rounded-2xl oten-glass p-5 flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="font-display text-base font-semibold text-[var(--j-text)] flex items-center gap-2">
                    <MessageSquare className="w-4 h-4 text-[var(--j-text-dim)]" />
                    <span>Recent Conversations</span>
                  </h2>
                  <button
                    type="button"
                    onClick={() => onNavigate("history")}
                    className="text-xs text-[var(--j-text-dim)] hover:text-[var(--j-text)] whitespace-nowrap cursor-pointer"
                  >
                    History
                  </button>
                </div>

                {recentChats.length === 0 ? (
                  <div className="py-10 text-center space-y-3">
                    <p className="text-xs text-[var(--j-text-faint)]">
                      Your conversations will appear here once you start chatting.
                    </p>
                    <button
                      type="button"
                      onClick={() => onNavigate("chat")}
                      className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-[var(--j-surface-active)] border border-[var(--j-border-strong)] text-xs font-medium text-[var(--j-text)] cursor-pointer"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>Open Chat</span>
                    </button>
                  </div>
                ) : (
                  <div className="divide-y divide-[var(--j-border)]">
                    {recentChats.map((conv) => (
                      <button
                        key={conv.id}
                        type="button"
                        onClick={() => onOpenConversation(conv.id)}
                        className="w-full py-3 first:pt-1 last:pb-1 flex items-center justify-between gap-3 text-left group cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="text-[13px] font-medium text-[var(--j-text)] group-hover:translate-x-0.5 transition-transform truncate">
                            {conv.title || "Untitled conversation"}
                          </div>
                          <div className="text-[11px] text-[var(--j-text-faint)] mt-0.5">
                            {formatRelative(conv.updated_at || conv.created_at)}
                          </div>
                        </div>
                        <ArrowUpRight className="w-3.5 h-3.5 text-[var(--j-text-faint)] group-hover:text-[var(--j-text)] shrink-0 transition-colors" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </GlassReveal>
        </div>

        {/* Real Activity Heatmap */}
        <GlassReveal delay={0.16}>
          <section className="rounded-2xl oten-glass p-5 overflow-hidden">
            <SessionsHeatmap isAuthenticated={true} title="Studio Activity" weeksToShow={44} />
          </section>
        </GlassReveal>
      </div>
    </div>
  );
}
