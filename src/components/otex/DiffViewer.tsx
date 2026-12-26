import { useMemo } from "react";
import { diffLines } from "diff";
import { Check, X } from "lucide-react";

interface DiffViewerProps {
  filePath: string;
  original: string;
  proposed: string;
  reason?: string;
  applying?: boolean;
  onAccept?: () => void;
  onReject?: () => void;
  compact?: boolean;
}

export function DiffViewer({
  filePath,
  original,
  proposed,
  reason,
  applying,
  onAccept,
  onReject,
  compact = false,
}: DiffViewerProps) {
  const { rows, addedCount, removedCount } = useMemo(() => {
    const parts = diffLines(original ?? "", proposed ?? "");
    const lines: Array<{ kind: "ctx" | "add" | "del"; oldNum: number | null; newNum: number | null; text: string }> = [];
    let oldN = 1;
    let newN = 1;
    let added = 0;
    let removed = 0;

    for (const part of parts) {
      const rawLines = part.value.split("\n");
      if (rawLines[rawLines.length - 1] === "") rawLines.pop();
      for (const ln of rawLines) {
        if (part.added) {
          lines.push({ kind: "add", oldNum: null, newNum: newN++, text: ln });
          added++;
        } else if (part.removed) {
          lines.push({ kind: "del", oldNum: oldN++, newNum: null, text: ln });
          removed++;
        } else {
          lines.push({ kind: "ctx", oldNum: oldN++, newNum: newN++, text: ln });
        }
      }
    }
    return { rows: lines, addedCount: added, removedCount: removed };
  }, [original, proposed]);

  const maxRows = compact ? 180 : 1200;
  const shown = rows.slice(0, maxRows);

  return (
    <div className="rounded-lg border border-[var(--j-border)] bg-[var(--j-bg)] overflow-hidden flex flex-col">
      <div className="shrink-0 px-3 py-2 border-b border-[var(--j-border)] bg-[var(--j-bg-sub)] flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 flex items-center gap-2 text-xs">
          <span className="font-mono font-semibold text-[var(--j-text)] truncate">{filePath}</span>
          <span className="text-[11px] font-mono tabular-nums text-emerald-600 dark:text-emerald-400">+{addedCount}</span>
          <span className="text-[11px] font-mono tabular-nums text-red-600 dark:text-red-400">-{removedCount}</span>
        </div>
        {(onAccept || onReject) && (
          <div className="flex items-center gap-1.5 shrink-0">
            {onReject && (
              <button
                type="button"
                onClick={onReject}
                disabled={applying}
                className="h-7 px-2.5 rounded-md border border-[var(--j-border)] bg-[var(--j-surface)] hover:bg-[var(--j-surface-hover)] text-[11px] font-medium text-[var(--j-text-dim)] inline-flex items-center gap-1 cursor-pointer"
              >
                <X className="w-3 h-3" />
                <span>Reject</span>
              </button>
            )}
            {onAccept && (
              <button
                type="button"
                onClick={onAccept}
                disabled={applying}
                className="h-7 px-2.5 rounded-md bg-[var(--j-accent)] text-[var(--j-accent-fg)] hover:bg-[var(--j-accent-hover)] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <Check className="w-3 h-3" />
                <span>{applying ? "Applying..." : "Accept"}</span>
              </button>
            )}
          </div>
        )}
      </div>
      {reason && (
        <div className="px-3 py-1.5 border-b border-[var(--j-border)] text-[11px] text-[var(--j-text-dim)] bg-[var(--j-bg-sub)]/40">
          {reason}
        </div>
      )}
      <div className={`overflow-auto font-mono text-[12px] leading-5 ${compact ? "max-h-72" : "flex-1 min-h-0"}`} dir="ltr">
        <table className="w-full border-collapse tabular-nums">
          <tbody>
            {shown.map((r, i) => (
              <tr
                key={i}
                className={
                  r.kind === "add"
                    ? "bg-emerald-500/12 text-emerald-900 dark:text-emerald-200"
                    : r.kind === "del"
                      ? "bg-red-500/12 text-red-900 dark:text-red-200"
                      : "text-[var(--j-text-dim)]"
                }
              >
                <td className="w-10 px-2 text-right select-none opacity-50 border-r border-[var(--j-border)]">
                  {r.oldNum ?? ""}
                </td>
                <td className="w-10 px-2 text-right select-none opacity-50 border-r border-[var(--j-border)]">
                  {r.newNum ?? ""}
                </td>
                <td className="w-5 px-1 text-center select-none font-bold">
                  {r.kind === "add" ? "+" : r.kind === "del" ? "-" : " "}
                </td>
                <td className="px-2 whitespace-pre">{r.text || " "}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length > maxRows && (
          <div className="px-3 py-2 text-[11px] text-[var(--j-text-faint)] border-t border-[var(--j-border)]">
            Showing first {maxRows} of {rows.length} lines.
          </div>
        )}
      </div>
    </div>
  );
}
