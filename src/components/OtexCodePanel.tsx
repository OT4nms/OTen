import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type InputHTMLAttributes,
  type KeyboardEvent,
} from "react";
import {
  AlertTriangle,
  ArrowUp,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Code2,
  Crown,
  Download,
  FileCode2,
  FilePlus2,
  FolderKanban,
  FolderOpen,
  FolderUp,
  Loader2,
  Lock,
  RefreshCw,
  Save,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Square,
  TerminalSquare,
  Trash2,
  Upload,
  Wand2,
  X,
} from "lucide-react";
import { api } from "../api/client";
import type {
  OtexAuditFinding,
  OtexChatMessage,
  OtexFilePatch,
  OtexProject,
  OtexProjectFile,
  OtexSeverity,
  OtexStatus,
} from "../types";

interface OtexCodePanelProps {
  onOpenPlans: () => void;
  onRefreshSession?: () => Promise<void>;
}

const SEVERITY_META: Record<OtexSeverity, { label: string; cls: string }> = {
  critical: { label: "Critical", cls: "border-red-500/45 bg-red-500/15 text-red-300" },
  high: { label: "High", cls: "border-orange-500/45 bg-orange-500/15 text-orange-300" },
  medium: { label: "Medium", cls: "border-amber-500/45 bg-amber-500/15 text-amber-300" },
  low: { label: "Low", cls: "border-sky-500/45 bg-sky-500/15 text-sky-300" },
  info: { label: "Info", cls: "border-[var(--j-border-strong)] bg-[var(--j-bg)] text-[var(--j-text-dim)]" },
};

const STARTER_PROMPTS = [
  {
    title: "Build a Website",
    subtitle: "Create a modern responsive web app from scratch",
    prompt: "Build me a modern, responsive SaaS landing page with dark theme, hero, features grid, pricing cards, and contact form.",
  },
  {
    title: "Build a REST API",
    subtitle: "Hardened Node.js Express API with validation & auth",
    prompt: "Create a secure Node.js Express REST API with JWT authentication, input validation, rate limiting, and clean error handling.",
  },
  {
    title: "Security Audit",
    subtitle: "Scan my selected project for vulnerabilities & fixes",
    prompt: "Run a thorough security and vulnerability audit on my selected project. Check for SQLi, XSS, IDOR, auth bypass, SSRF, and hardcoded secrets, and give me secure fixes.",
  },
  {
    title: "Python Tool",
    subtitle: "CLI utility or defensive security script",
    prompt: "Build a clean Python CLI tool that checks HTTP security headers (CSP, HSTS, X-Frame-Options, CORS) on authorized URLs and outputs a clear report.",
  },
];

const IGNORED_PATH_RE = /(^|\/)(node_modules|\.git|dist|build|\.next|\.cache|__pycache__|\.venv|venv|coverage)\//i;
const BINARY_EXT_RE = /\.(png|jpe?g|gif|webp|ico|svg|pdf|zip|tar|gz|7z|rar|exe|dll|so|dylib|apk|mp3|mp4|wav|mov|woff2?|ttf|otf|eot|db|sqlite3?)$/i;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getLangBadge(lang: string): string {
  const map: Record<string, string> = {
    typescript: "TS",
    tsx: "TSX",
    javascript: "JS",
    jsx: "JSX",
    python: "PY",
    json: "JSON",
    html: "HTML",
    css: "CSS",
    sql: "SQL",
    bash: "SH",
    markdown: "MD",
    yaml: "YML",
    rust: "RS",
    go: "GO",
    php: "PHP",
    java: "JAVA",
    c: "C",
    cpp: "C++",
    csharp: "C#",
    dockerfile: "DKR",
    env: "ENV",
  };
  return map[lang] || "TXT";
}

