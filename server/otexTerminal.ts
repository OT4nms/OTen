import { spawn, spawnSync, type ChildProcess } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";

export interface OtexSystemTools {
  platform: string;
  arch: string;
  node: string | null;
  npm: string | null;
  python: string | null;
  git: string | null;
  tsc: boolean;
  sandbox_mode: "isolated_workspace";
}

export interface OtexCommandValidation {
  allowed: boolean;
  requiresApproval: boolean;
  reason?: string;
  cmd: string;
  args: string[];
  display: string;
}

const activeProcesses = new Map<number, ChildProcess>();

function probeCommand(cmd: string, args: string[]): string | null {
  try {
    const res = spawnSync(cmd, args, {
      encoding: "utf-8",
      timeout: 3000,
      shell: false,
      env: { PATH: process.env.PATH || "/usr/local/bin:/usr/bin:/bin" },
    });
    if (res.status === 0) {
      return String(res.stdout || res.stderr || "").trim().split("\n")[0].slice(0, 80) || "available";
    }
    return null;
  } catch {
    return null;
  }
}

export function detectSystemTools(): OtexSystemTools {
  const python = probeCommand("python3", ["--version"]) || probeCommand("python", ["--version"]);
  return {
    platform: `${os.platform()} (${os.release()})`,
    arch: os.arch(),
    node: probeCommand("node", ["--version"]),
    npm: probeCommand("npm", ["--version"]),
    python,
    git: probeCommand("git", ["--version"]),
    tsc: fs.existsSync(path.resolve(process.cwd(), "node_modules/.bin/tsc")),
    sandbox_mode: "isolated_workspace",
  };
}

// Strict safe tokenizer (no shell expansion, no pipes/subshells/redirects allowed!)
export function parseSafeCommand(rawInput: string): OtexCommandValidation {
  const display = String(rawInput || "").trim().slice(0, 400);
  if (!display) {
    return { allowed: false, requiresApproval: false, reason: "Command cannot be empty.", cmd: "", args: [], display };
  }
  if (/[;&|`$<>()\n\r]/.test(display)) {
    return {
      allowed: false,
      requiresApproval: false,
      reason: "Shell operators (;, &, |, `, $, <, >) are blocked for workspace security.",
      cmd: "",
      args: [],
      display,
    };
  }
  const tokens: string[] = [];
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(display)) !== null) {
    tokens.push(m[1] ?? m[2] ?? m[3]);
  }
  if (tokens.length === 0) {
    return { allowed: false, requiresApproval: false, reason: "Empty command.", cmd: "", args: [], display };
  }

  const cmd = tokens[0];
  const args = tokens.slice(1);

  // Prevent path traversal outside workspace
  for (const a of args) {
    if (a === ".." || a.startsWith("../") || a.includes("/../") || a.startsWith("/") || /^[A-Za-z]:\\/.test(a)) {
      if (!a.startsWith("--") && !/^--[a-z-]+=/.test(a)) {
        return {
          allowed: false,
          requiresApproval: false,
          reason: `Argument '${a}' attempts to reference a path outside the isolated project workspace.`,
          cmd,
          args,
          display,
        };
      }
    }
  }

  // Strictly block dangerous system/admin commands
  const banned = new Set([
    "rm", "rmdir", "sudo", "su", "chmod", "chown", "dd", "mkfs", "mount", "umount",
    "curl", "wget", "nc", "netcat", "ssh", "scp", "ftp", "powershell", "cmd", "bash", "sh", "zsh",
    "kill", "killall", "pkill", "env", "printenv", "export", "shutdown", "reboot",
  ]);
  if (banned.has(cmd.toLowerCase())) {
    return {
      allowed: false,
      requiresApproval: false,
      reason: `Command '${cmd}' is disabled in restricted workspace execution mode.`,
      cmd,
      args,
      display,
    };
  }

  const ALLOWED_CMDS = new Set([
    "node", "npm", "npx", "python3", "python", "pytest", "git", "ls", "cat", "head", "tail", "wc", "grep", "echo",
  ]);
  if (!ALLOWED_CMDS.has(cmd)) {
    return {
      allowed: false,
      requiresApproval: false,
      reason: `Command '${cmd}' is not in the workspace allowlist (allowed: ${Array.from(ALLOWED_CMDS).join(", ")}).`,
      cmd,
      args,
      display,
    };
  }

  // Require explicit user approval for installs, eval/exec, or git mutations
  let requiresApproval = false;
  if (cmd === "npm" && ["install", "i", "add", "uninstall", "remove", "update", "exec", "ci"].includes(args[0] || "")) {
    requiresApproval = true;
  }
  if (cmd === "npx") {
    requiresApproval = true;
  }
  if (cmd === "node" && (args.includes("-e") || args.includes("--eval"))) {
    return {
      allowed: false,
      requiresApproval: false,
      reason: "Inline node -e evaluation is disabled; write a file in the project and run it instead.",
      cmd,
      args,
      display,
    };
  }
  if ((cmd === "python3" || cmd === "python") && args.includes("-c")) {
    return {
      allowed: false,
      requiresApproval: false,
      reason: "Inline python -c evaluation is disabled; write a file in the project and run it instead.",
      cmd,
      args,
      display,
    };
  }
  if (cmd === "git" && ["reset", "clean", "checkout", "push", "rebase", "merge", "rm"].includes(args[0] || "")) {
    requiresApproval = true;
  }
  if ((cmd === "python3" || cmd === "python") && args[0] === "-m" && args[1] === "pip") {
    requiresApproval = true;
  }

  return { allowed: true, requiresApproval, cmd, args, display };
}

