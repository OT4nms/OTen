import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  Compass,
  Copy,
  Download,
  ExternalLink,
  FileDown,
  FileText,
  Globe,
  HelpCircle,
  Image as ImageIcon,
  Languages,
  ListChecks,
  MessageSquare,
  Mic,
  MicOff,
  PanelLeftClose,
  PanelLeftOpen,
  Paperclip,
  Plus,
  Radar,
  RotateCcw,
  Scale,
  ScanSearch,
  Search,
  Send,
  Server,
  Slash,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  X,
  Zap,
} from "lucide-react";
import { api } from "../api/client";
import { sendDesktopNotification } from "../hooks/useDesktop";
import { MermaidDiagramCard } from "./MermaidDiagramCard";
import { SessionsHeatmap } from "./SessionsHeatmap";
import { InlinePluginActionCard } from "./InlinePluginActionCard";
import type {
  ChatMessage,
  Conversation,
  LanguageMode,
  PluginActionCard,
  QuotaState,
  ThinkingMode,
  UploadedDocument,
  UserPlan,
} from "../types";
import { getWorkspaceAccessToken } from "../utils/workspaceAuth";
import { getUiCopy, LANGUAGE_OPTIONS } from "../utils/i18n";
import {
  filterSlashShortcuts,
  parseSlashCommand,
  SLASH_SHORTCUTS,
  type SlashShortcutDef,
  type SlashShortcutId,
} from "../utils/slashShortcuts";
import { hasOptionalCookieConsent } from "../utils/cookieConsent";
import { loadUiState, saveUiState } from "../utils/workspaceSync";

function ShortcutIcon({ id, className = "w-3.5 h-3.5" }: { id: SlashShortcutId; className?: string }) {
  switch (id) {
    case "deep":
      return <BookOpen className={className} />;
    case "whois":
      return <Globe className={className} />;
    case "dns":
      return <Server className={className} />;
    case "ip":
      return <Compass className={className} />;
    case "fetch":
      return <ExternalLink className={className} />;
    case "search":
      return <Search className={className} />;
    case "recon":
      return <Radar className={className} />;
    case "analyze":
      return <ScanSearch className={className} />;
    case "summary":
      return <FileText className={className} />;
    case "code":
      return <Code2 className={className} />;
    case "explain":
      return <HelpCircle className={className} />;
    case "translate":
      return <Languages className={className} />;
    case "plan":
      return <ListChecks className={className} />;
    case "compare":
      return <Scale className={className} />;
    case "clear":
      return <Trash2 className={className} />;
    case "help":
      return <Slash className={className} />;
  }
}

const COMPOSER_THINKING_OPTIONS: Array<{ id: ThinkingMode; label: string; desc: string }> = [
  { id: "auto", label: "Auto", desc: "Best fast default" },
  { id: "minimal", label: "Minimal", desc: "Instant reply" },
  { id: "low", label: "Low", desc: "Quick & smart" },
  { id: "medium", label: "Medium", desc: "Fast balanced" },
  { id: "high", label: "High", desc: "Smart (fast-capped)" },
];

interface ChatPanelProps {
  conversations: Conversation[];
  activeConversationId: number | null;
  onSelectConversation: (id: number) => void;
  onRefreshConversations: () => Promise<void>;
  documents: UploadedDocument[];
  onRefreshDocuments: () => Promise<void>;
  defaultLanguage: LanguageMode;
  defaultTts: boolean;
  activeModel?: string;
  isOwner?: boolean;
  thinkingLevel?: ThinkingMode;
  onSettingsUpdated?: () => Promise<void>;
  userPlan?: UserPlan;
  onWorkspaceMutated?: () => Promise<void>;
  onConversationCleared?: (id: number) => Promise<void>;
  onConversationDeleted?: (id: number) => Promise<void>;
  onAllConversationsCleared?: () => Promise<void>;
  onQuotaUpdated?: (quota: Partial<QuotaState>) => void;
  onOpenPlugins?: () => void;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<ArrayLike<{ transcript: string }>>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function isErrorMessage(content: string): boolean {
  return (
    content.startsWith("OTen AI is temporarily busy") ||
    content.startsWith("OTen AI error:") ||
    content.startsWith("Unable to reach OTen AI right now:") ||
    content.startsWith("API rate limit reached") ||
    content.startsWith("Server AI key is not configured") ||
    content.startsWith("Local AI server is not reachable")
  );
}

function isSafeHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function splitTrailingUrlPunctuation(url: string): { cleanUrl: string; trailing: string } {
  let cleanUrl = url;
  let trailing = "";
  while (cleanUrl.length > 0 && /[.,;:!?)\]>'"]$/.test(cleanUrl)) {
    trailing = cleanUrl.slice(-1) + trailing;
    cleanUrl = cleanUrl.slice(0, -1);
  }
  return { cleanUrl, trailing };
}

function renderFormattedText(text: string, variant: "assistant" | "user" = "assistant"): ReactNode[] {
  const linkClass =
    variant === "user"
      ? "text-sky-300 hover:text-sky-200 underline underline-offset-2 decoration-sky-300/70 break-all font-medium"
      : "text-blue-400 hover:text-blue-300 underline underline-offset-2 decoration-blue-400/60 break-all font-medium";
  const codeClass =
    variant === "user"
      ? "px-1.5 py-0.5 rounded bg-white/10 font-mono text-[12px] text-sky-100"
      : "px-1.5 py-0.5 rounded bg-[var(--j-surface)] border border-[var(--j-border)] font-mono text-[12px] text-[var(--j-text)]";

  const tokenRegex =
    /(\[[^\]\n]+\]\(https?:\/\/[^\s)]+\)|https?:\/\/[^\s<>"'`]+|\*\*[^*\n]+\*\*|`[^`\n]+`)/g;
  const parts: ReactNode[] = [];
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let keyCounter = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIdx) {
      parts.push(text.slice(lastIdx, match.index));
    }
    const token = match[0];

    const mdLink = token.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
    if (mdLink) {
      const label = mdLink[1];
      const href = mdLink[2];
      if (isSafeHttpUrl(href)) {
        parts.push(
          <a
            key={`lnk-${keyCounter++}`}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className={linkClass}
          >
            {label}
          </a>
        );
      } else {
        parts.push(token);
      }
    } else if (/^https?:\/\//i.test(token)) {
      const { cleanUrl, trailing } = splitTrailingUrlPunctuation(token);
      if (isSafeHttpUrl(cleanUrl)) {
        parts.push(
          <a
            key={`url-${keyCounter++}`}
            href={cleanUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={linkClass}
          >
            {cleanUrl}
          </a>
        );
        if (trailing) parts.push(trailing);
      } else {
        parts.push(token);
      }
    } else if (token.startsWith("**") && token.endsWith("**") && token.length > 4) {
      parts.push(
        <strong key={`b-${keyCounter++}`} className="font-semibold text-inherit">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith("`") && token.endsWith("`") && token.length > 2) {
      parts.push(
        <code key={`c-${keyCounter++}`} className={codeClass}>
          {token.slice(1, -1)}
        </code>
      );
    } else {
      parts.push(token);
    }

    lastIdx = match.index + token.length;
  }

  if (lastIdx < text.length) {
    parts.push(text.slice(lastIdx));
  }
  return parts;
}

function extractToolLinks(toolCalls?: ChatMessage["tool_calls"]): Array<{ title: string; url: string }> {
  if (!Array.isArray(toolCalls) || toolCalls.length === 0) return [];
  const links: Array<{ title: string; url: string }> = [];
  const seen = new Set<string>();
  const add = (title: string, rawUrl: unknown) => {
    const url = String(rawUrl || "").trim();
    if (!url || seen.has(url) || !isSafeHttpUrl(url)) return;
    seen.add(url);
    links.push({ title: String(title || url).trim().slice(0, 72), url });
  };

  for (const tc of toolCalls) {
    const res = tc.result as Record<string, unknown> | undefined;
    if (!res) continue;
    if (Array.isArray(res.sources)) {
      for (const s of res.sources as Array<{ title?: string; url?: string }>) {
        add(s.title || s.url || "Source", s.url);
      }
    }
    if (typeof res.final_url === "string") {
      add(String(res.title || res.final_url), res.final_url);
    }
    const meta = res.metadata as { gps?: { maps_url?: string; latitude?: number; longitude?: number } } | undefined;
    if (meta?.gps?.maps_url) {
      add(`GPS (${meta.gps.latitude}, ${meta.gps.longitude})`, meta.gps.maps_url);
    }
    const probe = res.http_probe as { final_url?: string } | undefined;
    if (probe?.final_url) {
      add(probe.final_url, probe.final_url);
    }
  }

  return links.slice(0, 12);
}

function hasResearchOrOsintTools(toolCalls?: ChatMessage["tool_calls"]): boolean {
  if (!Array.isArray(toolCalls)) return false;
  return toolCalls.some((tc) =>
    [
      "osint_web_search",
      "osint_fetch_public_page",
      "osint_dns_lookup",
      "osint_domain_intel",
      "osint_ip_intel",
      "osint_image_analysis",
      "analyze_image_pro",
      "inspect_source_artifact",
      "create_mermaid_diagram",
    ].includes(tc.name)
  );
}