export function OtexCodePanel({ onOpenPlans, onRefreshSession }: OtexCodePanelProps) {
  const [status, setStatus] = useState<OtexStatus | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [refreshingStatus, setRefreshingStatus] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Projects & attached context
  const [projects, setProjects] = useState<OtexProject[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<number | null>(null);
  const [activeProject, setActiveProject] = useState<OtexProject | null>(null);
  const [files, setFiles] = useState<OtexProjectFile[]>([]);
  const [selectedFileIds, setSelectedFileIds] = useState<number[]>([]);
  const [importing, setImporting] = useState(false);

  // Chat state
  const [messages, setMessages] = useState<OtexChatMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [composer, setComposer] = useState("");
  const [sending, setSending] = useState(false);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  // Bottom "Select your project" popover & file pickers
  const [showProjectMenu, setShowProjectMenu] = useState(false);
  const projectMenuRef = useRef<HTMLDivElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const filesInputRef = useRef<HTMLInputElement | null>(null);

  // Slide-over Files / Code Drawer
  const [showDrawer, setShowDrawer] = useState(false);
  const [activeFileId, setActiveFileId] = useState<number | null>(null);
  const [draftContent, setDraftContent] = useState("");
  const [savingFile, setSavingFile] = useState(false);
  const [showNewFile, setShowNewFile] = useState(false);
  const [newFilePath, setNewFilePath] = useState("");
  const [confirmDeleteProj, setConfirmDeleteProj] = useState(false);

  // Inline code preview & finding expansion inside chat
  const [expandedPatchKey, setExpandedPatchKey] = useState<string | null>(null);
  const [expandedFindingKey, setExpandedFindingKey] = useState<string | null>(null);
  const [applyingKey, setApplyingKey] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  const activeFile = useMemo(
    () => files.find((f) => f.id === activeFileId) || null,
    [files, activeFileId]
  );

  const isDirty = useMemo(
    () => (activeFile ? draftContent !== activeFile.content : false),
    [activeFile, draftContent]
  );

  const lineCount = useMemo(() => {
    if (!activeFile) return 1;
    return Math.max(1, draftContent.split("\n").length);
  }, [activeFile, draftContent]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  useEffect(() => {
    if (!showProjectMenu) return;
    const handleOutside = (e: MouseEvent) => {
      if (projectMenuRef.current && !projectMenuRef.current.contains(e.target as Node)) {
        setShowProjectMenu(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [showProjectMenu]);

  const loadChat = useCallback(async (projectId: number | null) => {
    setLoadingMessages(true);
    try {
      const res = await api.otex.listChatMessages(projectId);
      setMessages(res.messages);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load chat history.");
    } finally {
      setLoadingMessages(false);
    }
  }, []);

  const attachProject = useCallback(
    async (projectId: number | null, loadHistory = true) => {
      setActiveProjectId(projectId);
      setShowProjectMenu(false);
      setConfirmDeleteProj(false);
      if (projectId === null) {
        setActiveProject(null);
        setFiles([]);
        setSelectedFileIds([]);
        setActiveFileId(null);
        setDraftContent("");
        if (loadHistory) await loadChat(null);
        return;
      }
      try {
        const data = await api.otex.getProject(projectId);
        setActiveProject(data.project);
        setFiles(data.files);
        setSelectedFileIds(data.files.map((f) => f.id));
        const first = data.files[0] || null;
        setActiveFileId(first?.id ?? null);
        setDraftContent(first?.content ?? "");
        if (loadHistory) await loadChat(projectId);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load project.");
      }
    },
    [loadChat]
  );

  const loadWorkspace = useCallback(async () => {
    setStatusLoading(true);
    setError(null);
    try {
      const st = await api.otex.getStatus();
      setStatus(st);
      if (!st.unlocked) return;
      const list = await api.otex.listProjects();
      setProjects(list.projects);
      await loadChat(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load OTEX Code.");
    } finally {
      setStatusLoading(false);
    }
  }, [loadChat]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const handleRefreshAccess = async () => {
    setRefreshingStatus(true);
    try {
      if (onRefreshSession) await onRefreshSession();
      await loadWorkspace();
    } finally {
      setRefreshingStatus(false);
    }
  };

  const handleImportSelection = async (e: ChangeEvent<HTMLInputElement>, isFolder: boolean) => {
    const rawList = Array.from(e.target.files || []);
    e.target.value = "";
    if (rawList.length === 0) return;

    setShowProjectMenu(false);
    setImporting(true);
    setError(null);
    try {
      let inferredName = "Imported Project";
      const payloadFiles: Array<{ path: string; content: string }> = [];

      for (const f of rawList) {
        if (payloadFiles.length >= 90) break;
        const rawRel = (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;
        const normalized = rawRel.replace(/\\/g, "/");
        if (IGNORED_PATH_RE.test(normalized) || BINARY_EXT_RE.test(normalized)) continue;
        if (f.size === 0 || f.size > 256 * 1024) continue;

        let cleanPath = normalized;
        if (isFolder && normalized.includes("/")) {
          const parts = normalized.split("/");
          inferredName = parts[0] || inferredName;
          cleanPath = parts.slice(1).join("/");
        }
        if (!cleanPath) continue;
        const content = await f.text();
        if (content.includes("\0")) continue;
        payloadFiles.push({ path: cleanPath, content });
      }

      if (payloadFiles.length === 0) {
        setError("No readable code/text files found (skipping binaries, node_modules, and files > 256 KB).");
        return;
      }

      if (!isFolder && rawList.length === 1) {
        inferredName = rawList[0].name.replace(/\.[^.]+$/, "") || "Imported File";
      } else if (!isFolder) {
        inferredName = `${rawList.length} Imported Files`;
      }

      // If user already has a project open and picked single/multiple files (not a folder), merge them into it
      if (!isFolder && activeProjectId) {
        let lastFile: OtexProjectFile | null = null;
        for (const item of payloadFiles) {
          const saved = await api.otex.saveFile(activeProjectId, item.path, item.content);
          lastFile = saved.file;
          setFiles((prev) => {
            const exists = prev.some((p) => p.id === saved.file.id);
            const next = exists
              ? prev.map((p) => (p.id === saved.file.id ? saved.file : p))
              : [...prev, saved.file];
            return next.sort((a, b) => a.path.localeCompare(b.path));
          });
          setSelectedFileIds((prev) => (prev.includes(saved.file.id) ? prev : [...prev, saved.file.id]));
        }
        if (lastFile) {
          setActiveFileId(lastFile.id);
          setDraftContent(lastFile.content);
        }
        showToast(`Added ${payloadFiles.length} file(s) to ${activeProject?.name || "project"}.`);
        return;
      }

      const imported = await api.otex.importProject({
        name: inferredName,
        description: `Imported ${payloadFiles.length} file(s) from device.`,
        files: payloadFiles,
      });
      const list = await api.otex.listProjects();
      setProjects(list.projects);
      setActiveProjectId(imported.project.id);
      setActiveProject(imported.project);
      setFiles(imported.files);
      setSelectedFileIds(imported.files.map((f) => f.id));
      setActiveFileId(imported.files[0]?.id ?? null);
      setDraftContent(imported.files[0]?.content ?? "");
      await loadChat(imported.project.id);
      showToast(`Loaded "${imported.project.name}" (${imported.files.length} files). OTEX Code knows everything inside.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to import project files.");
    } finally {
      setImporting(false);
    }
  };

  const handleSend = async (customText?: string) => {
    const text = (customText ?? composer).trim();
    if (!text || sending) return;
    setSending(true);
    setError(null);
    if (!customText) setComposer("");

    // Save dirty file draft first so OTEX sees the exact latest code
    if (activeProjectId && activeFile && isDirty) {
      try {
        const saved = await api.otex.saveFile(activeProjectId, activeFile.path, draftContent);
        setFiles((prev) => prev.map((f) => (f.id === saved.file.id ? saved.file : f)));
      } catch {
        // Proceed with stored version if autosave fails
      }
    }

    const optimisticUser: OtexChatMessage = {
      id: -Date.now(),
      project_id: activeProjectId,
      role: "user",
      content: text,
      meta: activeProject
        ? {
            project_name: activeProject.name,
            targeted_files: files
              .filter((f) => selectedFileIds.includes(f.id))
              .map((f) => f.path)
              .slice(0, 20),
          }
        : {},
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticUser]);

    try {
      const res = await api.otex.sendChat({
        message: text,
        project_id: activeProjectId,
        file_ids: activeProjectId ? selectedFileIds : [],
      });
      setMessages((prev) => [
        ...prev.filter((m) => m.id !== optimisticUser.id),
        res.user_message,
        res.assistant_message,
      ]);

      // If OTEX built a brand-new project from chat, refresh project list and attach it!
      if (res.created_project) {
        const list = await api.otex.listProjects();
        setProjects(list.projects);
        setActiveProjectId(res.created_project.id);
        setActiveProject(res.created_project);
        const createdFiles = res.created_files || [];
        setFiles(createdFiles);
        setSelectedFileIds(createdFiles.map((f) => f.id));
        setActiveFileId(createdFiles[0]?.id ?? null);
        setDraftContent(createdFiles[0]?.content ?? "");
        showToast(`Created project "${res.created_project.name}" (${createdFiles.length} files).`);
      }
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== optimisticUser.id));
      setError(err instanceof Error ? err.message : "OTEX Code request failed.");
    } finally {
      setSending(false);
    }
  };

  const handleComposerKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void handleSend();
    }
  };

  const handleClearChat = async () => {
    try {
      await api.otex.clearChatMessages(activeProjectId);
      setMessages([]);
      showToast("Chat cleared.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to clear chat.");
    }
  };

  const handleApplyPatch = async (patch: OtexFilePatch, key: string, targetProjectId?: number) => {
    const pid = targetProjectId ?? activeProjectId;
    if (!pid) {
      setError("Select or create a project first to apply changes.");
      return;
    }
    setApplyingKey(key);
    setError(null);
    try {
      const saved = await api.otex.saveFile(pid, patch.path, patch.content);
      if (pid === activeProjectId) {
        setFiles((prev) => {
          const exists = prev.some((f) => f.id === saved.file.id);
          const next = exists ? prev.map((f) => (f.id === saved.file.id ? saved.file : f)) : [...prev, saved.file];
          return next.sort((a, b) => a.path.localeCompare(b.path));
        });
        setSelectedFileIds((prev) => (prev.includes(saved.file.id) ? prev : [...prev, saved.file.id]));
        setActiveFileId(saved.file.id);
        setDraftContent(saved.file.content);
      }
      showToast(`Applied ${patch.path}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to apply file.");
    } finally {
      setApplyingKey(null);
    }
  };

  const handleApplyFindingFix = async (finding: OtexAuditFinding, key: string) => {
    if (!activeProjectId || !finding.patched_code) return;
    setApplyingKey(key);
    setError(null);
    try {
      const saved = await api.otex.saveFile(activeProjectId, finding.file_path, finding.patched_code);
      setFiles((prev) => {
        const exists = prev.some((f) => f.id === saved.file.id);
        const next = exists ? prev.map((f) => (f.id === saved.file.id ? saved.file : f)) : [...prev, saved.file];
        return next.sort((a, b) => a.path.localeCompare(b.path));
      });
      setActiveFileId(saved.file.id);
      setDraftContent(saved.file.content);
      showToast(`Security fix applied to ${finding.file_path}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to apply security fix.");
    } finally {
      setApplyingKey(null);
    }
  };

  const handleSaveActiveFile = async () => {
    if (!activeProjectId || !activeFile) return;
    setSavingFile(true);
    setError(null);
    try {
      const saved = await api.otex.saveFile(activeProjectId, activeFile.path, draftContent);
      setFiles((prev) => prev.map((f) => (f.id === saved.file.id ? saved.file : f)));
      showToast(`Saved ${saved.file.path}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save file.");
    } finally {
      setSavingFile(false);
    }
  };

  const handleCreateFile = async () => {
    if (!activeProjectId || !newFilePath.trim()) return;
    setError(null);
    try {
      const saved = await api.otex.saveFile(activeProjectId, newFilePath.trim(), "");
      setFiles((prev) => {
        const exists = prev.some((f) => f.id === saved.file.id);
        const next = exists ? prev.map((f) => (f.id === saved.file.id ? saved.file : f)) : [...prev, saved.file];
        return next.sort((a, b) => a.path.localeCompare(b.path));
      });
      setSelectedFileIds((prev) => (prev.includes(saved.file.id) ? prev : [...prev, saved.file.id]));
      setActiveFileId(saved.file.id);
      setDraftContent("");
      setNewFilePath("");
      setShowNewFile(false);
      showToast(`Created ${saved.file.path}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create file.");
    }
  };

  const handleDeleteFile = async (file: OtexProjectFile) => {
    if (!activeProjectId) return;
    try {
      await api.otex.deleteFile(activeProjectId, file.id);
      const remaining = files.filter((f) => f.id !== file.id);
      setFiles(remaining);
      setSelectedFileIds((prev) => prev.filter((id) => id !== file.id));
      if (activeFileId === file.id) {
        const next = remaining[0] || null;
        setActiveFileId(next?.id ?? null);
        setDraftContent(next?.content ?? "");
      }
      showToast(`Deleted ${file.path}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete file.");
    }
  };

  const handleDeleteProject = async () => {
    if (!activeProjectId) return;
    try {
      await api.otex.deleteProject(activeProjectId);
      const list = await api.otex.listProjects();
      setProjects(list.projects);
      await attachProject(null, true);
      setShowDrawer(false);
      showToast("Project deleted.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete project.");
    }
  };

  const handleInspectPath = (filePath: string) => {
    const found = files.find((f) => f.path === filePath);
    if (found) {
      setActiveFileId(found.id);
      setDraftContent(found.content);
    }
    setShowDrawer(true);
  };

  const handleDownloadActiveFile = () => {
    if (!activeFile) return;
    const blob = new Blob([draftContent], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = activeFile.path.split("/").pop() || activeFile.path;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const toggleFileSelected = (fileId: number) => {
    setSelectedFileIds((prev) =>
      prev.includes(fileId) ? prev.filter((id) => id !== fileId) : [...prev, fileId]
    );
  };

  const folderInputProps = {
    webkitdirectory: "",
    directory: "",
  } as unknown as InputHTMLAttributes<HTMLInputElement>;

  if (statusLoading) {
    return (
      <div className="flex-1 flex items-center justify-center bg-[var(--j-bg)] text-[var(--j-text-dim)]">
        <div className="inline-flex items-center gap-2.5 text-sm">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Loading OTEX Code...</span>
        </div>
      </div>
    );
  }

  // Server-enforced paid gate
  if (!status?.unlocked) {
    return (
      <div className="flex-1 overflow-y-auto bg-[var(--j-bg)] p-6 sm:p-10 flex items-center justify-center">
        <div className="w-full max-w-3xl rounded-2xl oten-panel border border-[var(--j-border-strong)] p-7 sm:p-10 space-y-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-2.5 max-w-xl">
              <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md border border-[var(--j-border-strong)] bg-[var(--j-bg-sub)] text-[11px] font-mono uppercase tracking-wider text-[var(--j-text)]">
                <Lock className="w-3.5 h-3.5" />
                <span>Paid Module</span>
              </div>
              <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--j-text)]">
                OTEX Code
              </h1>
              <p className="text-sm text-[var(--j-text-dim)] leading-relaxed">
                A dedicated AI coding &amp; vulnerability chat. Select any project from your files so OTEX understands
                everything inside it — or ask it from scratch to build apps, websites, APIs, and security tools.
              </p>
            </div>
            <div className="w-12 h-12 rounded-2xl bg-[var(--j-bg-sub)] border border-[var(--j-border-strong)] flex items-center justify-center text-[var(--j-text)]">
              <TerminalSquare className="w-6 h-6" />
            </div>
          </div>

          <div className="grid sm:grid-cols-3 gap-4">
            <div className="rounded-xl bg-[var(--j-bg-sub)] border border-[var(--j-border)] p-4 space-y-2">
              <FolderOpen className="w-4 h-4 text-[var(--j-text)]" />
              <h2 className="text-sm font-semibold text-[var(--j-text)]">Select Your Project</h2>
              <p className="text-xs text-[var(--j-text-dim)] leading-relaxed">
                Pick a saved project or upload a full folder directly inside the chat bar so OTEX knows every file.
              </p>
            </div>
            <div className="rounded-xl bg-[var(--j-bg-sub)] border border-[var(--j-border)] p-4 space-y-2">
              <Code2 className="w-4 h-4 text-[var(--j-text)]" />
              <h2 className="text-sm font-semibold text-[var(--j-text)]">Build Anything</h2>
              <p className="text-xs text-[var(--j-text-dim)] leading-relaxed">
                Chat normally to create full multi-file websites, apps, REST APIs, Python scripts, and apply patches in one click.
              </p>
            </div>
            <div className="rounded-xl bg-[var(--j-bg-sub)] border border-[var(--j-border)] p-4 space-y-2">
              <ShieldCheck className="w-4 h-4 text-[var(--j-text)]" />
              <h2 className="text-sm font-semibold text-[var(--j-text)]">Vulnerability Audit</h2>
              <p className="text-xs text-[var(--j-text-dim)] leading-relaxed">
                Detect SQLi, XSS, IDOR, auth bypass, SSRF, and secrets with Risk Scores, CWE tags, and secure fix patches.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--j-border)]">
            <div className="text-xs text-[var(--j-text-faint)]">
              Access is verified server-side for OTEX Code subscribers and OTen Pro accounts.
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => void handleRefreshAccess()}
                disabled={refreshingStatus}
                className="h-10 px-4 rounded-xl border border-[var(--j-border)] bg-[var(--j-surface)] text-xs font-medium text-[var(--j-text)] hover:bg-[var(--j-surface-hover)] inline-flex items-center gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshingStatus ? "animate-spin" : ""}`} />
                <span>Check Access</span>
              </button>
              <button
                type="button"
                onClick={onOpenPlans}
                className="h-10 px-5 rounded-xl bg-white text-black text-xs font-semibold hover:bg-neutral-200 inline-flex items-center gap-2"
              >
                <Crown className="w-3.5 h-3.5" />
                <span>View Plans &amp; Unlock</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex-1 flex flex-col min-h-0 bg-[var(--j-bg)] text-[var(--j-text)] overflow-hidden">
      {/* Hidden native folder & multi-file pickers */}
      <input
        ref={folderInputRef}
        type="file"
        multiple
        onChange={(e) => void handleImportSelection(e, true)}
        className="hidden"
        {...folderInputProps}
      />
      <input
        ref={filesInputRef}
        type="file"
        multiple
        onChange={(e) => void handleImportSelection(e, false)}
        className="hidden"
      />

      {/* Minimal Top Bar */}
      <div className="shrink-0 h-12 px-4 border-b border-[var(--j-border)] bg-[var(--j-bg-sub)]/70 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <TerminalSquare className="w-4 h-4 text-[var(--j-text)] shrink-0" />
          <span className="font-display text-sm font-bold tracking-tight shrink-0">OTEX Code</span>
          <span className="px-1.5 py-0.5 rounded border border-[var(--j-border-strong)] bg-[var(--j-bg)] text-[9px] font-mono uppercase tracking-wider text-[var(--j-text-dim)] shrink-0">
            Pro IDE Chat
          </span>
          {activeProject && (
            <button
              type="button"
              onClick={() => setShowDrawer(true)}
              className="hidden sm:inline-flex items-center gap-1.5 h-7 px-2.5 rounded-lg border border-[var(--j-border)] bg-[var(--j-surface)] hover:bg-[var(--j-surface-hover)] text-[11px] font-mono text-[var(--j-text)] truncate max-w-[240px]"
            >
              <FolderKanban className="w-3 h-3 shrink-0" />
              <span className="truncate">{activeProject.name}</span>
              <span className="text-[var(--j-text-faint)] shrink-0">({files.length})</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {activeProject && (
            <>
              <button
                type="button"
                onClick={() => setShowDrawer(true)}
                className="h-8 px-2.5 rounded-lg border border-[var(--j-border)] bg-[var(--j-surface)] hover:bg-[var(--j-surface-hover)] text-xs text-[var(--j-text)] inline-flex items-center gap-1.5"
              >
                <Code2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Files</span>
              </button>
              <button
                type="button"
                onClick={() => void api.otex.exportProject(activeProject.id, activeProject.name)}
                title="Export project bundle"
                className="h-8 px-2.5 rounded-lg border border-[var(--j-border)] bg-[var(--j-surface)] hover:bg-[var(--j-surface-hover)] text-xs text-[var(--j-text-dim)] hover:text-[var(--j-text)] inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
              </button>
            </>
          )}
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => void handleClearChat()}
              title="Clear conversation"
              className="h-8 px-2.5 rounded-lg border border-[var(--j-border)] bg-[var(--j-surface)] hover:bg-[var(--j-surface-hover)] text-xs text-[var(--j-text-dim)] hover:text-[var(--j-text)] inline-flex items-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Inline Toast / Error */}
      {(error || toast) && (
        <div
          className={`shrink-0 px-4 py-2 text-xs flex items-center justify-between gap-2 border-b ${
            error
              ? "bg-red-950/60 border-red-500/30 text-red-200"
              : "bg-emerald-950/50 border-emerald-500/30 text-emerald-200"
          }`}
        >
          <span>{error || toast}</span>
          <button
            type="button"
            onClick={() => {
              setError(null);
              setToast(null);
            }}
            className="opacity-70 hover:opacity-100"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Conversational Thread */}
      <div className="flex-1 overflow-y-auto px-4 py-6">
        <div className="max-w-3xl mx-auto space-y-6">
          {loadingMessages ? (
            <div className="py-16 flex items-center justify-center gap-2 text-xs text-[var(--j-text-dim)]">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Loading conversation...</span>
            </div>
          ) : messages.length === 0 ? (
            <div className="py-10 sm:py-16 space-y-8">
              <div className="text-center space-y-2.5">
                <div className="mx-auto w-12 h-12 rounded-2xl bg-[var(--j-surface)] border border-[var(--j-border-strong)] flex items-center justify-center">
                  <TerminalSquare className="w-6 h-6 text-[var(--j-text)]" />
                </div>
                <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--j-text)]">
                  {activeProject ? `Working on ${activeProject.name}` : "What should we build?"}
                </h1>
                <p className="text-xs sm:text-sm text-[var(--j-text-dim)] max-w-lg mx-auto leading-relaxed">
                  {activeProject
                    ? `OTEX Code loaded ${files.length} files from your project. Ask anything to edit, debug, add features, or run a vulnerability audit.`
                    : "Chat naturally to build apps, websites, APIs, or security tools — or click Select your project below to load your own files."}
                </p>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                {STARTER_PROMPTS.map((item) => (
                  <button
                    key={item.title}
                    type="button"
                    onClick={() => void handleSend(item.prompt)}
                    disabled={sending}
                    className="rounded-xl border border-[var(--j-border)] bg-[var(--j-surface)] hover:bg-[var(--j-surface-hover)] hover:border-[var(--j-border-strong)] p-4 text-left space-y-1 transition-colors"
                  >
                    <div className="text-xs font-semibold text-[var(--j-text)]">{item.title}</div>
                    <div className="text-[11px] text-[var(--j-text-dim)] leading-relaxed">{item.subtitle}</div>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => {
              const isUser = msg.role === "user";
              const meta = msg.meta || {};
              const patches = meta.updated_files || [];
              const audit = meta.audit;
              const createdProj = meta.created_project;

              return (
                <div key={msg.id} className={`flex flex-col gap-2 ${isUser ? "items-end" : "items-start"}`}>
                  {isUser ? (
                    <div className="max-w-[85%] rounded-2xl bg-[var(--j-surface-hover)] border border-[var(--j-border)] px-4 py-3 space-y-1.5">
                      <p className="text-sm text-[var(--j-text)] whitespace-pre-wrap leading-relaxed">{msg.content}</p>
                      {meta.project_name && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[10px] font-mono text-[var(--j-text-faint)]">
                          <FolderKanban className="w-3 h-3" />
                          <span>{meta.project_name}</span>
                          {meta.targeted_files && meta.targeted_files.length > 0 && (
                            <span>· {meta.targeted_files.length} file(s)</span>
                          )}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="w-full space-y-3">
                      <div className="flex items-center gap-2 text-[11px] text-[var(--j-text-faint)] font-mono">
                        <span className="w-5 h-5 rounded-md bg-[var(--j-surface)] border border-[var(--j-border-strong)] flex items-center justify-center text-[var(--j-text)]">
                          <Sparkles className="w-3 h-3" />
                        </span>
                        <span className="font-semibold text-[var(--j-text)]">OTEX Code</span>
                        {meta.action_type && meta.action_type !== "chat" && (
                          <span className="px-1.5 py-0.5 rounded border border-[var(--j-border)] bg-[var(--j-bg-sub)] text-[9px] uppercase">
                            {meta.action_type.replace("_", " ")}
                          </span>
                        )}
                      </div>

                      <div className="pl-7 space-y-3">
                        <p className="text-sm text-[var(--j-text)] whitespace-pre-wrap leading-relaxed">{msg.content}</p>

                        {/* Created Project Banner */}
                        {createdProj && (
                          <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/30 p-3.5 flex flex-wrap items-center justify-between gap-3">
                            <div className="space-y-0.5 min-w-0">
                              <div className="text-xs font-semibold text-emerald-200 flex items-center gap-1.5">
                                <FolderKanban className="w-3.5 h-3.5" />
                                <span className="truncate">Project Created: {createdProj.name}</span>
                              </div>
                              <div className="text-[11px] text-emerald-100/70 font-mono">
                                Stack: {createdProj.stack} · {patches.length} files saved to workspace
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  void attachProject(createdProj.id, false).then(() => setShowDrawer(true));
                                }}
                                className="h-8 px-3 rounded-lg bg-white text-black text-xs font-semibold hover:bg-neutral-200"
                              >
                                Inspect Files
                              </button>
                              <button
                                type="button"
                                onClick={() => void api.otex.exportProject(createdProj.id, createdProj.name)}
                                className="h-8 px-2.5 rounded-lg border border-emerald-400/35 bg-[var(--j-bg)] text-xs text-emerald-200 hover:bg-emerald-900/40 inline-flex items-center gap-1"
                              >
                                <Download className="w-3 h-3" />
                                <span>Export</span>
                              </button>
                            </div>
                          </div>
                        )}

                        {/* Generated / Updated Files Cards */}
                        {patches.length > 0 && (
                          <div className="rounded-xl border border-[var(--j-border)] bg-[var(--j-bg-sub)] overflow-hidden">
                            <div className="px-3.5 py-2.5 border-b border-[var(--j-border)] flex items-center justify-between gap-2">
                              <span className="text-[11px] font-mono uppercase tracking-wider text-[var(--j-text-dim)]">
                                {createdProj ? `Generated Files (${patches.length})` : `Updated Files (${patches.length})`}
                              </span>
                              {!createdProj && activeProjectId && patches.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    void (async () => {
                                      for (const p of patches) {
                                        await handleApplyPatch(p, `${msg.id}:${p.path}`, activeProjectId);
                                      }
                                    })();
                                  }}
                                  className="text-[11px] font-semibold text-[var(--j-text)] underline underline-offset-2"
                                >
                                  Apply All
                                </button>
                              )}
                            </div>

                            <div className="divide-y divide-[var(--j-border)]">
                              {patches.map((patch) => {
                                const key = `${msg.id}:${patch.path}`;
                                const open = expandedPatchKey === key;
                                return (
                                  <div key={key} className="bg-[var(--j-bg)]">
                                    <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                                      <button
                                        type="button"
                                        onClick={() => setExpandedPatchKey(open ? null : key)}
                                        className="flex items-center gap-2 min-w-0 text-left"
                                      >
                                        {open ? (
                                          <ChevronDown className="w-3.5 h-3.5 shrink-0 text-[var(--j-text-faint)]" />
                                        ) : (
                                          <ChevronRight className="w-3.5 h-3.5 shrink-0 text-[var(--j-text-faint)]" />
                                        )}
                                        <span className="text-[9px] font-mono px-1 py-0.5 rounded border border-[var(--j-border)] bg-[var(--j-bg-sub)] text-[var(--j-text-faint)] shrink-0">
                                          {getLangBadge(patch.language)}
                                        </span>
                                        <span className="font-mono text-xs text-[var(--j-text)] truncate">
                                          {patch.path}
                                        </span>
                                      </button>
                                      <div className="flex items-center gap-1.5 shrink-0">
                                        {!createdProj && activeProjectId && (
                                          <button
                                            type="button"
                                            disabled={applyingKey === key}
                                            onClick={() => void handleApplyPatch(patch, key, activeProjectId)}
                                            className="h-7 px-2.5 rounded-md bg-white text-black text-[11px] font-semibold hover:bg-neutral-200 disabled:opacity-40 inline-flex items-center gap-1"
                                          >
                                            {applyingKey === key ? (
                                              <Loader2 className="w-3 h-3 animate-spin" />
                                            ) : (
                                              <Check className="w-3 h-3" />
                                            )}
                                            <span>Apply</span>
                                          </button>
                                        )}
                                      </div>
                                    </div>
                                    {patch.reason && (
                                      <div className="px-3.5 pb-2 text-[11px] text-[var(--j-text-dim)]">{patch.reason}</div>
                                    )}
                                    {open && (
                                      <pre className="p-3.5 border-t border-[var(--j-border)] bg-[var(--j-bg-sub)] text-[11px] font-mono text-[var(--j-text-dim)] overflow-x-auto max-h-72 leading-5">
                                        <code>{patch.content}</code>
                                      </pre>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {/* Inline Vulnerability Audit Report */}
                        {audit && (
                          <div className="rounded-xl border border-[var(--j-border-strong)] bg-[var(--j-bg-sub)] p-4 space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2 text-xs font-semibold text-[var(--j-text)]">
                                <ShieldAlert className="w-4 h-4" />
                                <span>Security &amp; Vulnerability Audit · {audit.overall_rating}</span>
                              </div>
                              <span className="font-mono text-xs font-bold tabular-nums text-[var(--j-text)]">
                                Risk {audit.risk_score}/100
                              </span>
                            </div>
                            <div className="h-1.5 rounded-full bg-[var(--j-bg)] overflow-hidden">
                              <div
                                className={`h-full ${
                                  audit.risk_score >= 70
                                    ? "bg-red-500"
                                    : audit.risk_score >= 40
                                      ? "bg-amber-400"
                                      : "bg-emerald-400"
                                }`}
                                style={{ width: `${Math.min(100, Math.max(4, audit.risk_score))}%` }}
                              />
                            </div>
                            <p className="text-xs text-[var(--j-text-dim)] leading-relaxed">{audit.summary}</p>

                            {audit.findings.length === 0 ? (
                              <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200 flex items-center gap-2">
                                <ShieldCheck className="w-4 h-4 shrink-0" />
                                <span>No exploitable vulnerabilities found in the scanned files.</span>
                              </div>
                            ) : (
                              <div className="space-y-2">
                                {audit.findings.map((finding) => {
                                  const fKey = `${msg.id}:${finding.id}`;
                                  const open = expandedFindingKey === fKey;
                                  const sMeta = SEVERITY_META[finding.severity];
                                  return (
                                    <div
                                      key={fKey}
                                      className="rounded-lg border border-[var(--j-border)] bg-[var(--j-bg)] overflow-hidden"
                                    >
                                      <button
                                        type="button"
                                        onClick={() => setExpandedFindingKey(open ? null : fKey)}
                                        className="w-full p-3 text-left flex items-start justify-between gap-2"
                                      >
                                        <div className="space-y-1 min-w-0">
                                          <div className="flex flex-wrap items-center gap-1.5">
                                            <span
                                              className={`px-1.5 py-0.5 rounded border text-[9px] font-mono uppercase font-bold ${sMeta.cls}`}
                                            >
                                              {sMeta.label}
                                            </span>
                                            {finding.cwe && (
                                              <span className="text-[10px] font-mono text-[var(--j-text-faint)]">
                                                {finding.cwe}
                                              </span>
                                            )}
                                            <span className="text-[10px] font-mono text-[var(--j-text-faint)] truncate">
                                              {finding.file_path}
                                              {finding.line_hint ? `:${finding.line_hint}` : ""}
                                            </span>
                                          </div>
                                          <div className="text-xs font-semibold text-[var(--j-text)]">{finding.title}</div>
                                        </div>
                                        {open ? (
                                          <ChevronDown className="w-3.5 h-3.5 shrink-0 text-[var(--j-text-faint)] mt-1" />
                                        ) : (
                                          <ChevronRight className="w-3.5 h-3.5 shrink-0 text-[var(--j-text-faint)] mt-1" />
                                        )}
                                      </button>
                                      {open && (
                                        <div className="px-3 pb-3 pt-1 border-t border-[var(--j-border)] space-y-2 text-xs">
                                          <p className="text-[var(--j-text-dim)] leading-relaxed">{finding.description}</p>
                                          {finding.exploit_scenario && (
                                            <div className="rounded-md bg-red-500/10 border border-red-500/20 p-2.5 text-[11px] text-red-200 space-y-0.5">
                                              <div className="font-semibold flex items-center gap-1">
                                                <AlertTriangle className="w-3 h-3" />
                                                <span>Risk / Impact</span>
                                              </div>
                                              <p>{finding.exploit_scenario}</p>
                                            </div>
                                          )}
                                          <p className="text-[11px] text-[var(--j-text)]">
                                            <span className="font-semibold">Fix: </span>
                                            {finding.remediation}
                                          </p>
                                          <div className="flex flex-wrap items-center gap-1.5 pt-1">
                                            {files.some((f) => f.path === finding.file_path) && (
                                              <button
                                                type="button"
                                                onClick={() => handleInspectPath(finding.file_path)}
                                                className="h-7 px-2.5 rounded-md border border-[var(--j-border)] bg-[var(--j-surface)] text-[11px] text-[var(--j-text)] hover:bg-[var(--j-surface-hover)]"
                                              >
                                                Open File
                                              </button>
                                            )}
                                            {finding.patched_code && activeProjectId && (
                                              <button
                                                type="button"
                                                disabled={applyingKey === fKey}
                                                onClick={() => void handleApplyFindingFix(finding, fKey)}
                                                className="h-7 px-2.5 rounded-md bg-white text-black text-[11px] font-semibold hover:bg-neutral-200 disabled:opacity-40 inline-flex items-center gap-1"
                                              >
                                                {applyingKey === fKey ? (
                                                  <Loader2 className="w-3 h-3 animate-spin" />
                                                ) : (
                                                  <ShieldCheck className="w-3 h-3" />
                                                )}
                                                <span>Apply Secure Fix</span>
                                              </button>
                                            )}
                                          </div>
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}

          {sending && (
            <div className="flex items-center gap-2.5 pl-7 text-xs text-[var(--j-text-dim)]">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>
                {activeProject
                  ? `OTEX Code is reading ${activeProject.name} and working on your request...`
                  : "OTEX Code is building your solution..."}
              </span>
            </div>
          )}

          <div ref={chatEndRef} />
        </div>
      </div>

      {/* Bottom Chat Composer with "Select your project" */}
      <div className="shrink-0 px-4 pb-4 pt-2 bg-[var(--j-bg)]">
        <div className="max-w-3xl mx-auto">
          <div className="rounded-2xl border border-[var(--j-border-strong)] bg-[var(--j-surface)] p-2.5 shadow-lg space-y-2">
            <textarea
              value={composer}
              onChange={(e) => setComposer(e.target.value)}
              onKeyDown={handleComposerKeyDown}
              rows={2}
              placeholder={
                activeProject
                  ? `Tell OTEX Code what to build, fix, or audit in ${activeProject.name}...`
                  : "Ask OTEX Code to build any app, website, API, or select a project below..."
              }
              className="w-full px-2 pt-1.5 pb-0.5 bg-transparent text-sm text-[var(--j-text)] placeholder:text-[var(--j-text-faint)] focus:outline-none resize-none max-h-40"
            />

            {/* Bottom Controls Row: "Select your project" + Send */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[var(--j-border)]">
              <div className="relative flex flex-wrap items-center gap-1.5" ref={projectMenuRef}>
                <button
                  type="button"
                  disabled={importing}
                  onClick={() => setShowProjectMenu((v) => !v)}
                  className={`h-8 px-3 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                    activeProject
                      ? "border-white/30 bg-white/10 text-[var(--j-text)]"
                      : "border-[var(--j-border)] bg-[var(--j-bg)] text-[var(--j-text-dim)] hover:text-[var(--j-text)] hover:border-[var(--j-border-strong)]"
                  }`}
                >
                  {importing ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <FolderOpen className="w-3.5 h-3.5" />
                  )}
                  <span className="max-w-[180px] truncate">
                    {importing
                      ? "Importing..."
                      : activeProject
                        ? `${activeProject.name} (${selectedFileIds.length}/${files.length})`
                        : "Select your project"}
                  </span>
                  <ChevronDown className="w-3 h-3 opacity-70" />
                </button>

                {activeProject && (
                  <>
                    <button
                      type="button"
                      onClick={() => void attachProject(null, true)}
                      title="Detach project"
                      className="h-8 w-8 rounded-xl border border-[var(--j-border)] bg-[var(--j-bg)] text-[var(--j-text-faint)] hover:text-[var(--j-text)] flex items-center justify-center"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={sending || files.length === 0}
                      onClick={() =>
                        void handleSend(
                          "Run a comprehensive security and vulnerability audit on this project. Report severity, CWE, impact, and secure patched code for every real vulnerability found."
                        )
                      }
                      className="h-8 px-2.5 rounded-xl border border-[var(--j-border)] bg-[var(--j-bg)] text-xs font-medium text-[var(--j-text-dim)] hover:text-[var(--j-text)] hover:border-[var(--j-border-strong)] disabled:opacity-40 inline-flex items-center gap-1"
                    >
                      <ShieldAlert className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Audit</span>
                    </button>
                  </>
                )}

                {/* Popover Menu */}
                {showProjectMenu && (
                  <div className="absolute bottom-10 left-0 z-40 w-72 sm:w-80 rounded-2xl border border-[var(--j-border-strong)] bg-[var(--j-bg-sub)] shadow-2xl p-2 space-y-1.5">
                    <div className="px-2 pt-1 pb-0.5 text-[10px] font-mono uppercase tracking-wider text-[var(--j-text-faint)]">
                      Import From Device
                    </div>
                    <button
                      type="button"
                      onClick={() => folderInputRef.current?.click()}
                      className="w-full px-2.5 py-2 rounded-xl hover:bg-[var(--j-surface-hover)] text-left flex items-center gap-2.5 text-xs text-[var(--j-text)]"
                    >
                      <FolderUp className="w-4 h-4 text-[var(--j-text-dim)] shrink-0" />
                      <div className="min-w-0">
                        <div className="font-semibold">Import Project Folder</div>
                        <div className="text-[10px] text-[var(--j-text-faint)]">Reads your entire codebase</div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => filesInputRef.current?.click()}
                      className="w-full px-2.5 py-2 rounded-xl hover:bg-[var(--j-surface-hover)] text-left flex items-center gap-2.5 text-xs text-[var(--j-text)]"
                    >
                      <Upload className="w-4 h-4 text-[var(--j-text-dim)] shrink-0" />
                      <div className="min-w-0">
                        <div className="font-semibold">
                          {activeProject ? "Add Files to Project" : "Upload Code Files"}
                        </div>
                        <div className="text-[10px] text-[var(--j-text-faint)]">Select one or multiple files</div>
                      </div>
                    </button>

                    <div className="pt-1.5 border-t border-[var(--j-border)] px-2 text-[10px] font-mono uppercase tracking-wider text-[var(--j-text-faint)]">
                      Saved Projects ({projects.length})
                    </div>
                    <div className="max-h-48 overflow-y-auto space-y-0.5">
                      <button
                        type="button"
                        onClick={() => void attachProject(null, true)}
                        className={`w-full px-2.5 py-1.5 rounded-lg text-left text-xs flex items-center justify-between gap-2 ${
                          activeProjectId === null
                            ? "bg-[var(--j-surface-hover)] text-[var(--j-text)] font-semibold"
                            : "text-[var(--j-text-dim)] hover:bg-[var(--j-surface)]"
                        }`}
                      >
                        <span className="inline-flex items-center gap-2">
                          <Wand2 className="w-3.5 h-3.5" />
                          <span>No project (build new)</span>
                        </span>
                        {activeProjectId === null && <Check className="w-3.5 h-3.5" />}
                      </button>

                      {projects.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => void attachProject(p.id, true)}
                          className={`w-full px-2.5 py-1.5 rounded-lg text-left text-xs flex items-center justify-between gap-2 ${
                            activeProjectId === p.id
                              ? "bg-[var(--j-surface-hover)] text-[var(--j-text)] font-semibold"
                              : "text-[var(--j-text-dim)] hover:bg-[var(--j-surface)]"
                          }`}
                        >
                          <span className="inline-flex items-center gap-2 min-w-0">
                            <FolderKanban className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">{p.name}</span>
                          </span>
                          <span className="text-[10px] font-mono text-[var(--j-text-faint)] shrink-0">
                            {p.file_count ?? 0}f
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => void handleSend()}
                disabled={sending || !composer.trim()}
                aria-label="Send message to OTEX Code"
                className="h-8 px-3.5 rounded-xl bg-white text-black text-xs font-semibold hover:bg-neutral-200 disabled:opacity-40 inline-flex items-center gap-1.5"
              >
                {sending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ArrowUp className="w-3.5 h-3.5" />}
                <span>Send</span>
              </button>
            </div>
          </div>
          <div className="mt-1.5 text-center text-[10px] text-[var(--j-text-faint)]">
            OTEX Code is specialized in software engineering &amp; defensive vulnerability auditing.
          </div>
        </div>
      </div>

      {/* Slide-Over Project Files & Code Editor Drawer */}
      {showDrawer && activeProject && (
        <div className="absolute inset-0 z-50 bg-black/60 backdrop-blur-xs flex justify-end">
          <div className="w-full max-w-4xl h-full bg-[var(--j-bg)] border-l border-[var(--j-border-strong)] flex flex-col shadow-2xl">
            <div className="shrink-0 h-12 px-4 border-b border-[var(--j-border)] bg-[var(--j-bg-sub)] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <FolderKanban className="w-4 h-4 text-[var(--j-text)] shrink-0" />
                <span className="font-display text-sm font-bold truncate">{activeProject.name}</span>
                <span className="text-[11px] font-mono text-[var(--j-text-faint)] shrink-0">
                  {selectedFileIds.length}/{files.length} targeted
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void api.otex.exportProject(activeProject.id, activeProject.name)}
                  className="h-8 px-2.5 rounded-lg border border-[var(--j-border)] bg-[var(--j-surface)] text-xs text-[var(--j-text)] inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Export</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowDrawer(false)}
                  className="w-8 h-8 rounded-lg hover:bg-[var(--j-surface-hover)] flex items-center justify-center text-[var(--j-text-dim)]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 min-h-0 flex flex-col sm:flex-row overflow-hidden">
              {/* File List */}
              <div className="w-full sm:w-64 shrink-0 border-b sm:border-b-0 sm:border-r border-[var(--j-border)] bg-[var(--j-bg-sub)] flex flex-col max-h-56 sm:max-h-none">
                <div className="shrink-0 p-2.5 border-b border-[var(--j-border)] space-y-2">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[11px] font-mono uppercase text-[var(--j-text-faint)]">Files</span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setShowNewFile((v) => !v)}
                        title="New file"
                        className="w-6 h-6 rounded border border-[var(--j-border)] bg-[var(--j-surface)] flex items-center justify-center text-[var(--j-text-dim)] hover:text-[var(--j-text)]"
                      >
                        <FilePlus2 className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => filesInputRef.current?.click()}
                        title="Upload files"
                        className="w-6 h-6 rounded border border-[var(--j-border)] bg-[var(--j-surface)] flex items-center justify-center text-[var(--j-text-dim)] hover:text-[var(--j-text)]"
                      >
                        <Upload className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                  {showNewFile && (
                    <div className="flex items-center gap-1">
                      <input
                        type="text"
                        value={newFilePath}
                        onChange={(e) => setNewFilePath(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") void handleCreateFile();
                          if (e.key === "Escape") setShowNewFile(false);
                        }}
                        placeholder="src/app.ts"
                        className="flex-1 min-w-0 h-7 rounded bg-[var(--j-bg)] border border-[var(--j-border)] px-2 text-[11px] font-mono text-[var(--j-text)]"
                      />
                      <button
                        type="button"
                        onClick={() => void handleCreateFile()}
                        className="h-7 px-2 rounded bg-white text-black text-[11px] font-semibold"
                      >
                        Add
                      </button>
                    </div>
                  )}
                  <div className="flex items-center justify-between text-[10px] text-[var(--j-text-faint)]">
                    <span>AI Context</span>
                    <div className="flex items-center gap-2">
                      <button type="button" onClick={() => setSelectedFileIds(files.map((f) => f.id))}>
                        All
                      </button>
                      <button type="button" onClick={() => setSelectedFileIds([])}>
                        None
                      </button>
                    </div>
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5">
                  {files.map((f) => {
                    const checked = selectedFileIds.includes(f.id);
                    const active = f.id === activeFileId;
                    return (
                      <div
                        key={f.id}
                        className={`group flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-xs ${
                          active
                            ? "bg-[var(--j-surface-hover)] text-[var(--j-text)]"
                            : "text-[var(--j-text-dim)] hover:bg-[var(--j-surface)]"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => toggleFileSelected(f.id)}
                          className="shrink-0"
                          title={checked ? "Exclude from AI" : "Include in AI"}
                        >
                          {checked ? <CheckSquare className="w-3.5 h-3.5" /> : <Square className="w-3.5 h-3.5 opacity-60" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveFileId(f.id);
                            setDraftContent(f.content);
                          }}
                          className="flex-1 min-w-0 flex items-center gap-1.5 text-left"
                        >
                          <span className="truncate font-mono text-[11px]">{f.path}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteFile(f)}
                          className="opacity-0 group-hover:opacity-100 text-[var(--j-text-faint)] hover:text-red-400"
                          title="Delete file"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    );
                  })}
                </div>

                <div className="shrink-0 p-2 border-t border-[var(--j-border)]">
                  {confirmDeleteProj ? (
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-red-300">Delete project?</span>
                      <div className="flex gap-1">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteProj(false)}
                          className="px-2 py-0.5 rounded border border-[var(--j-border)]"
                        >
                          No
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteProject()}
                          className="px-2 py-0.5 rounded bg-red-600 text-white font-semibold"
                        >
                          Yes
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteProj(true)}
                      className="w-full h-7 rounded text-[11px] text-[var(--j-text-faint)] hover:text-red-300 hover:bg-red-500/10 inline-flex items-center justify-center gap-1"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Delete Project</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Editor */}
              <div className="flex-1 min-w-0 min-h-0 flex flex-col">
                {activeFile ? (
                  <>
                    <div className="shrink-0 h-10 px-3 border-b border-[var(--j-border)] bg-[var(--j-surface)] flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <FileCode2 className="w-3.5 h-3.5 text-[var(--j-text-dim)] shrink-0" />
                        <span className="font-mono text-xs truncate">{activeFile.path}</span>
                        <span className="text-[10px] font-mono text-[var(--j-text-faint)] hidden sm:inline">
                          {formatBytes(draftContent.length)}
                        </span>
                        {isDirty && <span className="text-[10px] text-amber-300 font-mono">• unsaved</span>}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={handleDownloadActiveFile}
                          className="h-7 px-2 rounded border border-[var(--j-border)] bg-[var(--j-bg)] text-[var(--j-text-dim)] hover:text-[var(--j-text)]"
                          title="Download file"
                        >
                          <Download className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={!isDirty || savingFile}
                          onClick={() => void handleSaveActiveFile()}
                          className="h-7 px-2.5 rounded bg-white text-black text-[11px] font-semibold disabled:opacity-40 inline-flex items-center gap-1"
                        >
                          {savingFile ? <Loader2 className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />}
                          <span>Save</span>
                        </button>
                      </div>
                    </div>

                    <div className="flex-1 min-h-0 flex overflow-auto font-mono text-xs leading-6">
                      <div
                        aria-hidden="true"
                        className="shrink-0 select-none py-3 px-2.5 text-right text-[var(--j-text-faint)] border-r border-[var(--j-border)] bg-[var(--j-bg-sub)]/60 tabular-nums"
                      >
                        {Array.from({ length: lineCount }).map((_, i) => (
                          <div key={i}>{i + 1}</div>
                        ))}
                      </div>
                      <textarea
                        value={draftContent}
                        onChange={(e) => setDraftContent(e.target.value)}
                        onKeyDown={(e) => {
                          if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
                            e.preventDefault();
                            if (isDirty && !savingFile) void handleSaveActiveFile();
                          }
                        }}
                        spellCheck={false}
                        className="flex-1 min-w-[300px] min-h-full py-3 px-3 bg-transparent text-[var(--j-text)] focus:outline-none resize-none whitespace-pre overflow-x-auto leading-6"
                      />
                    </div>
                  </>
                ) : (
                  <div className="flex-1 flex items-center justify-center text-xs text-[var(--j-text-faint)]">
                    Select a file to view or edit.
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