export function materializeProjectSandbox(
  dataDir: string,
  userId: number,
  projectId: number,
  files: Array<{ path: string; content: string }>
): string {
  const sandboxesRoot = path.resolve(dataDir, "otex_sandboxes");
  fs.mkdirSync(sandboxesRoot, { recursive: true });
  const workspaceDir = path.resolve(sandboxesRoot, `u${userId}_p${projectId}`);
  if (!workspaceDir.startsWith(sandboxesRoot + path.sep)) {
    throw new Error("Invalid sandbox path.");
  }
  fs.mkdirSync(workspaceDir, { recursive: true });

  const keepPaths = new Set<string>();
  for (const f of files) {
    const cleanRel = f.path.replace(/\\/g, "/").replace(/^\/+/, "");
    if (!cleanRel || cleanRel.includes("..")) continue;
    const dest = path.resolve(workspaceDir, cleanRel);
    if (!dest.startsWith(workspaceDir + path.sep)) continue;
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, f.content, "utf-8");
    keepPaths.add(dest);
  }
  const pruneDir = (dir: string): boolean => {
    let hasEntries = false;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.resolve(dir, entry.name);
      if (!fullPath.startsWith(workspaceDir + path.sep)) continue;
      if (entry.isDirectory()) {
        // Preserve node_modules / .venv caches if created inside sandbox
        if (entry.name === "node_modules" || entry.name === ".venv" || entry.name === "__pycache__") {
          hasEntries = true;
          continue;
        }
        const childHasEntries = pruneDir(fullPath);
        if (!childHasEntries) {
          fs.rmdirSync(fullPath);
        } else {
          hasEntries = true;
        }
      } else if (entry.isFile()) {
        if (!keepPaths.has(fullPath)) {
          fs.unlinkSync(fullPath);
        } else {
          hasEntries = true;
        }
      }
    }
    return hasEntries;
  };
  pruneDir(workspaceDir);

  return workspaceDir;
}

