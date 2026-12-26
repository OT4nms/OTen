import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  FileCode2,
  Folder,
  FolderOpen,
  Loader2,
  ShieldCheck,
  Upload,
  X,
} from "lucide-react";
import type { PendingFolderImport } from "../../utils/otexFolderImport";

interface OpenFolderModalProps {
  pending: PendingFolderImport;
  importing: boolean;
  progress: number;
  progressLabel: string;
  error: string | null;
  onCancel: () => void;
  onConfirmImport: (projectName: string) => void;
}

interface PreviewTreeNode {
  name: string;
  path: string;
  isDir: boolean;
  sizeBytes?: number;
  children: PreviewTreeNode[];
}

function buildPreviewTree(files: PendingFolderImport["files"]): PreviewTreeNode[] {
  const root: PreviewTreeNode[] = [];
  for (const file of files) {
    const parts = file.path.split("/").filter(Boolean);
    let level = root;
    let currentPath = "";
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      currentPath = currentPath ? `${currentPath}/${part}` : part;
      const isLast = i === parts.length - 1;
      let existing = level.find((n) => n.name === part && n.isDir === !isLast);
      if (!existing) {
        existing = {
          name: part,
          path: currentPath,
          isDir: !isLast,
          sizeBytes: isLast ? file.sizeBytes : undefined,
          children: [],
        };
        level.push(existing);
      }
      level = existing.children;
    }
  }
  const sortNodes = (nodes: PreviewTreeNode[]) => {
    nodes.sort((a, b) => (a.isDir === b.isDir ? a.name.localeCompare(b.name) : a.isDir ? -1 : 1));
    for (const n of nodes) {
      if (n.isDir) sortNodes(n.children);
    }
  };
  sortNodes(root);
  return root;
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function renderPreviewNodes(nodes: PreviewTreeNode[], depth = 0) {
  return nodes.map((node) => (
    <div key={node.path}>
      <div
        className="flex items-center justify-between gap-2 py-1 pr-2 text-[11px] font-mono text-[var(--j-text-dim)]"
        style={{ paddingLeft: `${depth * 14 + 8}px` }}
      >
        <span className="inline-flex items-center gap-1.5 min-w-0">
          {node.isDir ? (
            <Folder className="w-3.5 h-3.5 shrink-0 text-[var(--j-text-faint)]" />
          ) : (
            <FileCode2 className="w-3.5 h-3.5 shrink-0 text-[var(--j-text-faint)]" />
          )}
          <span className={`truncate ${node.isDir ? "text-[var(--j-text)] font-medium" : ""}`}>
            {node.name}
            {node.isDir ? "/" : ""}
          </span>
        </span>
        {!node.isDir && typeof node.sizeBytes === "number" && (
          <span className="text-[10px] text-[var(--j-text-faint)] tabular-nums shrink-0">
            {formatSize(node.sizeBytes)}
          </span>
        )}
      </div>
      {node.isDir && node.children.length > 0 && renderPreviewNodes(node.children, depth + 1)}
    </div>
  ));
}

