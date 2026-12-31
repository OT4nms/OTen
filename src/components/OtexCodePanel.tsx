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
  Cpu,
  Crown,
  Download,
  ExternalLink,
  Eye,
  FileArchive,
  FileCode2,
  FilePlus2,
  FileText,
  Folder,
  FolderKanban,
  FolderOpen,
  FolderPlus,
  GitCompare,
  Github,
  History,
  Image as ImageIcon,
  LayoutTemplate,
  Loader2,
  MessageSquare,
  MoreHorizontal,
  PanelLeft,
  Paperclip,
  Pencil,
  Pin,
  PinOff,
  Play,
  Plus,
  RefreshCw,
  Save,
  Search,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Square,
  TerminalSquare,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { api, type OtexStreamCallbacks, type OtexStreamError } from "../api/client";
import type {
  OtexAccentPreset,
  OtexAuditFinding,
  OtexChatMessage,
  OtexConversation,
  OtexDesignOptions,
  OtexFilePatch,
  OtexFileSnapshot,
  OtexFontPreset,
  OtexIntelligenceMode,
  OtexMediaImage,
  OtexModeConfig,
  OtexModelOption,
  OtexMotionLevel,
  OtexProject,
  OtexProjectFile,
  OtexProjectIntelligence,
  OtexSeverity,
  OtexStack,
  OtexStatus,
  OtexVisualStyle,
  OtexWorkspaceAction,
} from "../types";
import { loadUiState, saveUiState } from "../utils/workspaceSync";
import { CodeMirrorEditor } from "./otex/CodeMirrorEditor";
import { DiffViewer } from "./otex/DiffViewer";
import { LivePreviewPane } from "./otex/LivePreviewPane";
import { MediaLibraryPane } from "./otex/MediaLibraryPane";
import { TerminalPane } from "./otex/TerminalPane";
import { DocsAndTemplatesPane } from "./otex/DocsAndTemplatesPane";
import { ProjectIntelligencePane } from "./otex/ProjectIntelligencePane";
import { SkillsManagerPane } from "./otex/SkillsManagerPane";
import { OpenFolderModal } from "./otex/OpenFolderModal";
import { ExportProjectModal } from "./otex/ExportProjectModal";
import {
  createEmptySkipped,
  hasIgnoredDirSegment,
  isBinaryOtexPath,
  isSensitiveOtexPath,
  OTEX_MAX_IMPORT_FILE_BYTES,
  OTEX_MAX_IMPORT_FILES,
  OTEX_MAX_IMPORT_TOTAL_BYTES,
  pickFolderWithBrowserPicker,
  sanitizeRelativeImportPath,
  scanBrowserDirectoryInput,
  type PendingFolderImport,
} from "../utils/otexFolderImport";
import { InlinePluginActionCard } from "./InlinePluginActionCard";
import { getWorkspaceAccessToken } from "../utils/workspaceAuth";

interface OtexCodePanelProps {
  onOpenPlans: () => void;
  onOpenPlugins?: () => void;
  onRefreshSession?: () => Promise<void>;
}

type MainView = "chat" | "code" | "preview" | "media" | "templates" | "docs" | "skills";

const DESIGN_OPTIONS_STORAGE_KEY = "oten_otex_design_options_v1";
const AUTO_PREVIEW_STORAGE_KEY = "oten_otex_auto_preview_v1";

const DEFAULT_DESIGN_OPTIONS: OtexDesignOptions = {
  style: "auto",
  motion: "kinetic",
  accent: "auto",
  fonts: "auto",
  include_images: true,
  dark_mode_toggle: false,
  multilingual: false,
  interactive_forms: true,
  filters_search: false,
  charts_metrics: false,
};

function loadDesignOptions(): OtexDesignOptions {
  try {
    const raw = localStorage.getItem(DESIGN_OPTIONS_STORAGE_KEY);
    if (!raw) return DEFAULT_DESIGN_OPTIONS;
    const parsed = JSON.parse(raw) as Partial<OtexDesignOptions>;
    return { ...DEFAULT_DESIGN_OPTIONS, ...parsed };
  } catch {
    return DEFAULT_DESIGN_OPTIONS;
  }
}

function loadAutoPreview(): boolean {
  try {
    const raw = localStorage.getItem(AUTO_PREVIEW_STORAGE_KEY);
    if (raw === null) return true;
    return raw === "1";
  } catch {
    return true;
  }
}

const VISUAL_STYLE_CHOICES: Array<{ id: OtexVisualStyle; label: string }> = [
  { id: "auto", label: "Auto" },
  { id: "editorial", label: "Editorial" },
  { id: "luxury-dark", label: "Luxury Dark" },
  { id: "bento-saas", label: "Bento SaaS" },
  { id: "minimal-light", label: "Minimal" },
  { id: "bold-glass", label: "Bold Glass" },
  { id: "warm-craft", label: "Warm Craft" },
];

const MOTION_CHOICES: Array<{ id: OtexMotionLevel; label: string }> = [
  { id: "off", label: "Off" },
  { id: "subtle", label: "Subtle" },
  { id: "kinetic", label: "Kinetic" },
  { id: "cinematic", label: "Cinematic" },
];

const ACCENT_CHOICES: Array<{ id: OtexAccentPreset; label: string; swatch: string }> = [
  { id: "auto", label: "Auto", swatch: "linear-gradient(135deg,#0d9488,#2563eb)" },
  { id: "emerald", label: "Emerald", swatch: "#10b981" },
  { id: "sapphire", label: "Sapphire", swatch: "#3b82f6" },
  { id: "teal", label: "Teal", swatch: "#14b8a6" },
  { id: "amber", label: "Amber", swatch: "#f59e0b" },
  { id: "crimson", label: "Crimson", swatch: "#e11d48" },
  { id: "monochrome", label: "Mono", swatch: "#52525b" },
];

const FONT_CHOICES: Array<{ id: OtexFontPreset; label: string }> = [
  { id: "auto", label: "Auto Pair" },
  { id: "editorial-serif", label: "Editorial Serif" },
  { id: "modern-geometric", label: "Geometric" },
  { id: "luxury-classic", label: "Luxury Classic" },
  { id: "bold-display", label: "Bold Display" },
];

const SEVERITY_TEXT: Record<OtexSeverity, string> = {
  critical: "text-red-600 dark:text-red-400",
  high: "text-orange-600 dark:text-orange-400",
  medium: "text-amber-600 dark:text-amber-400",
  low: "text-sky-600 dark:text-sky-400",
  info: "text-[var(--j-text-dim)]",
};

const STACK_OPTIONS: Array<{ id: OtexStack; label: string }> = [
  { id: "web", label: "Web (HTML/CSS/JS)" },
  { id: "fullstack", label: "Full-Stack (React/Node)" },
  { id: "api", label: "REST API (Express)" },
  { id: "python", label: "Python (FastAPI/CLI)" },
  { id: "security", label: "Security Audit / Tooling" },
  { id: "cli", label: "CLI Utility" },
  { id: "custom", label: "Custom" },
];

function normalizeOtenModelId(model?: string | null): string {
  const clean = String(model || "").trim().toLowerCase();
  if (!clean || clean === "auto") return "auto";
  if (clean === "oten-fast" || clean === "oten-code" || clean === "oten-pro" || clean === "oten-ultra") return clean;
  if (clean === "gemini-3.5-flash-lite" || clean === "gemini-3.1-flash-lite") return "oten-fast";
  if (clean === "gemini-helium" || clean === "gemini-4-hydrogen") return "oten-pro";
  if (clean === "gemini-4-neon") return "oten-code";
  if (clean === "gemini-4-carbon") return "oten-ultra";
  if (clean.includes("gemini")) return "oten-pro";
  return clean;
}

function formatOtenModelLabel(model?: string | null): string {
  const norm = normalizeOtenModelId(model);
  switch (norm) {
    case "auto":
      return "Auto";
    case "oten-fast":
      return "OTen Fast";
    case "oten-code":
      return "OTen Code";
    case "oten-pro":
      return "OTen Pro";
    case "oten-ultra":
      return "OTen Ultra";
    default:
      return norm;
  }
}

function sanitizeOtenModelMentions(text?: string | null): string {
  return String(text || "")
    .replace(/\bgemini-4-carbon\b/gi, "OTen Ultra")
    .replace(/\bgemini-4-neon\b/gi, "OTen Code")
    .replace(/\bgemini-4-hydrogen\b/gi, "OTen Pro")
    .replace(/\bgemini-(?:helium|3\.5-flash-lite|3\.1-flash-lite)\b/gi, "OTen Fast")
    .replace(/\bGemini\b/gi, "OTen AI");
}

const FALLBACK_MODES: OtexModeConfig[] = [
  {
    mode: "low",
    label: "LOW",
    thinking: "minimal",
    preferredModel: "oten-fast",
    contextChars: 28000,
    maxFiles: 6,
    maxSteps: 3,
    timeoutMs: 35000,
    verifyPass: false,
    description: "Instant replies and fast coding answers with minimal thinking latency.",
  },
  {
    mode: "medium",
    label: "MEDIUM",
    thinking: "low",
    preferredModel: "oten-pro",
    contextChars: 64000,
    maxFiles: 14,
    maxSteps: 5,
    timeoutMs: 60000,
    verifyPass: false,
    description: "Fast OTen Pro engine tuned for coding, chat, project ideas, and multi-file edits.",
  },
  {
    mode: "high",
    label: "HIGH",
    thinking: "medium",
    preferredModel: "oten-code",
    contextChars: 120000,
    maxFiles: 28,
    maxSteps: 8,
    timeoutMs: 95000,
    verifyPass: true,
    description: "Deep architecture context with automatic static verification pass.",
  },
  {
    mode: "ultra",
    label: "ULTRA",
    thinking: "high",
    preferredModel: "oten-ultra",
    contextChars: 200000,
    maxFiles: 45,
    maxSteps: 12,
    timeoutMs: 140000,
    verifyPass: true,
    description: "Maximum reasoning depth, widest repo index, and full review trace.",
  },
];

const IGNORED_PATH_RE = /(^|\/)(node_modules|\.git|dist|build|\.next|\.cache|__pycache__|\.venv|venv|coverage)\//i;
const BINARY_EXT_RE =
  /\.(png|jpe?g|gif|webp|ico|svg|pdf|zip|tar|gz|7z|rar|exe|dll|so|dylib|apk|mp3|mp4|wav|mov|woff2?|ttf|otf|eot|db|sqlite3?)$/i;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatOtexTimestamp(iso?: string): string {
  if (!iso) return "";
  const parsed = new Date(iso.includes("T") ? iso : `${iso.replace(" ", "T")}Z`);
  if (Number.isNaN(parsed.getTime())) return iso.slice(0, 10);
  const now = new Date();
  if (parsed.toDateString() === now.toDateString()) {
    return parsed.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }
  return parsed.toLocaleDateString([], { month: "short", day: "numeric" });
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Failed to read file."));
    reader.readAsDataURL(file);
  });
}

function countLineDelta(original: string, proposed: string): { added: number; removed: number } {
  const a = (original || "").split("\n");
  const b = (proposed || "").split("\n");
  const setA = new Set(a);
  const setB = new Set(b);
  let added = 0;
  let removed = 0;
  for (const line of b) if (!setA.has(line)) added++;
  for (const line of a) if (!setB.has(line)) removed++;
  return { added, removed };
}

interface TreeNode {
  name: string;
  path: string;
  isDir: boolean;
  file?: OtexProjectFile;
  children: TreeNode[];
}

