import { AlertTriangle, History, RotateCcw } from "lucide-react";
import type { OtexFileSnapshot, OtexProjectIntelligence } from "../../types";

interface ProjectIntelligencePaneProps {
  intelligence: OtexProjectIntelligence | null;
  snapshots: OtexFileSnapshot[];
  onOpenFilePath: (path: string) => void;
  onRestoreSnapshot: (snapshotId: number) => void;
}

export function ProjectIntelligencePane({
  intelligence,
  snapshots,
  onOpenFilePath,
  onRestoreSnapshot,
}: ProjectIntelligencePaneProps) {
  if (!intelligence) {
    return (
      <div className="p-3 text-xs text-[var(--j-text-faint)]">
        Select or import a project to inspect architecture, dependencies, API routes, and restore points.
      </div>
    );
  }

  return (
    <div className="p-3 space-y-4 text-xs overflow-y-auto flex-1 min-h-0">
      <div className="space-y-1">
        <div className="font-semibold text-[var(--j-text)]">{intelligence.project_type}</div>
        <div className="text-[11px] text-[var(--j-text-dim)] tabular-nums">
          {intelligence.total_files} files · {intelligence.total_lines.toLocaleString()} lines · {intelligence.package_manager}
        </div>
        {intelligence.frameworks.length > 0 && (
          <div className="text-[11px] text-[var(--j-text-faint)]">{intelligence.frameworks.join(" · ")}</div>
        )}
      </div>

      {/* Language breakdown */}
      <div className="space-y-1.5 pt-2 border-t border-[var(--j-border)]">
        <div className="text-[11px] font-semibold text-[var(--j-text-dim)]">Languages</div>
        {intelligence.languages.slice(0, 6).map((l) => (
          <div key={l.language} className="space-y-0.5">
            <div className="flex justify-between text-[11px] tabular-nums">
              <span className="capitalize text-[var(--j-text)]">{l.language}</span>
              <span className="text-[var(--j-text-faint)]">{l.percentage}% ({l.files})</span>
            </div>
            <div className="h-1.5 rounded-full bg-[var(--j-surface-active)] overflow-hidden">
              <div className="h-full bg-[var(--j-accent)]" style={{ width: `${Math.max(4, l.percentage)}%` }} />
            </div>
          </div>
        ))}
      </div>

      {/* Entry points */}
      {intelligence.entry_points.length > 0 && (
        <div className="space-y-1 pt-2 border-t border-[var(--j-border)]">
          <div className="text-[11px] font-semibold text-[var(--j-text-dim)]">Entry Points</div>
          {intelligence.entry_points.map((ep) => (
            <button
              key={ep}
              type="button"
              onClick={() => onOpenFilePath(ep)}
              className="block w-full text-left font-mono text-[11px] text-[var(--j-text)] hover:underline truncate cursor-pointer"
            >
              {ep}
            </button>
          ))}
        </div>
      )}

      {/* API Routes */}
      {intelligence.api_routes.length > 0 && (
        <div className="space-y-1 pt-2 border-t border-[var(--j-border)]">
          <div className="text-[11px] font-semibold text-[var(--j-text-dim)]">API Routes ({intelligence.api_routes.length})</div>
          <div className="space-y-1 max-h-36 overflow-y-auto">
            {intelligence.api_routes.slice(0, 20).map((r, i) => (
              <button
                key={i}
                type="button"
                onClick={() => onOpenFilePath(r.file)}
                className="block w-full text-left font-mono text-[10px] text-[var(--j-text-dim)] hover:text-[var(--j-text)] truncate cursor-pointer"
              >
                <span className="text-[var(--j-text)] font-semibold me-1">{r.method}</span>
                {r.path}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Env var names */}
      {intelligence.env_vars.length > 0 && (
        <div className="space-y-1 pt-2 border-t border-[var(--j-border)]">
          <div className="text-[11px] font-semibold text-[var(--j-text-dim)]">Env References (names only)</div>
          <div className="font-mono text-[10px] text-[var(--j-text-faint)] leading-relaxed">
            {intelligence.env_vars.join(", ")}
          </div>
        </div>
      )}

      {/* Static hints */}
      {intelligence.static_issues.length > 0 && (
        <div className="space-y-1.5 pt-2 border-t border-[var(--j-border)]">
          <div className="text-[11px] font-semibold text-amber-600 dark:text-amber-400 flex items-center gap-1">
            <AlertTriangle className="w-3 h-3" />
            <span>Static Hints ({intelligence.static_issues.length})</span>
          </div>
          {intelligence.static_issues.slice(0, 12).map((s, i) => (
            <button
              key={i}
              type="button"
              onClick={() => onOpenFilePath(s.file)}
              className="block w-full text-left rounded-md border border-[var(--j-border)] bg-[var(--j-surface)] p-2 hover:bg-[var(--j-surface-hover)] cursor-pointer"
            >
              <div className="font-mono text-[10px] text-[var(--j-text)] truncate">
                {s.file}:{s.line} · {s.code}
              </div>
              <div className="text-[10px] text-[var(--j-text-dim)]">{s.message}</div>
            </button>
          ))}
        </div>
      )}

      {/* Restore points / snapshots */}
      <div className="space-y-1.5 pt-2 border-t border-[var(--j-border)]">
        <div className="text-[11px] font-semibold text-[var(--j-text-dim)] flex items-center gap-1">
          <History className="w-3 h-3" />
          <span>Snapshots ({snapshots.length})</span>
        </div>
        {snapshots.length === 0 ? (
          <div className="text-[11px] text-[var(--j-text-faint)]">Automatic backups appear before edits.</div>
        ) : (
          <div className="space-y-1 max-h-48 overflow-y-auto">
            {snapshots.slice(0, 12).map((snap) => (
              <div
                key={snap.id}
                className="rounded-md border border-[var(--j-border)] bg-[var(--j-surface)] p-2 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="font-mono text-[10px] text-[var(--j-text)] truncate">{snap.file_path}</div>
                  <div className="text-[10px] text-[var(--j-text-faint)] truncate">{snap.reason}</div>
                </div>
                <button
                  type="button"
                  onClick={() => onRestoreSnapshot(snap.id)}
                  title="Restore this version"
                  className="shrink-0 h-6 px-2 rounded border border-[var(--j-border)] hover:bg-[var(--j-surface-hover)] text-[10px] inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-2.5 h-2.5" />
                  <span>Restore</span>
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
