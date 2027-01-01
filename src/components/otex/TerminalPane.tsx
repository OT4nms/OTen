import { useCallback, useEffect, useState, type FormEvent } from "react";
import { AlertTriangle, Loader2, Play, ShieldCheck, Square, TerminalSquare } from "lucide-react";
import { api } from "../../api/client";
import type { OtexCommandRun, OtexProjectIntelligence, OtexSystemTools } from "../../types";

interface TerminalPaneProps {
  projectId: number | null;
  intelligence: OtexProjectIntelligence | null;
  externalCommand?: string | null;
  onExternalCommandConsumed?: () => void;
}

export function TerminalPane({
  projectId,
  intelligence,
  externalCommand,
  onExternalCommandConsumed,
}: TerminalPaneProps) {
  const [tools, setTools] = useState<OtexSystemTools | null>(null);
  const [runs, setRuns] = useState<OtexCommandRun[]>([]);
  const [cmdInput, setCmdInput] = useState("");
  const [running, setRunning] = useState(false);
  const [runningId, setRunningId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendingApproval, setPendingApproval] = useState<{ command: string; reason: string } | null>(null);

  const loadData = useCallback(async () => {
    try {
      const t = await api.otex.getSystemTools();
      setTools(t.tools);
    } catch {
      // ignore
    }
    if (!projectId) {
      setRuns([]);
      return;
    }
    try {
      const res = await api.otex.listCommandRuns(projectId);
      setRuns(res.runs);
    } catch {
      // ignore
    }
  }, [projectId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const executeCommand = useCallback(
    async (command: string, approved = false) => {
      if (!projectId || !command.trim() || running) return;
      setRunning(true);
      setError(null);
      setPendingApproval(null);
      try {
        const res = await api.otex.runCommand(projectId, command.trim(), approved);
        if ("approval_required" in res && res.approval_required) {
          setPendingApproval({ command: res.command, reason: res.reason });
          return;
        }
        if ("run" in res && res.run) {
          setRuns((prev) => [res.run, ...prev.slice(0, 29)]);
          setRunningId(null);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Command failed.");
      } finally {
        setRunning(false);
      }
    },
    [projectId, running]
  );

  useEffect(() => {
    if (externalCommand && projectId) {
      setCmdInput(externalCommand);
      void executeCommand(externalCommand, false);
      onExternalCommandConsumed?.();
    }
  }, [externalCommand, projectId, executeCommand, onExternalCommandConsumed]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void executeCommand(cmdInput, false);
  };

  const handleStop = async () => {
    if (!runningId) return;
    try {
      await api.otex.stopCommand(runningId);
    } catch {
      // ignore
    }
  };

  const presetCommands: string[] = [];
  if (intelligence?.scripts) {
    for (const k of Object.keys(intelligence.scripts).slice(0, 4)) {
      if (k !== "dev" && k !== "start") presetCommands.push(`npm run ${k}`);
    }
  }
  if (intelligence?.primary_language === "python") {
    presetCommands.push("python3 --version", "ls -la");
  } else {
    presetCommands.push("ls -la");
  }
  if (presetCommands.length < 3) presetCommands.push("node --version");

  const activeRun = runs[0] || null;

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[var(--j-bg)] text-[var(--j-text)]">
      {/* Header / Detected Tools */}
      <div className="shrink-0 px-3.5 py-2 border-b border-[var(--j-border)] bg-[var(--j-bg-sub)] backdrop-blur-xl flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-2 text-[var(--j-text-dim)]">
          <TerminalSquare className="w-3.5 h-3.5 text-[var(--j-text)]" />
          <span className="font-semibold text-[var(--j-text)]">Workspace Terminal</span>
          <span aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-1">
            <ShieldCheck className="w-3 h-3" />
            Isolated Sandbox
          </span>
        </div>
        {tools && (
          <div className="flex flex-wrap items-center gap-2 text-[var(--j-text-faint)] font-mono tabular-nums">
            <span>{tools.platform.split(" ")[0]}</span>
            {tools.node && <span>· node {tools.node}</span>}
            {tools.npm && <span>· npm {tools.npm}</span>}
            {tools.python && <span>· {tools.python}</span>}
            {tools.git && <span>· git</span>}
          </div>
        )}
      </div>

      {/* Approval banner */}
      {pendingApproval && (
        <div className="shrink-0 px-3 py-2 bg-amber-500/10 border-b border-amber-500/30 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-amber-800 dark:text-amber-200">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              Approval required to run <code className="font-mono font-semibold">{pendingApproval.command}</code> —{" "}
              {pendingApproval.reason}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPendingApproval(null)}
              className="h-7 px-2.5 rounded-md border border-[var(--j-border)] bg-[var(--j-surface)] text-[11px] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void executeCommand(pendingApproval.command, true)}
              className="h-7 px-2.5 rounded-md bg-amber-600 text-white text-[11px] font-semibold hover:bg-amber-500 cursor-pointer"
            >
              Approve &amp; Run
            </button>
          </div>
        </div>
      )}

      {/* Command input + presets */}
      <form onSubmit={handleSubmit} className="shrink-0 px-3 py-2 border-b border-[var(--j-border)] bg-[var(--j-bg-sub)]/40 flex flex-wrap items-center gap-2">
        <div className="flex-1 min-w-[200px] flex items-center gap-2 rounded-lg border border-[var(--j-border)] bg-[var(--j-bg)]/80 px-2.5 h-8 focus-within:border-[var(--j-border-strong)] transition-colors">
          <span className="font-mono text-xs text-[var(--j-text-faint)]">$</span>
          <input
            type="text"
            value={cmdInput}
            onChange={(e) => setCmdInput(e.target.value)}
            disabled={!projectId || running}
            placeholder={projectId ? "ls -la, node main.js, npm test, python3 main.py..." : "Select a project to run commands"}
            className="flex-1 min-w-0 bg-transparent text-xs font-mono text-[var(--j-text)] placeholder-[var(--j-text-faint)] focus:outline-none"
          />
        </div>
        {running ? (
          <button
            type="button"
            onClick={() => void handleStop()}
            className="h-8 px-3 rounded-md bg-red-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Square className="w-3 h-3" />
            <span>Stop</span>
          </button>
        ) : (
          <button
            type="submit"
            disabled={!projectId || !cmdInput.trim()}
            className="h-8 px-3 rounded-md bg-[var(--j-accent)] text-[var(--j-accent-fg)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
          >
            <Play className="w-3 h-3" />
            <span>Run</span>
          </button>
        )}
        <div className="hidden md:flex items-center gap-1">
          {Array.from(new Set(presetCommands)).slice(0, 3).map((preset) => (
            <button
              key={preset}
              type="button"
              disabled={!projectId || running}
              onClick={() => {
                setCmdInput(preset);
                void executeCommand(preset, false);
              }}
              className="h-7 px-2 rounded-md border border-[var(--j-border)] bg-[var(--j-bg-sub)] hover:bg-[var(--j-surface-hover)] text-[11px] font-mono text-[var(--j-text-dim)] hover:text-[var(--j-text)] cursor-pointer disabled:opacity-40 whitespace-nowrap"
            >
              {preset}
            </button>
          ))}
        </div>
      </form>

      {error && (
        <div className="shrink-0 px-3 py-1.5 bg-red-500/10 border-b border-red-500/30 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Output + History */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        <div className="flex-1 min-w-0 overflow-y-auto p-3 font-mono text-xs leading-5" dir="ltr">
          {running && (
            <div className="flex items-center gap-2 text-[var(--j-text-dim)] mb-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Running command in isolated workspace...</span>
            </div>
          )}
          {!activeRun && !running ? (
            <div className="text-[var(--j-text-faint)]">
              Allowed commands: node, npm, npx (approval), python3, pytest, git, ls, cat, head, tail, wc, grep, echo.
              Environment secrets are stripped before execution.
            </div>
          ) : (
            activeRun && (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--j-text-dim)] pb-1.5 border-b border-[var(--j-border)] tabular-nums">
                  <span className="text-[var(--j-text)] font-semibold">$ {activeRun.command}</span>
                  <span aria-hidden="true">·</span>
                  <span
                    className={
                      activeRun.exit_code === 0 ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400"
                    }
                  >
                    Exit {activeRun.exit_code ?? "?"}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{activeRun.duration_ms} ms</span>
                </div>
                {activeRun.stdout && <pre className="whitespace-pre-wrap text-[var(--j-text)] m-0">{activeRun.stdout}</pre>}
                {activeRun.stderr && (
                  <pre className="whitespace-pre-wrap text-red-600 dark:text-red-400 m-0">{activeRun.stderr}</pre>
                )}
                {!activeRun.stdout && !activeRun.stderr && (
                  <div className="text-[var(--j-text-faint)]">(no output)</div>
                )}
              </div>
            )
          )}
        </div>

        {runs.length > 1 && (
          <aside className="hidden sm:flex w-52 shrink-0 border-s border-[var(--j-border)] flex-col overflow-y-auto bg-[var(--j-bg-sub)]/40">
            <div className="px-2.5 py-1.5 text-[11px] font-semibold text-[var(--j-text-dim)] border-b border-[var(--j-border)]">
              History
            </div>
            {runs.slice(0, 15).map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setRuns((prev) => [r, ...prev.filter((x) => x.id !== r.id)])}
                className="text-left px-2.5 py-1.5 border-b border-[var(--j-border)] hover:bg-[var(--j-surface-hover)] text-[11px] cursor-pointer"
              >
                <div className="font-mono text-[var(--j-text)] truncate">$ {r.command}</div>
                <div className="text-[10px] text-[var(--j-text-faint)] tabular-nums">
                  Exit {r.exit_code ?? "?"} · {r.duration_ms}ms
                </div>
              </button>
            ))}
          </aside>
        )}
      </div>
    </div>
  );
}
