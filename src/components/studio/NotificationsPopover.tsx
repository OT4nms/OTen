import { useEffect, useRef } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Bell, CheckCircle2, FolderKanban, MessageSquare, Shield, X } from "lucide-react";
import type { Conversation, NavTab, OtexProject } from "../../types";
import { OTEN_EASE } from "./MotionPrimitives";

interface NotificationsPopoverProps {
  open: boolean;
  onClose: () => void;
  aiOnline: boolean;
  projects: OtexProject[];
  conversations: Conversation[];
  isAdmin: boolean;
  onNavigate: (tab: NavTab) => void;
  onOpenAdmin: () => void;
}

export function NotificationsPopover({
  open,
  onClose,
  aiOnline,
  projects,
  conversations,
  isAdmin,
  onNavigate,
  onOpenAdmin,
}: NotificationsPopoverProps) {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  const latestProject = projects[0];
  const latestConv = conversations[0];

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          ref={ref}
          initial={{ opacity: 0, y: -8, scale: 0.96, filter: "blur(6px)" }}
          animate={{ opacity: 1, y: 0, scale: 1, filter: "blur(0px)" }}
          exit={{ opacity: 0, y: -6, scale: 0.97, filter: "blur(4px)" }}
          transition={{ duration: 0.28, ease: OTEN_EASE }}
          className="absolute right-0 top-11 z-40 w-80 max-w-[90vw] rounded-2xl oten-glass-elevated overflow-hidden"
        >
          <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--j-border)]">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--j-text)]">
              <Bell className="w-3.5 h-3.5 text-[var(--j-text-dim)]" />
              <span>Workspace Activity</span>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close notifications"
              className="w-6 h-6 rounded-md flex items-center justify-center text-[var(--j-text-faint)] hover:text-[var(--j-text)] hover:bg-[var(--j-surface-hover)] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="p-2 space-y-1 max-h-80 overflow-y-auto">
            <div className="px-3 py-2.5 rounded-xl flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-[var(--j-text-dim)] shrink-0 mt-0.5" />
              <div className="min-w-0">
                <div className="text-xs font-medium text-[var(--j-text)]">
                  {aiOnline ? "AI Engine ready" : "AI Engine configuration needed"}
                </div>
                <div className="text-[11px] text-[var(--j-text-faint)]">
                  {aiOnline
                    ? "Gemini streaming and OTEX Code are available."
                    : "Verify backend credentials in Settings."}
                </div>
              </div>
            </div>

            {latestProject && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onNavigate("projects");
                }}
                className="w-full text-left px-3 py-2.5 rounded-xl hover:bg-[var(--j-surface-hover)] flex items-start gap-2.5 transition-colors cursor-pointer"
              >
                <FolderKanban className="w-4 h-4 text-[var(--j-text-dim)] shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="text-xs font-medium text-[var(--j-text)] truncate">
                    Latest project: {latestProject.name}
                  </div>
                  <div className="text-[11px] text-[var(--j-text-faint)]">
                    {latestProject.stack} · {latestProject.file_count ?? 0} files
                  </div>
                </div>
              </button>
            )}

            {latestConv && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onNavigate("history");
                }}
                className="w-full text-left px-3 py-2.5 rounded-xl hover:bg-[var(--j-surface-hover)] flex items-start gap-2.5 transition-colors cursor-pointer"
              >
                <MessageSquare className="w-4 h-4 text-[var(--j-text-dim)] shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="text-xs font-medium text-[var(--j-text)] truncate">
                    Recent chat: {latestConv.title || "Untitled chat"}
                  </div>
                  <div className="text-[11px] text-[var(--j-text-faint)]">
                    {new Date(latestConv.updated_at || latestConv.created_at).toLocaleString()}
                  </div>
                </div>
              </button>
            )}

            {isAdmin && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAdmin();
                }}
                className="w-full text-left px-3 py-2.5 rounded-xl hover:bg-[var(--j-surface-hover)] flex items-start gap-2.5 transition-colors cursor-pointer"
              >
                <Shield className="w-4 h-4 text-[var(--j-text-dim)] shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="text-xs font-medium text-[var(--j-text)]">Admin Dashboard</div>
                  <div className="text-[11px] text-[var(--j-text-faint)]">
                    Inspect system health, errors &amp; support inbox
                  </div>
                </div>
              </button>
            )}

            {!latestProject && !latestConv && (
              <div className="px-3 py-4 text-center text-xs text-[var(--j-text-faint)]">
                No recent workspace activity yet.
              </div>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