export function OpenFolderModal({
  pending,
  importing,
  progress,
  progressLabel,
  error,
  onCancel,
  onConfirmImport,
}: OpenFolderModalProps) {
  const [projectName, setProjectName] = useState(pending.name);
  const [showSkipped, setShowSkipped] = useState(false);

  const tree = useMemo(() => buildPreviewTree(pending.files), [pending.files]);
  const totalSkipped =
    pending.skipped.sensitive +
    pending.skipped.ignored +
    pending.skipped.binary +
    pending.skipped.oversized +
    pending.skipped.limit;

  const isWeb = pending.source !== "electron";
  const clampedName = projectName.trim();
  const canImport = !importing && pending.files.length > 0 && clampedName.length >= 2;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="open-folder-modal-title"
    >
      <div className="w-full max-w-lg rounded-2xl border border-[var(--j-border-strong)] bg-[var(--j-surface)] shadow-2xl overflow-hidden flex flex-col max-h-[88vh]">
        {/* Header */}
        <div className="shrink-0 px-5 py-3.5 border-b border-[var(--j-border)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <FolderOpen className="w-4 h-4 text-[var(--j-text)] shrink-0" />
            <h2 id="open-folder-modal-title" className="text-sm font-semibold text-[var(--j-text)] truncate">
              Review folder before importing
            </h2>
          </div>
          <button
            type="button"
            disabled={importing}
            onClick={onCancel}
            aria-label="Cancel folder import"
            className="w-7 h-7 rounded-md flex items-center justify-center text-[var(--j-text-dim)] hover:text-[var(--j-text)] hover:bg-[var(--j-surface-hover)] disabled:opacity-40 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4 space-y-4">
          {/* Upload disclosure */}
          <div className="rounded-xl border border-[var(--j-border)] bg-[var(--j-bg-sub)] px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-[var(--j-text-dim)] leading-relaxed">
            <ShieldCheck className="w-4 h-4 text-[var(--j-text)] shrink-0 mt-0.5" />
            <div className="space-y-1">
              {isWeb ? (
                <p>
                  <span className="font-medium text-[var(--j-text)]">Web upload notice:</span>{" "}
                  Web folder selection uploads the listed files below to the OTen website and stores
                  them privately in your account workspace. Nothing is uploaded until you click{" "}
                  <span className="font-medium text-[var(--j-text)]">Import</span>.
                </p>
              ) : (
                <p>
                  <span className="font-medium text-[var(--j-text)]">Local folder selected:</span>{" "}
                  Clicking <span className="font-medium text-[var(--j-text)]">Import</span> copies the
                  listed source files into your OTEX Code workspace and links the local folder path.
                </p>
              )}
              <p className="text-[11px] text-[var(--j-text-faint)]">
                Sensitive files (<code>.env</code>, keys, secrets), <code>node_modules</code>, and{" "}
                <code>.git</code> are excluded automatically.
              </p>
            </div>
          </div>

          {/* Folder Name & Stats */}
          <div className="space-y-2">
            <label className="block text-[11px] font-medium text-[var(--j-text-dim)]" htmlFor="import-project-name">
              Project name
            </label>
            <input
              id="import-project-name"
              type="text"
              value={projectName}
              disabled={importing}
              onChange={(e) => setProjectName(e.target.value)}
              maxLength={80}
              className="w-full h-9 px-3 rounded-lg border border-[var(--j-border)] bg-[var(--j-bg)] text-xs text-[var(--j-text)] focus:outline-none focus:border-[var(--j-border-strong)] disabled:opacity-60"
            />
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono text-[var(--j-text-faint)] tabular-nums">
              <span>{pending.files.length} files ready</span>
              <span>·</span>
              <span>{formatSize(pending.totalBytes)}</span>
              {pending.localPath && (
                <>
                  <span>·</span>
                  <span className="truncate max-w-full">{pending.localPath}</span>
                </>
              )}
            </div>
          </div>

          {/* Skipped files summary */}
          {totalSkipped > 0 && (
            <div className="rounded-xl border border-[var(--j-border)] bg-[var(--j-bg)] overflow-hidden">
              <button
                type="button"
                onClick={() => setShowSkipped((v) => !v)}
                className="w-full px-3 py-2 flex items-center justify-between gap-2 text-[11px] text-[var(--j-text-dim)] hover:text-[var(--j-text)] cursor-pointer"
              >
                <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
                  {showSkipped ? (
                    <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span className="truncate">
                    Excluded: {[
                      pending.skipped.sensitive > 0 ? `${pending.skipped.sensitive} sensitive` : null,
                      pending.skipped.ignored > 0 ? `${pending.skipped.ignored} ignored` : null,
                      pending.skipped.binary > 0 ? `${pending.skipped.binary} binary` : null,
                      pending.skipped.oversized > 0 ? `${pending.skipped.oversized} oversized/empty` : null,
                      pending.skipped.limit > 0 ? `${pending.skipped.limit} over limit` : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </span>
                <span className="text-[10px] font-mono text-[var(--j-text-faint)] shrink-0">
                  {totalSkipped}
                </span>
              </button>
              {showSkipped && pending.skipped.samples.length > 0 && (
                <div className="border-t border-[var(--j-border)] px-3 py-2 max-h-28 overflow-y-auto space-y-1 text-[11px] font-mono text-[var(--j-text-faint)]">
                  {pending.skipped.samples.map((s) => (
                    <div key={s} className="truncate">
                      {s}
                    </div>
                  ))}
                  {totalSkipped > pending.skipped.samples.length && (
                    <div className="text-[10px] opacity-75">
                      + {totalSkipped - pending.skipped.samples.length} more excluded
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Preserved Folder Structure Preview */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-[var(--j-text-dim)]">
              <span className="font-medium">Folder structure to import</span>
              <span className="font-mono text-[10px] text-[var(--j-text-faint)]">max 100 files · 256 KB/file</span>
            </div>
            {pending.files.length === 0 ? (
              <div className="rounded-xl border border-[var(--j-border)] bg-[var(--j-bg)] px-3.5 py-6 text-center text-xs text-[var(--j-text-faint)]">
                No eligible non-sensitive source files found in this folder.
              </div>
            ) : (
              <div className="rounded-xl border border-[var(--j-border)] bg-[var(--j-bg)] py-1.5 max-h-52 overflow-y-auto">
                {renderPreviewNodes(tree)}
              </div>
            )}
          </div>

          {/* Import Progress */}
          {importing && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-[var(--j-text-dim)]">
                <span className="inline-flex items-center gap-1.5">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>{progressLabel || "Importing folder..."}</span>
                </span>
                <span className="font-mono tabular-nums text-[var(--j-text-faint)]">{Math.round(progress)}%</span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-[var(--j-bg-sub)] overflow-hidden border border-[var(--j-border)]">
                <div
                  className="h-full rounded-full bg-[var(--j-accent)] transition-all duration-300"
                  style={{ width: `${Math.max(4, Math.min(100, progress))}%` }}
                />
              </div>
            </div>
          )}

          {/* Error state */}
          {error && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-600 dark:text-red-400 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="min-w-0 break-words">{error}</span>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="shrink-0 px-5 py-3 border-t border-[var(--j-border)] bg-[var(--j-bg-sub)]/50 flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={importing}
            onClick={onCancel}
            className="h-8 px-3.5 rounded-lg border border-[var(--j-border)] bg-[var(--j-bg)] hover:bg-[var(--j-surface-hover)] text-xs font-medium text-[var(--j-text)] disabled:opacity-40 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!canImport}
            onClick={() => onConfirmImport(clampedName)}
            className="h-8 px-4 rounded-lg bg-[var(--j-accent)] hover:bg-[var(--j-accent-hover)] text-[var(--j-accent-fg)] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
          >
            {importing ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Importing...</span>
              </>
            ) : (
              <>
                <Upload className="w-3.5 h-3.5" />
                <span>Import {pending.files.length} {pending.files.length === 1 ? "file" : "files"}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