function buildFileTree(files: OtexProjectFile[]): TreeNode[] {
  const root: TreeNode[] = [];
  const dirMap = new Map<string, TreeNode>();

  const ensureDir = (dirPath: string): TreeNode => {
    const existing = dirMap.get(dirPath);
    if (existing) return existing;
    const parts = dirPath.split("/");
    const name = parts[parts.length - 1];
    const node: TreeNode = { name, path: dirPath, isDir: true, children: [] };
    dirMap.set(dirPath, node);
    if (parts.length === 1) {
      root.push(node);
    } else {
      const parent = ensureDir(parts.slice(0, -1).join("/"));
      parent.children.push(node);
    }
    return node;
  };

  for (const file of files) {
    const parts = file.path.split("/");
    const fileNode: TreeNode = { name: parts[parts.length - 1], path: file.path, isDir: false, file, children: [] };
    if (parts.length === 1) {
      root.push(fileNode);
    } else {
      const parent = ensureDir(parts.slice(0, -1).join("/"));
      parent.children.push(fileNode);
    }
  }

  const sortNodes = (nodes: TreeNode[]) => {
    nodes.sort((a, b) => {
      if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    for (const n of nodes) if (n.isDir) sortNodes(n.children);
  };
  sortNodes(root);
  return root;
}

function useIsLightTheme(): boolean {
  const [isLight, setIsLight] = useState(
    () => typeof document !== "undefined" && document.documentElement.getAttribute("data-theme") === "light"
  );
  useEffect(() => {
    if (typeof document === "undefined") return;
    const update = () => setIsLight(document.documentElement.getAttribute("data-theme") === "light");
    update();
    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => observer.disconnect();
  }, []);
  return isLight;
}

export function OtexCodePanel({ onOpenPlans, onOpenPlugins, onRefreshSession }: OtexCodePanelProps) {
  const isLightTheme = useIsLightTheme();
  const initialUi = useMemo(() => loadUiState(), []);

  // Access status
  const [status, setStatus] = useState<OtexStatus | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [refreshingStatus, setRefreshingStatus] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Models & intelligence modes (unchanged backend routing logic)
  const [modes, setModes] = useState<OtexModeConfig[]>(FALLBACK_MODES);
  const [models, setModels] = useState<OtexModelOption[]>([]);
  const [intelligenceMode, setIntelligenceMode] = useState<OtexIntelligenceMode>(
    initialUi.otexIntelligenceMode || "medium"
  );
  const [selectedModel, setSelectedModel] = useState<string>(
    normalizeOtenModelId(initialUi.otexModel || "auto")
  );
  const [autoApply, setAutoApply] = useState(true);
  const [designOptions, setDesignOptions] = useState<OtexDesignOptions>(() => loadDesignOptions());
  const [autoOpenPreview, setAutoOpenPreview] = useState<boolean>(() => loadAutoPreview());

  // Layout state (Codex / Claude Code minimal shell)
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mainView, setMainView] = useState<MainView>("chat");
  const [terminalOpen, setTerminalOpen] = useState(false);
  const [showIntelDrawer, setShowIntelDrawer] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [showModePopover, setShowModePopover] = useState(false);
  const [showStudioPopover, setShowStudioPopover] = useState(false);
  const [queuedTerminalCmd, setQueuedTerminalCmd] = useState<string | null>(null);

  // Projects & files
  const [projects, setProjects] = useState<OtexProject[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<number | null>(null);
  const [activeProject, setActiveProject] = useState<OtexProject | null>(null);
  const [files, setFiles] = useState<OtexProjectFile[]>([]);
  const [selectedFileIds, setSelectedFileIds] = useState<number[]>([]);
  const [intelligence, setIntelligence] = useState<OtexProjectIntelligence | null>(null);
  const [snapshots, setSnapshots] = useState<OtexFileSnapshot[]>([]);
  const [importing, setImporting] = useState(false);

  // Project menus & modals
  const [showSidebarProjectMenu, setShowSidebarProjectMenu] = useState(false);
  const [showComposerProjectMenu, setShowComposerProjectMenu] = useState(false);
  const [projectSearch, setProjectSearch] = useState("");
  const [editingProjId, setEditingProjId] = useState<number | null>(null);
  const [editingProjName, setEditingProjName] = useState("");
  const [showNewProjModal, setShowNewProjModal] = useState(false);
  const [newProjName, setNewProjName] = useState("");
  const [newProjStack, setNewProjStack] = useState<OtexStack>("web");
  const [newProjIncludeStarter, setNewProjIncludeStarter] = useState(true);
  const [creatingProj, setCreatingProj] = useState(false);
  const [confirmDeleteProj, setConfirmDeleteProj] = useState(false);
  const [pendingFolderImport, setPendingFolderImport] = useState<PendingFolderImport | null>(null);
  const [folderImportProgress, setFolderImportProgress] = useState(0);
  const [folderImportLabel, setFolderImportLabel] = useState("");
  const [folderImportError, setFolderImportError] = useState<string | null>(null);
  const [showExportModal, setShowExportModal] = useState(false);
  const [exportReadyProject, setExportReadyProject] = useState<{ id: number; name: string } | null>(null);
  const [showPublishGithubModal, setShowPublishGithubModal] = useState(false);
  const [ghRepoName, setGhRepoName] = useState("");
  const [ghRepoDesc, setGhRepoDesc] = useState("");
  const [ghRepoPrivate, setGhRepoPrivate] = useState(false);
  const [ghPublishing, setGhPublishing] = useState(false);
  const [ghNeedsConnect, setGhNeedsConnect] = useState(false);
  const [ghPublishError, setGhPublishError] = useState<string | null>(null);
  const [ghPublishResult, setGhPublishResult] = useState<{
    repo: { full_name: string; html_url: string };
    pushed_count: number;
    skipped_count: number;
  } | null>(null);

  const sidebarProjMenuRef = useRef<HTMLDivElement | null>(null);
  const composerProjMenuRef = useRef<HTMLDivElement | null>(null);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);
  const modePopoverRef = useRef<HTMLDivElement | null>(null);
  const studioPopoverRef = useRef<HTMLDivElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const filesInputRef = useRef<HTMLInputElement | null>(null);
  const zipInputRef = useRef<HTMLInputElement | null>(null);
  const editorHostRef = useRef<HTMLDivElement | null>(null);

  // Explorer & Editor state
  const [fileSearch, setFileSearch] = useState("");
  const [filesSectionOpen, setFilesSectionOpen] = useState(true);
  const [historySectionOpen, setHistorySectionOpen] = useState(true);
  const [collapsedDirs, setCollapsedDirs] = useState<Set<string>>(() => new Set());
  const [openFileIds, setOpenFileIds] = useState<number[]>([]);
  const [activeFileId, setActiveFileId] = useState<number | null>(null);
  const [draftsByFileId, setDraftsByFileId] = useState<Record<number, string>>({});
  const [readOnly, setReadOnly] = useState(false);
  const [showDiff, setShowDiff] = useState(false);
  const [cursorPos, setCursorPos] = useState({ line: 1, col: 1 });
  const [savingFile, setSavingFile] = useState(false);
  const [showNewFile, setShowNewFile] = useState(false);
  const [newFilePath, setNewFilePath] = useState("");
  const [showNewFolder, setShowNewFolder] = useState(false);
  const [newFolderPath, setNewFolderPath] = useState("");
  const [renamingFileId, setRenamingFileId] = useState<number | null>(null);
  const [renamingFilePath, setRenamingFilePath] = useState("");
  const [showSaveAs, setShowSaveAs] = useState(false);
  const [saveAsPath, setSaveAsPath] = useState("");

  // Conversation history
  const [conversations, setConversations] = useState<OtexConversation[]>([]);
  const [activeConvId, setActiveConvId] = useState<number | null>(initialUi.activeOtexConversationId ?? null);
  const [historySearch, setHistorySearch] = useState("");
  const [editingConvId, setEditingConvId] = useState<number | null>(null);
  const [editingTitle, setEditingTitle] = useState("");
  const [confirmClearHistory, setConfirmClearHistory] = useState(false);
  const [clearingHistory, setClearingHistory] = useState(false);

  // Chat state & UI streaming presentation
  const [messages, setMessages] = useState<OtexChatMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [composer, setComposer] = useState("");
  const [sending, setSending] = useState(false);
  const [streamingMsgId, setStreamingMsgId] = useState<number | null>(null);
  const [streamedChars, setStreamedChars] = useState<number>(0);
  const [applyingKey, setApplyingKey] = useState<string | null>(null);
  const [dismissedPatchKeys, setDismissedPatchKeys] = useState<Set<string>>(() => new Set());
  const [expandedPatchKeys, setExpandedPatchKeys] = useState<Set<string>>(() => new Set());
  const [expandedTraceIds, setExpandedTraceIds] = useState<Set<number>>(() => new Set());
  const [expandedFindingKey, setExpandedFindingKey] = useState<string | null>(null);
  const [activityLabel, setActivityLabel] = useState("Thinking...");
  const [streamStatusDetail, setStreamStatusDetail] = useState<string | null>(null);
  const [liveStreamText, setLiveStreamText] = useState("");
  const didStreamLiveRef = useRef(false);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);
  const [lastFailedBuildRunId, setLastFailedBuildRunId] = useState<number | null>(null);
  const [lastErrorRetryable, setLastErrorRetryable] = useState(false);
  const activeReqTokenRef = useRef(0);
  const activeAbortRef = useRef<AbortController | null>(null);
  const inFlightRef = useRef(false);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    return () => {
      activeAbortRef.current?.abort();
      activeAbortRef.current = null;
    };
  }, []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((prev) => (prev === msg ? null : prev)), 3000);
  }, []);

  const activeFile = useMemo(
    () => files.find((f) => f.id === activeFileId) || null,
    [files, activeFileId]
  );

  const activeDraft = activeFile ? (draftsByFileId[activeFile.id] ?? activeFile.content) : "";
  const isDirty = activeFile ? activeDraft !== activeFile.content : false;

  const dirtyFileIds = useMemo(() => {
    const s = new Set<number>();
    for (const f of files) {
      if (draftsByFileId[f.id] !== undefined && draftsByFileId[f.id] !== f.content) s.add(f.id);
    }
    return s;
  }, [files, draftsByFileId]);

  const activeModeConfig = useMemo(
    () => modes.find((m) => m.mode === intelligenceMode) || FALLBACK_MODES[1],
    [modes, intelligenceMode]
  );

  const filteredProjects = useMemo(() => {
    const q = projectSearch.trim().toLowerCase();
    return projects.filter((p) => !q || p.name.toLowerCase().includes(q) || String(p.stack).toLowerCase().includes(q));
  }, [projects, projectSearch]);

  const filteredConversations = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return conversations.filter(
      (c) => !q || c.title.toLowerCase().includes(q) || (c.project_name || "").toLowerCase().includes(q)
    );
  }, [conversations, historySearch]);

  const filteredFiles = useMemo(() => {
    const q = fileSearch.trim().toLowerCase();
    return files.filter((f) => !q || f.path.toLowerCase().includes(q));
  }, [files, fileSearch]);

  const fileTree = useMemo(() => buildFileTree(filteredFiles), [filteredFiles]);

  // Persist UI preferences
  useEffect(() => {
    saveUiState({ otexIntelligenceMode: intelligenceMode });
  }, [intelligenceMode]);

  useEffect(() => {
    saveUiState({ otexModel: selectedModel });
  }, [selectedModel]);

  useEffect(() => {
    if (mainView === "chat") {
      chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages.length, sending, streamedChars, mainView]);

  // Progressive text reveal on freshly received assistant messages (visual polish over existing non-streaming JSON endpoint)
  useEffect(() => {
    if (streamingMsgId === null) return;
    const target = messages.find((m) => m.id === streamingMsgId);
    if (!target) {
      setStreamingMsgId(null);
      return;
    }
    const total = target.content.length;
    if (streamedChars >= total) {
      setStreamingMsgId(null);
      return;
    }
    const step = Math.max(8, Math.ceil(total / 36));
    const timer = window.setTimeout(() => {
      setStreamedChars((prev) => Math.min(total, prev + step));
    }, 18);
    return () => window.clearTimeout(timer);
  }, [streamingMsgId, streamedChars, messages]);

  // Rotating subtle tool activity indicator while waiting (unless live stream status is active)
  useEffect(() => {
    if (!sending) {
      setStreamStatusDetail(null);
      return;
    }
    const phases = activeProjectId
      ? ["Reading project context...", "Planning changes...", "Generating response..."]
      : ["Analyzing request...", "Drafting architecture...", "Generating response..."];
    let i = 0;
    setActivityLabel(phases[0]);
    const id = window.setInterval(() => {
      i = (i + 1) % phases.length;
      setActivityLabel(phases[i]);
    }, 2400);
    return () => window.clearInterval(id);
  }, [sending, activeProjectId]);

  // Auto-size composer textarea cleanly
  useEffect(() => {
    const el = composerRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 168)}px`;
  }, [composer]);

  // Close menus on outside click
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (showSidebarProjectMenu && sidebarProjMenuRef.current && !sidebarProjMenuRef.current.contains(target)) {
        setShowSidebarProjectMenu(false);
        setConfirmDeleteProj(false);
      }
      if (showComposerProjectMenu && composerProjMenuRef.current && !composerProjMenuRef.current.contains(target)) {
        setShowComposerProjectMenu(false);
      }
      if (showMoreMenu && moreMenuRef.current && !moreMenuRef.current.contains(target)) {
        setShowMoreMenu(false);
      }
      if (showModePopover && modePopoverRef.current && !modePopoverRef.current.contains(target)) {
        setShowModePopover(false);
      }
      if (showStudioPopover && studioPopoverRef.current && !studioPopoverRef.current.contains(target)) {
        setShowStudioPopover(false);
      }
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [showSidebarProjectMenu, showComposerProjectMenu, showMoreMenu, showModePopover, showStudioPopover]);

  useEffect(() => {
    try {
      localStorage.setItem(DESIGN_OPTIONS_STORAGE_KEY, JSON.stringify(designOptions));
    } catch {
      // ignore storage quota errors
    }
  }, [designOptions]);

  useEffect(() => {
    try {
      localStorage.setItem(AUTO_PREVIEW_STORAGE_KEY, autoOpenPreview ? "1" : "0");
    } catch {
      // ignore storage quota errors
    }
  }, [autoOpenPreview]);

  const activeStudioOptionCount = useMemo(() => {
    let n = 0;
    if (designOptions.style !== "auto") n++;
    if (designOptions.motion !== "kinetic") n++;
    if (designOptions.accent !== "auto") n++;
    if (designOptions.fonts !== "auto") n++;
    if (designOptions.dark_mode_toggle) n++;
    if (designOptions.multilingual) n++;
    if (designOptions.filters_search) n++;
    if (designOptions.charts_metrics) n++;
    if (!designOptions.include_images) n++;
    return n;
  }, [designOptions]);

  const refreshProjectMeta = useCallback(async (projectId: number) => {
    try {
      const [intelRes, snapRes] = await Promise.all([
        api.otex.getProjectIntelligence(projectId),
        api.otex.listSnapshots(projectId),
      ]);
      setIntelligence(intelRes.intelligence);
      setSnapshots(snapRes.snapshots);
    } catch {
      // non-fatal
    }
  }, []);

  const loadConversationMessages = useCallback(async (convId: number | null) => {
    if (!convId) {
      setMessages([]);
      return;
    }
    setLoadingMessages(true);
    try {
      const res = await api.otex.listConversationMessages(convId);
      setMessages(res.messages);
    } catch {
      setMessages([]);
    } finally {
      setLoadingMessages(false);
    }
  }, []);

  const attachProject = useCallback(
    async (projectId: number | null, syncToActiveConv = false) => {
      setConfirmDeleteProj(false);
      saveUiState({ activeOtexProjectId: projectId });
      if (!projectId) {
        setActiveProjectId(null);
        setActiveProject(null);
        setFiles([]);
        setSelectedFileIds([]);
        setOpenFileIds([]);
        setActiveFileId(null);
        setDraftsByFileId({});
        setIntelligence(null);
        setSnapshots([]);
        setShowDiff(false);
        if (syncToActiveConv && activeConvId) {
          void api.otex
            .renameConversation(activeConvId, { project_id: null })
            .then(({ conversation }) => {
              setConversations((prev) => prev.map((c) => (c.id === conversation.id ? conversation : c)));
            })
            .catch(() => {});
        }
        return;
      }

      try {
        const res = await api.otex.getProject(projectId);
        setActiveProjectId(res.project.id);
        setActiveProject(res.project);
        setFiles(res.files);
        setSelectedFileIds(res.files.map((f) => f.id));
        setDraftsByFileId({});
        setShowDiff(false);
        const firstFile = res.files[0] || null;
        setOpenFileIds(firstFile ? [firstFile.id] : []);
        setActiveFileId(firstFile?.id ?? null);
        void refreshProjectMeta(res.project.id);

        if (syncToActiveConv && activeConvId) {
          void api.otex
            .renameConversation(activeConvId, { project_id: res.project.id })
            .then(({ conversation }) => {
              setConversations((prev) => prev.map((c) => (c.id === conversation.id ? conversation : c)));
            })
            .catch(() => {});
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load project.");
      }
    },
    [activeConvId, refreshProjectMeta]
  );

  const loadWorkspace = useCallback(async () => {
    setError(null);
    setStatusLoading(true);
    try {
      const st = await api.otex.getStatus();
      setStatus(st);
      if (!st.unlocked) return;

      const [projRes, convRes, modelRes] = await Promise.all([
        api.otex.listProjects(),
        api.otex.listConversations(),
        api.otex.getModels().catch(() => null),
      ]);
      setProjects(projRes.projects);
      setConversations(convRes.conversations);
      if (modelRes) {
        if (modelRes.modes?.length) setModes(modelRes.modes);
        if (modelRes.models?.length) setModels(modelRes.models);
      }

      const savedProjId = loadUiState().activeOtexProjectId ?? null;
      const validProj = savedProjId ? projRes.projects.find((p) => p.id === savedProjId) : projRes.projects[0];
      if (validProj) {
        await attachProject(validProj.id, false);
      }

      const savedConvId = loadUiState().activeOtexConversationId ?? null;
      const validConv = savedConvId ? convRes.conversations.find((c) => c.id === savedConvId) : convRes.conversations[0];
      if (validConv) {
        setActiveConvId(validConv.id);
        saveUiState({ activeOtexConversationId: validConv.id });
        await loadConversationMessages(validConv.id);
      } else {
        setActiveConvId(null);
        saveUiState({ activeOtexConversationId: null });
        setMessages([]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to initialize OTEX Code.");
    } finally {
      setStatusLoading(false);
    }
  }, [attachProject, loadConversationMessages]);

  useEffect(() => {
    void loadWorkspace();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleRefreshAccess = async () => {
    setRefreshingStatus(true);
    try {
      if (onRefreshSession) await onRefreshSession();
      await loadWorkspace();
    } finally {
      setRefreshingStatus(false);
    }
  };

  // File & editor actions
  const openFile = useCallback((file: OtexProjectFile) => {
    setOpenFileIds((prev) => (prev.includes(file.id) ? prev : [...prev, file.id]));
    setActiveFileId(file.id);
    setMainView("code");
    setShowDiff(false);
  }, []);

  const openFileByPath = useCallback(
    (filePath: string) => {
      const found = files.find((f) => f.path === filePath);
      if (found) openFile(found);
      else showToast(`File not found: ${filePath}`);
    },
    [files, openFile, showToast]
  );

  const closeFileTab = (fileId: number) => {
    setOpenFileIds((prev) => {
      const next = prev.filter((id) => id !== fileId);
      if (activeFileId === fileId) setActiveFileId(next[next.length - 1] ?? null);
      return next;
    });
  };

  const triggerEditorSearch = () => {
    const cmContent = editorHostRef.current?.querySelector(".cm-content") as HTMLElement | null;
    if (!cmContent) return;
    cmContent.focus();
    const isMac = /mac/i.test(navigator.platform || "");
    cmContent.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "f",
        code: "KeyF",
        ctrlKey: !isMac,
        metaKey: isMac,
        bubbles: true,
        cancelable: true,
      })
    );
  };

  const handleSaveFile = useCallback(
    async (targetPath?: string) => {
      if (!activeProjectId || !activeFile) return;
      const savePath = (targetPath || activeFile.path).trim();
      if (!savePath) return;
      setSavingFile(true);
      setError(null);
      try {
        const res = await api.otex.saveFile(activeProjectId, savePath, activeDraft, "Manual save");
        setFiles((prev) => {
          const exists = prev.some((f) => f.id === res.file.id);
          const next = exists ? prev.map((f) => (f.id === res.file.id ? res.file : f)) : [...prev, res.file];
          return next.sort((a, b) => a.path.localeCompare(b.path));
        });
        setDraftsByFileId((prev) => {
          const next = { ...prev };
          delete next[activeFile.id];
          delete next[res.file.id];
          return next;
        });
        setOpenFileIds((prev) => (prev.includes(res.file.id) ? prev : [...prev, res.file.id]));
        setActiveFileId(res.file.id);
        setShowSaveAs(false);
        setSaveAsPath("");
        void refreshProjectMeta(activeProjectId);
        showToast(`Saved ${res.file.path}`);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to save file.");
      } finally {
        setSavingFile(false);
      }
    },
    [activeProjectId, activeFile, activeDraft, refreshProjectMeta, showToast]
  );

  const handleCreateFile = async () => {
    if (!activeProjectId || !newFilePath.trim()) return;
    setError(null);
    try {
      const res = await api.otex.saveFile(activeProjectId, newFilePath.trim(), "", "File created");
      setFiles((prev) => {
        const exists = prev.some((f) => f.id === res.file.id);
        const next = exists ? prev.map((f) => (f.id === res.file.id ? res.file : f)) : [...prev, res.file];
        return next.sort((a, b) => a.path.localeCompare(b.path));
      });
      setSelectedFileIds((prev) => (prev.includes(res.file.id) ? prev : [...prev, res.file.id]));
      openFile(res.file);
      setNewFilePath("");
      setShowNewFile(false);
      void refreshProjectMeta(activeProjectId);
      showToast(`Created ${res.file.path}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create file.");
    }
  };

  const handleCreateFolder = async () => {
    const clean = newFolderPath.trim().replace(/^\/+|\/+$/g, "");
    if (!clean) return;
    if (!activeProjectId) {
      // No project open: create a new project named after the folder
      setCreatingProj(true);
      try {
        const res = await api.otex.createProject({ name: clean, stack: "web", include_starter: false });
        const list = await api.otex.listProjects();
        setProjects(list.projects);
        await attachProject(res.project.id, true);
        setNewFolderPath("");
        setShowNewFolder(false);
        showToast(`Created workspace "${res.project.name}"`);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to create folder.");
      } finally {
        setCreatingProj(false);
      }
      return;
    }
    setError(null);
    try {
      const keepPath = `${clean}/.gitkeep`;
      const res = await api.otex.saveFile(activeProjectId, keepPath, "", "Folder created");
      setFiles((prev) => {
        const exists = prev.some((f) => f.id === res.file.id);
        const next = exists ? prev.map((f) => (f.id === res.file.id ? res.file : f)) : [...prev, res.file];
        return next.sort((a, b) => a.path.localeCompare(b.path));
      });
      setCollapsedDirs((prev) => {
        const next = new Set(prev);
        next.delete(clean);
        return next;
      });
      setNewFolderPath("");
      setShowNewFolder(false);
      void refreshProjectMeta(activeProjectId);
      showToast(`Created folder ${clean}/`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create folder.");
    }
  };

  const handleRenameFile = async (file: OtexProjectFile) => {
    if (!activeProjectId || !renamingFilePath.trim() || renamingFilePath.trim() === file.path) {
      setRenamingFileId(null);
      return;
    }
    try {
      const res = await api.otex.renameFile(activeProjectId, file.id, renamingFilePath.trim());
      setFiles((prev) =>
        prev.map((f) => (f.id === file.id ? res.file : f)).sort((a, b) => a.path.localeCompare(b.path))
      );
      setRenamingFileId(null);
      void refreshProjectMeta(activeProjectId);
      showToast(`Renamed to ${res.file.path}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to rename file.");
    }
  };

  const handleDeleteFile = async (file: OtexProjectFile) => {
    if (!activeProjectId) return;
    try {
      await api.otex.deleteFile(activeProjectId, file.id);
      setFiles((prev) => prev.filter((f) => f.id !== file.id));
      setSelectedFileIds((prev) => prev.filter((id) => id !== file.id));
      closeFileTab(file.id);
      void refreshProjectMeta(activeProjectId);
      showToast(`Deleted ${file.path}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete file.");
    }
  };

  const handleRestoreSnapshot = async (snapshotId: number) => {
    if (!activeProjectId) return;
    try {
      const res = await api.otex.restoreSnapshot(activeProjectId, snapshotId);
      setFiles((prev) => {
        const exists = prev.some((f) => f.id === res.file.id);
        const next = exists ? prev.map((f) => (f.id === res.file.id ? res.file : f)) : [...prev, res.file];
        return next.sort((a, b) => a.path.localeCompare(b.path));
      });
      setDraftsByFileId((prev) => {
        const next = { ...prev };
        delete next[res.file.id];
        return next;
      });
      openFile(res.file);
      void refreshProjectMeta(activeProjectId);
      showToast(`Restored ${res.file.path}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to restore snapshot.");
    }
  };

  // Project CRUD & imports
  const handleCreateProject = async () => {
    if (!newProjName.trim() || creatingProj) return;
    setCreatingProj(true);
    setError(null);
    try {
      const res = await api.otex.createProject({
        name: newProjName.trim(),
        stack: newProjStack,
        include_starter: newProjIncludeStarter,
      });
      const list = await api.otex.listProjects();
      setProjects(list.projects);
      await attachProject(res.project.id, true);
      setShowNewProjModal(false);
      setNewProjName("");
      setShowSidebarProjectMenu(false);
      setShowComposerProjectMenu(false);
      setExportReadyProject({ id: res.project.id, name: res.project.name });
      showToast(`Created "${res.project.name}" — ready to export.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create project.");
    } finally {
      setCreatingProj(false);
    }
  };

  const handleTogglePinProject = async (proj: OtexProject) => {
    try {
      const nextPinned = !Boolean(proj.is_pinned);
      await api.otex.updateProject(proj.id, { is_pinned: nextPinned });
      const list = await api.otex.listProjects();
      setProjects(list.projects);
      if (activeProject?.id === proj.id) {
        setActiveProject((prev) => (prev ? { ...prev, is_pinned: nextPinned } : prev));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update project.");
    }
  };

  const handleRenameProject = async (projId: number) => {
    if (!editingProjName.trim()) {
      setEditingProjId(null);
      return;
    }
    try {
      const res = await api.otex.updateProject(projId, { name: editingProjName.trim() });
      setProjects((prev) => prev.map((p) => (p.id === projId ? { ...p, name: res.project.name } : p)));
      if (activeProject?.id === projId) setActiveProject((prev) => (prev ? { ...prev, name: res.project.name } : prev));
      setEditingProjId(null);
      showToast(`Renamed to "${res.project.name}"`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to rename project.");
    }
  };

  const handleDeleteProject = async () => {
    if (!activeProjectId) return;
    try {
      await api.otex.deleteProject(activeProjectId);
      const list = await api.otex.listProjects();
      setProjects(list.projects);
      await attachProject(list.projects[0]?.id ?? null, true);
      setShowSidebarProjectMenu(false);
      setShowComposerProjectMenu(false);
      showToast("Project deleted.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete project.");
    }
  };

  const handleOpenFolder = async () => {
    setShowSidebarProjectMenu(false);
    setShowComposerProjectMenu(false);
    setError(null);
    setFolderImportError(null);
    setFolderImportProgress(0);
    setFolderImportLabel("");

    if (window.otenDesktop?.openProjectFolder) {
      try {
        const picked = await window.otenDesktop.openProjectFolder();
        if (picked.canceled) return;
        const normalizedFiles = picked.files.map((f) => ({
          path: f.path,
          content: f.content,
          sizeBytes: typeof f.sizeBytes === "number" ? f.sizeBytes : new Blob([f.content]).size,
        }));
        const totalBytes =
          typeof picked.totalBytes === "number"
            ? picked.totalBytes
            : normalizedFiles.reduce((sum, f) => sum + f.sizeBytes, 0);
        setPendingFolderImport({
          source: "electron",
          name: picked.name,
          localPath: picked.localPath,
          files: normalizedFiles,
          totalBytes,
          skipped: picked.skipped ?? createEmptySkipped(),
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to open local folder.");
      }
      return;
    }

    try {
      const result = await pickFolderWithBrowserPicker();
      if (result.status === "canceled") return;
      if (result.status === "ok") {
        setPendingFolderImport(result.data);
        return;
      }
    } catch {
      // Fall back cleanly to webkitdirectory file input below
    }
    folderInputRef.current?.click();
  };

  const handleConfirmFolderImport = async (projectName: string) => {
    if (!pendingFolderImport || pendingFolderImport.files.length === 0 || importing) return;
    setImporting(true);
    setFolderImportError(null);
    setFolderImportProgress(12);
    setFolderImportLabel(`Preparing ${pendingFolderImport.files.length} files...`);
    try {
      const payloadFiles = pendingFolderImport.files.map((f) => ({
        path: f.path,
        content: f.content,
      }));
      setFolderImportProgress(42);
      setFolderImportLabel(
        pendingFolderImport.source === "electron"
          ? `Importing "${projectName}"...`
          : `Uploading ${payloadFiles.length} files to workspace...`
      );
      const imported = await api.otex.importProject({
        name: projectName,
        files: payloadFiles,
      });
      if (pendingFolderImport.localPath) {
        setFolderImportProgress(72);
        setFolderImportLabel("Linking local folder path...");
        try {
          await api.otex.updateProject(imported.project.id, { local_path: pendingFolderImport.localPath });
        } catch {
          // Non-fatal: workspace import succeeded
        }
      }
      setFolderImportProgress(88);
      setFolderImportLabel("Opening project workspace...");
      const list = await api.otex.listProjects();
      setProjects(list.projects);
      await attachProject(imported.project.id, true);
      setFolderImportProgress(100);
      setPendingFolderImport(null);
      setFolderImportLabel("");
      showToast(`Imported "${projectName}" (${imported.files.length} files).`);
    } catch (err) {
      setFolderImportError(err instanceof Error ? err.message : "Failed to import folder.");
      setFolderImportProgress(0);
      setFolderImportLabel("");
    } finally {
      setImporting(false);
    }
  };

  const handleImportSelection = async (e: ChangeEvent<HTMLInputElement>, isFolder: boolean) => {
    const fileList = e.target.files;
    e.target.value = "";
    if (!fileList || fileList.length === 0) return;
    setError(null);

    if (isFolder) {
      try {
        const scanned = await scanBrowserDirectoryInput(fileList);
        setFolderImportError(null);
        setFolderImportProgress(0);
        setFolderImportLabel("");
        setPendingFolderImport(scanned);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to read selected folder.");
      }
      return;
    }

    setImporting(true);
    try {
      const entries: Array<{ path: string; content: string }> = [];
      let skippedSensitive = 0;
      let totalBytes = 0;

      for (const file of Array.from(fileList)) {
        if (entries.length >= OTEX_MAX_IMPORT_FILES) break;
        const cleanPath = sanitizeRelativeImportPath(file.name);
        if (!cleanPath) continue;
        if (isSensitiveOtexPath(cleanPath)) {
          skippedSensitive += 1;
          continue;
        }
        if (hasIgnoredDirSegment(cleanPath) || isBinaryOtexPath(cleanPath)) continue;
        if (file.size === 0 || file.size > OTEX_MAX_IMPORT_FILE_BYTES) continue;
        if (totalBytes + file.size > OTEX_MAX_IMPORT_TOTAL_BYTES) continue;
        const content = await file.text();
        if (content.includes("\0")) continue;
        entries.push({ path: cleanPath, content });
        totalBytes += file.size;
      }

      if (entries.length === 0) {
        setError(
          skippedSensitive > 0
            ? "Skipped sensitive files (.env, secrets, or keys). No eligible source files remained."
            : "No readable code/text files found in selection (max 100 files, 256 KB each)."
        );
        return;
      }
      // If attaching single/multiple files while a project is open, merge into active project
      if (activeProjectId) {
        for (const item of entries) {
          await api.otex.saveFile(activeProjectId, item.path, item.content, "Attached file");
        }
        const refreshed = await api.otex.getProject(activeProjectId);
        setFiles(refreshed.files);
        setSelectedFileIds(refreshed.files.map((f) => f.id));
        void refreshProjectMeta(activeProjectId);
        showToast(
          `Attached ${entries.length} file${entries.length === 1 ? "" : "s"} to ${activeProject?.name || "project"}${
            skippedSensitive > 0 ? ` (${skippedSensitive} sensitive skipped)` : ""
          }.`
        );
        return;
      }
      const imported = await api.otex.importProject({ name: "Imported Files", files: entries });
      const list = await api.otex.listProjects();
      setProjects(list.projects);
      await attachProject(imported.project.id, true);
      showToast(`Imported ${imported.files.length} file${imported.files.length === 1 ? "" : "s"}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Import failed.");
    } finally {
      setImporting(false);
    }
  };

  const handleImportZip = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setImporting(true);
    setError(null);
    try {
      const b64 = await readFileAsBase64(file);
      const res = await api.otex.inspectZip({
        content_base64: b64,
        import_as_project: true,
        name: file.name.replace(/\.zip$/i, ""),
      });
      if (res.project && res.files) {
        const list = await api.otex.listProjects();
        setProjects(list.projects);
        await attachProject(res.project.id, true);
        showToast(`Imported "${res.project.name}" (${res.files.length} files from ZIP).`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "ZIP import failed.");
    } finally {
      setImporting(false);
    }
  };

  const handleDownloadProjectZip = () => {
    if (!activeProject) return;
    setShowMoreMenu(false);
    setShowExportModal(true);
  };

  // Conversations CRUD
  const handleSelectConversation = async (conv: OtexConversation) => {
    setActiveConvId(conv.id);
    saveUiState({ activeOtexConversationId: conv.id });
    setEditingConvId(null);
    setMainView("chat");
    setStreamingMsgId(null);
    await loadConversationMessages(conv.id);
    if (conv.project_id && conv.project_id !== activeProjectId && projects.some((p) => p.id === conv.project_id)) {
      await attachProject(conv.project_id, false);
    }
  };

  const handleNewConversation = async () => {
    try {
      const res = await api.otex.createConversation({ title: "New Coding Chat", project_id: activeProjectId });
      setConversations((prev) => [res.conversation, ...prev]);
      setActiveConvId(res.conversation.id);
      saveUiState({ activeOtexConversationId: res.conversation.id });
      setMessages([]);
      setStreamingMsgId(null);
      setConfirmClearHistory(false);
      setMainView("chat");
      composerRef.current?.focus();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create chat.");
    }
  };

  const handleRenameConversation = async (convId: number) => {
    if (!editingTitle.trim()) {
      setEditingConvId(null);
      return;
    }
    try {
      const res = await api.otex.renameConversation(convId, { title: editingTitle.trim() });
      setConversations((prev) => prev.map((c) => (c.id === convId ? res.conversation : c)));
      setEditingConvId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to rename chat.");
    }
  };

  const handleDeleteConversation = async (convId: number) => {
    try {
      await api.otex.deleteConversation(convId);
      const remaining = conversations.filter((c) => c.id !== convId);
      setConversations(remaining);
      if (activeConvId === convId) {
        const next = remaining[0] || null;
        setActiveConvId(next?.id ?? null);
        saveUiState({ activeOtexConversationId: next?.id ?? null });
        await loadConversationMessages(next?.id ?? null);
      }
      showToast("Chat deleted.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete chat.");
    }
  };

  const handleClearAllConversations = async () => {
    setClearingHistory(true);
    try {
      await api.otex.clearAllConversations();
      setConversations([]);
      setActiveConvId(null);
      saveUiState({ activeOtexConversationId: null });
      setMessages([]);
      setConfirmClearHistory(false);
      showToast("Chat history cleared.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to clear history.");
    } finally {
      setClearingHistory(false);
    }
  };

  const createStreamHandlers = useCallback(
    (reqToken: number, startingProjectId: number | null): OtexStreamCallbacks => ({
      onStart: (ev) => {
        if (activeReqTokenRef.current !== reqToken) return;
        if (ev.conversation) {
          const conv = ev.conversation;
          setActiveConvId(conv.id);
          saveUiState({ activeOtexConversationId: conv.id });
          setConversations((prev) => [conv, ...prev.filter((c) => c.id !== conv.id)]);
        }
        if (ev.user_message) {
          const um = ev.user_message;
          setMessages((prev) => (prev.some((m) => m.id === um.id) ? prev : [...prev, um]));
        }
      },
      onStatus: (ev) => {
        if (activeReqTokenRef.current !== reqToken) return;
        setStreamStatusDetail(ev.detail ? `${ev.label} · ${ev.detail}` : ev.label);
      },
      onDelta: (delta) => {
        if (activeReqTokenRef.current !== reqToken) return;
        didStreamLiveRef.current = true;
        setLiveStreamText((prev) => prev + delta);
      },
      onPlan: (ev) => {
        if (activeReqTokenRef.current !== reqToken) return;
        const fileCount = typeof ev.totalFiles === "number" ? ev.totalFiles : Array.isArray(ev.files) ? ev.files.length : 0;
        setStreamStatusDetail(`Planned ${fileCount} files (${ev.totalBatches} step(s)) for ${ev.name}`);
      },
      onBatchDone: (ev) => {
        if (activeReqTokenRef.current !== reqToken) return;
        setStreamStatusDetail(`Step ${ev.batchIndex}/${ev.totalBatches} saved (${ev.filesGenerated} files) · ${ev.modelUsed}`);
      },
      onFile: (ev) => {
        if (activeReqTokenRef.current !== reqToken) return;
        if (ev.project) {
          const proj = ev.project;
          setProjects((prev) => [proj, ...prev.filter((p) => p.id !== proj.id)]);
          setActiveProjectId(proj.id);
          setActiveProject(proj);
          saveUiState({ activeOtexProjectId: proj.id });
        }
        if (Array.isArray(ev.files) && ev.files.length > 0) {
          setFiles(ev.files);
          setSelectedFileIds(ev.files.map((f) => f.id));
          setOpenFileIds((prev) => (prev.length === 0 && ev.file ? [ev.file.id] : prev));
          setActiveFileId((prev) => prev || ev.file?.id || startingProjectId || ev.files[0]?.id || null);
        }
      },
    }),
    []
  );

  const applyCompletedOtexResponse = useCallback(
    async (res: import("../types").OtexChatResponse, fallbackProjectId: number | null) => {
      if (res.conversation) {
        const conv = res.conversation;
        setActiveConvId(conv.id);
        saveUiState({ activeOtexConversationId: conv.id });
        setConversations((prev) => [conv, ...prev.filter((c) => c.id !== conv.id)]);
      }

      setMessages((prev) => {
        const next = prev.filter((m) => m.id !== res.user_message.id && m.id !== res.assistant_message.id);
        return [...next, res.user_message, res.assistant_message];
      });
      if (!didStreamLiveRef.current && res.assistant_message.content.length > 260) {
        setStreamingMsgId(res.assistant_message.id);
        setStreamedChars(Math.min(60, res.assistant_message.content.length));
      } else {
        setStreamingMsgId(null);
        setStreamedChars(res.assistant_message.content.length);
      }
      setLiveStreamText("");
      didStreamLiveRef.current = false;

      if (res.created_project && res.created_files) {
        const list = await api.otex.listProjects();
        setProjects(list.projects);
        setActiveProjectId(res.created_project.id);
        setActiveProject(res.created_project);
        saveUiState({ activeOtexProjectId: res.created_project.id });
        setFiles(res.created_files);
        setSelectedFileIds(res.created_files.map((f) => f.id));
        const first = res.created_files[0];
        if (first) {
          setOpenFileIds([first.id]);
          setActiveFileId(first.id);
        }
        setDraftsByFileId({});
        void refreshProjectMeta(res.created_project.id);
        setExportReadyProject({ id: res.created_project.id, name: res.created_project.name });
        showToast(`Created "${res.created_project.name}" — ready to preview & export.`);
        if (autoOpenPreview && res.created_files.some((f) => f.path.toLowerCase().endsWith(".html"))) {
          setMainView("preview");
        }
      } else if (res.updated_project_files && fallbackProjectId) {
        setFiles(res.updated_project_files);
        setSelectedFileIds(res.updated_project_files.map((f) => f.id));
        void refreshProjectMeta(fallbackProjectId);
        showToast("Applied edits (previous versions backed up in Snapshots).");
        const didEditFiles = Boolean(res.assistant_message.meta?.updated_files?.length);
        if (
          autoOpenPreview &&
          didEditFiles &&
          res.updated_project_files.some((f) => f.path.toLowerCase().endsWith(".html"))
        ) {
          setMainView("preview");
        }
      }
    },
    [autoOpenPreview, refreshProjectMeta, showToast]
  );

  // AI Agent Chat (preserves full existing backend agent & routing with live SSE streaming)
  const handleSend = async (promptOverride?: string) => {
    const text = (promptOverride ?? composer).trim();
    if (!text || sending || inFlightRef.current) return;
    if (/^\/(clear|cls)$/i.test(text)) {
      if (!promptOverride) setComposer("");
      setError(null);
      setLastFailedPrompt(null);
      setLastFailedBuildRunId(null);
      setLastErrorRetryable(false);
      if (activeConvId) {
        try {
          await api.otex.deleteConversation(activeConvId);
          setConversations((prev) => prev.filter((c) => c.id !== activeConvId));
        } catch (err) {
          setError(err instanceof Error ? err.message : "Failed to clear chat.");
          return;
        }
      }
      setActiveConvId(null);
      saveUiState({ activeOtexConversationId: null });
      setMessages([]);
      setStreamingMsgId(null);
      setStreamedChars(0);
      showToast("Chat cleared.");
      return;
    }

    const reqToken = ++activeReqTokenRef.current;
    const abortController = new AbortController();
    activeAbortRef.current?.abort();
    activeAbortRef.current = abortController;
    inFlightRef.current = true;

    const requestId =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `otex-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

    setSending(true);
    setStreamStatusDetail(null);
    setLiveStreamText("");
    didStreamLiveRef.current = false;
    setError(null);
    setLastFailedPrompt(null);
    setLastFailedBuildRunId(null);
    setLastErrorRetryable(false);
    if (!promptOverride) setComposer("");
    setMainView("chat");
    try {
      const res = await api.otex.sendChatStream(
        {
          message: text,
          project_id: activeProjectId,
          conversation_id: activeConvId,
          file_ids: selectedFileIds,
          intelligence_mode: intelligenceMode,
          model: selectedModel,
          auto_apply: autoApply,
          request_id: requestId,
          design_options: designOptions,
        },
        createStreamHandlers(reqToken, activeProjectId),
        { signal: abortController.signal, googleAccessToken: getWorkspaceAccessToken() }
      );

      if (activeReqTokenRef.current !== reqToken) return;
      await applyCompletedOtexResponse(res, activeProjectId);
    } catch (err) {
      if (activeReqTokenRef.current !== reqToken || abortController.signal.aborted) return;
      if (err instanceof DOMException && err.name === "AbortError") return;

      const typedErr = err as OtexStreamError;
      if (typedErr.errorKind === "aborted") return;

      // Preserve conversation, user message, and any partial generated files from interrupted builds
      if (typedErr.conversation) {
        const conv = typedErr.conversation;
        setActiveConvId(conv.id);
        saveUiState({ activeOtexConversationId: conv.id });
        setConversations((prev) => [conv, ...prev.filter((c) => c.id !== conv.id)]);
      }
      if (typedErr.userMessage) {
        const userMsg = typedErr.userMessage;
        setMessages((prev) => (prev.some((m) => m.id === userMsg.id) ? prev : [...prev, userMsg]));
      }
      if (typedErr.partialProject && Array.isArray(typedErr.partialFiles)) {
        const pp = typedErr.partialProject;
        setProjects((prev) => [pp, ...prev.filter((p) => p.id !== pp.id)]);
        setActiveProjectId(pp.id);
        setActiveProject(pp);
        saveUiState({ activeOtexProjectId: pp.id });
        setFiles(typedErr.partialFiles);
        setSelectedFileIds(typedErr.partialFiles.map((f) => f.id));
        if (typedErr.partialFiles[0]) {
          setOpenFileIds((prev) => (prev.length > 0 ? prev : [typedErr.partialFiles![0].id]));
          setActiveFileId((prev) => prev || typedErr.partialFiles![0].id);
        }
      }

      setError(typedErr instanceof Error ? typedErr.message : "Agent request failed. Please click Retry.");
      setLastFailedPrompt(text);
      setLastFailedBuildRunId(typedErr.buildRunId || null);
      setLastErrorRetryable(typedErr.retryable !== false);
      if (!promptOverride) setComposer((prev) => prev || text);
    } finally {
      if (activeAbortRef.current === abortController) {
        activeAbortRef.current = null;
      }
      if (activeReqTokenRef.current === reqToken) {
        inFlightRef.current = false;
        setSending(false);
        setStreamStatusDetail(null);
        setLiveStreamText("");
        didStreamLiveRef.current = false;
      }
    }
  };

  const handleResumeBuild = async (buildRunId: number) => {
    if (!buildRunId || sending || inFlightRef.current) return;
    const reqToken = ++activeReqTokenRef.current;
    const abortController = new AbortController();
    activeAbortRef.current?.abort();
    activeAbortRef.current = abortController;
    inFlightRef.current = true;

    setSending(true);
    setStreamStatusDetail("Resuming interrupted build...");
    setError(null);
    setLastErrorRetryable(false);
    setMainView("chat");
    try {
      const res = await api.otex.resumeChatStream(
        buildRunId,
        createStreamHandlers(reqToken, activeProjectId),
        { signal: abortController.signal }
      );
      if (activeReqTokenRef.current !== reqToken) return;
      setLastFailedBuildRunId(null);
      setLastFailedPrompt(null);
      await applyCompletedOtexResponse(res, res.created_project?.id ?? activeProjectId);
    } catch (err) {
      if (activeReqTokenRef.current !== reqToken || abortController.signal.aborted) return;
      if (err instanceof DOMException && err.name === "AbortError") return;
      const typedErr = err as OtexStreamError;
      if (typedErr.errorKind === "aborted") return;
      if (typedErr.partialProject && Array.isArray(typedErr.partialFiles)) {
        setActiveProjectId(typedErr.partialProject.id);
        setActiveProject(typedErr.partialProject);
        setFiles(typedErr.partialFiles);
        setSelectedFileIds(typedErr.partialFiles.map((f) => f.id));
      }
      setError(typedErr instanceof Error ? typedErr.message : "Failed to resume build.");
      setLastFailedBuildRunId(typedErr.buildRunId || buildRunId);
      setLastErrorRetryable(typedErr.retryable !== false);
    } finally {
      if (activeAbortRef.current === abortController) {
        activeAbortRef.current = null;
      }
      if (activeReqTokenRef.current === reqToken) {
        inFlightRef.current = false;
        setSending(false);
        setStreamStatusDetail(null);
      }
    }
  };

  const handleStop = () => {
    activeReqTokenRef.current += 1;
    inFlightRef.current = false;
    activeAbortRef.current?.abort();
    activeAbortRef.current = null;
    setSending(false);
    setStreamingMsgId(null);
    showToast("Stopped waiting for response.");
  };

  const handleApplyPatch = async (patch: OtexFilePatch, key: string) => {
    if (!activeProjectId) {
      setError("Select a project first to apply file edits.");
      return;
    }
    setApplyingKey(key);
    try {
      const saved = await api.otex.saveFile(
        activeProjectId,
        patch.path,
        patch.content,
        `AI patch: ${patch.reason || patch.path}`
      );
      setFiles((prev) => {
        const exists = prev.some((f) => f.id === saved.file.id);
        const next = exists ? prev.map((f) => (f.id === saved.file.id ? saved.file : f)) : [...prev, saved.file];
        return next.sort((a, b) => a.path.localeCompare(b.path));
      });
      setDraftsByFileId((prev) => {
        const next = { ...prev };
        delete next[saved.file.id];
        return next;
      });
      setSelectedFileIds((prev) => (prev.includes(saved.file.id) ? prev : [...prev, saved.file.id]));
      void refreshProjectMeta(activeProjectId);
      setDismissedPatchKeys((prev) => new Set(prev).add(key));
      showToast(`Applied changes to ${saved.file.path}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to apply patch.");
    } finally {
      setApplyingKey(null);
    }
  };

  const handleApplyFindingFix = async (finding: OtexAuditFinding, key: string) => {
    if (!activeProjectId) return;
    setApplyingKey(key);
    try {
      const saved = await api.otex.saveFile(
        activeProjectId,
        finding.file_path,
        finding.patched_code,
        `Security fix: ${finding.title}`
      );
      setFiles((prev) =>
        prev.map((f) => (f.id === saved.file.id ? saved.file : f)).sort((a, b) => a.path.localeCompare(b.path))
      );
      openFile(saved.file);
      void refreshProjectMeta(activeProjectId);
      showToast(`Applied fix to ${finding.file_path}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to apply security fix.");
    } finally {
      setApplyingKey(null);
    }
  };

  const handleRunProposedCommand = (cmd: string) => {
    setTerminalOpen(true);
    setQueuedTerminalCmd(cmd);
  };

  const handleExecuteWorkspaceAction = async (
    msgId: number,
    action: OtexWorkspaceAction,
    choice: "delete_project" | "clear_files" | "clear_chat" | "cancel"
  ) => {
    const key = `ws-${msgId}`;
    setApplyingKey(key);
    setError(null);
    try {
      let nextStatus: OtexWorkspaceAction["status"] = "cancelled";
      if (choice === "delete_project" && action.project_id) {
        await api.otex.deleteProject(action.project_id);
        const list = await api.otex.listProjects();
        setProjects(list.projects);
        if (activeProjectId === action.project_id) {
          await attachProject(list.projects[0]?.id ?? null, true);
        }
        nextStatus = "completed_deleted_project";
        showToast(`Deleted "${action.project_name}"`);
      } else if (choice === "clear_files" && action.project_id) {
        await api.otex.clearProjectFiles(action.project_id);
        if (activeProjectId === action.project_id) {
          setFiles([]);
          setSelectedFileIds([]);
          setOpenFileIds([]);
          setActiveFileId(null);
          setDraftsByFileId({});
          void refreshProjectMeta(action.project_id);
        }
        nextStatus = "completed_cleared_files";
        showToast(`Cleared files in "${action.project_name}" (backups saved in Snapshots)`);
      } else if (choice === "clear_chat") {
        if (activeConvId) {
          await api.otex.deleteConversation(activeConvId);
          setConversations((prev) => prev.filter((c) => c.id !== activeConvId));
        }
        setActiveConvId(null);
        saveUiState({ activeOtexConversationId: null });
        setMessages([]);
        showToast("Conversation cleared.");
        return;
      }

      if (msgId > 0) {
        await api.otex.updateWorkspaceActionStatus(msgId, nextStatus).catch(() => {});
      }
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId && m.meta?.workspace_action
            ? {
                ...m,
                meta: {
                  ...m.meta,
                  workspace_action: { ...m.meta.workspace_action, status: nextStatus },
                },
              }
            : m
        )
      );
      if (choice === "cancel") {
        showToast("Cancelled — project kept safely.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to complete workspace action.");
    } finally {
      setApplyingKey(null);
    }
  };

  const handleAppliedTemplate = async (project: OtexProject, tplFiles: OtexProjectFile[]) => {
    const list = await api.otex.listProjects();
    setProjects(list.projects);
    setActiveProjectId(project.id);
    setActiveProject(project);
    saveUiState({ activeOtexProjectId: project.id });
    setFiles(tplFiles);
    setSelectedFileIds(tplFiles.map((f) => f.id));
    setDraftsByFileId({});
    const first = tplFiles.find((f) => f.path.endsWith("index.html")) || tplFiles[0];
    setOpenFileIds(first ? [first.id] : []);
    setActiveFileId(first?.id ?? null);
    void refreshProjectMeta(project.id);
    setMainView(tplFiles.some((f) => f.path.toLowerCase().endsWith(".html")) ? "preview" : "code");
  };

  const handleDownloadActiveFile = () => {
    if (!activeFile) return;
    const blob = new Blob([activeDraft], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = activeFile.path.split("/").pop() || activeFile.path;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const toggleDir = (dirPath: string) => {
    setCollapsedDirs((prev) => {
      const next = new Set(prev);
      if (next.has(dirPath)) next.delete(dirPath);
      else next.add(dirPath);
      return next;
    });
  };

  const toggleFileSelected = (fileId: number) => {
    setSelectedFileIds((prev) => (prev.includes(fileId) ? prev.filter((id) => id !== fileId) : [...prev, fileId]));
  };

  const folderInputProps = {
    webkitdirectory: "",
    directory: "",
  } as unknown as InputHTMLAttributes<HTMLInputElement>;

  const renderProjectDropdownContent = (closeMenu: () => void) => (
    <div className="w-72 rounded-xl border border-[var(--j-border-strong)] bg-[var(--j-surface)] shadow-xl overflow-hidden">
      <div className="px-2.5 py-2 border-b border-[var(--j-border)] flex items-center gap-1.5">
        <Search className="w-3.5 h-3.5 text-[var(--j-text-faint)] shrink-0" />
        <input
          type="text"
          value={projectSearch}
          onChange={(e) => setProjectSearch(e.target.value)}
          placeholder="Search projects..."
          className="flex-1 bg-transparent text-xs text-[var(--j-text)] placeholder-[var(--j-text-faint)] focus:outline-none"
        />
      </div>
      <div className="p-1.5 border-b border-[var(--j-border)] grid grid-cols-2 gap-1 text-[11px]">
        <button
          type="button"
          onClick={() => {
            closeMenu();
            setShowNewProjModal(true);
          }}
          className="h-7 px-2 rounded-md bg-[var(--j-accent)] text-[var(--j-accent-fg)] font-medium inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-3 h-3" />
          <span>New Project</span>
        </button>
        <button
          type="button"
          onClick={() => void handleOpenFolder()}
          className="h-7 px-2 rounded-md border border-[var(--j-border)] hover:bg-[var(--j-surface-hover)] text-[var(--j-text)] inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
        >
          <FolderOpen className="w-3 h-3" />
          <span>Open Folder</span>
        </button>
      </div>
      <div className="max-h-56 overflow-y-auto divide-y divide-[var(--j-border)]">
        {filteredProjects.length === 0 ? (
          <div className="p-3 text-center text-xs text-[var(--j-text-faint)]">No projects yet.</div>
        ) : (
          filteredProjects.map((p) => {
            const isCurr = p.id === activeProjectId;
            return (
              <div
                key={p.id}
                className={`px-2.5 py-2 flex items-center justify-between gap-2 text-xs ${
                  isCurr ? "bg-[var(--j-surface-active)]" : "hover:bg-[var(--j-surface-hover)]"
                }`}
              >
                {editingProjId === p.id ? (
                  <div className="flex-1 flex items-center gap-1">
                    <input
                      type="text"
                      value={editingProjName}
                      onChange={(e) => setEditingProjName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") void handleRenameProject(p.id);
                        if (e.key === "Escape") setEditingProjId(null);
                      }}
                      autoFocus
                      className="flex-1 h-6 px-1.5 rounded border border-[var(--j-border-strong)] bg-[var(--j-bg)] text-xs"
                    />
                    <button type="button" onClick={() => void handleRenameProject(p.id)} className="text-emerald-500 cursor-pointer">
                      <Check className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      closeMenu();
                      void attachProject(p.id, true);
                    }}
                    className="flex-1 min-w-0 text-left cursor-pointer"
                  >
                    <div className="font-medium text-[var(--j-text)] truncate flex items-center gap-1.5">
                      {Boolean(p.is_pinned) && <Pin className="w-3 h-3 text-amber-500 shrink-0" />}
                      <span className="truncate">{p.name}</span>
                    </div>
                    <div className="text-[10px] text-[var(--j-text-faint)] tabular-nums truncate">
                      {p.stack} · {p.file_count ?? 0} files
                    </div>
                  </button>
                )}
                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    title={p.is_pinned ? "Unpin" : "Pin"}
                    onClick={() => void handleTogglePinProject(p)}
                    className="p-1 rounded hover:bg-[var(--j-bg-sub)] text-[var(--j-text-faint)] hover:text-[var(--j-text)] cursor-pointer"
                  >
                    {p.is_pinned ? <PinOff className="w-3 h-3" /> : <Pin className="w-3 h-3" />}
                  </button>
                  <button
                    type="button"
                    title="Rename"
                    onClick={() => {
                      setEditingProjId(p.id);
                      setEditingProjName(p.name);
                    }}
                    className="p-1 rounded hover:bg-[var(--j-bg-sub)] text-[var(--j-text-faint)] hover:text-[var(--j-text)] cursor-pointer"
                  >
                    <Pencil className="w-3 h-3" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
      {activeProject && (
        <div className="px-2 py-1.5 border-t border-[var(--j-border)] bg-[var(--j-bg-sub)] flex items-center justify-between text-[11px]">
          <button
            type="button"
            onClick={() => {
              closeMenu();
              void attachProject(null, true);
            }}
            className="px-2 py-1 rounded hover:bg-[var(--j-surface-hover)] text-[var(--j-text-dim)] cursor-pointer"
          >
            Close project
          </button>
          {confirmDeleteProj ? (
            <button
              type="button"
              onClick={() => void handleDeleteProject()}
              className="px-2 py-1 rounded bg-red-600 text-white font-medium cursor-pointer"
            >
              Confirm delete
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDeleteProj(true)}
              className="px-2 py-1 rounded hover:bg-red-500/10 text-red-500 cursor-pointer"
            >
              Delete
            </button>
          )}
        </div>
      )}
    </div>
  );

  const renderTree = (nodes: TreeNode[], depth = 0) =>
    nodes.map((node) => {
      if (node.isDir) {
        const isCollapsed = collapsedDirs.has(node.path);
        return (
          <div key={node.path}>
            <button
              type="button"
              onClick={() => toggleDir(node.path)}
              style={{ paddingLeft: `${8 + depth * 12}px` }}
              className="w-full h-7 pr-2 flex items-center gap-1.5 text-left text-[12px] text-[var(--j-text-dim)] hover:bg-[var(--j-surface-hover)] hover:text-[var(--j-text)] rounded-md cursor-pointer"
            >
              {isCollapsed ? <ChevronRight className="w-3 h-3 shrink-0" /> : <ChevronDown className="w-3 h-3 shrink-0" />}
              <Folder className="w-3.5 h-3.5 shrink-0 opacity-70" />
              <span className="truncate">{node.name}</span>
            </button>
            {!isCollapsed && renderTree(node.children, depth + 1)}
          </div>
        );
      }

      const file = node.file!;
      if (node.name === ".gitkeep") return null;
      const isSelected = selectedFileIds.includes(file.id);
      const isActive = activeFileId === file.id && mainView === "code";
      const isFileDirty = dirtyFileIds.has(file.id);

      if (renamingFileId === file.id) {
        return (
          <div key={file.id} className="px-2 py-0.5 flex items-center gap-1" style={{ paddingLeft: `${8 + depth * 12}px` }}>
            <input
              type="text"
              value={renamingFilePath}
              onChange={(e) => setRenamingFilePath(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void handleRenameFile(file);
                if (e.key === "Escape") setRenamingFileId(null);
              }}
              autoFocus
              className="flex-1 min-w-0 h-6 px-1.5 rounded border border-[var(--j-border-strong)] bg-[var(--j-surface)] text-[11px] font-mono text-[var(--j-text)]"
            />
            <button type="button" onClick={() => void handleRenameFile(file)} className="p-0.5 cursor-pointer text-emerald-500">
              <Check className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      }

      return (
        <div
          key={file.id}
          style={{ paddingLeft: `${8 + depth * 12}px` }}
          className={`group h-7 pr-1.5 rounded-md flex items-center gap-1.5 text-[12px] ${
            isActive
              ? "bg-[var(--j-surface-active)] text-[var(--j-text)] font-medium"
              : "text-[var(--j-text-dim)] hover:bg-[var(--j-surface-hover)] hover:text-[var(--j-text)]"
          }`}
        >
          <button
            type="button"
            onClick={() => toggleFileSelected(file.id)}
            title={isSelected ? "Included in AI context" : "Excluded from AI context"}
            className="shrink-0 text-[var(--j-text-faint)] hover:text-[var(--j-text)] cursor-pointer opacity-70 group-hover:opacity-100"
          >
            {isSelected ? <CheckSquare className="w-3 h-3" /> : <Square className="w-3 h-3" />}
          </button>
          <button
            type="button"
            onClick={() => openFile(file)}
            className="flex-1 min-w-0 flex items-center gap-1.5 text-left cursor-pointer"
          >
            <FileCode2 className="w-3.5 h-3.5 shrink-0 opacity-60" />
            <span className="truncate font-mono text-[11px]">{node.name}</span>
            {isFileDirty && <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />}
          </button>
          <div className="hidden group-hover:flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setRenamingFileId(file.id);
                setRenamingFilePath(file.path);
              }}
              title="Rename / Move"
              className="p-0.5 rounded hover:bg-[var(--j-surface-active)] cursor-pointer"
            >
              <Pencil className="w-2.5 h-2.5" />
            </button>
            <button
              type="button"
              onClick={() => void handleDeleteFile(file)}
              title="Delete file"
              className="p-0.5 rounded hover:bg-red-500/15 hover:text-red-500 cursor-pointer"
            >
              <Trash2 className="w-2.5 h-2.5" />
            </button>
          </div>
        </div>
      );
    });

  if (statusLoading) {
    return (
      <div className="flex-1 flex items-center justify-center bg-[var(--j-bg)] text-[var(--j-text-dim)]">
        <div className="inline-flex items-center gap-2 text-xs">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Loading OTEX Code...</span>
        </div>
      </div>
    );
  }

  if (!status?.unlocked) {
    return (
      <div className="flex-1 overflow-y-auto bg-[var(--j-bg)] p-6 sm:p-10 flex items-center justify-center">
        <div className="w-full max-w-2xl rounded-2xl border border-[var(--j-border)] bg-[var(--j-surface)] p-7 sm:p-9 space-y-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-mono text-[var(--j-text-faint)]">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Free Workspace · OTEX Code</span>
            </div>
            <h1 className="font-display text-2xl font-semibold tracking-tight text-[var(--j-text)]">
              OTEX Code
            </h1>
            <p className="text-sm text-[var(--j-text-dim)] leading-relaxed">
              Minimal AI coding workspace with project indexing, integrated editor, diffs, live preview,
              sandboxed terminal, and security audits.
            </p>
          </div>

          <div className="grid sm:grid-cols-3 gap-4 pt-2 border-t border-[var(--j-border)] text-xs text-[var(--j-text-dim)]">
            <div className="space-y-1">
              <div className="font-medium text-[var(--j-text)]">AI Chat &amp; Agent</div>
              <p>Plan, inspect, patch, and verify multi-file changes with LOW to ULTRA depth.</p>
            </div>
            <div className="space-y-1">
              <div className="font-medium text-[var(--j-text)]">Integrated Editor</div>
              <p>Syntax highlighting, file tabs, search, diff review, and automatic backups.</p>
            </div>
            <div className="space-y-1">
              <div className="font-medium text-[var(--j-text)]">Live Preview</div>
              <p>Sandboxed responsive preview with console output and isolated terminal.</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--j-border)]">
            <span className="text-xs text-[var(--j-text-faint)]">
              OTEX Code is free and active for every signed-in OTen account.
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleRefreshAccess()}
                disabled={refreshingStatus}
                className="h-9 px-3.5 rounded-lg border border-[var(--j-border)] bg-[var(--j-bg)] text-xs font-medium text-[var(--j-text)] hover:bg-[var(--j-surface-hover)] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshingStatus ? "animate-spin" : ""}`} />
                <span>Check access</span>
              </button>
              <button
                type="button"
                onClick={onOpenPlans}
                className="h-9 px-4 rounded-lg bg-[var(--j-accent)] text-[var(--j-accent-fg)] text-xs font-semibold hover:bg-[var(--j-accent-hover)] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Crown className="w-3.5 h-3.5" />
                <span>View plans</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex-1 flex flex-col min-h-0 bg-[var(--j-bg)] text-[var(--j-text)] overflow-hidden">
      {/* Hidden file pickers */}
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
      <input
        ref={zipInputRef}
        type="file"
        accept=".zip"
        onChange={(e) => void handleImportZip(e)}
        className="hidden"
      />

      {/* Minimal Top Navigation: Sidebar Toggle | Chat · Code · Preview | Quiet Utility Controls */}
      <header className="shrink-0 h-11 px-3 border-b border-[var(--j-border)] bg-[var(--j-bg)] flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setSidebarOpen((v) => !v)}
            title={sidebarOpen ? "Hide sidebar" : "Show sidebar"}
            className="w-7 h-7 rounded-md flex items-center justify-center text-[var(--j-text-dim)] hover:text-[var(--j-text)] hover:bg-[var(--j-surface-hover)] cursor-pointer shrink-0"
          >
            <PanelLeft className="w-4 h-4" />
          </button>
          <span className="text-[13px] font-medium text-[var(--j-text)] truncate whitespace-nowrap">
            {activeProject ? activeProject.name : "OTEX Code"}
          </span>
          {importing && (
            <span className="inline-flex items-center gap-1 text-[11px] text-[var(--j-text-faint)] whitespace-nowrap">
              <Loader2 className="w-3 h-3 animate-spin" />
              <span>Importing</span>
            </span>
          )}
        </div>

        {/* Center 3-Mode Navigation: Chat | Code | Preview */}
        <nav
          aria-label="Workspace view"
          className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[var(--j-bg-sub)] border border-[var(--j-border)] shrink-0"
        >
          {(
            [
              { id: "chat", label: "Chat", icon: MessageSquare },
              { id: "code", label: "Code", icon: Code2 },
              { id: "preview", label: "Preview", icon: Eye },
              { id: "media", label: "Photos", icon: ImageIcon },
            ] as const
          ).map(({ id, label, icon: Icon }) => {
            const active = mainView === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setMainView(id)}
                className={`h-7 px-3 rounded-md text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? "bg-[var(--j-surface-active)] text-[var(--j-text)]"
                    : "text-[var(--j-text-dim)] hover:text-[var(--j-text)]"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>

        {/* Quiet Right Utilities (Export Project + Skills + Terminal + Overflow Menu preserving all tools) */}
        <div className="flex items-center gap-1 shrink-0">
          {activeProject && (
            <>
              <button
                type="button"
                onClick={() => {
                  const slug = activeProject.name
                    .toLowerCase()
                    .replace(/[^a-z0-9._-]+/g, "-")
                    .replace(/^-+|-+$/g, "")
                    .slice(0, 50) || "oten-project";
                  setGhRepoName(slug);
                  setGhRepoDesc(activeProject.description || "");
                  setGhRepoPrivate(false);
                  setGhPublishError(null);
                  setGhNeedsConnect(false);
                  setGhPublishResult(null);
                  setShowPublishGithubModal(true);
                }}
                title="Publish project to GitHub with Built with OTen badge"
                className="h-7 px-2.5 rounded-md border border-[var(--j-border)] bg-[var(--j-bg-sub)] hover:bg-[var(--j-surface-hover)] text-xs font-medium text-[var(--j-text)] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Github className="w-3.5 h-3.5" />
                <span className="hidden md:inline">Publish</span>
              </button>
              <button
                type="button"
                onClick={() => setShowExportModal(true)}
                title="Export entire project as a standalone ZIP"
                className="h-7 px-2.5 rounded-md border border-[var(--j-border)] bg-[var(--j-bg-sub)] hover:bg-[var(--j-surface-hover)] text-xs font-medium text-[var(--j-text)] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Export Project</span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setMainView((v) => (v === "skills" ? "chat" : "skills"))}
            title="Toggle AI Agent Skills Manager"
            className={`h-7 px-2 rounded-md text-xs inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              mainView === "skills"
                ? "bg-[var(--j-surface-active)] text-[var(--j-text)]"
                : "text-[var(--j-text-dim)] hover:text-[var(--j-text)] hover:bg-[var(--j-surface-hover)]"
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Skills</span>
          </button>

          <button
            type="button"
            onClick={() => setTerminalOpen((v) => !v)}
            title="Toggle terminal"
            className={`h-7 px-2 rounded-md text-xs inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              terminalOpen
                ? "bg-[var(--j-surface-active)] text-[var(--j-text)]"
                : "text-[var(--j-text-dim)] hover:text-[var(--j-text)] hover:bg-[var(--j-surface-hover)]"
            }`}
          >
            <TerminalSquare className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Terminal</span>
          </button>

          <div className="relative" ref={moreMenuRef}>
            <button
              type="button"
              onClick={() => setShowMoreMenu((v) => !v)}
              title="More workspace tools"
              className="w-7 h-7 rounded-md flex items-center justify-center text-[var(--j-text-dim)] hover:text-[var(--j-text)] hover:bg-[var(--j-surface-hover)] cursor-pointer"
            >
              <MoreHorizontal className="w-4 h-4" />
            </button>

            {showMoreMenu && (
              <div className="absolute right-0 top-9 z-50 w-60 rounded-xl border border-[var(--j-border-strong)] bg-[var(--j-surface)] shadow-xl p-1.5 text-xs space-y-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setMainView("skills");
                    setShowMoreMenu(false);
                  }}
                  className="w-full h-8 px-2.5 rounded-md hover:bg-[var(--j-surface-hover)] flex items-center gap-2 text-left cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[var(--j-text-dim)]" />
                  <span>Skills manager</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMainView("templates");
                    setShowMoreMenu(false);
                  }}
                  className="w-full h-8 px-2.5 rounded-md hover:bg-[var(--j-surface-hover)] flex items-center gap-2 text-left cursor-pointer"
                >
                  <LayoutTemplate className="w-3.5 h-3.5 text-[var(--j-text-dim)]" />
                  <span>Starter templates</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMainView("docs");
                    setShowMoreMenu(false);
                  }}
                  className="w-full h-8 px-2.5 rounded-md hover:bg-[var(--j-surface-hover)] flex items-center gap-2 text-left cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5 text-[var(--j-text-dim)]" />
                  <span>Documents &amp; inspector</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowIntelDrawer((v) => !v);
                    setShowMoreMenu(false);
                  }}
                  className="w-full h-8 px-2.5 rounded-md hover:bg-[var(--j-surface-hover)] flex items-center gap-2 text-left cursor-pointer"
                >
                  <History className="w-3.5 h-3.5 text-[var(--j-text-dim)]" />
                  <span>Project intel &amp; snapshots</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowMoreMenu(false);
                    zipInputRef.current?.click();
                  }}
                  className="w-full h-8 px-2.5 rounded-md hover:bg-[var(--j-surface-hover)] flex items-center gap-2 text-left cursor-pointer"
                >
                  <FileArchive className="w-3.5 h-3.5 text-[var(--j-text-dim)]" />
                  <span>Import ZIP archive</span>
                </button>
                {activeProject && (
                  <>
                    <button
                      type="button"
                      onClick={handleDownloadProjectZip}
                      className="w-full h-8 px-2.5 rounded-md hover:bg-[var(--j-surface-hover)] flex items-center gap-2 text-left cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5 text-[var(--j-text-dim)]" />
                      <span>Export project ZIP</span>
                    </button>
                    {activeProject.local_path && window.otenDesktop?.revealProjectFolder && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowMoreMenu(false);
                          void window.otenDesktop?.revealProjectFolder?.(activeProject.local_path!);
                        }}
                        className="w-full h-8 px-2.5 rounded-md hover:bg-[var(--j-surface-hover)] flex items-center gap-2 text-left cursor-pointer"
                      >
                        <ExternalLink className="w-3.5 h-3.5 text-[var(--j-text-dim)]" />
                        <span>Open folder in OS</span>
                      </button>
                    )}
                  </>
                )}

                <div className="my-1 border-t border-[var(--j-border)]" />

                <div className="px-2.5 py-1.5 space-y-1.5">
                  <div className="text-[11px] text-[var(--j-text-faint)] flex items-center gap-1.5">
                    <Cpu className="w-3 h-3" />
                    <span>Model routing</span>
                  </div>
                  <select
                    value={selectedModel}
                    onChange={(e) => setSelectedModel(normalizeOtenModelId(e.target.value))}
                    className="w-full h-7 px-2 rounded-md border border-[var(--j-border)] bg-[var(--j-bg)] text-[11px] text-[var(--j-text)]"
                  >
                    <option value="auto">Auto ({formatOtenModelLabel(activeModeConfig.preferredModel)})</option>
                    {models.length > 0 ? (
                      models
                        .filter((mo) => mo.id !== "auto")
                        .map((mo) => (
                          <option key={mo.id} value={mo.id}>
                            {mo.label} {mo.available ? "" : "(fallback)"}
                          </option>
                        ))
                    ) : (
                      <>
                        <option value="oten-pro">OTen Pro (Fast Coding &amp; Chat)</option>
                        <option value="oten-fast">OTen Fast (Instant)</option>
                        <option value="oten-code">OTen Code (Architecture)</option>
                        <option value="oten-ultra">OTen Ultra (Deep)</option>
                      </>
                    )}
                  </select>
                  <label className="inline-flex items-center gap-2 text-[11px] text-[var(--j-text-dim)] cursor-pointer select-none pt-0.5">
                    <input
                      type="checkbox"
                      checked={autoApply}
                      onChange={(e) => setAutoApply(e.target.checked)}
                      className="rounded border-[var(--j-border)]"
                    />
                    <span>Auto-apply AI edits</span>
                  </label>
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Quiet inline error / feedback notice */}
      {(error || toast || exportReadyProject) && (
        <div
          className={`shrink-0 px-3 py-1.5 border-b text-xs flex items-center justify-between gap-2 ${
            error
              ? "bg-red-500/8 border-red-500/25 text-red-700 dark:text-red-300"
              : "bg-[var(--j-bg-sub)] border-[var(--j-border)] text-[var(--j-text-dim)]"
          }`}
        >
          <span className="truncate">
            {error || toast || (exportReadyProject ? `Project "${exportReadyProject.name}" is ready to export.` : "")}
          </span>
          <div className="flex items-center gap-2 shrink-0">
            {error && lastFailedBuildRunId && !sending && (
              <button
                type="button"
                onClick={() => {
                  const resumeId = lastFailedBuildRunId;
                  setError(null);
                  void handleResumeBuild(resumeId);
                }}
                className="h-6 px-2.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Play className="w-3 h-3" />
                <span>Resume Build</span>
              </button>
            )}
            {error && lastFailedPrompt && lastErrorRetryable && !sending && (
              <button
                type="button"
                onClick={() => {
                  const retryPrompt = lastFailedPrompt;
                  setError(null);
                  setLastFailedPrompt(null);
                  setLastFailedBuildRunId(null);
                  setLastErrorRetryable(false);
                  void handleSend(retryPrompt);
                }}
                className="h-6 px-2.5 rounded-md bg-red-600 hover:bg-red-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Retry</span>
              </button>
            )}
            {!error && exportReadyProject && (
              <button
                type="button"
                onClick={() => {
                  setShowExportModal(true);
                  setExportReadyProject(null);
                }}
                className="h-6 px-2.5 rounded-md bg-[var(--j-accent)] hover:bg-[var(--j-accent-hover)] text-[var(--j-accent-fg)] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3 h-3" />
                <span>Export Project</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (error) {
                  setError(null);
                  setLastFailedPrompt(null);
                  setLastFailedBuildRunId(null);
                  setLastErrorRetryable(false);
                } else {
                  setToast(null);
                  setExportReadyProject(null);
                }
              }}
              className="text-[var(--j-text-faint)] hover:text-[var(--j-text)] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Main Layout */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* LEFT SIDEBAR: New Chat, Project Controls, File Explorer, Chat History */}
        {sidebarOpen && (
          <aside className="w-64 shrink-0 border-e border-[var(--j-border)] bg-[var(--j-bg-sub)] flex flex-col min-h-0">
            {/* New Chat */}
            <div className="shrink-0 p-2.5 space-y-2 border-b border-[var(--j-border)]">
              <button
                type="button"
                onClick={() => void handleNewConversation()}
                className="w-full h-8 px-3 rounded-lg bg-[var(--j-surface)] hover:bg-[var(--j-surface-hover)] border border-[var(--j-border)] text-xs font-medium text-[var(--j-text)] inline-flex items-center gap-2 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New Chat</span>
              </button>

              {/* Select Project */}
              <div className="relative" ref={sidebarProjMenuRef}>
                <button
                  type="button"
                  onClick={() => setShowSidebarProjectMenu((v) => !v)}
                  className="w-full h-8 px-2.5 rounded-lg border border-[var(--j-border)] hover:bg-[var(--j-surface-hover)] flex items-center justify-between gap-2 text-xs text-[var(--j-text)] cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2 min-w-0">
                    <FolderKanban className="w-3.5 h-3.5 shrink-0 text-[var(--j-text-dim)]" />
                    <span className="truncate">{activeProject ? activeProject.name : "Select Project"}</span>
                  </span>
                  <ChevronDown className="w-3.5 h-3.5 shrink-0 text-[var(--j-text-faint)]" />
                </button>
                {showSidebarProjectMenu && (
                  <div className="absolute left-0 top-9 z-50">
                    {renderProjectDropdownContent(() => setShowSidebarProjectMenu(false))}
                  </div>
                )}
              </div>

              {/* Open Folder & Create Folder */}
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleOpenFolder()}
                  className="h-7 px-2 rounded-md border border-[var(--j-border)] hover:bg-[var(--j-surface-hover)] text-[11px] text-[var(--j-text-dim)] hover:text-[var(--j-text)] inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <FolderOpen className="w-3 h-3 shrink-0" />
                  <span>Open Folder</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFilesSectionOpen(true);
                    setShowNewFolder((v) => !v);
                    setShowNewFile(false);
                  }}
                  className="h-7 px-2 rounded-md border border-[var(--j-border)] hover:bg-[var(--j-surface-hover)] text-[11px] text-[var(--j-text-dim)] hover:text-[var(--j-text)] inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <FolderPlus className="w-3 h-3 shrink-0" />
                  <span>Create Folder</span>
                </button>
              </div>
            </div>

            {/* Scrollable Explorer + Chat History */}
            <div className="flex-1 min-h-0 overflow-y-auto px-2 py-2 space-y-3">
              {/* Project File Explorer */}
              <div className="space-y-1">
                <div className="flex items-center justify-between px-1">
                  <button
                    type="button"
                    onClick={() => setFilesSectionOpen((v) => !v)}
                    className="flex items-center gap-1 text-[11px] font-medium text-[var(--j-text-faint)] hover:text-[var(--j-text)] cursor-pointer"
                  >
                    {filesSectionOpen ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                    <span>Files</span>
                    {activeProject && (
                      <span className="tabular-nums opacity-70">({files.filter((f) => !f.path.endsWith("/.gitkeep")).length})</span>
                    )}
                  </button>
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      disabled={!activeProjectId}
                      onClick={() => {
                        setFilesSectionOpen(true);
                        setShowNewFile((v) => !v);
                        setShowNewFolder(false);
                      }}
                      title="New file"
                      className="p-1 rounded hover:bg-[var(--j-surface-hover)] text-[var(--j-text-faint)] hover:text-[var(--j-text)] disabled:opacity-35 cursor-pointer"
                    >
                      <FilePlus2 className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => filesInputRef.current?.click()}
                      title="Upload files"
                      className="p-1 rounded hover:bg-[var(--j-surface-hover)] text-[var(--j-text-faint)] hover:text-[var(--j-text)] cursor-pointer"
                    >
                      <Upload className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                {filesSectionOpen && (
                  <div className="space-y-1 pt-0.5">
                    {activeProject && files.length > 6 && (
                      <div className="mx-1 flex items-center gap-1.5 h-7 px-2 rounded-md border border-[var(--j-border)] bg-[var(--j-bg)]">
                        <Search className="w-3 h-3 text-[var(--j-text-faint)]" />
                        <input
                          type="text"
                          value={fileSearch}
                          onChange={(e) => setFileSearch(e.target.value)}
                          placeholder="Filter files..."
                          className="flex-1 min-w-0 bg-transparent text-[11px] focus:outline-none"
                        />
                      </div>
                    )}

                    {showNewFolder && (
                      <div className="mx-1 flex items-center gap-1">
                        <input
                          type="text"
                          value={newFolderPath}
                          onChange={(e) => setNewFolderPath(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") void handleCreateFolder();
                            if (e.key === "Escape") setShowNewFolder(false);
                          }}
                          placeholder={activeProject ? "src/components" : "new-project-name"}
                          autoFocus
                          className="flex-1 min-w-0 h-7 px-2 rounded-md border border-[var(--j-border-strong)] bg-[var(--j-bg)] text-[11px] font-mono"
                        />
                        <button
                          type="button"
                          onClick={() => void handleCreateFolder()}
                          className="h-7 px-2 rounded-md bg-[var(--j-accent)] text-[var(--j-accent-fg)] text-[11px] font-medium cursor-pointer"
                        >
                          Add
                        </button>
                      </div>
                    )}

                    {showNewFile && (
                      <div className="mx-1 flex items-center gap-1">
                        <input
                          type="text"
                          value={newFilePath}
                          onChange={(e) => setNewFilePath(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") void handleCreateFile();
                            if (e.key === "Escape") setShowNewFile(false);
                          }}
                          placeholder="src/index.ts"
                          autoFocus
                          className="flex-1 min-w-0 h-7 px-2 rounded-md border border-[var(--j-border-strong)] bg-[var(--j-bg)] text-[11px] font-mono"
                        />
                        <button
                          type="button"
                          onClick={() => void handleCreateFile()}
                          className="h-7 px-2 rounded-md bg-[var(--j-accent)] text-[var(--j-accent-fg)] text-[11px] font-medium cursor-pointer"
                        >
                          Add
                        </button>
                      </div>
                    )}

                    {!activeProject ? (
                      <div className="px-2 py-2 text-[11px] text-[var(--j-text-faint)]">
                        No project selected. Open a folder or create one above.
                      </div>
                    ) : fileTree.length === 0 ? (
                      <div className="px-2 py-2 text-[11px] text-[var(--j-text-faint)]">No matching files.</div>
                    ) : (
                      <div>{renderTree(fileTree)}</div>
                    )}
                  </div>
                )}
              </div>

              {/* Chat History */}
              <div className="space-y-1 pt-2 border-t border-[var(--j-border)]">
                <div className="flex items-center justify-between px-1">
                  <button
                    type="button"
                    onClick={() => setHistorySectionOpen((v) => !v)}
                    className="flex items-center gap-1 text-[11px] font-medium text-[var(--j-text-faint)] hover:text-[var(--j-text)] cursor-pointer"
                  >
                    {historySectionOpen ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                    <span>Chats</span>
                  </button>
                  {conversations.length > 0 && historySectionOpen && !confirmClearHistory && (
                    <button
                      type="button"
                      onClick={() => setConfirmClearHistory(true)}
                      className="text-[10px] text-[var(--j-text-faint)] hover:text-red-500 cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>

                {historySectionOpen && (
                  <div className="space-y-1 pt-0.5">
                    {conversations.length > 5 && (
                      <div className="mx-1 flex items-center gap-1.5 h-7 px-2 rounded-md border border-[var(--j-border)] bg-[var(--j-bg)]">
                        <Search className="w-3 h-3 text-[var(--j-text-faint)]" />
                        <input
                          type="text"
                          value={historySearch}
                          onChange={(e) => setHistorySearch(e.target.value)}
                          placeholder="Search chats..."
                          className="flex-1 min-w-0 bg-transparent text-[11px] focus:outline-none"
                        />
                      </div>
                    )}

                    {confirmClearHistory && (
                      <div className="mx-1 p-1.5 rounded-md border border-[var(--j-border)] bg-[var(--j-surface)] flex items-center justify-between gap-1 text-[11px]">
                        <span className="text-[var(--j-text-dim)]">Clear all?</span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setConfirmClearHistory(false)}
                            className="px-1.5 py-0.5 rounded hover:bg-[var(--j-surface-hover)] cursor-pointer"
                          >
                            No
                          </button>
                          <button
                            type="button"
                            disabled={clearingHistory}
                            onClick={() => void handleClearAllConversations()}
                            className="px-2 py-0.5 rounded bg-red-600 text-white font-medium cursor-pointer"
                          >
                            Yes
                          </button>
                        </div>
                      </div>
                    )}

                    {filteredConversations.length === 0 ? (
                      <div className="px-2 py-2 text-[11px] text-[var(--j-text-faint)]">No conversations yet.</div>
                    ) : (
                      <div className="space-y-0.5">
                        {filteredConversations.map((c) => {
                          const isCurr = c.id === activeConvId;
                          return (
                            <div
                              key={c.id}
                              className={`group px-2 py-1.5 rounded-md text-xs ${
                                isCurr
                                  ? "bg-[var(--j-surface-active)] text-[var(--j-text)]"
                                  : "text-[var(--j-text-dim)] hover:bg-[var(--j-surface-hover)] hover:text-[var(--j-text)]"
                              }`}
                            >
                              {editingConvId === c.id ? (
                                <div className="flex items-center gap-1">
                                  <input
                                    type="text"
                                    value={editingTitle}
                                    onChange={(e) => setEditingTitle(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === "Enter") void handleRenameConversation(c.id);
                                      if (e.key === "Escape") setEditingConvId(null);
                                    }}
                                    autoFocus
                                    className="flex-1 min-w-0 h-6 px-1.5 rounded border border-[var(--j-border-strong)] bg-[var(--j-bg)] text-[11px]"
                                  />
                                  <button type="button" onClick={() => void handleRenameConversation(c.id)} className="text-emerald-500 cursor-pointer">
                                    <Check className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              ) : (
                                <div className="flex items-center justify-between gap-1">
                                  <button
                                    type="button"
                                    onClick={() => void handleSelectConversation(c)}
                                    className="flex-1 min-w-0 text-left cursor-pointer"
                                  >
                                    <div className="truncate text-[12px] font-medium">{c.title}</div>
                                    <div className="truncate text-[10px] text-[var(--j-text-faint)] tabular-nums">
                                      {formatOtexTimestamp(c.updated_at)}
                                      {c.project_name ? ` · ${c.project_name}` : ""}
                                    </div>
                                  </button>
                                  <div className="hidden group-hover:flex items-center gap-0.5 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingConvId(c.id);
                                        setEditingTitle(c.title);
                                      }}
                                      title="Rename"
                                      className="p-0.5 rounded hover:bg-[var(--j-bg)] cursor-pointer"
                                    >
                                      <Pencil className="w-2.5 h-2.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => void handleDeleteConversation(c.id)}
                                      title="Delete"
                                      className="p-0.5 rounded hover:bg-red-500/15 hover:text-red-500 cursor-pointer"
                                    >
                                      <Trash2 className="w-2.5 h-2.5" />
                                    </button>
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

            {activeProject && (
              <div className="shrink-0 px-3 py-2 border-t border-[var(--j-border)] text-[10px] text-[var(--j-text-faint)] tabular-nums flex items-center justify-between">
                <span>{selectedFileIds.length} in context</span>
                <span>{formatBytes(files.reduce((acc, f) => acc + f.size_bytes, 0))}</span>
              </div>
            )}
          </aside>
        )}

        {/* MAIN AREA: Chat | Code | Preview | Templates | Docs + Optional Bottom Terminal */}
        <section className="flex-1 min-w-0 flex flex-col min-h-0 overflow-hidden bg-[var(--j-bg)]">
          <div className="flex-1 min-h-0 flex overflow-hidden">
            <div className="flex-1 min-w-0 flex flex-col min-h-0 overflow-hidden">
              {/* CHAT VIEW (Default — Codex / Claude Code feel) */}
              {mainView === "chat" && (
                <>
                  <div className="flex-1 min-h-0 overflow-y-auto">
                    <div
                      className={
                        !loadingMessages && messages.length === 0 && !sending
                          ? "h-full min-h-[280px] flex items-center justify-center px-6"
                          : "max-w-3xl mx-auto px-5 py-6 space-y-6"
                      }
                    >
                      {loadingMessages ? (
                        <div className="py-16 flex items-center justify-center gap-2 text-xs text-[var(--j-text-faint)]">
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Loading conversation...</span>
                        </div>
                      ) : messages.length === 0 ? (
                        !sending ? (
                          <div className="relative flex items-center justify-center py-8">
                            <div
                              aria-hidden="true"
                              className="oten-hero-halo pointer-events-none absolute -inset-x-10 -inset-y-6 rounded-full bg-[radial-gradient(closest-side,var(--j-accent-soft),transparent)] blur-2xl"
                            />
                            <h1 className="oten-hero-enter relative font-display text-5xl sm:text-6xl md:text-7xl font-semibold tracking-[-0.035em] leading-[1.08] text-center select-none flex flex-col items-center gap-1.5">
                              <span className="inline-block oten-hero-shimmer">
                                Build anything
                              </span>
                              <span className="inline-block oten-hero-shimmer text-3xl sm:text-4xl md:text-5xl font-medium tracking-[-0.025em]">
                                With OTex
                              </span>
                            </h1>
                          </div>
                        ) : null
                      ) : (
                        messages.map((msg) => {
                          const isUser = msg.role === "user";
                          const meta = msg.meta || {};
                          const isStreamingThis = msg.id === streamingMsgId;
                          const displayContent = isStreamingThis
                            ? msg.content.slice(0, streamedChars)
                            : msg.content;
                          const hasTrace = Boolean((meta.plan && meta.plan.length > 0) || (meta.steps && meta.steps.length > 0));
                          const traceExpanded = expandedTraceIds.has(msg.id);

                          if (isUser) {
                            return (
                              <div key={msg.id} className="flex justify-end">
                                <div dir="auto" className="max-w-[82%] rounded-2xl px-4 py-2.5 bg-[var(--j-surface)] border border-[var(--j-border)] text-sm leading-relaxed text-[var(--j-text)] whitespace-pre-wrap">
                                  {msg.content}
                                </div>
                              </div>
                            );
                          }

                          return (
                            <article key={msg.id} className="space-y-3 text-sm leading-relaxed text-[var(--j-text)]">
                              {/* Quiet unboxed metadata line */}
                                {(meta.intelligence_mode || meta.model_used || (meta.loaded_skills && meta.loaded_skills.length > 0)) && (
                                  <div className="text-[11px] font-mono text-[var(--j-text-faint)] tabular-nums">
                                    {[
                                      meta.intelligence_mode?.toUpperCase(),
                                      meta.model_used ? formatOtenModelLabel(meta.model_used) : null,
                                      meta.fallback_from ? `fallback from ${formatOtenModelLabel(meta.fallback_from)}` : null,
                                      meta.loaded_skills && meta.loaded_skills.length > 0
                                        ? `Skills: ${meta.loaded_skills.map((s) => s.name).join(", ")}`
                                        : null,
                                    ]
                                      .filter(Boolean)
                                      .join(" · ")}
                                  </div>
                                )}

                              {/* Collapsible Tool Activity / Plan Trace */}
                              {hasTrace && (
                                <div className="rounded-lg border border-[var(--j-border)] bg-[var(--j-bg-sub)]/60 overflow-hidden">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedTraceIds((prev) => {
                                        const next = new Set(prev);
                                        if (next.has(msg.id)) next.delete(msg.id);
                                        else next.add(msg.id);
                                        return next;
                                      })
                                    }
                                    className="w-full px-3 py-2 flex items-center justify-between gap-2 text-xs text-[var(--j-text-dim)] hover:text-[var(--j-text)] cursor-pointer"
                                  >
                                    <span className="inline-flex items-center gap-1.5">
                                      {traceExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                                      <span>
                                        Activity
                                        {meta.steps?.length ? ` · ${meta.steps.length} steps` : ""}
                                        {meta.plan?.length ? ` · ${meta.plan.length} planned` : ""}
                                      </span>
                                    </span>
                                    <span className="text-[11px] text-[var(--j-text-faint)]">
                                      {traceExpanded ? "Hide" : "Show"}
                                    </span>
                                  </button>
                                  {traceExpanded && (
                                    <div className="px-3 pb-3 pt-1 border-t border-[var(--j-border)] space-y-2 text-xs">
                                      {meta.plan && meta.plan.length > 0 && (
                                        <ol className="list-decimal list-inside space-y-0.5 text-[var(--j-text-dim)]">
                                          {meta.plan.map((step, i) => (
                                            <li key={i}>{step}</li>
                                          ))}
                                        </ol>
                                      )}
                                      {meta.steps && meta.steps.length > 0 && (
                                        <div className="space-y-1 font-mono text-[11px]">
                                          {meta.steps.map((s, i) => (
                                            <div key={i} className="flex items-start gap-2 text-[var(--j-text-dim)]">
                                              <span className={s.status === "warning" ? "text-amber-500" : "text-emerald-500"}>
                                                {s.status === "warning" ? "!" : "✓"}
                                              </span>
                                              <span className="text-[var(--j-text)] shrink-0">{sanitizeOtenModelMentions(s.label)}</span>
                                              <span className="text-[var(--j-text-faint)] truncate">{sanitizeOtenModelMentions(s.detail)}</span>
                                            </div>
                                          ))}
                                        </div>
                                      )}
                                    </div>
                                  )}
                                </div>
                              )}

                              {/* Main editorial response prose */}
                              <div dir="auto" className="whitespace-pre-wrap leading-7">
                                {displayContent}
                                {isStreamingThis && (
                                  <span className="inline-block w-1.5 h-4 ms-0.5 bg-[var(--j-text)] align-middle animate-pulse" />
                                )}
                              </div>

                              {/* Clean File Modification Summaries + Expandable Diff */}
                              {!isStreamingThis && meta.updated_files && meta.updated_files.length > 0 && (
                                <div className="rounded-lg border border-[var(--j-border)] overflow-hidden divide-y divide-[var(--j-border)]">
                                  {meta.updated_files.map((patch, idx) => {
                                    const pKey = `${msg.id}-p-${idx}`;
                                    const existing = files.find((f) => f.path === patch.path);
                                    const originalContent = patch.previous_content ?? existing?.content ?? "";
                                    const delta = countLineDelta(originalContent, patch.content);
                                    const alreadyApplied = patch.applied || dismissedPatchKeys.has(pKey);
                                    const isExpanded = expandedPatchKeys.has(pKey);

                                    return (
                                      <div key={pKey} className="bg-[var(--j-bg-sub)]/40">
                                        <div className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setExpandedPatchKeys((prev) => {
                                                const next = new Set(prev);
                                                if (next.has(pKey)) next.delete(pKey);
                                                else next.add(pKey);
                                                return next;
                                              })
                                            }
                                            className="min-w-0 flex items-center gap-2 text-left cursor-pointer"
                                          >
                                            {isExpanded ? <ChevronDown className="w-3.5 h-3.5 shrink-0 text-[var(--j-text-faint)]" /> : <ChevronRight className="w-3.5 h-3.5 shrink-0 text-[var(--j-text-faint)]" />}
                                            <span className="font-mono text-[var(--j-text)] truncate">{patch.path}</span>
                                            <span className="font-mono text-[11px] tabular-nums text-emerald-600 dark:text-emerald-400">+{delta.added}</span>
                                            <span className="font-mono text-[11px] tabular-nums text-red-600 dark:text-red-400">-{delta.removed}</span>
                                            {alreadyApplied && (
                                              <span className="text-[11px] text-[var(--j-text-faint)]">Applied</span>
                                            )}
                                          </button>

                                          <div className="flex items-center gap-1.5 shrink-0">
                                            {existing && (
                                              <button
                                                type="button"
                                                onClick={() => openFile(existing)}
                                                className="h-6 px-2 rounded border border-[var(--j-border)] hover:bg-[var(--j-surface-hover)] text-[11px] text-[var(--j-text-dim)] cursor-pointer"
                                              >
                                                Open
                                              </button>
                                            )}
                                            {!alreadyApplied && (
                                              <>
                                                <button
                                                  type="button"
                                                  onClick={() => setDismissedPatchKeys((prev) => new Set(prev).add(pKey))}
                                                  className="h-6 px-2 rounded border border-[var(--j-border)] hover:bg-[var(--j-surface-hover)] text-[11px] text-[var(--j-text-dim)] cursor-pointer"
                                                >
                                                  Reject
                                                </button>
                                                <button
                                                  type="button"
                                                  disabled={applyingKey === pKey}
                                                  onClick={() => void handleApplyPatch(patch, pKey)}
                                                  className="h-6 px-2.5 rounded bg-[var(--j-accent)] text-[var(--j-accent-fg)] text-[11px] font-medium cursor-pointer disabled:opacity-50"
                                                >
                                                  {applyingKey === pKey ? "Applying..." : "Apply"}
                                                </button>
                                              </>
                                            )}
                                          </div>
                                        </div>

                                        {isExpanded && (
                                          <div className="p-2 border-t border-[var(--j-border)] bg-[var(--j-bg)]">
                                            <DiffViewer
                                              compact
                                              filePath={patch.path}
                                              original={originalContent}
                                              proposed={patch.content}
                                              reason={patch.reason}
                                            />
                                          </div>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              )}

                              {/* Inline Plugin Action Cards (Canva, Gmail, Drive, GitHub, Spotify) */}
                              {!isStreamingThis && Array.isArray(meta.plugin_actions) && meta.plugin_actions.length > 0 && (
                                <div className="space-y-1.5">
                                  {meta.plugin_actions.map((card, idx) => (
                                    <InlinePluginActionCard
                                      key={`${msg.id}-plug-${idx}-${card.provider}-${card.kind}`}
                                      card={card}
                                      onOpenPlugins={onOpenPlugins}
                                      onRetryPrompt={(prompt) => void handleSend(prompt)}
                                    />
                                  ))}
                                </div>
                              )}

                              {/* Safe One-Click Workspace Delete / Clear Confirmation */}
                              {!isStreamingThis && meta.workspace_action && (
                                <div className="rounded-lg border border-red-500/25 bg-red-500/[0.04] px-3 py-2.5 space-y-2 text-xs">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-medium text-[var(--j-text)] inline-flex items-center gap-1.5">
                                      <Trash2 className="w-3.5 h-3.5 text-red-500 shrink-0" />
                                      <span>
                                        {meta.workspace_action.project_name}
                                        {meta.workspace_action.file_count > 0 ? ` · ${meta.workspace_action.file_count} file(s)` : ""}
                                      </span>
                                    </span>
                                    {meta.workspace_action.status !== "pending" && (
                                      <span className="text-[11px] font-medium text-[var(--j-text-dim)]">
                                        {meta.workspace_action.status === "completed_deleted_project"
                                          ? "Project deleted ✓"
                                          : meta.workspace_action.status === "completed_cleared_files"
                                            ? "Files cleared ✓"
                                            : meta.workspace_action.status === "completed_cleared_chat"
                                              ? "Chat cleared ✓"
                                              : "Cancelled"}
                                      </span>
                                    )}
                                  </div>
                                  {meta.workspace_action.status === "pending" && (
                                    <div className="flex flex-wrap items-center gap-2">
                                      {(meta.workspace_action.type === "delete_project" ||
                                        meta.workspace_action.type === "choose_delete_or_clear") &&
                                        meta.workspace_action.project_id && (
                                          <button
                                            type="button"
                                            disabled={applyingKey === `ws-${msg.id}`}
                                            onClick={() =>
                                              void handleExecuteWorkspaceAction(msg.id, meta.workspace_action!, "delete_project")
                                            }
                                            className="h-7 px-3 rounded-md bg-red-600 hover:bg-red-700 text-white text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                                          >
                                            <Trash2 className="w-3 h-3" />
                                            <span>Delete Project</span>
                                          </button>
                                        )}
                                      {meta.workspace_action.type === "choose_delete_or_clear" &&
                                        meta.workspace_action.project_id && (
                                          <button
                                            type="button"
                                            disabled={applyingKey === `ws-${msg.id}`}
                                            onClick={() =>
                                              void handleExecuteWorkspaceAction(msg.id, meta.workspace_action!, "clear_files")
                                            }
                                            className="h-7 px-3 rounded-md border border-red-500/40 text-red-600 dark:text-red-400 hover:bg-red-500/10 text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                                          >
                                            <span>Clear Files Only</span>
                                          </button>
                                        )}
                                      {meta.workspace_action.type === "clear_chat" && (
                                        <button
                                          type="button"
                                          disabled={applyingKey === `ws-${msg.id}`}
                                          onClick={() =>
                                            void handleExecuteWorkspaceAction(msg.id, meta.workspace_action!, "clear_chat")
                                          }
                                          className="h-7 px-3 rounded-md bg-red-600 hover:bg-red-700 text-white text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                                        >
                                          <Trash2 className="w-3 h-3" />
                                          <span>Clear Chat</span>
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        disabled={applyingKey === `ws-${msg.id}`}
                                        onClick={() =>
                                          void handleExecuteWorkspaceAction(msg.id, meta.workspace_action!, "cancel")
                                        }
                                        className="h-7 px-2.5 rounded-md border border-[var(--j-border)] hover:bg-[var(--j-surface-hover)] text-[11px] text-[var(--j-text-dim)] cursor-pointer disabled:opacity-50"
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  )}
                                </div>
                              )}

                              {/* Proposed Safe Commands */}
                              {!isStreamingThis && meta.proposed_commands && meta.proposed_commands.length > 0 && (
                                <div className="rounded-lg border border-[var(--j-border)] divide-y divide-[var(--j-border)] overflow-hidden">
                                  {meta.proposed_commands.map((pc, idx) => (
                                    <div key={idx} className="px-3 py-2 flex items-center justify-between gap-2 bg-[var(--j-bg-sub)]/30 text-xs">
                                      <div className="min-w-0">
                                        <div className="font-mono text-[12px] text-[var(--j-text)] truncate">$ {pc.command}</div>
                                        <div className="text-[11px] text-[var(--j-text-faint)] truncate">{pc.reason}</div>
                                      </div>
                                      {pc.allowed && (
                                        <button
                                          type="button"
                                          disabled={!activeProjectId}
                                          onClick={() => handleRunProposedCommand(pc.command)}
                                          className="shrink-0 h-7 px-2.5 rounded-md border border-[var(--j-border)] hover:bg-[var(--j-surface-hover)] text-[11px] inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                                        >
                                          <Play className="w-3 h-3" />
                                          <span>Run</span>
                                        </button>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              )}

                              {/* Verification Hints */}
                              {!isStreamingThis && meta.verification_issues && meta.verification_issues.length > 0 && (
                                <div className="rounded-lg border border-amber-500/25 bg-amber-500/5 px-3 py-2 space-y-1 text-xs">
                                  <div className="font-medium text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                                    <AlertTriangle className="w-3.5 h-3.5" />
                                    <span>Static checks ({meta.verification_issues.length})</span>
                                  </div>
                                  {meta.verification_issues.slice(0, 6).map((vi, idx) => (
                                    <button
                                      key={idx}
                                      type="button"
                                      onClick={() => openFileByPath(vi.file)}
                                      className="block w-full text-left font-mono text-[11px] text-[var(--j-text-dim)] hover:text-[var(--j-text)] truncate cursor-pointer"
                                    >
                                      {vi.file}:{vi.line} · {vi.message}
                                    </button>
                                  ))}
                                </div>
                              )}

                              {/* Security Audit Findings */}
                              {!isStreamingThis && meta.audit && (
                                <div className="rounded-lg border border-[var(--j-border)] divide-y divide-[var(--j-border)] overflow-hidden text-xs">
                                  <div className="px-3 py-2 bg-[var(--j-bg-sub)]/60 flex items-center justify-between">
                                    <span className="font-medium inline-flex items-center gap-1.5">
                                      <ShieldAlert className="w-3.5 h-3.5" />
                                      <span>Security audit · {meta.audit.overall_rating}</span>
                                    </span>
                                    <span className="font-mono tabular-nums text-[var(--j-text-dim)]">
                                      Risk {meta.audit.risk_score}/100
                                    </span>
                                  </div>
                                  {meta.audit.findings.map((finding, idx) => {
                                    const fKey = `${msg.id}-f-${idx}`;
                                    const expanded = expandedFindingKey === fKey;
                                    return (
                                      <div key={fKey} className="px-3 py-2 space-y-1.5">
                                        <button
                                          type="button"
                                          onClick={() => setExpandedFindingKey(expanded ? null : fKey)}
                                          className="w-full text-left flex items-center justify-between gap-2 cursor-pointer"
                                        >
                                          <span className="font-medium truncate">{finding.title}</span>
                                          <span className={`uppercase text-[10px] font-semibold shrink-0 ${SEVERITY_TEXT[finding.severity]}`}>
                                            {finding.severity}
                                          </span>
                                        </button>
                                        <div className="font-mono text-[11px] text-[var(--j-text-faint)] truncate">
                                          {finding.file_path} · {finding.cwe}
                                        </div>
                                        {expanded && (
                                          <div className="pt-1.5 space-y-2 border-t border-[var(--j-border)]">
                                            <p className="text-xs text-[var(--j-text-dim)]">{finding.description}</p>
                                            <div className="flex items-center gap-2">
                                              <button
                                                type="button"
                                                onClick={() => openFileByPath(finding.file_path)}
                                                className="h-6 px-2.5 rounded border border-[var(--j-border)] text-[11px] cursor-pointer"
                                              >
                                                Inspect file
                                              </button>
                                              {finding.patched_code && (
                                                <button
                                                  type="button"
                                                  disabled={applyingKey === fKey}
                                                  onClick={() => void handleApplyFindingFix(finding, fKey)}
                                                  className="h-6 px-2.5 rounded bg-[var(--j-accent)] text-[var(--j-accent-fg)] text-[11px] font-medium cursor-pointer"
                                                >
                                                  {applyingKey === fKey ? "Applying..." : "Apply fix"}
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
                            </article>
                          );
                        })
                      )}

                      {sending && liveStreamText && (
                        <article className="space-y-2 text-sm leading-relaxed text-[var(--j-text)]">
                          <div dir="auto" className="whitespace-pre-wrap leading-7">
                            {liveStreamText}
                            <span className="inline-block w-1.5 h-4 ms-0.5 bg-[var(--j-text)] align-middle animate-pulse" />
                          </div>
                        </article>
                      )}

                      {sending && !liveStreamText && (
                        <div className="flex items-center gap-2.5 text-xs text-[var(--j-text-dim)] py-2">
                          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                          <span className="truncate">{streamStatusDetail || activityLabel}</span>
                          <span className="text-[var(--j-text-faint)] font-mono shrink-0">({intelligenceMode.toUpperCase()})</span>
                        </div>
                      )}
                      <div ref={chatEndRef} />
                    </div>
                  </div>

                  {/* Compact Bottom Message Composer */}
                  <div className="shrink-0 px-4 pb-4 pt-2 bg-[var(--j-bg)]">
                    <div className="max-w-3xl mx-auto rounded-2xl border border-[var(--j-border)] bg-[var(--j-surface)] focus-within:border-[var(--j-border-strong)] transition-colors">
                      <textarea
                        ref={composerRef}
                        rows={1}
                        value={composer}
                        onChange={(e) => setComposer(e.target.value)}
                        onKeyDown={(e: KeyboardEvent<HTMLTextAreaElement>) => {
                          if (e.key === "Enter" && !e.shiftKey) {
                            e.preventDefault();
                            void handleSend();
                          }
                        }}
                        placeholder={
                          activeProject
                            ? `Message OTEX Code about ${activeProject.name}...`
                            : "Ask OTEX Code to build, refactor, debug, or audit..."
                        }
                        className="oten-composer-input w-full resize-none bg-transparent px-4 pt-3 pb-2 text-sm text-[var(--j-text)] placeholder-[var(--j-text-faint)] focus:outline-none max-h-40"
                      />

                      <div className="px-2.5 pb-2.5 pt-1 flex flex-wrap items-center justify-between gap-2">
                        {/* Left composer controls: Attach files & Select Project */}
                        <div className="flex items-center gap-1 min-w-0">
                          <button
                            type="button"
                            onClick={() => filesInputRef.current?.click()}
                            title="Attach files"
                            className="h-7 px-2 rounded-lg text-xs text-[var(--j-text-dim)] hover:text-[var(--j-text)] hover:bg-[var(--j-surface-hover)] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                          >
                            <Paperclip className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">Attach</span>
                          </button>

                          <div className="relative" ref={composerProjMenuRef}>
                            <button
                              type="button"
                              onClick={() => setShowComposerProjectMenu((v) => !v)}
                              className="h-7 px-2 rounded-lg text-xs text-[var(--j-text-dim)] hover:text-[var(--j-text)] hover:bg-[var(--j-surface-hover)] inline-flex items-center gap-1.5 max-w-[180px] cursor-pointer"
                            >
                              <FolderKanban className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">{activeProject ? activeProject.name : "Select project"}</span>
                              <ChevronDown className="w-3 h-3 shrink-0 opacity-70" />
                            </button>
                            {showComposerProjectMenu && (
                              <div className="absolute left-0 bottom-9 z-50">
                                {renderProjectDropdownContent(() => setShowComposerProjectMenu(false))}
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Right composer controls: Studio Options + LOW/MEDIUM/HIGH/ULTRA + Send/Stop */}
                        <div className="flex items-center gap-1.5 shrink-0">
                          <div className="relative" ref={studioPopoverRef}>
                            <button
                              type="button"
                              onClick={() => setShowStudioPopover((v) => !v)}
                              title="Pro Studio Design, Motion & Feature Options"
                              className={`h-7 px-2.5 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                                showStudioPopover || activeStudioOptionCount > 0
                                  ? "border-[var(--j-border-strong)] bg-[var(--j-surface-active)] text-[var(--j-text)]"
                                  : "border-[var(--j-border)] bg-[var(--j-bg-sub)] hover:bg-[var(--j-surface-hover)] text-[var(--j-text-dim)] hover:text-[var(--j-text)]"
                              }`}
                            >
                              <SlidersHorizontal className="w-3 h-3" />
                              <span className="hidden sm:inline">Studio</span>
                              {activeStudioOptionCount > 0 && (
                                <span className="tabular-nums text-[10px] font-mono opacity-80">
                                  {activeStudioOptionCount}
                                </span>
                              )}
                            </button>

                            {showStudioPopover && (
                              <div className="absolute right-0 bottom-9 z-50 w-[320px] sm:w-[360px] max-h-[70vh] overflow-y-auto rounded-xl border border-[var(--j-border-strong)] bg-[var(--j-surface)] shadow-2xl p-3 space-y-3.5 text-xs">
                                <div className="flex items-center justify-between border-b border-[var(--j-border)] pb-2">
                                  <div>
                                    <div className="font-semibold text-[var(--j-text)]">Studio Options</div>
                                    <div className="text-[10px] text-[var(--j-text-faint)]">
                                      Style, motion, real photos & interactive features
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => setDesignOptions(DEFAULT_DESIGN_OPTIONS)}
                                    className="text-[10px] text-[var(--j-text-dim)] hover:text-[var(--j-text)] cursor-pointer"
                                  >
                                    Reset
                                  </button>
                                </div>

                                {/* Visual Style */}
                                <div className="space-y-1.5">
                                  <div className="text-[11px] font-medium text-[var(--j-text-dim)]">Visual Style</div>
                                  <div className="flex flex-wrap gap-1">
                                    {VISUAL_STYLE_CHOICES.map((c) => {
                                      const active = designOptions.style === c.id;
                                      return (
                                        <button
                                          key={c.id}
                                          type="button"
                                          onClick={() => setDesignOptions((prev) => ({ ...prev, style: c.id }))}
                                          className={`px-2 py-1 rounded-md text-[11px] border cursor-pointer transition-colors ${
                                            active
                                              ? "border-[var(--j-border-strong)] bg-[var(--j-accent)] text-[var(--j-accent-fg)] font-medium"
                                              : "border-[var(--j-border)] bg-[var(--j-bg-sub)] text-[var(--j-text-dim)] hover:text-[var(--j-text)]"
                                          }`}
                                        >
                                          {c.label}
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>

                                {/* Motion & Effects */}
                                <div className="space-y-1.5">
                                  <div className="text-[11px] font-medium text-[var(--j-text-dim)]">Motion &amp; Effects</div>
                                  <div className="grid grid-cols-4 gap-1 p-0.5 rounded-lg bg-[var(--j-bg-sub)] border border-[var(--j-border)]">
                                    {MOTION_CHOICES.map((m) => {
                                      const active = designOptions.motion === m.id;
                                      return (
                                        <button
                                          key={m.id}
                                          type="button"
                                          onClick={() => setDesignOptions((prev) => ({ ...prev, motion: m.id }))}
                                          className={`py-1 rounded-md text-[11px] cursor-pointer transition-colors ${
                                            active
                                              ? "bg-[var(--j-surface-active)] text-[var(--j-text)] font-medium"
                                              : "text-[var(--j-text-dim)] hover:text-[var(--j-text)]"
                                          }`}
                                        >
                                          {m.label}
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>

                                {/* Accent Color */}
                                <div className="space-y-1.5">
                                  <div className="text-[11px] font-medium text-[var(--j-text-dim)]">Accent Color</div>
                                  <div className="flex flex-wrap gap-1.5">
                                    {ACCENT_CHOICES.map((a) => {
                                      const active = designOptions.accent === a.id;
                                      return (
                                        <button
                                          key={a.id}
                                          type="button"
                                          onClick={() => setDesignOptions((prev) => ({ ...prev, accent: a.id }))}
                                          className={`h-7 px-2 rounded-md border text-[11px] inline-flex items-center gap-1.5 cursor-pointer ${
                                            active
                                              ? "border-[var(--j-border-strong)] bg-[var(--j-surface-active)] text-[var(--j-text)] font-medium"
                                              : "border-[var(--j-border)] bg-[var(--j-bg-sub)] text-[var(--j-text-dim)] hover:text-[var(--j-text)]"
                                          }`}
                                        >
                                          <span
                                            aria-hidden="true"
                                            className="w-2.5 h-2.5 rounded-full shrink-0"
                                            style={{ background: a.swatch }}
                                          />
                                          <span>{a.label}</span>
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>

                                {/* Typography */}
                                <div className="space-y-1.5">
                                  <div className="text-[11px] font-medium text-[var(--j-text-dim)]">Typography</div>
                                  <div className="flex flex-wrap gap-1">
                                    {FONT_CHOICES.map((f) => {
                                      const active = designOptions.fonts === f.id;
                                      return (
                                        <button
                                          key={f.id}
                                          type="button"
                                          onClick={() => setDesignOptions((prev) => ({ ...prev, fonts: f.id }))}
                                          className={`px-2 py-1 rounded-md text-[11px] border cursor-pointer ${
                                            active
                                              ? "border-[var(--j-border-strong)] bg-[var(--j-surface-active)] text-[var(--j-text)] font-medium"
                                              : "border-[var(--j-border)] bg-[var(--j-bg-sub)] text-[var(--j-text-dim)] hover:text-[var(--j-text)]"
                                          }`}
                                        >
                                          {f.label}
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>

                                {/* Interactive Feature Toggles */}
                                <div className="space-y-1.5 border-t border-[var(--j-border)] pt-2.5">
                                  <div className="text-[11px] font-medium text-[var(--j-text-dim)]">Features</div>
                                  <div className="grid grid-cols-2 gap-1.5">
                                    {(
                                      [
                                        { key: "include_images", label: "Real Photos" },
                                        { key: "interactive_forms", label: "Forms & Booking" },
                                        { key: "dark_mode_toggle", label: "Dark / Light Switch" },
                                        { key: "multilingual", label: "EN / FR / AR + RTL" },
                                        { key: "filters_search", label: "Filters & Search" },
                                        { key: "charts_metrics", label: "Charts & Counters" },
                                      ] as const
                                    ).map((feat) => {
                                      const on = Boolean(designOptions[feat.key]);
                                      return (
                                        <button
                                          key={feat.key}
                                          type="button"
                                          onClick={() =>
                                            setDesignOptions((prev) => ({ ...prev, [feat.key]: !prev[feat.key] }))
                                          }
                                          className={`h-8 px-2 rounded-lg border text-[11px] flex items-center justify-between gap-1.5 cursor-pointer ${
                                            on
                                              ? "border-[var(--j-border-strong)] bg-[var(--j-surface-active)] text-[var(--j-text)] font-medium"
                                              : "border-[var(--j-border)] bg-[var(--j-bg-sub)] text-[var(--j-text-dim)]"
                                          }`}
                                        >
                                          <span className="truncate">{feat.label}</span>
                                          <span className={`w-3.5 h-3.5 rounded flex items-center justify-center shrink-0 ${on ? "bg-[var(--j-accent)] text-[var(--j-accent-fg)]" : "border border-[var(--j-border-strong)]"}`}>
                                            {on && <Check className="w-2.5 h-2.5" />}
                                          </span>
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>

                                {/* Auto-open preview */}
                                <div className="flex items-center justify-between border-t border-[var(--j-border)] pt-2">
                                  <span className="text-[11px] text-[var(--j-text-dim)]">Auto-open Preview after build</span>
                                  <button
                                    type="button"
                                    onClick={() => setAutoOpenPreview((v) => !v)}
                                    className={`h-6 px-2 rounded-md border text-[10px] font-medium cursor-pointer ${
                                      autoOpenPreview
                                        ? "border-[var(--j-border-strong)] bg-[var(--j-accent)] text-[var(--j-accent-fg)]"
                                        : "border-[var(--j-border)] bg-[var(--j-bg-sub)] text-[var(--j-text-dim)]"
                                    }`}
                                  >
                                    {autoOpenPreview ? "ON" : "OFF"}
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>

                          <div className="relative" ref={modePopoverRef}>
                            <button
                              type="button"
                              onClick={() => setShowModePopover((v) => !v)}
                              title={activeModeConfig.description}
                              className="h-7 px-2.5 rounded-lg border border-[var(--j-border)] bg-[var(--j-bg-sub)] hover:bg-[var(--j-surface-hover)] text-[11px] font-mono font-medium text-[var(--j-text)] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                            >
                              <span>{intelligenceMode.toUpperCase()}</span>
                              <ChevronDown className="w-3 h-3 opacity-60" />
                            </button>
                            {showModePopover && (
                              <div className="absolute right-0 bottom-9 z-50 w-64 rounded-xl border border-[var(--j-border-strong)] bg-[var(--j-surface)] shadow-xl p-1.5 space-y-0.5">
                                {modes.map((m) => {
                                  const active = m.mode === intelligenceMode;
                                  return (
                                    <button
                                      key={m.mode}
                                      type="button"
                                      onClick={() => {
                                        setIntelligenceMode(m.mode);
                                        setShowModePopover(false);
                                      }}
                                      className={`w-full text-left px-2.5 py-2 rounded-lg cursor-pointer ${
                                        active ? "bg-[var(--j-surface-active)]" : "hover:bg-[var(--j-surface-hover)]"
                                      }`}
                                    >
                                      <div className="flex items-center justify-between text-xs">
                                        <span className="font-mono font-semibold text-[var(--j-text)]">{m.label}</span>
                                        <span className="text-[10px] text-[var(--j-text-faint)] tabular-nums">
                                          {Math.round(m.contextChars / 1000)}k · {m.maxFiles} files
                                        </span>
                                      </div>
                                      <div className="text-[11px] text-[var(--j-text-dim)] mt-0.5 leading-snug">
                                        {m.description}
                                      </div>
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </div>

                          {sending || streamingMsgId !== null ? (
                            <button
                              type="button"
                              onClick={handleStop}
                              title="Stop"
                              className="h-7 w-7 rounded-full bg-[var(--j-text)] text-[var(--j-bg)] flex items-center justify-center cursor-pointer hover:opacity-90"
                            >
                              <Square className="w-3 h-3 fill-current" />
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={!composer.trim()}
                              onClick={() => void handleSend()}
                              title="Send"
                              className="h-7 w-7 rounded-full bg-[var(--j-accent)] text-[var(--j-accent-fg)] flex items-center justify-center cursor-pointer disabled:opacity-30 hover:bg-[var(--j-accent-hover)]"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                </>
              )}

              {/* CODE VIEW (Integrated Editor) */}
              {mainView === "code" && (
                <>
                  {/* File tabs */}
                  {openFileIds.length > 0 && (
                    <div className="shrink-0 h-9 border-b border-[var(--j-border)] bg-[var(--j-bg-sub)]/60 flex items-center overflow-x-auto">
                      {openFileIds.map((fid) => {
                        const f = files.find((x) => x.id === fid);
                        if (!f) return null;
                        const active = fid === activeFileId;
                        const dirty = dirtyFileIds.has(fid);
                        return (
                          <div
                            key={fid}
                            className={`shrink-0 h-full px-3 border-e border-[var(--j-border)] flex items-center gap-2 text-xs ${
                              active
                                ? "bg-[var(--j-bg)] text-[var(--j-text)] font-medium"
                                : "text-[var(--j-text-dim)] hover:text-[var(--j-text)]"
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => setActiveFileId(fid)}
                              className="font-mono text-[11px] cursor-pointer flex items-center gap-1.5 whitespace-nowrap"
                            >
                              <span>{f.path.split("/").pop()}</span>
                              {dirty && <span className="w-1.5 h-1.5 rounded-full bg-amber-500" title="Unsaved changes" />}
                            </button>
                            <button
                              type="button"
                              onClick={() => closeFileTab(fid)}
                              title="Close tab"
                              className="text-[var(--j-text-faint)] hover:text-[var(--j-text)] cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {activeFile ? (
                    <>
                      {/* Editor Toolbar */}
                      <div className="shrink-0 h-9 px-3 border-b border-[var(--j-border)] bg-[var(--j-bg)] flex items-center justify-between gap-2 text-[11px]">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-mono text-[var(--j-text-dim)] truncate">{activeFile.path}</span>
                          <span aria-hidden="true" className="text-[var(--j-text-faint)]">·</span>
                          <span className={isDirty ? "text-amber-500 whitespace-nowrap" : "text-[var(--j-text-faint)] whitespace-nowrap"}>
                            {savingFile ? "Saving..." : isDirty ? "Unsaved" : "Saved"}
                          </span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={triggerEditorSearch}
                            title="Search in file (Ctrl/Cmd+F)"
                            className="h-6 px-2 rounded border border-[var(--j-border)] text-[var(--j-text-dim)] hover:text-[var(--j-text)] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Search className="w-3 h-3" />
                            <span className="hidden sm:inline">Search</span>
                          </button>
                          <button
                            type="button"
                            disabled={!isDirty}
                            onClick={() => setShowDiff((v) => !v)}
                            title="Compare unsaved changes"
                            className={`h-6 px-2 rounded border text-[11px] inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 ${
                              showDiff && isDirty
                                ? "border-[var(--j-border-strong)] bg-[var(--j-surface-active)] text-[var(--j-text)]"
                                : "border-[var(--j-border)] text-[var(--j-text-dim)] hover:text-[var(--j-text)]"
                            }`}
                          >
                            <GitCompare className="w-3 h-3" />
                            <span className="hidden sm:inline">Diff</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setReadOnly((v) => !v)}
                            className="h-6 px-2 rounded border border-[var(--j-border)] text-[var(--j-text-dim)] hover:text-[var(--j-text)] cursor-pointer hidden md:inline-flex items-center"
                          >
                            {readOnly ? "Read-only" : "Editable"}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setShowSaveAs((v) => !v);
                              setSaveAsPath(activeFile.path);
                            }}
                            className="h-6 px-2 rounded border border-[var(--j-border)] text-[var(--j-text-dim)] hover:text-[var(--j-text)] cursor-pointer hidden md:inline-flex items-center"
                          >
                            Save As
                          </button>
                          <button
                            type="button"
                            onClick={handleDownloadActiveFile}
                            title="Download file"
                            className="h-6 w-6 rounded border border-[var(--j-border)] flex items-center justify-center text-[var(--j-text-dim)] hover:text-[var(--j-text)] cursor-pointer"
                          >
                            <Download className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            disabled={savingFile || !isDirty}
                            onClick={() => void handleSaveFile()}
                            className="h-6 px-2.5 rounded bg-[var(--j-accent)] text-[var(--j-accent-fg)] font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-35"
                          >
                            <Save className="w-3 h-3" />
                            <span>Save</span>
                          </button>
                        </div>
                      </div>

                      {showSaveAs && (
                        <div className="shrink-0 px-3 py-1.5 border-b border-[var(--j-border)] bg-[var(--j-bg-sub)] flex items-center gap-2 text-xs">
                          <span className="text-[var(--j-text-dim)]">Save as</span>
                          <input
                            type="text"
                            value={saveAsPath}
                            onChange={(e) => setSaveAsPath(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") void handleSaveFile(saveAsPath);
                              if (e.key === "Escape") setShowSaveAs(false);
                            }}
                            className="flex-1 h-7 px-2 rounded border border-[var(--j-border-strong)] bg-[var(--j-bg)] font-mono text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => void handleSaveFile(saveAsPath)}
                            className="h-7 px-3 rounded bg-[var(--j-accent)] text-[var(--j-accent-fg)] font-medium cursor-pointer"
                          >
                            Write
                          </button>
                        </div>
                      )}

                      <div ref={editorHostRef} className="flex-1 min-h-0 overflow-hidden flex flex-col">
                        {showDiff && isDirty ? (
                          <div className="flex-1 min-h-0 p-3 overflow-auto">
                            <DiffViewer
                              filePath={activeFile.path}
                              original={activeFile.content}
                              proposed={activeDraft}
                              onAccept={() => void handleSaveFile()}
                              onReject={() => {
                                setDraftsByFileId((prev) => {
                                  const next = { ...prev };
                                  delete next[activeFile.id];
                                  return next;
                                });
                                setShowDiff(false);
                              }}
                            />
                          </div>
                        ) : (
                          <CodeMirrorEditor
                            value={activeDraft}
                            language={activeFile.language}
                            readOnly={readOnly}
                            isLightTheme={isLightTheme}
                            onChange={(next) => setDraftsByFileId((prev) => ({ ...prev, [activeFile.id]: next }))}
                            onSave={() => void handleSaveFile()}
                            onCursorChange={(line, col) => setCursorPos({ line, col })}
                          />
                        )}
                      </div>

                      <div className="shrink-0 h-6 px-3 border-t border-[var(--j-border)] bg-[var(--j-bg-sub)] flex items-center justify-between text-[10px] font-mono text-[var(--j-text-faint)] tabular-nums">
                        <span>{activeFile.language.toUpperCase()} · UTF-8</span>
                        <span>
                          Ln {cursorPos.line}, Col {cursorPos.col} · {formatBytes(activeDraft.length)}
                        </span>
                      </div>
                    </>
                  ) : (
                    <div className="flex-1 flex items-center justify-center p-8 text-center">
                      <div className="max-w-sm space-y-3">
                        <h2 className="font-display text-lg font-semibold text-[var(--j-text)]">No file open</h2>
                        <p className="text-xs text-[var(--j-text-dim)]">
                          Select a file from the explorer in the left sidebar, or create a new project.
                        </p>
                        <div className="flex items-center justify-center gap-2">
                          <button
                            type="button"
                            onClick={() => void handleOpenFolder()}
                            className="h-8 px-3 rounded-lg border border-[var(--j-border)] hover:bg-[var(--j-surface-hover)] text-xs cursor-pointer"
                          >
                            Open Folder
                          </button>
                          <button
                            type="button"
                            onClick={() => setShowNewProjModal(true)}
                            className="h-8 px-3 rounded-lg bg-[var(--j-accent)] text-[var(--j-accent-fg)] text-xs font-medium cursor-pointer"
                          >
                            New Project
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </>
              )}

              {/* PREVIEW VIEW (Pro LivePreviewPane with Quick Enhance & Fullscreen) */}
              {mainView === "preview" && (
                <LivePreviewPane
                  files={files}
                  entryPath={intelligence?.preview_entry}
                  disabledActions={sending}
                  onQuickUpgrade={(prompt) => void handleSend(prompt)}
                  onExportZip={activeProject ? () => setShowExportModal(true) : undefined}
                />
              )}

              {/* MEDIA LIBRARY VIEW (Real High-Res Photo Finder) */}
              {mainView === "media" && (
                <MediaLibraryPane
                  onUseInChat={(img: OtexMediaImage) => {
                    const snippet = `Add this real photo to the active website (use referrerpolicy="no-referrer" and crisp object-fit: cover framing):\n- URL: ${img.url}\n- Alt: ${img.alt}`;
                    setComposer((prev) => (prev.trim() ? `${prev.trim()}\n\n${snippet}` : snippet));
                    setMainView("chat");
                    showToast("Photo added to chat composer.");
                    setTimeout(() => composerRef.current?.focus(), 60);
                  }}
                  onNotify={showToast}
                  onError={(m) => setError(m)}
                />
              )}

              {/* Preserved Templates & Docs Views (accessible via More menu) */}
              {mainView === "templates" && (
                <DocsAndTemplatesPane
                  activeProject={activeProject}
                  mode="templates"
                  onAppliedTemplate={(p, f) => void handleAppliedTemplate(p, f)}
                  onNotify={showToast}
                  onError={(m) => setError(m)}
                />
              )}

              {mainView === "docs" && (
                <DocsAndTemplatesPane
                  activeProject={activeProject}
                  mode="docs"
                  onAppliedTemplate={(p, f) => void handleAppliedTemplate(p, f)}
                  onNotify={showToast}
                  onError={(m) => setError(m)}
                />
              )}

              {mainView === "skills" && (
                <SkillsManagerPane
                  activeProjectId={activeProjectId}
                  intelligenceMode={intelligenceMode}
                  onNotify={showToast}
                  onError={(m) => setError(m)}
                />
              )}
            </div>

            {/* Optional Right Slide-Over: Project Intelligence & Snapshots */}
            {showIntelDrawer && (
              <aside className="w-72 shrink-0 border-s border-[var(--j-border)] bg-[var(--j-bg-sub)]/60 flex flex-col min-h-0">
                <div className="shrink-0 h-9 px-3 border-b border-[var(--j-border)] flex items-center justify-between text-xs">
                  <span className="font-medium text-[var(--j-text)]">Project Intel &amp; Snapshots</span>
                  <button
                    type="button"
                    onClick={() => setShowIntelDrawer(false)}
                    className="text-[var(--j-text-faint)] hover:text-[var(--j-text)] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <ProjectIntelligencePane
                  intelligence={intelligence}
                  snapshots={snapshots}
                  onOpenFilePath={openFileByPath}
                  onRestoreSnapshot={(id) => void handleRestoreSnapshot(id)}
                />
              </aside>
            )}
          </div>

          {/* Bottom Collapsible Sandboxed Terminal (unchanged engine) */}
          {terminalOpen && (
            <div className="shrink-0 h-60 border-t border-[var(--j-border)] flex flex-col overflow-hidden">
              <TerminalPane
                projectId={activeProjectId}
                intelligence={intelligence}
                externalCommand={queuedTerminalCmd}
                onExternalCommandConsumed={() => setQueuedTerminalCmd(null)}
              />
            </div>
          )}
        </section>
      </div>

      {/* New Project Modal */}
      {showNewProjModal && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-[var(--j-border-strong)] bg-[var(--j-surface)] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-[var(--j-text)]">New Project</h2>
              <button
                type="button"
                onClick={() => setShowNewProjModal(false)}
                className="cursor-pointer text-[var(--j-text-faint)] hover:text-[var(--j-text)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-[var(--j-text-dim)]">Name</label>
                <input
                  type="text"
                  value={newProjName}
                  onChange={(e) => setNewProjName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void handleCreateProject();
                  }}
                  placeholder="my-project"
                  autoFocus
                  className="w-full h-9 px-3 rounded-lg border border-[var(--j-border)] bg-[var(--j-bg)] text-[var(--j-text)]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-[var(--j-text-dim)]">Stack</label>
                <select
                  value={newProjStack}
                  onChange={(e) => setNewProjStack(e.target.value as OtexStack)}
                  className="w-full h-9 px-2.5 rounded-lg border border-[var(--j-border)] bg-[var(--j-bg)] text-[var(--j-text)]"
                >
                  {STACK_OPTIONS.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>
              <label className="inline-flex items-center gap-2 text-[var(--j-text-dim)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={newProjIncludeStarter}
                  onChange={(e) => setNewProjIncludeStarter(e.target.checked)}
                />
                <span>Include starter files</span>
              </label>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--j-border)]">
              <button
                type="button"
                onClick={() => setShowNewProjModal(false)}
                className="h-8 px-3 rounded-lg border border-[var(--j-border)] text-xs cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={creatingProj || !newProjName.trim()}
                onClick={() => void handleCreateProject()}
                className="h-8 px-4 rounded-lg bg-[var(--j-accent)] text-[var(--j-accent-fg)] text-xs font-semibold cursor-pointer disabled:opacity-40"
              >
                {creatingProj ? "Creating..." : "Create"}
              </button>
            </div>
          </div>
        </div>
      )}

      {pendingFolderImport && (
        <OpenFolderModal
          pending={pendingFolderImport}
          importing={importing}
          progress={folderImportProgress}
          progressLabel={folderImportLabel}
          error={folderImportError}
          onCancel={() => {
            if (importing) return;
            setPendingFolderImport(null);
            setFolderImportError(null);
            setFolderImportProgress(0);
            setFolderImportLabel("");
          }}
          onConfirmImport={(name) => void handleConfirmFolderImport(name)}
        />
      )}

      {showExportModal && activeProject && (
        <ExportProjectModal
          projectId={activeProject.id}
          projectName={activeProject.name}
          onClose={() => setShowExportModal(false)}
          onNotify={showToast}
        />
      )}

      {showPublishGithubModal && activeProject && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => {
            if (!ghPublishing) setShowPublishGithubModal(false);
          }}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-[var(--j-border-strong)] bg-[var(--j-surface)] p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg border border-[var(--j-border)] bg-[var(--j-bg-sub)] flex items-center justify-center">
                  <Github className="w-4 h-4 text-[var(--j-text)]" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-[var(--j-text)]">Publish to GitHub</h3>
                  <p className="text-[11px] text-[var(--j-text-dim)]">{activeProject.name}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowPublishGithubModal(false)}
                disabled={ghPublishing}
                className="text-[var(--j-text-faint)] hover:text-[var(--j-text)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {ghPublishResult ? (
              <div className="space-y-3">
                <div className="rounded-xl border border-[var(--j-border)] bg-[var(--j-bg-sub)] p-3.5 text-xs space-y-1.5">
                  <p className="font-semibold text-[var(--j-text)]">
                    Published {ghPublishResult.repo.full_name}
                  </p>
                  <p className="text-[var(--j-text-dim)]">
                    Pushed {ghPublishResult.pushed_count} file(s) with the Built with OTen badge in README.md
                    {ghPublishResult.skipped_count > 0
                      ? ` (${ghPublishResult.skipped_count} secret/unsafe file(s) skipped).`
                      : "."}
                  </p>
                </div>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowPublishGithubModal(false)}
                    className="h-8 px-3 rounded-lg border border-[var(--j-border)] text-xs text-[var(--j-text-dim)] hover:text-[var(--j-text)] cursor-pointer"
                  >
                    Close
                  </button>
                  <a
                    href={ghPublishResult.repo.html_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="h-8 px-3.5 rounded-lg bg-[var(--j-accent)] text-[var(--j-accent-fg)] text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <span>Open on GitHub</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>
            ) : (
              <form
                className="space-y-3"
                onSubmit={async (e) => {
                  e.preventDefault();
                  setGhPublishing(true);
                  setGhPublishError(null);
                  setGhNeedsConnect(false);
                  try {
                    const res = await api.otex.publishProjectToGithub(activeProject.id, {
                      repo_name: ghRepoName.trim(),
                      description: ghRepoDesc.trim(),
                      private: ghRepoPrivate,
                    });
                    setGhPublishResult(res);
                    showToast(`Published ${res.repo.full_name} to GitHub`);
                  } catch (err) {
                    const msg = err instanceof Error ? err.message : "Could not publish to GitHub.";
                    if (/not connected|expired|reconnect/i.test(msg)) {
                      setGhNeedsConnect(true);
                    }
                    setGhPublishError(msg);
                  } finally {
                    setGhPublishing(false);
                  }
                }}
              >
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-[var(--j-text-dim)]">Repository name</label>
                  <input
                    type="text"
                    required
                    value={ghRepoName}
                    onChange={(e) => setGhRepoName(e.target.value)}
                    placeholder="my-oten-app"
                    className="w-full h-9 px-3 rounded-lg border border-[var(--j-border)] bg-[var(--j-bg-sub)] text-xs text-[var(--j-text)] outline-none focus:border-[var(--j-border-strong)]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-[var(--j-text-dim)]">Description (optional)</label>
                  <input
                    type="text"
                    value={ghRepoDesc}
                    onChange={(e) => setGhRepoDesc(e.target.value)}
                    placeholder="Short project summary"
                    className="w-full h-9 px-3 rounded-lg border border-[var(--j-border)] bg-[var(--j-bg-sub)] text-xs text-[var(--j-text)] outline-none focus:border-[var(--j-border-strong)]"
                  />
                </div>
                <label className="flex items-center gap-2 text-xs text-[var(--j-text-dim)] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={ghRepoPrivate}
                    onChange={(e) => setGhRepoPrivate(e.target.checked)}
                    className="rounded border-[var(--j-border-strong)]"
                  />
                  <span>Create as private repository</span>
                </label>
                <p className="text-[11px] text-[var(--j-text-faint)] leading-relaxed">
                  Automatically adds the <strong>Built with OTen</strong> badge to README.md and skips sensitive files like .env.
                </p>

                {ghNeedsConnect ? (
                  <InlinePluginActionCard
                    card={{
                      provider: "github",
                      kind: "connect",
                      title: "Connect GitHub to publish",
                      description: "Connect your GitHub account once, then click Publish to GitHub.",
                      action_label: "Connect GitHub",
                    }}
                    onOpenPlugins={() => {
                      setShowPublishGithubModal(false);
                      onOpenPlugins?.();
                    }}
                  />
                ) : ghPublishError ? (
                  <p className="text-xs text-red-400">{ghPublishError}</p>
                ) : null}

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowPublishGithubModal(false)}
                    disabled={ghPublishing}
                    className="h-8 px-3 rounded-lg border border-[var(--j-border)] text-xs text-[var(--j-text-dim)] hover:text-[var(--j-text)] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={ghPublishing || !ghRepoName.trim()}
                    className="h-8 px-3.5 rounded-lg bg-[var(--j-accent)] text-[var(--j-accent-fg)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    {ghPublishing ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Publishing...</span>
                      </>
                    ) : (
                      <>
                        <Github className="w-3.5 h-3.5" />
                        <span>Publish to GitHub</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