export function runSandboxedCommand(params: {
  runId: number;
  cwd: string;
  cmd: string;
  args: string[];
  timeoutMs?: number;
}): Promise<{ stdout: string; stderr: string; exitCode: number; timedOut: boolean; durationMs: number }> {
  const start = Date.now();
  const timeoutMs = Math.min(Math.max(params.timeoutMs || 25_000, 1000), 60_000);

  // Strip ALL secrets from subprocess environment!
  const safeEnv: NodeJS.ProcessEnv = {
    PATH: process.env.PATH || "/usr/local/bin:/usr/bin:/bin",
    HOME: params.cwd,
    NODE_ENV: "development",
    LANG: "C.UTF-8",
    TERM: "dumb",
    NO_COLOR: "1",
    PYTHONDONTWRITEBYTECODE: "1",
  };

  return new Promise((resolve) => {
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    let settled = false;
    const MAX_OUT = 64 * 1024;

    let child: ChildProcess;
    try {
      child = spawn(params.cmd, params.args, {
        cwd: params.cwd,
        env: safeEnv,
        shell: false,
        stdio: ["ignore", "pipe", "pipe"],
      });
    } catch (err) {
      resolve({
        stdout: "",
        stderr: err instanceof Error ? err.message : "Failed to start command.",
        exitCode: 127,
        timedOut: false,
        durationMs: Date.now() - start,
      });
      return;
    }

    activeProcesses.set(params.runId, child);

    const timer = setTimeout(() => {
      timedOut = true;
      try {
        child.kill("SIGTERM");
        setTimeout(() => {
          try {
            child.kill("SIGKILL");
          } catch {
            // ignore
          }
        }, 1500);
      } catch {
        // ignore
      }
    }, timeoutMs);

    child.stdout?.on("data", (chunk: Buffer) => {
      if (stdout.length < MAX_OUT) stdout += chunk.toString("utf-8").slice(0, MAX_OUT - stdout.length);
    });
    child.stderr?.on("data", (chunk: Buffer) => {
      if (stderr.length < MAX_OUT) stderr += chunk.toString("utf-8").slice(0, MAX_OUT - stderr.length);
    });

    const done = (code: number) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      activeProcesses.delete(params.runId);
      resolve({
        stdout,
        stderr: timedOut ? `${stderr}\n[Terminated after ${Math.round(timeoutMs / 1000)}s timeout]` : stderr,
        exitCode: timedOut ? 124 : code,
        timedOut,
        durationMs: Date.now() - start,
      });
    };

    child.on("error", (err) => {
      stderr += err.message;
      done(127);
    });
    child.on("close", (code) => done(code ?? 0));
  });
}

export function stopSandboxedCommand(runId: number): boolean {
  const child = activeProcesses.get(runId);
  if (!child) return false;
  try {
    child.kill("SIGTERM");
    setTimeout(() => {
      try {
        child.kill("SIGKILL");
      } catch {
        // ignore
      }
    }, 1000);
    return true;
  } catch {
    return false;
  }
}

export function stopAllSandboxedProcesses(): number {
  let stopped = 0;
  for (const [runId] of activeProcesses.entries()) {
    if (stopSandboxedCommand(runId)) stopped += 1;
  }
  return stopped;
}

export function getActiveProcessCount(): number {
  return activeProcesses.size;
}

export function getSandboxDiskStats(dataDir: string): { fileCount: number; totalBytes: number } {
  const sandboxesRoot = path.resolve(dataDir, "otex_sandboxes");
  if (!fs.existsSync(sandboxesRoot)) {
    return { fileCount: 0, totalBytes: 0 };
  }
  let fileCount = 0;
  let totalBytes = 0;
  const walk = (dir: string, depth: number) => {
    if (depth > 8) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name === "node_modules" || entry.name === ".venv") continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full, depth + 1);
      } else if (entry.isFile()) {
        try {
          const st = fs.statSync(full);
          fileCount += 1;
          totalBytes += st.size;
        } catch {
          // ignore
        }
      }
    }
  };
  walk(sandboxesRoot, 0);
  return { fileCount, totalBytes };
}