function downloadMarkdownReport(msg: ChatMessage, links: Array<{ title: string; url: string }>) {
  const sourceSection =
    links.length > 0 && !msg.content.includes(links[0].url)
      ? `\n\n## Verified Sources\n${links.map((l) => `- [${l.title}](${l.url})`).join("\n")}\n`
      : "";
  const body = `${msg.content.trim()}${sourceSection}\n`;
  const blob = new Blob([body], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `oten-report-${msg.id}.md`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function dedupeMessages(list: ChatMessage[]): ChatMessage[] {
  const seen = new Set<number>();
  const out: ChatMessage[] = [];
  for (const item of list) {
    if (!item || seen.has(item.id)) continue;
    seen.add(item.id);
    out.push(item);
  }
  return out;
}

function estimateMessageUnitsLocal(totalChars: number): number {
  if (totalChars <= 1500) return 1;
  if (totalChars <= 6000) return 3;
  if (totalChars <= 20000) return 8;
  if (totalChars <= 60000) return 15;
  return 25;
}

function sanitizeSvgForImg(raw: string): string {
  let svg = String(raw || "").trim();
  svg = svg
    .replace(/<script\b[\s\S]*?<\/script>/gi, "")
    .replace(/<foreignObject\b[\s\S]*?<\/foreignObject>/gi, "")
    .replace(/<(?:iframe|object|embed|link|meta|base)\b[^>]*\/?>/gi, "")
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/\bpoints\s*=\s*(["'])([^"']+)\1/gi, (_m, q: string, pts: string) => {
      const cleaned = pts.replace(/(\d)[a-zA-Z]+(?=[\s,]|$)/g, "$1");
      return `points=${q}${cleaned}${q}`;
    });
  if (!/xmlns\s*=\s*["']http:\/\/www\.w3\.org\/2000\/svg["']/i.test(svg)) {
    svg = svg.replace(/<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  if (!/viewBox\s*=/i.test(svg)) {
    svg = svg.replace(/<svg\b/i, '<svg viewBox="0 0 800 500"');
  }
  return svg;
}

function extractInlineSvgVisuals(content: string): { cleanedText: string; svgs: string[] } {
  if (!content || !/<svg\b/i.test(content)) {
    return { cleanedText: content, svgs: [] };
  }
  const svgs: string[] = [];
  const rx = /(?:```(?:svg|xml|html)?\s*\n?)?(<svg\b[\s\S]*?<\/svg>)(?:\s*```)?/gi;
  const cleanedText = content
    .replace(rx, (_match, rawSvg: string) => {
      svgs.push(sanitizeSvgForImg(rawSvg));
      return "";
    })
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return { cleanedText, svgs };
}

function svgToSafeDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(sanitizeSvgForImg(svg))}`;
}

function extractInlineMermaidBlocks(content: string): { cleanedText: string; diagrams: string[] } {
  if (!content || !/```mermaid\b/i.test(content)) {
    return { cleanedText: content, diagrams: [] };
  }
  const diagrams: string[] = [];
  const rx = /```mermaid\s*\n([\s\S]*?)```/gi;
  const cleanedText = content
    .replace(rx, (_match, rawCode: string) => {
      const trimmed = String(rawCode || "").trim();
      if (trimmed.length >= 5) diagrams.push(trimmed);
      return "";
    })
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return { cleanedText, diagrams };
}

function slugifyVisualTitle(title: string): string {
  return (
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 40) || "oten_visual"
  );
}

function downloadSvgFile(svg: string, title: string) {
  const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${slugifyVisualTitle(title)}.svg`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function downloadSvgAsPng(svg: string, title: string) {
  const img = new window.Image();
  img.onload = () => {
    const w = img.naturalWidth || 1600;
    const h = img.naturalHeight || 1000;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(img, 0, 0, w, h);
    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${slugifyVisualTitle(title)}.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    }, "image/png");
  };
  img.src = svgToSafeDataUrl(svg);
}

export function ChatPanel({
  conversations,
  activeConversationId,
  onSelectConversation,
  onRefreshConversations,
  documents,
  onRefreshDocuments,
  defaultLanguage,
  defaultTts,
  activeModel = "oten-fast",
  isOwner = false,
  thinkingLevel = "auto",
  onSettingsUpdated,
  userPlan = "free",
  onWorkspaceMutated,
  onConversationCleared,
  onConversationDeleted,
  onAllConversationsCleared,
  onQuotaUpdated,
  onOpenPlugins,
}: ChatPanelProps) {
  const [messages, setMessages] = useState<ChatMessage[]>(() => []);
  const [input, setInput] = useState(() => (hasOptionalCookieConsent() ? loadUiState().chatDraft || "" : ""));
  const language = defaultLanguage;
  const [ttsEnabled, setTtsEnabled] = useState(defaultTts);
  const [attachedDocIds, setAttachedDocIds] = useState<number[]>([]);
  const [sending, setSending] = useState(false);
  const [streamHasTokens, setStreamHasTokens] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);
  const [showAttachMenu, setShowAttachMenu] = useState(false);
  const [showSpeedMenu, setShowSpeedMenu] = useState(false);
  const [slashSelectedIndex, setSlashSelectedIndex] = useState(0);
  const [slashDismissed, setSlashDismissed] = useState(false);
  const [savingSpeed, setSavingSpeed] = useState(false);
  const [analyzingImage, setAnalyzingImage] = useState(false);
  const [expandedTools, setExpandedTools] = useState<Record<number, boolean>>({});
  const [copiedMsgId, setCopiedMsgId] = useState<number | null>(null);
  const [historyOpen, setHistoryOpen] = useState(true);
  const [historySearch, setHistorySearch] = useState("");
  const [sessionsHidden, setSessionsHidden] = useState(false);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [clearingAll, setClearingAll] = useState(false);

  const handleCopyMessage = async (msgId: number, content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedMsgId(msgId);
      window.setTimeout(() => {
        setCopiedMsgId((prev) => (prev === msgId ? null : prev));
      }, 1800);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const imageAnalyzeInputRef = useRef<HTMLInputElement | null>(null);
  const speedMenuRef = useRef<HTMLDivElement | null>(null);
  const shortcutsMenuRef = useRef<HTMLDivElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  const uiCopy = getUiCopy(defaultLanguage);
  const proLocked = false;
  const isFastModel = activeModel === "oten-fast";
  const activeThinkingLabel =
    COMPOSER_THINKING_OPTIONS.find((opt) => opt.id === thinkingLevel)?.label || "Auto";

  const slashTokenMatch = !isFastModel ? input.match(/^\/([a-zA-Z0-9_-]*)$/) : null;
  const slashPaletteItems = slashTokenMatch
    ? filterSlashShortcuts(slashTokenMatch[1])
    : SLASH_SHORTCUTS;
  const slashPaletteOpen = !isFastModel && !slashDismissed && Boolean(slashTokenMatch);
  const activeSlash = parseSlashCommand(input);
  const clampedSlashIdx =
    slashPaletteItems.length > 0 ? Math.min(slashSelectedIndex, slashPaletteItems.length - 1) : 0;

  useEffect(() => {
    setTtsEnabled(defaultTts);
  }, [defaultTts]);

  useEffect(() => {
    if (!showSpeedMenu) return;
    const onPointerDown = (e: MouseEvent) => {
      if (speedMenuRef.current && !speedMenuRef.current.contains(e.target as Node)) {
        setShowSpeedMenu(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowSpeedMenu(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [showSpeedMenu]);

  const applySlashShortcut = (def: SlashShortcutDef) => {
    if (isFastModel) return;
    setSlashDismissed(false);
    setSlashSelectedIndex(0);
    if (def.clientAction === "analyze_image") {
      setInput("");
      saveUiState({ chatDraft: "" });
      triggerProImageAnalysis();
      return;
    }
    if (def.clientAction === "clear_chat") {
      setInput("");
      saveUiState({ chatDraft: "" });
      void handleClearConversation();
      return;
    }
    if (def.id === "help") {
      setInput("");
      saveUiState({ chatDraft: "" });
      void handleSend("/help");
      return;
    }
    const nextText = `${def.command} `;
    setInput(nextText);
    saveUiState({ chatDraft: nextText });
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      const len = nextText.length;
      inputRef.current?.setSelectionRange(len, len);
    });
  };

  const handleQuickSetting = async (patch: { ai_model?: string; thinking_level?: ThinkingMode }) => {
    setSavingSpeed(true);
    try {
      await api.updateSettings(patch);
      await onSettingsUpdated?.();
    } catch (err) {
      setVoiceNotice(err instanceof Error ? err.message : "Could not update AI speed.");
    } finally {
      setSavingSpeed(false);
    }
  };

  useEffect(() => {
    if (!activeConversationId) {
      setMessages([]);
      return;
    }
    let active = true;
    api
      .getMessages(activeConversationId)
      .then((res) => {
        if (active) setMessages(dedupeMessages(res.messages));
      })
      .catch(() => {
        if (active) setMessages([]);
      });
    return () => {
      active = false;
    };
  }, [activeConversationId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "auto" });
  }, [messages, sending]);

  const speakText = (text: string) => {
    if (!ttsEnabled || typeof window === "undefined" || !("speechSynthesis" in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text.slice(0, 700));
      if (language === "arabic") {
        utterance.lang = "ar-SA";
      } else if (language === "spanish") {
        utterance.lang = "es-ES";
      } else if (language === "russian") {
        utterance.lang = "ru-RU";
      } else if (language === "english") {
        utterance.lang = "en-US";
      } else {
        if (/[\u0400-\u04FF]/.test(text)) {
          utterance.lang = "ru-RU";
        } else if (/[\u0600-\u06FF]/.test(text)) {
          utterance.lang = "ar-MA";
        } else if (/[ñáéíóúü¿¡]/i.test(text)) {
          utterance.lang = "es-ES";
        } else {
          utterance.lang = "en-US";
        }
      }
      window.speechSynthesis.speak(utterance);
    } catch {
      // Ignore speech synthesis errors on unsupported browsers
    }
  };

  const stopSpeaking = () => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  };

  const ensureTargetConversationId = async (initialTitle = "New Chat"): Promise<number> => {
    if (activeConversationId) return activeConversationId;
    const created = await api.createConversation(initialTitle.slice(0, 48) || "New Chat");
    await onRefreshConversations();
    onSelectConversation(created.conversation.id);
    return created.conversation.id;
  };

  const handleSend = async (overrideText?: string) => {
    const text = (overrideText ?? input).trim();
    if (!text || sending) return;

    if (/^\/(clear|cls|clearhistory)$/i.test(text)) {
      setVoiceNotice(null);
      if (!overrideText) {
        setInput("");
        saveUiState({ chatDraft: "" });
      }
      setShowAttachMenu(false);
      setSlashDismissed(false);
      await handleClearConversation();
      return;
    }

    setVoiceNotice(null);
    if (!overrideText) {
      setInput("");
      saveUiState({ chatDraft: "" });
    }
    setShowAttachMenu(false);
    setSlashDismissed(false);
    setSending(true);
    setStreamHasTokens(false);

    let targetConversationId: number;
    try {
      targetConversationId = await ensureTargetConversationId(text.replace(/\s+/g, " "));
    } catch (err) {
      setSending(false);
      if (!overrideText) {
        setInput(text);
        saveUiState({ chatDraft: text });
      }
      setVoiceNotice(err instanceof Error ? err.message : "Failed to create conversation.");
      return;
    }

    const docsSnapshot = Array.from(new Set(attachedDocIds));
    const baseTemp = Date.now() * 1000 + Math.floor(Math.random() * 1000);
    const tempUserId = -baseTemp;
    const tempAssistantId = -(baseTemp + 1);
    const optimisticUser: ChatMessage = {
      id: tempUserId,
      conversation_id: targetConversationId,
      role: "user",
      content: text,
      language,
      tool_calls: [],
      attachments: docsSnapshot
        .map((id) => documents.find((d) => d.id === id))
        .filter((d): d is UploadedDocument => Boolean(d))
        .map((d) => ({ id: d.id, filename: d.filename })),
      timestamp: new Date().toISOString(),
    };
    setMessages((prev) => dedupeMessages([...prev, optimisticUser]));

    let serverUserId = tempUserId;
    let receivedDoneOrError = false;

    try {
      await api.sendChatStream(
        targetConversationId,
        text,
        language,
        docsSnapshot,
        {
          onStart: ({ user_message }) => {
            serverUserId = user_message.id;
            setMessages((prev) =>
              dedupeMessages(prev.map((m) => (m.id === tempUserId ? user_message : m)))
            );
          },
          onDelta: (delta) => {
            setStreamHasTokens(true);
            setMessages((prev) => {
              const idx = prev.findIndex((m) => m.id === tempAssistantId);
              if (idx === -1) {
                const draftAssistant: ChatMessage = {
                  id: tempAssistantId,
                  conversation_id: targetConversationId,
                  role: "assistant",
                  content: delta,
                  language,
                  tool_calls: [],
                  attachments: [],
                  timestamp: "Now",
                };
                return dedupeMessages([...prev, draftAssistant]);
              }
              const next = [...prev];
              next[idx] = { ...next[idx], content: next[idx].content + delta };
              return next;
            });
          },
          onDone: (res) => {
            receivedDoneOrError = true;
            onQuotaUpdated?.(res);
            setMessages((prev) => {
              const cleaned = prev.filter(
                (m) => m.id !== tempUserId && m.id !== serverUserId && m.id !== tempAssistantId
              );
              return dedupeMessages([...cleaned, res.user_message, res.assistant_message]);
            });
            setAttachedDocIds([]);
            void onRefreshConversations();
            void onWorkspaceMutated?.();
            if (res.success && ttsEnabled) {
              speakText(res.assistant_message.content);
            }
            if (res.success && res.assistant_message?.content) {
              const preview = res.assistant_message.content.replace(/\s+/g, " ").trim().slice(0, 120);
              sendDesktopNotification("OTen replied", preview || "Your AI response is ready.");
            }
          },
          onErrorEvent: (res) => {
            receivedDoneOrError = true;
            onQuotaUpdated?.(res);
            setMessages((prev) => {
              const cleaned = prev.filter(
                (m) => m.id !== tempUserId && m.id !== serverUserId && m.id !== tempAssistantId
              );
              return dedupeMessages([...cleaned, res.user_message, res.assistant_message]);
            });
            void onRefreshConversations();
          },
        },
        { googleAccessToken: getWorkspaceAccessToken() }
      );

      if (!receivedDoneOrError) {
        setMessages((prev) => prev.filter((m) => m.id !== tempAssistantId));
      }
    } catch (err) {
      setMessages((prev) =>
        prev.filter((m) => m.id !== tempUserId && m.id !== tempAssistantId)
      );
      const msg = err instanceof Error ? err.message : "Failed to reach OTen backend.";
      setVoiceNotice(msg);
    } finally {
      setStreamHasTokens(false);
      setSending(false);
    }
  };

  const handleGenerateVisual = async () => {
    const prompt = input.trim();
    if (!prompt || sending) return;

    setVoiceNotice(null);
    setInput("");
    saveUiState({ chatDraft: "" });
    setShowAttachMenu(false);
    setSending(true);

    let targetConversationId: number;
    try {
      targetConversationId = await ensureTargetConversationId(prompt.replace(/\s+/g, " "));
    } catch (err) {
      setSending(false);
      setInput(prompt);
      saveUiState({ chatDraft: prompt });
      setVoiceNotice(err instanceof Error ? err.message : "Failed to create conversation.");
      return;
    }

    const tempId = -(Date.now() * 1000 + Math.floor(Math.random() * 1000));
    const optimisticUser: ChatMessage = {
      id: tempId,
      conversation_id: targetConversationId,
      role: "user",
      content: `Visual: ${prompt}`,
      language,
      tool_calls: [],
      attachments: [],
      timestamp: new Date().toISOString(),
    };
    setMessages((prev) => dedupeMessages([...prev, optimisticUser]));

    try {
      const res = await api.generateVisual(targetConversationId, prompt, language);
      onQuotaUpdated?.(res);
      setMessages((prev) => {
        const withoutOptimistic = prev.filter((m) => m.id !== optimisticUser.id);
        return dedupeMessages([...withoutOptimistic, res.user_message, res.assistant_message]);
      });
      await onRefreshConversations();
      await onWorkspaceMutated?.();
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== optimisticUser.id));
      setInput(prompt);
      saveUiState({ chatDraft: prompt });
      setVoiceNotice(err instanceof Error ? err.message : "Failed to generate visual.");
    } finally {
      setSending(false);
    }
  };

  const handleDirectUpload = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setUploading(true);
    setVoiceNotice(null);
    try {
      for (const file of Array.from(fileList)) {
        const lowerName = file.name.toLowerCase();
        const isBinaryDoc =
          file.type.startsWith("image/") ||
          file.type === "application/pdf" ||
          /\.(pdf|png|jpe?g|webp|gif)$/i.test(lowerName);

        if (isBinaryDoc) {
          const base64Data = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ""));
            reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
            reader.readAsDataURL(file);
          });
          const fallbackMime = lowerName.endsWith(".pdf") ? "application/pdf" : "image/png";
          const res = await api.uploadFile(file.name, file.type || fallbackMime, base64Data, "base64");
          setAttachedDocIds((prev) => (prev.includes(res.file.id) ? prev : [...prev, res.file.id]));
        } else {
          const text = await file.text();
          const res = await api.uploadFile(file.name, file.type || "text/plain", text, "utf8");
          setAttachedDocIds((prev) => (prev.includes(res.file.id) ? prev : [...prev, res.file.id]));
        }
      }
      await onRefreshDocuments();
      setShowAttachMenu(false);
      inputRef.current?.focus();
    } catch (err) {
      setVoiceNotice(err instanceof Error ? err.message : "File upload failed.");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const isImageDocument = (doc?: UploadedDocument): boolean => {
    if (!doc) return false;
    return doc.mime_type.startsWith("image/") || /\.(png|jpe?g|webp|gif)$/i.test(doc.filename);
  };

  const handleAnalyzeImageDoc = async (docId: number, filenameLabel = "image") => {
    if (isFastModel) {
      setVoiceNotice("Image Analysis is available in OTen Pro (Free). Switch to OTen Pro first.");
      return;
    }
    if (sending || analyzingImage) return;
    setVoiceNotice(null);
    setShowSpeedMenu(false);
    setShowAttachMenu(false);
    setAnalyzingImage(true);
    setSending(true);
    const extraPrompt = input.trim();
    if (extraPrompt) {
      setInput("");
      saveUiState({ chatDraft: "" });
    }

    let targetConversationId: number;
    try {
      targetConversationId = await ensureTargetConversationId(`Image: ${filenameLabel}`);
    } catch (err) {
      setAnalyzingImage(false);
      setSending(false);
      setVoiceNotice(err instanceof Error ? err.message : "Failed to create conversation.");
      return;
    }

    const tempId = -(Date.now() * 1000 + Math.floor(Math.random() * 1000));
    const optimisticUser: ChatMessage = {
      id: tempId,
      conversation_id: targetConversationId,
      role: "user",
      content: extraPrompt
        ? `Pro Image Analysis (${filenameLabel}): ${extraPrompt}`
        : `Pro Image Analysis: ${filenameLabel}`,
      language,
      tool_calls: [],
      attachments: [{ id: docId, filename: filenameLabel }],
      timestamp: new Date().toISOString(),
    };
    setMessages((prev) => dedupeMessages([...prev, optimisticUser]));

    try {
      if (isFastModel) {
        await api.updateSettings({ ai_model: "oten-pro" });
        await onSettingsUpdated?.();
      }
      const res = await api.analyzeImage(targetConversationId, docId, language, extraPrompt);
      onQuotaUpdated?.(res);
      setMessages((prev) => {
        const cleaned = prev.filter((m) => m.id !== optimisticUser.id);
        return dedupeMessages([...cleaned, res.user_message, res.assistant_message]);
      });
      setAttachedDocIds((prev) => prev.filter((id) => id !== docId));
      await onRefreshConversations();
      await onWorkspaceMutated?.();
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== optimisticUser.id));
      setVoiceNotice(err instanceof Error ? err.message : "Image analysis failed.");
    } finally {
      setAnalyzingImage(false);
      setSending(false);
    }
  };

  const handleAnalyzeImageFileSelect = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const file = fileList[0];
    setUploading(true);
    setVoiceNotice(null);
    try {
      const lowerName = file.name.toLowerCase();
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
        reader.readAsDataURL(file);
      });
      const fallbackMime = lowerName.endsWith(".jpg") || lowerName.endsWith(".jpeg")
        ? "image/jpeg"
        : lowerName.endsWith(".webp")
          ? "image/webp"
          : lowerName.endsWith(".gif")
            ? "image/gif"
            : "image/png";
      const uploaded = await api.uploadFile(file.name, file.type || fallbackMime, base64Data, "base64");
      await onRefreshDocuments();
      setUploading(false);
      await handleAnalyzeImageDoc(uploaded.file.id, uploaded.file.filename);
    } catch (err) {
      setUploading(false);
      setVoiceNotice(err instanceof Error ? err.message : "Failed to upload image for analysis.");
    } finally {
      if (imageAnalyzeInputRef.current) imageAnalyzeInputRef.current.value = "";
    }
  };

  const triggerProImageAnalysis = () => {
    if (isFastModel) {
      setVoiceNotice("Image Analysis is available in OTen Pro (Free). Switch to OTen Pro first.");
      return;
    }
    const attachedImgId = attachedDocIds.find((id) => isImageDocument(documents.find((d) => d.id === id)));
    if (attachedImgId) {
      const doc = documents.find((d) => d.id === attachedImgId);
      void handleAnalyzeImageDoc(attachedImgId, doc?.filename || "image");
      return;
    }
    setShowSpeedMenu(false);
    imageAnalyzeInputRef.current?.click();
  };

  const handleRetryForIndex = (errorIdx: number) => {
    for (let i = errorIdx - 1; i >= 0; i--) {
      if (messages[i].role === "user") {
        handleSend(messages[i].content);
        return;
      }
    }
  };

  const handleVoiceToggle = () => {
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      setVoiceNotice("Browser speech recognition is unavailable here. Type your message below instead.");
      inputRef.current?.focus();
      return;
    }

    setVoiceNotice(null);
    const rec = new SpeechRec();
    rec.lang = LANGUAGE_OPTIONS.find((opt) => opt.value === language)?.speechLang || "ar-MA";
    rec.interimResults = false;
    rec.maxAlternatives = 1;

    rec.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript?.trim() || "";
      setListening(false);
      if (transcript) {
        setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
        inputRef.current?.focus();
      } else {
        setVoiceNotice("No speech detected. Type your message below.");
      }
    };
    rec.onerror = (event) => {
      setListening(false);
      setVoiceNotice(
        `Voice input did not capture audio (${event.error || "unavailable"}). Please type your message below.`
      );
      inputRef.current?.focus();
    };
    rec.onend = () => {
      setListening(false);
    };

    recognitionRef.current = rec;
    setListening(true);
    try {
      rec.start();
    } catch {
      setListening(false);
      setVoiceNotice("Unable to access microphone. Please type your message below.");
    }
  };

  const handleNewConversation = async () => {
    const res = await api.createConversation("New Chat");
    await onRefreshConversations();
    onSelectConversation(res.conversation.id);
    await onWorkspaceMutated?.();
  };

  const handleClearConversation = async () => {
    if (!activeConversationId) return;
    const clearedId = activeConversationId;
    await api.clearMessages(clearedId);
    setMessages([]);
    if (onConversationCleared) {
      await onConversationCleared(clearedId);
    } else {
      await onWorkspaceMutated?.();
    }
  };

  const handleDeleteConversation = async (id: number) => {
    try {
      await api.deleteConversation(id);
      if (id === activeConversationId) {
        setMessages([]);
      }
      await onRefreshConversations();
      if (onConversationDeleted) {
        await onConversationDeleted(id);
      } else {
        await onWorkspaceMutated?.();
      }
    } catch (err) {
      setVoiceNotice(err instanceof Error ? err.message : "Failed to delete conversation.");
    }
  };

  const handleClearAllConversations = async () => {
    setClearingAll(true);
    setVoiceNotice(null);
    try {
      await api.clearAllConversations();
      setConfirmClearAll(false);
      setMessages([]);
      await onRefreshConversations();
      if (onAllConversationsCleared) {
        await onAllConversationsCleared();
      } else {
        await onWorkspaceMutated?.();
      }
    } catch (err) {
      setVoiceNotice(err instanceof Error ? err.message : "Failed to clear chat history.");
    } finally {
      setClearingAll(false);
    }
  };

  const toggleDocAttachment = (id: number) => {
    setAttachedDocIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const activeConversation = conversations.find((c) => c.id === activeConversationId);
  const filteredConversations = conversations.filter((conv) =>
    conv.title.toLowerCase().includes(historySearch.trim().toLowerCase())
  );

  const handleExportMarkdown = () => {
    if (messages.length === 0) return;
    const title = activeConversation?.title || "OTen Chat";
    const lines = [
      `# ${title}`,
      "",
      ...messages.flatMap((m) => [
        `### ${m.role === "user" ? "You" : "OTen"} · ${m.timestamp}`,
        "",
        m.content,
        "",
      ]),
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "oten-chat"}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const quickPrompts = [
    {
      title: "Review & fix code",
      desc: "Find bugs, edge cases, and clean refactors",
      prompt: "Review this code carefully, list any bugs or security issues, and provide a clean fixed version:\n\n",
      icon: Code2,
    },
    {
      title: "Draw a diagram",
      desc: "Create an interactive Mermaid flowchart",
      prompt: "Create a clear Mermaid flowchart explaining how authentication and API sessions work in a web app.",
      icon: ListChecks,
    },
    {
      title: "Summarize & plan",
      desc: "Turn ideas into clear actionable steps",
      prompt: "Help me create a concise, step-by-step action plan for: ",
      icon: FileText,
    },
    {
      title: "Translate naturally",
      desc: "Arabic, French, English, Spanish or Russian",
      prompt: "Translate this clearly while keeping natural tone:\n\n",
      icon: Languages,
    },
  ];

  return (
    <div className="flex flex-1 min-h-0 flex-col lg:flex-row">
      {/* Collapsible & Searchable Conversation History Rail */}
      {historyOpen && (
        <div className="lg:w-[232px] shrink-0 border-b lg:border-b-0 lg:border-e border-[var(--j-border)] bg-[var(--j-bg-sub)]/70 flex flex-col">
          <div className="px-3 h-11 border-b border-[var(--j-border)] flex items-center justify-between gap-2 shrink-0">
            <span className="text-[11px] font-semibold text-[var(--j-text-dim)]">{uiCopy.chat.conversations}</span>
            <button
              type="button"
              onClick={handleNewConversation}
              className="h-7 inline-flex items-center gap-1 px-2.5 rounded-md bg-[var(--j-accent)] text-[var(--j-accent-fg)] text-[11px] font-semibold hover:bg-[var(--j-accent-hover)] transition-colors whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              <span>{uiCopy.chat.newChat}</span>
            </button>
          </div>

          <div className="px-2.5 pt-2 pb-1 shrink-0 hidden lg:block">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[var(--j-text-faint)] absolute start-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Search chats..."
                className="w-full h-8 ps-8 pe-2.5 rounded-lg bg-[var(--j-surface)] border border-[var(--j-border)] text-xs text-[var(--j-text)] placeholder-[var(--j-text-faint)] focus:outline-none focus:border-[var(--j-border-strong)]"
              />
            </div>
          </div>

          <div className="flex lg:flex-col gap-0.5 p-2 overflow-x-auto lg:overflow-y-auto lg:flex-1">
            {filteredConversations.length === 0 ? (
              <div className="px-2.5 py-3 text-[11px] text-[var(--j-text-faint)]">
                {conversations.length === 0 ? "No conversations yet." : "No matching chats."}
              </div>
            ) : (
              filteredConversations.map((conv) => {
                const active = conv.id === activeConversationId;
                return (
                  <div
                    key={conv.id}
                    className={`group flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs cursor-pointer shrink-0 lg:shrink transition-colors ${
                      active
                        ? "bg-[var(--j-surface-active)] text-[var(--j-text)] font-medium"
                        : "text-[var(--j-text-dim)] hover:bg-[var(--j-surface-hover)] hover:text-[var(--j-text)]"
                    }`}
                    onClick={() => onSelectConversation(conv.id)}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <MessageSquare
                        className={`w-3.5 h-3.5 shrink-0 ${
                          active ? "text-[var(--j-accent-text)]" : "text-[var(--j-text-faint)]"
                        }`}
                      />
                      <span className="truncate max-w-[140px] lg:max-w-none">{conv.title}</span>
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleDeleteConversation(conv.id);
                      }}
                      className="opacity-50 group-hover:opacity-100 text-[var(--j-text-faint)] hover:text-red-500 transition-opacity shrink-0 cursor-pointer"
                      aria-label={`Delete conversation ${conv.title}`}
                      title="Delete conversation"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                );
              })
            )}
          </div>

          {conversations.length > 0 && (
            <div className="p-2 border-t border-[var(--j-border)] shrink-0">
              {confirmClearAll ? (
                <div className="rounded-lg border border-rose-500/35 bg-rose-500/10 p-2 space-y-1.5">
                  <div className="text-[11px] font-medium text-rose-300">Permanently delete all chats?</div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={clearingAll}
                      onClick={() => setConfirmClearAll(false)}
                      className="flex-1 h-7 rounded-md border border-[var(--j-border)] bg-[var(--j-surface)] text-[11px] text-[var(--j-text-dim)] hover:text-[var(--j-text)] cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={clearingAll}
                      onClick={() => void handleClearAllConversations()}
                      className="flex-1 h-7 rounded-md bg-rose-600 text-[11px] font-semibold text-white hover:bg-rose-500 disabled:opacity-50 cursor-pointer"
                    >
                      {clearingAll ? "Clearing..." : "Confirm"}
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClearAll(true)}
                  className="w-full h-7 rounded-lg text-[11px] font-medium text-[var(--j-text-dim)] hover:text-rose-400 hover:bg-rose-500/10 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Clear All History</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Main Conversation Workspace */}
      <div className="flex-1 flex flex-col min-h-0 bg-[var(--j-bg)]">
        {/* Clean Feature-Rich Toolbar */}
        <div className="px-3 lg:px-5 h-11 shrink-0 border-b border-[var(--j-border)] flex items-center justify-between gap-2 bg-[var(--j-bg)]">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setHistoryOpen((v) => !v)}
              title={historyOpen ? "Hide chat history" : "Show chat history"}
              aria-label={historyOpen ? "Hide chat history" : "Show chat history"}
              className="w-7 h-7 rounded-md flex items-center justify-center text-[var(--j-text-dim)] hover:text-[var(--j-text)] hover:bg-[var(--j-surface-hover)] shrink-0 cursor-pointer"
            >
              {historyOpen ? <PanelLeftClose className="w-4 h-4" /> : <PanelLeftOpen className="w-4 h-4" />}
            </button>
            <span className="text-xs font-medium text-[var(--j-text)] truncate">
              {activeConversation?.title || uiCopy.chat.conversations}
            </span>
            {messages.length > 0 && (
              <span className="hidden sm:inline text-[11px] font-mono tabular-nums text-[var(--j-text-faint)] shrink-0">
                · {messages.length}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                if (ttsEnabled) stopSpeaking();
                setTtsEnabled((v) => !v);
              }}
              className={`h-7 inline-flex items-center gap-1.5 px-2 rounded-md text-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                ttsEnabled
                  ? "bg-[var(--j-accent-soft)] text-[var(--j-accent-text)] font-medium"
                  : "text-[var(--j-text-dim)] hover:text-[var(--j-text)] hover:bg-[var(--j-surface-hover)]"
              }`}
            >
              {ttsEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{ttsEnabled ? uiCopy.chat.voiceOn : uiCopy.chat.voiceOff}</span>
            </button>

            <button
              type="button"
              onClick={handleClearConversation}
              title={uiCopy.chat.clearHistory}
              className="h-7 inline-flex items-center gap-1.5 px-2 rounded-md text-xs text-[var(--j-text-dim)] hover:text-red-500 hover:bg-red-500/10 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{uiCopy.chat.clearHistory}</span>
            </button>
          </div>
        </div>

        {/* Notice banner */}
        {voiceNotice && (
          <div className="mx-4 lg:mx-6 mt-3 px-3.5 py-2 rounded-lg bg-[var(--j-surface)] border border-[var(--j-border-strong)] flex items-center justify-between gap-3 text-xs text-[var(--j-text)]">
            <span>{voiceNotice}</span>
            <button onClick={() => setVoiceNotice(null)} className="text-[var(--j-text-dim)] hover:text-[var(--j-text)] cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Messages */}
        <div
          className={
            messages.length === 0
              ? "flex-1 flex items-center justify-center overflow-y-auto px-4 lg:px-6 py-6"
              : "flex-1 overflow-y-auto px-4 lg:px-6 py-6 space-y-5"
          }
        >
          {messages.length === 0 ? (
            <div className="flex flex-col items-center justify-center text-center gap-6 py-8">
              <div className="oten-ready-icon-stage">
                <span aria-hidden="true" className="oten-ready-ring-outer" />
                <span aria-hidden="true" className="oten-ready-ring-inner" />
                <img
                  src="/assets/oten-logo-transparent.png"
                  alt="OTen"
                  className="relative z-10 w-14 h-14 sm:w-16 sm:h-16 object-contain select-none dark:brightness-100 brightness-0 transition-transform duration-300 hover:scale-110"
                />
              </div>

              <div className="flex flex-col items-center gap-3.5">
                <h2 className="font-display text-3xl sm:text-4xl md:text-5xl font-semibold tracking-[-0.025em] leading-[1.15] text-[var(--j-text)] select-none flex flex-wrap items-baseline justify-center gap-x-[0.26em] gap-y-1">
                  {["Are", "You", "Ready", "with", "OTen"].map((word) => (
                    <span key={word} className="oten-ready-word-mask">
                      <span
                        className={`oten-ready-word ${
                          word === "OTen"
                            ? "font-bold text-[var(--j-text)]"
                            : "font-medium text-[var(--j-text-dim)]"
                        }`}
                      >
                        {word}
                      </span>
                    </span>
                  ))}
                </h2>
                <span aria-hidden="true" className="oten-ready-beam" />
              </div>
            </div>
          ) : (
            messages.map((msg, msgIndex) => {
              const isUser = msg.role === "user";
              const isRtl = /[\u0600-\u06FF]/.test(msg.content);
              const toolVisuals = (msg.tool_calls || []).filter(
                (tc) => tc.name === "create_vector_visual" && tc.result?.success && typeof tc.result?.svg === "string"
              );
              const toolDiagrams = (msg.tool_calls || []).filter(
                (tc) => tc.name === "create_mermaid_diagram" && tc.result?.success && typeof tc.result?.code === "string"
              );
              const svgExtracted =
                !isUser && toolVisuals.length === 0
                  ? extractInlineSvgVisuals(msg.content)
                  : { cleanedText: msg.content, svgs: [] as string[] };
              const mermaidExtracted =
                !isUser && toolDiagrams.length === 0
                  ? extractInlineMermaidBlocks(svgExtracted.cleanedText)
                  : { cleanedText: svgExtracted.cleanedText, diagrams: [] as string[] };
              const displayContent = mermaidExtracted.cleanedText;
              const createdVisuals =
                toolVisuals.length > 0
                  ? toolVisuals
                  : svgExtracted.svgs.map((svg, idx) => ({
                      name: "create_vector_visual",
                      args: {},
                      result: {
                        success: true,
                        title: svgExtracted.svgs.length > 1 ? `OTen Visual ${idx + 1}` : "OTen Visual",
                        summary: "Rendered vector image",
                        svg,
                      },
                    }));
              const createdDiagrams =
                toolDiagrams.length > 0
                  ? toolDiagrams
                  : mermaidExtracted.diagrams.map((code, idx) => ({
                      name: "create_mermaid_diagram",
                      args: {},
                      result: {
                        success: true,
                        title: mermaidExtracted.diagrams.length > 1 ? `Diagram ${idx + 1}` : "Mermaid Diagram",
                        summary: "Interactive diagram rendered in chat",
                        code,
                      },
                    }));
              const inspectedSources = (msg.tool_calls || []).filter(
                (tc) => tc.name === "inspect_source_artifact" && tc.result?.success
              );
              const createdArchives = (msg.tool_calls || []).filter(
                (tc) => tc.name === "create_project_zip" && tc.result?.success && Number(tc.result?.archive_id) > 0
              );
              const memoryEvents = (msg.tool_calls || []).filter(
                (tc) =>
                  (tc.name === "save_memory" || tc.name === "forget_memory") &&
                  tc.result?.success
              );
              const imageSecurityScans = (msg.tool_calls || []).filter(
                (tc) => tc.name === "osint_image_analysis" && tc.result?.success && tc.result?.security_scan
              );
              const pluginActionCards: PluginActionCard[] = [];
              const seenPluginCardKey = new Set<string>();
              const pushUniqueCard = (c: PluginActionCard) => {
                const key = `${c.provider}:${c.kind}:${c.url || c.title}`;
                if (seenPluginCardKey.has(key)) return;
                seenPluginCardKey.add(key);
                pluginActionCards.push(c);
              };
              for (const tc of msg.tool_calls || []) {
                const r = (tc.result || {}) as Record<string, unknown>;
                if (tc.name === "plugin_action_card" && r.card && typeof r.card === "object") {
                  pushUniqueCard(r.card as PluginActionCard);
                } else if (tc.name === "canva_create_design" && r.success && r.design && typeof r.design === "object") {
                  const d = r.design as { title?: string; preset_label?: string; edit_url?: string; view_url?: string };
                  pushUniqueCard({
                    provider: "canva",
                    kind: "result",
                    title: d.title || "Canva Design",
                    description: d.preset_label || "Editable Canva design",
                    action_label: "Open in Canva",
                    url: d.edit_url || d.view_url,
                  });
                } else if (tc.name === "canva_create_folder" && r.success && r.folder && typeof r.folder === "object") {
                  const f = r.folder as { id?: string; name?: string; folder_url?: string };
                  pushUniqueCard({
                    provider: "canva",
                    kind: "result",
                    title: f.name || "Canva Folder",
                    description: "Folder created in Canva",
                    action_label: "Open Folder",
                    url: f.folder_url || (f.id ? `https://www.canva.com/folder/${encodeURIComponent(f.id)}` : undefined),
                  });
                } else if (tc.name === "canva_move_item_to_folder" && r.success) {
                  pushUniqueCard({
                    provider: "canva",
                    kind: "result",
                    title: "Moved in Canva",
                    description: `Moved item into folder`,
                    action_label: "Open Folder",
                    url: typeof r.folder_url === "string" ? r.folder_url : undefined,
                  });
                } else if (tc.name === "github_create_repo" && r.success && r.repo && typeof r.repo === "object") {
                  const repo = r.repo as { full_name?: string; html_url?: string };
                  pushUniqueCard({
                    provider: "github",
                    kind: "result",
                    title: repo.full_name || "New GitHub Repository",
                    description: "Built with OTen Studio · Repository created",
                    action_label: "Open on GitHub",
                    url: repo.html_url,
                  });
                } else if (tc.name === "github_create_branch" && r.success && r.branch && typeof r.branch === "object") {
                  const br = r.branch as { name?: string; from?: string; html_url?: string };
                  pushUniqueCard({
                    provider: "github",
                    kind: "result",
                    title: br.name || "New branch",
                    description: br.from ? `Created from ${br.from}` : "Branch created on GitHub",
                    action_label: "Open Branch",
                    url: br.html_url,
                  });
                } else if (tc.name === "github_create_pull_request" && r.success && r.pull_request && typeof r.pull_request === "object") {
                  const pr = r.pull_request as { number?: number; title?: string; html_url?: string };
                  pushUniqueCard({
                    provider: "github",
                    kind: "result",
                    title: `PR #${pr.number || ""}: ${pr.title || ""}`.trim(),
                    description: "Pull request opened on GitHub",
                    action_label: "Open PR",
                    url: pr.html_url,
                  });
                } else if (tc.name === "github_create_issue" && r.success && r.issue && typeof r.issue === "object") {
                  const issue = r.issue as { title?: string; number?: number; html_url?: string };
                  pushUniqueCard({
                    provider: "github",
                    kind: "result",
                    title: `Issue #${issue.number || ""}: ${issue.title || ""}`.trim(),
                    description: "Created on GitHub",
                    action_label: "View Issue",
                    url: issue.html_url,
                  });
                } else if (tc.name === "github_create_or_update_file" && r.success && r.file && typeof r.file === "object") {
                  const f = r.file as { path?: string; html_url?: string };
                  pushUniqueCard({
                    provider: "github",
                    kind: "result",
                    title: f.path || "Updated file",
                    description: "Committed to GitHub",
                    action_label: "View File",
                    url: f.html_url,
                  });
                } else if (tc.name === "gmail_send_email" && r.success) {
                  pushUniqueCard({
                    provider: "gmail",
                    kind: "result",
                    title: `Sent to ${String(r.to || "")}`,
                    description: String(r.subject || "Email sent via Gmail"),
                    action_label: "Open Gmail",
                    url: "https://mail.google.com/mail/u/0/#sent",
                  });
                }
              }
              const isFailed = !isUser && isErrorMessage(msg.content);
              const toolsExpanded = Boolean(expandedTools[msg.id]);

              if (isUser) {
                return (
                  <div key={msg.id} className="max-w-3xl mx-auto flex justify-end">
                    <div className="max-w-[82%] rounded-2xl rounded-br-sm bg-[var(--j-surface-active)] border border-[var(--j-border-strong)] px-4 py-2.5 space-y-1.5">
                      {msg.attachments && msg.attachments.length > 0 && (
                        <div className="text-[11px] text-[var(--j-text-dim)] font-mono">
                          Attached: {msg.attachments.map((a) => a.filename).join(", ")}
                        </div>
                      )}
                      <div
                        dir={isRtl ? "auto" : "ltr"}
                        className="text-sm text-[var(--j-text)] whitespace-pre-wrap leading-relaxed"
                      >
                        {renderFormattedText(msg.content, "assistant")}
                      </div>
                      <div className="text-[10px] font-mono tabular-nums text-[var(--j-text-faint)] text-end">
                        {msg.timestamp}
                      </div>
                    </div>
                  </div>
                );
              }

              return (
                <div key={msg.id} className="max-w-3xl mx-auto flex items-start gap-3.5">
                  <span className="oten-logo-wrap w-5 h-5 mt-1">
                    <img
                      src="/assets/oten-logo-transparent.png"
                      alt="OTen"
                      className="oten-logo-img w-6 h-6 object-contain select-none"
                    />
                  </span>

                  <div className="flex-1 min-w-0 space-y-2.5">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-display font-semibold text-[var(--j-text)]">OTen</span>
                      <span className="text-[11px] font-mono tabular-nums text-[var(--j-text-faint)]">
                        · {msg.timestamp}
                      </span>
                    </div>

                    {msg.tool_calls && msg.tool_calls.length > 0 && (
                      <div>
                        <button
                          type="button"
                          onClick={() => setExpandedTools((prev) => ({ ...prev, [msg.id]: !prev[msg.id] }))}
                          className="inline-flex items-center gap-1.5 text-xs font-mono text-[var(--j-text-dim)] hover:text-[var(--j-text)]"
                        >
                          {toolsExpanded ? (
                            <ChevronDown className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {uiCopy.chat.toolsExecuted} ({msg.tool_calls.length})
                          </span>
                        </button>
                        {toolsExpanded && (
                          <div className="mt-2 rounded-xl border border-[var(--j-border)] bg-[var(--j-bg-sub)] divide-y divide-[var(--j-border)]">
                            {msg.tool_calls.map((tc, idx) => (
                              <div
                                key={`${msg.id}-tool-${idx}-${tc.name}`}
                                className="p-3 text-xs font-mono text-[var(--j-text-dim)]"
                              >
                                <div className="text-[var(--j-text)]">
                                  {tc.name}({JSON.stringify(tc.args)})
                                </div>
                                <div className="mt-1 text-[var(--j-text-faint)] break-all">
                                  {JSON.stringify(tc.result)}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {inspectedSources.length > 0 && (
                      <div className="space-y-2">
                        {inspectedSources.map((tc, idx) => {
                          const r = tc.result as {
                            metadata?: { filename?: string; language?: string; line_count?: number; size_bytes?: number };
                            structure?: {
                              imports?: unknown[];
                              exports?: unknown[];
                              routes_and_endpoints?: unknown[];
                              declarations?: unknown[];
                            };
                            severity_counts?: { high?: number; medium?: number; low?: number };
                          };
                          const filename = r.metadata?.filename || "source file";
                          const lang = r.metadata?.language || "text";
                          const linesCount = r.metadata?.line_count || 0;
                          const importsCount = Array.isArray(r.structure?.imports) ? r.structure.imports.length : 0;
                          const exportsCount = Array.isArray(r.structure?.exports) ? r.structure.exports.length : 0;
                          const routesCount = Array.isArray(r.structure?.routes_and_endpoints)
                            ? r.structure.routes_and_endpoints.length
                            : 0;
                          const highCount = Number(r.severity_counts?.high || 0);
                          const medCount = Number(r.severity_counts?.medium || 0);
                          const lowCount = Number(r.severity_counts?.low || 0);
                          const totalFindings = highCount + medCount + lowCount;
                          return (
                            <div
                              key={`${msg.id}-inspect-${idx}`}
                              className="rounded-xl border border-[var(--j-border)] bg-[var(--j-bg-sub)] px-3.5 py-2.5 space-y-2"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                <div className="inline-flex items-center gap-2 font-mono text-[var(--j-text)] min-w-0">
                                  <Code2 className="w-3.5 h-3.5 shrink-0 text-[var(--j-text-dim)]" />
                                  <span className="truncate font-semibold">{filename}</span>
                                  <span className="text-[11px] text-[var(--j-text-faint)]">
                                    · {lang} · {linesCount} lines
                                  </span>
                                </div>
                                <span className="text-[10px] font-mono uppercase tracking-wider text-[var(--j-text-faint)]">
                                  Pro Static Inspector · Source only
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono text-[var(--j-text-dim)]">
                                <span>{importsCount} imports</span>
                                <span>{exportsCount} exports</span>
                                <span>{routesCount} routes</span>
                                <span
                                  className={
                                    highCount > 0
                                      ? "text-red-400"
                                      : medCount > 0
                                      ? "text-amber-300"
                                      : "text-[var(--j-text-dim)]"
                                  }
                                >
                                  {totalFindings} finding{totalFindings === 1 ? "" : "s"}
                                  {totalFindings > 0 ? ` (${highCount}H / ${medCount}M / ${lowCount}L)` : ""}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {pluginActionCards.length > 0 && (
                      <div className="space-y-1.5">
                        {pluginActionCards.map((card, idx) => (
                          <InlinePluginActionCard
                            key={`${msg.id}-plug-${idx}-${card.provider}-${card.kind}`}
                            card={card}
                            onOpenPlugins={onOpenPlugins}
                            onRetryPrompt={(prompt) => void handleSend(prompt)}
                          />
                        ))}
                      </div>
                    )}

                    {createdArchives.length > 0 && (
                      <div className="space-y-2">
                        {createdArchives.map((tc, idx) => {
                          const r = tc.result as {
                            archive_id?: number;
                            archive_name?: string;
                            file_count?: number;
                            size_bytes?: number;
                            files?: Array<{ path: string; size_bytes: number }>;
                          };
                          const archiveId = Number(r.archive_id || 0);
                          const archiveName = String(r.archive_name || "oten-project.zip");
                          const fileCount = Number(r.file_count || 0);
                          const sizeKb = Math.max(1, Math.round(Number(r.size_bytes || 0) / 1024));
                          const fileList = Array.isArray(r.files) ? r.files : [];
                          return (
                            <div
                              key={`${msg.id}-zip-${idx}`}
                              className="rounded-xl border border-[var(--j-border)] bg-[var(--j-bg-sub)] p-3.5 space-y-2.5"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="min-w-0 space-y-0.5">
                                  <div className="inline-flex items-center gap-2 text-xs font-mono font-semibold text-[var(--j-text)]">
                                    <FileText className="w-3.5 h-3.5 shrink-0 text-[var(--j-text-dim)]" />
                                    <span className="truncate">{archiveName}</span>
                                  </div>
                                  <div className="text-[11px] font-mono text-[var(--j-text-faint)]">
                                    {fileCount} file{fileCount === 1 ? "" : "s"} · {sizeKb} KB · Source ZIP (Pro)
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    api.downloadProArchive(archiveId, archiveName).catch((err) => {
                                      setVoiceNotice(
                                        err instanceof Error ? err.message : "Failed to download ZIP archive."
                                      );
                                    });
                                  }}
                                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--j-text)] text-[var(--j-bg)] px-3 py-1.5 text-xs font-semibold hover:opacity-90 transition cursor-pointer shrink-0"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                  <span>Download .zip</span>
                                </button>
                              </div>
                              {fileList.length > 0 && (
                                <div className="max-h-28 overflow-y-auto border-t border-[var(--j-border)] pt-2 space-y-0.5 text-[11px] font-mono text-[var(--j-text-dim)]">
                                  {fileList.slice(0, 20).map((f) => (
                                    <div key={f.path} className="truncate">
                                      {f.path}
                                    </div>
                                  ))}
                                  {fileList.length > 20 && (
                                    <div className="text-[var(--j-text-faint)]">
                                      +{fileList.length - 20} more file(s)
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {imageSecurityScans.length > 0 && (
                      <div className="space-y-2">
                        {imageSecurityScans.map((tc, idx) => {
                          const scan = tc.result.security_scan as {
                            verdict?: "clean" | "suspicious" | "high_risk";
                            risk_score?: number;
                            magic_valid?: boolean;
                            detected_format?: string;
                            trailing_bytes?: number;
                            findings?: Array<{
                              severity: "high" | "medium" | "low";
                              category: string;
                              location: string;
                              indicator: string;
                              redacted_snippet?: string;
                            }>;
                          };
                          const verdict = scan.verdict || "clean";
                          const riskScore = Number(scan.risk_score || 0);
                          const trailingBytes = Number(scan.trailing_bytes || 0);
                          const findings = Array.isArray(scan.findings) ? scan.findings : [];
                          const verdictLabel =
                            verdict === "high_risk"
                              ? "High Risk"
                              : verdict === "suspicious"
                              ? "Suspicious"
                              : "Clean (Static)";
                          const verdictColor =
                            verdict === "high_risk"
                              ? "text-red-400 border-red-500/40"
                              : verdict === "suspicious"
                              ? "text-amber-300 border-amber-500/40"
                              : "text-emerald-300 border-emerald-500/30";
                          return (
                            <div
                              key={`${msg.id}-imgsec-${idx}`}
                              className="rounded-xl border border-[var(--j-border)] bg-[var(--j-bg-sub)] px-3.5 py-2.5 space-y-2"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                <div className="inline-flex items-center gap-2 font-mono text-[var(--j-text)]">
                                  <ScanSearch className="w-3.5 h-3.5 shrink-0 text-[var(--j-text-dim)]" />
                                  <span className="font-semibold">Embedded Code &amp; Malware Triage</span>
                                </div>
                                <span
                                  className={`px-2 py-0.5 rounded-md border text-[10px] font-mono font-bold uppercase tracking-wider ${verdictColor}`}
                                >
                                  {verdictLabel} · {riskScore}/100
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono text-[var(--j-text-dim)]">
                                <span>Header: {scan.magic_valid ? "Valid" : `Mismatch (${scan.detected_format || "unknown"})`}</span>
                                <span>Trailing bytes: {trailingBytes}</span>
                                <span>Indicators: {findings.length}</span>
                              </div>
                              {findings.length > 0 && (
                                <div className="border-t border-[var(--j-border)] pt-2 space-y-1 text-[11px] font-mono">
                                  {findings.slice(0, 6).map((f, fIdx) => (
                                    <div key={fIdx} className="text-[var(--j-text-dim)]">
                                      <span
                                        className={
                                          f.severity === "high"
                                            ? "text-red-400 font-semibold"
                                            : f.severity === "medium"
                                            ? "text-amber-300 font-semibold"
                                            : "text-[var(--j-text-faint)]"
                                        }
                                      >
                                        [{f.severity.toUpperCase()}]
                                      </span>{" "}
                                      <span>{f.indicator}</span>{" "}
                                      <span className="text-[var(--j-text-faint)]">({f.location})</span>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {displayContent && (
                      <div
                        dir={isRtl ? "auto" : "ltr"}
                        className="bg-transparent text-sm text-[var(--j-text)] whitespace-pre-wrap leading-[1.7]"
                      >
                        {renderFormattedText(displayContent, "assistant")}
                      </div>
                    )}

                    {(() => {
                      const extractedLinks = extractToolLinks(msg.tool_calls);
                      const showReportActions = !isFailed && hasResearchOrOsintTools(msg.tool_calls);
                      if (extractedLinks.length === 0 && !showReportActions) return null;
                      return (
                        <div className="pt-1 space-y-2">
                          {extractedLinks.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-[11px] font-medium text-[var(--j-text-faint)] me-0.5">Links:</span>
                              {extractedLinks.map((lnk, idx) => (
                                <a
                                  key={`${msg.id}-src-${idx}`}
                                  href={lnk.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-blue-500/35 bg-blue-500/10 text-[11px] font-medium text-blue-400 hover:text-blue-300 hover:bg-blue-500/20 hover:border-blue-400/60 transition-colors max-w-[260px]"
                                  title={lnk.url}
                                >
                                  <ExternalLink className="w-3 h-3 shrink-0" />
                                  <span className="truncate">{lnk.title}</span>
                                </a>
                              ))}
                            </div>
                          )}

                          {showReportActions && (
                            <div className="flex items-center gap-3 text-[11px] text-[var(--j-text-faint)]">
                              <button
                                type="button"
                                onClick={() => void handleCopyMessage(msg.id, msg.content)}
                                className="inline-flex items-center gap-1 hover:text-[var(--j-text)] transition-colors"
                              >
                                {copiedMsgId === msg.id ? (
                                  <>
                                    <Check className="w-3 h-3 text-emerald-400" />
                                    <span className="text-emerald-400">Copied</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3 h-3" />
                                    <span>Copy report</span>
                                  </>
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => downloadMarkdownReport(msg, extractedLinks)}
                                className="inline-flex items-center gap-1 hover:text-[var(--j-text)] transition-colors"
                              >
                                <Download className="w-3 h-3" />
                                <span>Download .md</span>
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {isFailed && (
                      <div className="pt-1">
                        <button
                          type="button"
                          disabled={sending}
                          onClick={() => handleRetryForIndex(msgIndex)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--j-surface)] border border-[var(--j-border-strong)] text-xs text-[var(--j-text)] hover:bg-[var(--j-surface-hover)] disabled:opacity-50"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>{uiCopy.chat.retry}</span>
                        </button>
                      </div>
                    )}

                    {createdVisuals.map((vis, visIdx) => {
                      const svg = String(vis.result.svg || "");
                      const visTitle = String(vis.result.title || "OTen Visual");
                      const visSummary = String(vis.result.summary || "");
                      return (
                        <div
                          key={`${msg.id}-visual-${visIdx}`}
                          className="rounded-2xl bg-[var(--j-surface)] border border-[var(--j-border-strong)] p-3.5 space-y-3 shadow-sm"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-[var(--j-text)] truncate">{visTitle}</div>
                              {visSummary && (
                                <div className="text-[11px] text-[var(--j-text-dim)] truncate">{visSummary}</div>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => downloadSvgFile(svg, visTitle)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--j-bg)] border border-[var(--j-border)] text-[11px] font-medium text-[var(--j-text)] hover:bg-[var(--j-surface-hover)]"
                              >
                                <Download className="w-3 h-3" />
                                <span>SVG</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => downloadSvgAsPng(svg, visTitle)}
                                className="j-cta inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--j-accent)] text-[var(--j-accent-fg)] text-[11px] font-semibold hover:bg-[var(--j-accent-hover)]"
                              >
                                <Download className="w-3 h-3" />
                                <span>PNG</span>
                              </button>
                            </div>
                          </div>
                          <div className="rounded-xl overflow-hidden border border-[var(--j-border)] bg-[var(--j-bg)]">
                            <img
                              src={svgToSafeDataUrl(svg)}
                              alt={visTitle}
                              className="w-full max-h-[380px] object-contain block"
                            />
                          </div>
                        </div>
                      );
                    })}

                    {memoryEvents.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {memoryEvents.map((ev, evIdx) => {
                          const isSave = ev.name === "save_memory";
                          const memObj = ev.result.memory as { category?: string; content?: string } | undefined;
                          return (
                            <div
                              key={`${msg.id}-mem-${evIdx}`}
                              className="inline-flex items-center gap-2 rounded-lg border border-[var(--j-border)] bg-[var(--j-bg-sub)] px-2.5 py-1 text-[11px] font-mono text-[var(--j-text-dim)]"
                            >
                              <Sparkles className="w-3 h-3 text-[var(--j-text)] shrink-0" />
                              <span>
                                {isSave
                                  ? `Memory saved (${memObj?.category || "general"})`
                                  : `Memory updated (${Number(ev.result.deleted_count || 0)} removed)`}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {createdDiagrams.map((diag, diagIdx) => (
                      <MermaidDiagramCard
                        key={`${msg.id}-mermaid-${diagIdx}`}
                        title={String(diag.result.title || "Mermaid Diagram")}
                        summary={String(diag.result.summary || "")}
                        code={String(diag.result.code || "")}
                      />
                    ))}
                  </div>
                </div>
              );
            })
          )}
          {sending && !streamHasTokens && (
            <div className="max-w-3xl mx-auto flex items-start gap-3.5">
              <span className="oten-logo-wrap w-5 h-5 mt-0.5">
                <img
                  src="/assets/oten-logo-transparent.png"
                  alt="OTen"
                  className="oten-logo-img w-6 h-6 object-contain animate-pulse select-none"
                />
              </span>
              <div className="py-1 text-xs text-[var(--j-text-dim)]">{uiCopy.chat.thinking}</div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Modern Composer Dock */}
        <div className="px-4 lg:px-6 pb-4 pt-2 bg-[var(--j-bg)]">
          <div className="max-w-3xl mx-auto space-y-2">
            {showAttachMenu && (
              <div className="bg-[var(--j-surface)] border border-[var(--j-border-strong)] rounded-2xl p-3.5 space-y-2.5">
                <div className="flex items-center justify-between text-xs text-[var(--j-text-dim)]">
                  <span>{uiCopy.chat.uploadOrAttach}</span>
                  <button onClick={() => setShowAttachMenu(false)} className="hover:text-[var(--j-text)]">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => fileInputRef.current?.click()}
                    className="j-cta inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--j-accent)] text-[var(--j-accent-fg)] text-xs font-semibold hover:bg-[var(--j-accent-hover)] disabled:opacity-50 whitespace-nowrap"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>{uploading ? uiCopy.chat.uploading : uiCopy.chat.uploadFromDevice}</span>
                  </button>

                  {documents.map((doc) => {
                    const selected = attachedDocIds.includes(doc.id);
                    return (
                      <button
                        key={`att-opt-${doc.id}`}
                        onClick={() => toggleDocAttachment(doc.id)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-mono border ${
                          selected
                            ? "bg-[var(--j-surface-active)] border-[var(--j-border-strong)] text-[var(--j-text)]"
                            : "bg-[var(--j-bg-sub)] border-[var(--j-border)] text-[var(--j-text-dim)] hover:text-[var(--j-text)]"
                        }`}
                      >
                        {doc.filename}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <input
              ref={fileInputRef}
              type="file"
              multiple
              className="hidden"
              accept="image/*,.pdf,.txt,.md,.py,.ts,.tsx,.js,.jsx,.json,.csv,.log,.yaml,.yml,.xml,.html,.css,.sql,.sh,.ps1,.toml,.ini,.cfg"
              onChange={(e) => handleDirectUpload(e.target.files)}
            />

            <input
              ref={imageAnalyzeInputRef}
              type="file"
              className="hidden"
              accept="image/png,image/jpeg,image/webp,image/gif"
              onChange={(e) => handleAnalyzeImageFileSelect(e.target.files)}
            />

            <div className="relative rounded-2xl bg-[var(--j-surface)] border border-[var(--j-border)] focus-within:border-[var(--j-border)] p-2.5 shadow-xl transition-colors space-y-2">
              {slashPaletteOpen && (
                <div
                  ref={shortcutsMenuRef}
                  className="absolute bottom-full mb-2 start-0 end-0 sm:end-auto sm:w-[440px] max-h-[340px] overflow-y-auto z-40 rounded-2xl bg-[var(--j-surface)] border border-[var(--j-border-strong)] shadow-2xl p-2 space-y-2"
                >
                  {slashPaletteItems.length === 0 ? (
                    <div className="px-3 py-3 text-xs text-[var(--j-text-dim)] space-y-1.5">
                      <div>
                        No shortcut matches <span className="font-mono text-[var(--j-text)]">{input.trim()}</span>.
                      </div>
                      {activeSlash.suggestion && (
                        <button
                          type="button"
                          onClick={() => applySlashShortcut(activeSlash.suggestion!)}
                          className="inline-flex items-center gap-1.5 text-[var(--j-accent-text)] hover:underline"
                        >
                          <span>Did you mean</span>
                          <span className="font-mono font-semibold">{activeSlash.suggestion.command}</span>
                          <span>?</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    (["osint", "prompt"] as const).map((groupKey) => {
                      const groupItems = slashPaletteItems.filter((item) => item.group === groupKey);
                      if (groupItems.length === 0) return null;
                      return (
                        <div key={groupKey} className="space-y-0.5">
                          <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--j-text-faint)]">
                            {groupKey === "osint" ? "OSINT Shortcuts" : "Prompt Shortcuts"}
                          </div>
                          {groupItems.map((def) => {
                            const flatIdx = slashPaletteItems.indexOf(def);
                            const active = flatIdx === clampedSlashIdx;
                            return (
                              <button
                                key={def.id}
                                type="button"
                                onMouseEnter={() => setSlashSelectedIndex(flatIdx)}
                                onMouseDown={(e) => {
                                  e.preventDefault();
                                  applySlashShortcut(def);
                                }}
                                className={`w-full flex items-center justify-between gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors ${
                                  active
                                    ? "bg-[var(--j-surface-active)] text-[var(--j-text)]"
                                    : "text-[var(--j-text-dim)] hover:bg-[var(--j-surface-hover)] hover:text-[var(--j-text)]"
                                }`}
                              >
                                <div className="flex items-start gap-2.5 min-w-0">
                                  <span className="mt-0.5 text-[var(--j-accent-text)] shrink-0">
                                    <ShortcutIcon id={def.id} className="w-3.5 h-3.5" />
                                  </span>
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5 text-xs">
                                      <span className="font-mono font-semibold text-[var(--j-text)]">
                                        {def.command}
                                      </span>
                                      {def.argHint && (
                                        <span className="text-[10px] font-mono text-[var(--j-text-faint)] truncate">
                                          &lt;{def.argHint}&gt;
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-[11px] text-[var(--j-text-dim)] truncate">
                                      {def.description}
                                    </div>
                                  </div>
                                </div>
                                {def.proOnly && (
                                  <span className="text-[10px] font-medium text-[var(--j-accent-text)] shrink-0">
                                    Pro
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {isFastModel && activeSlash.isSlash && activeSlash.shortcut?.id !== "clear" && (
                <div className="flex flex-wrap items-center justify-between gap-2 px-2 py-1 text-[11px] border-b border-[var(--j-border)]/60 text-[var(--j-text-dim)]">
                  <span>
                    <span className="font-mono font-semibold text-[var(--j-text)]">
                      {activeSlash.shortcut ? activeSlash.shortcut.command : activeSlash.rawCommand}
                    </span>
                    <span className="mx-1.5 text-[var(--j-text-faint)]">·</span>
                    <span>Prompt &amp; OSINT Shortcuts are available in OTen Pro (Free).</span>
                  </span>
                  <button
                    type="button"
                    disabled={savingSpeed}
                    onClick={() => handleQuickSetting({ ai_model: "oten-pro" })}
                    className="text-[var(--j-accent-text)] hover:underline font-medium shrink-0 disabled:opacity-50"
                  >
                    Switch to Pro
                  </button>
                </div>
              )}

              {!isFastModel && activeSlash.isSlash && input.includes(" ") && (
                <div className="flex flex-wrap items-center justify-between gap-2 px-2 py-1 text-[11px] border-b border-[var(--j-border)]/60">
                  {activeSlash.shortcut ? (
                    <div className="flex flex-wrap items-center gap-1.5 text-[var(--j-text-dim)] min-w-0">
                      <ShortcutIcon id={activeSlash.shortcut.id} className="w-3.5 h-3.5 text-[var(--j-accent-text)] shrink-0" />
                      <span className="font-mono font-semibold text-[var(--j-text)]">
                        {activeSlash.shortcut.command}
                      </span>
                      {activeSlash.matchedAlias && (
                        <span className="text-[var(--j-text-faint)]">
                          (from {activeSlash.rawCommand})
                        </span>
                      )}
                      <span className="text-[var(--j-text-faint)]">·</span>
                      <span className="truncate">{activeSlash.shortcut.description}</span>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2 text-amber-300/90 min-w-0">
                      <span>
                        Unknown shortcut <span className="font-mono">{activeSlash.rawCommand}</span>
                      </span>
                      {activeSlash.suggestion && (
                        <button
                          type="button"
                          onClick={() => {
                            const fixed = `${activeSlash.suggestion!.command} ${activeSlash.arg}`.trimEnd() + " ";
                            setInput(fixed);
                            saveUiState({ chatDraft: fixed });
                            inputRef.current?.focus();
                          }}
                          className="text-[var(--j-accent-text)] hover:underline font-medium"
                        >
                          Use {activeSlash.suggestion.command}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              {attachedDocIds.length > 0 && (
                <div className="flex flex-wrap gap-1.5 px-1 text-xs text-[var(--j-text-dim)]">
                  {Array.from(new Set(attachedDocIds)).map((id) => {
                    const doc = documents.find((d) => d.id === id);
                    const isImg = isImageDocument(doc);
                    return (
                      <span
                        key={`att-chip-${id}`}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--j-bg)] border border-[var(--j-border)] font-mono text-[11px]"
                      >
                        <span>{doc ? doc.filename : `Doc #${id}`}</span>
                        {isImg && !isFastModel && (
                          <button
                            type="button"
                            disabled={sending || analyzingImage}
                            onClick={() => handleAnalyzeImageDoc(id, doc?.filename || `image-${id}`)}
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[var(--j-accent)]/15 text-[var(--j-accent-text)] font-sans text-[10px] font-semibold hover:bg-[var(--j-accent)]/25 disabled:opacity-50"
                            title="Run full Pro Image Analysis (location, items, text, people, metadata)"
                          >
                            <ScanSearch className="w-3 h-3" />
                            <span>Analyze</span>
                          </button>
                        )}
                        <button onClick={() => toggleDocAttachment(id)} className="text-[var(--j-text-faint)] hover:text-[var(--j-text)]">
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    );
                  })}
                </div>
              )}

              <textarea
                ref={inputRef}
                rows={2}
                value={input}
                onFocus={() => setSessionsHidden(true)}
                onClick={() => setSessionsHidden(true)}
                onChange={(e) => {
                  const val = e.target.value;
                  setInput(val);
                  if (val.length > 0) setSessionsHidden(true);
                  setSlashDismissed(false);
                  setSlashSelectedIndex(0);
                  saveUiState({ chatDraft: val });
                }}
                onKeyDown={(e) => {
                  if (slashPaletteOpen && slashPaletteItems.length > 0) {
                    if (e.key === "ArrowDown") {
                      e.preventDefault();
                      setSlashSelectedIndex((prev) => (prev + 1) % slashPaletteItems.length);
                      return;
                    }
                    if (e.key === "ArrowUp") {
                      e.preventDefault();
                      setSlashSelectedIndex(
                        (prev) => (prev - 1 + slashPaletteItems.length) % slashPaletteItems.length
                      );
                      return;
                    }
                    if (e.key === "Escape") {
                      e.preventDefault();
                      setSlashDismissed(true);
                      return;
                    }
                    if (e.key === "Tab") {
                      e.preventDefault();
                      applySlashShortcut(slashPaletteItems[clampedSlashIdx]);
                      return;
                    }
                    if (e.key === "Enter" && !e.shiftKey && slashTokenMatch) {
                      const picked = slashPaletteItems[clampedSlashIdx];
                      const exactNoArg =
                        activeSlash.shortcut &&
                        (activeSlash.shortcut.id === "help" ||
                          (activeSlash.shortcut.id === "analyze" && attachedDocIds.length > 0) ||
                          (activeSlash.shortcut.id === "summary" &&
                            (attachedDocIds.length > 0 || messages.length > 0)));
                      if (exactNoArg) {
                        e.preventDefault();
                        void handleSend();
                        return;
                      }
                      if (picked && picked.id !== "help") {
                        e.preventDefault();
                        applySlashShortcut(picked);
                        return;
                      }
                    }
                  }

                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    handleSend();
                  }
                }}
                placeholder={isFastModel ? "Message to OTen" : "Message OTen or type / for shortcuts..."}
                className="oten-composer-input w-full resize-none bg-transparent border-0 px-2 py-1 text-sm text-[var(--j-text)] placeholder-[var(--j-text-faint)] outline-none focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0 focus-visible:shadow-none"
              />

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-[var(--j-border)]/70">
                <div className="flex items-center gap-1.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => setShowAttachMenu((v) => !v)}
                    className={`w-8 h-8 flex items-center justify-center rounded-lg transition-colors shrink-0 ${
                      showAttachMenu
                        ? "bg-[var(--j-surface-active)] text-[var(--j-text)]"
                        : "text-[var(--j-text-dim)] hover:text-[var(--j-text)] hover:bg-[var(--j-surface-hover)]"
                    }`}
                    title={uiCopy.chat.uploadOrAttach}
                  >
                    <Paperclip className="w-4 h-4" />
                  </button>

                  {!isFastModel && (
                    <button
                      type="button"
                      onClick={() => {
                        setInput("/");
                        setSlashDismissed(false);
                        setSlashSelectedIndex(0);
                        inputRef.current?.focus();
                      }}
                      className="w-8 h-8 flex items-center justify-center rounded-lg text-[var(--j-text-dim)] hover:text-[var(--j-text)] hover:bg-[var(--j-surface-hover)] shrink-0 cursor-pointer"
                      title="Open slash commands (/)"
                    >
                      <Slash className="w-3.5 h-3.5" />
                    </button>
                  )}

                  <span className="h-4 w-px bg-[var(--j-border)] mx-0.5 shrink-0" />

                  {/* Organized Model & Thinking Speed Popover */}
                  <div ref={speedMenuRef} className="relative">
                    <button
                      type="button"
                      onClick={() => setShowSpeedMenu((v) => !v)}
                      className={`h-8 inline-flex items-center gap-1.5 px-2.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap ${
                        showSpeedMenu
                          ? "bg-[var(--j-surface-active)] border-[var(--j-border-strong)] text-[var(--j-text)]"
                          : "bg-[var(--j-bg)] border-[var(--j-border)] text-[var(--j-text)] hover:bg-[var(--j-surface-hover)]"
                      }`}
                      title="AI Mode & Thinking Speed"
                    >
                      {isFastModel ? (
                        <Zap className="w-3.5 h-3.5 text-[var(--j-accent-text)] shrink-0" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5 text-[var(--j-accent-text)] shrink-0" />
                      )}
                      <span>{isFastModel ? "OTen Fast" : "OTen Pro"}</span>
                      <span className="text-[var(--j-text-faint)]">·</span>
                      <span className="text-[var(--j-text-dim)]">{activeThinkingLabel}</span>
                      <ChevronDown
                        className={`w-3.5 h-3.5 text-[var(--j-text-faint)] transition-transform ${
                          showSpeedMenu ? "rotate-180" : ""
                        }`}
                      />
                    </button>

                    {showSpeedMenu && (
                      <div className="absolute bottom-full mb-2 start-0 z-30 w-[290px] sm:w-[320px] rounded-2xl bg-[var(--j-surface)] border border-[var(--j-border-strong)] shadow-2xl p-3 space-y-3">
                        <div className="space-y-1.5">
                          <div className="px-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--j-text-faint)]">
                            AI Mode
                          </div>
                          <div className="grid grid-cols-2 gap-1.5">
                            <button
                              type="button"
                              disabled={savingSpeed}
                              onClick={() => handleQuickSetting({ ai_model: "oten-fast" })}
                              className={`text-left rounded-xl border px-2.5 py-2 transition-colors disabled:opacity-60 ${
                                isFastModel
                                  ? "border-[var(--j-accent)] bg-[var(--j-accent)]/10 text-[var(--j-text)]"
                                  : "border-[var(--j-border)] bg-[var(--j-bg)] text-[var(--j-text-dim)] hover:bg-[var(--j-surface-hover)] hover:text-[var(--j-text)]"
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1">
                                <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--j-text)]">
                                  <Zap className="w-3 h-3 text-[var(--j-accent-text)]" />
                                  Fast
                                </span>
                                {isFastModel && <Check className="w-3 h-3 text-[var(--j-accent-text)]" />}
                              </div>
                              <div className="text-[10px] text-[var(--j-text-dim)] mt-0.5">Quick brief overview</div>
                            </button>

                            <button
                              type="button"
                              disabled={savingSpeed}
                              onClick={() => {
                                void handleQuickSetting({ ai_model: "oten-pro" });
                              }}
                              title="Switch to OTen Pro (Free)"
                              className={`text-left rounded-xl border px-2.5 py-2 transition-colors disabled:opacity-60 ${
                                !isFastModel
                                  ? "border-[var(--j-accent)] bg-[var(--j-accent)]/10 text-[var(--j-text)]"
                                  : "border-[var(--j-border)] bg-[var(--j-bg)] text-[var(--j-text-dim)] hover:bg-[var(--j-surface-hover)] hover:text-[var(--j-text)]"
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1">
                                <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--j-text)]">
                                  <Sparkles className="w-3 h-3 text-[var(--j-accent-text)]" />
                                  OTen Pro
                                </span>
                                {!isFastModel && <Check className="w-3 h-3 text-[var(--j-accent-text)]" />}
                              </div>
                              <div className="text-[10px] text-[var(--j-text-faint)] mt-0.5">
                                Full info &amp; OSINT
                              </div>
                            </button>
                          </div>

                          {!isFastModel && (
                            <button
                              type="button"
                              disabled={sending || analyzingImage || uploading}
                              onClick={triggerProImageAnalysis}
                              className="w-full mt-1.5 flex items-center justify-between gap-2 rounded-xl border border-[var(--j-border)] bg-[var(--j-bg)] hover:bg-[var(--j-surface-hover)] hover:border-[var(--j-accent)] px-2.5 py-2 text-left transition-colors disabled:opacity-50"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <ScanSearch className="w-4 h-4 text-[var(--j-accent-text)] shrink-0" />
                                <div className="min-w-0">
                                  <div className="text-xs font-semibold text-[var(--j-text)]">
                                    Image Analysis <span className="text-[10px] font-medium text-[var(--j-accent-text)]">· Pro</span>
                                  </div>
                                  <div className="text-[10px] text-[var(--j-text-dim)] truncate">
                                    Location, items, text, people & metadata
                                  </div>
                                </div>
                              </div>
                            </button>
                          )}
                        </div>

                        <div className="border-t border-[var(--j-border)]/70 pt-2.5 space-y-1.5">
                          <div className="px-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--j-text-faint)]">
                            Thinking Speed
                          </div>
                          <div className="space-y-1">
                            {COMPOSER_THINKING_OPTIONS.map((opt) => {
                              const selected = thinkingLevel === opt.id;
                              return (
                                <button
                                  key={opt.id}
                                  type="button"
                                  disabled={savingSpeed}
                                  onClick={() => handleQuickSetting({ thinking_level: opt.id })}
                                  className={`w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left transition-colors disabled:opacity-60 ${
                                    selected
                                      ? "bg-[var(--j-surface-active)] text-[var(--j-text)] border border-[var(--j-border-strong)]"
                                      : "text-[var(--j-text-dim)] hover:bg-[var(--j-surface-hover)] hover:text-[var(--j-text)] border border-transparent"
                                  }`}
                                >
                                  <div className="min-w-0">
                                    <span className="text-xs font-medium text-[var(--j-text)]">{opt.label}</span>
                                    <span className="ms-2 text-[10px] text-[var(--j-text-faint)]">{opt.desc}</span>
                                  </div>
                                  {selected && <Check className="w-3.5 h-3.5 text-[var(--j-accent-text)] shrink-0" />}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {!isFastModel && (
                    <button
                      type="button"
                      disabled={sending || analyzingImage || uploading}
                      onClick={triggerProImageAnalysis}
                      title="Analyze image in full (location clues, items, text, people, EXIF metadata)"
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[var(--j-bg)] border border-[var(--j-border-strong)] text-xs font-medium text-[var(--j-text)] hover:bg-[var(--j-surface-hover)] disabled:opacity-40 whitespace-nowrap"
                    >
                      <ScanSearch className="w-3.5 h-3.5 text-[var(--j-accent-text)]" />
                      <span className="hidden sm:inline">{analyzingImage ? "Analyzing..." : "Analyze"}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={sending || !input.trim()}
                    onClick={handleGenerateVisual}
                    title="Generate a downloadable SVG/PNG visual from prompt (Unlimited)"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--j-bg)] border border-[var(--j-border-strong)] text-xs font-medium text-[var(--j-text)] hover:bg-[var(--j-surface-hover)] disabled:opacity-40 whitespace-nowrap"
                  >
                    <ImageIcon className="w-3.5 h-3.5 text-[var(--j-accent-text)]" />
                    <span>Visual</span>
                  </button>

                  <button
                    type="button"
                    disabled={sending || !input.trim()}
                    onClick={() => handleSend()}
                    className="j-cta inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-[var(--j-accent)] text-[var(--j-accent-fg)] text-xs font-semibold hover:bg-[var(--j-accent-hover)] disabled:opacity-40 shrink-0 whitespace-nowrap"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{uiCopy.chat.send}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
