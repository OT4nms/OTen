import { useEffect, useMemo, useRef, useState } from "react";
import { Download, Maximize2, Minimize2, Monitor, RefreshCw, Smartphone, Tablet, Terminal, Trash2 } from "lucide-react";
import type { OtexProjectFile } from "../../types";

interface LivePreviewPaneProps {
  files: OtexProjectFile[];
  entryPath?: string | null;
  onQuickUpgrade?: (prompt: string) => void;
  onExportZip?: () => void;
  disabledActions?: boolean;
}

const QUICK_UPGRADES = [
  {
    label: "+ Motion",
    prompt: "Add smooth high-craft CSS & JS motion effects: scroll-reveal sections (IntersectionObserver), parallax hero depth, hover card lift, scroll progress bar, animated counters, and sticky header scroll shrink. Keep prefers-reduced-motion support.",
  },
  {
    label: "+ Real Photos",
    prompt: "Swap placeholder visuals with real verified high-resolution photography across the hero, services, and showcase sections with clean object-fit cover framing, alt text, referrerpolicy='no-referrer', and graceful fallback gradients.",
  },
  {
    label: "+ Dark Mode",
    prompt: "Add a working Light / Dark theme toggle button in the site using CSS custom properties persisted in localStorage with crisp WCAG AA contrast in both themes.",
  },
  {
    label: "+ Multi-Lang",
    prompt: "Add a working EN / FR / AR language switcher that translates the main headings, navigation, and CTAs and smoothly switches dir='rtl' for Arabic.",
  },
  {
    label: "+ Booking Form",
    prompt: "Add a working interactive booking / contact modal form with validation, inline error states, toast confirmation, and localStorage submission history.",
  },
  {
    label: "+ Filters",
    prompt: "Add working live search and category filter tabs with smooth animated transitions and an empty state for the main services/items section.",
  },
];

interface ConsoleEntry {
  level: "log" | "warn" | "error";
  text: string;
  ts: string;
}

function inlineWebBundle(files: OtexProjectFile[], entryPath: string): string {
  const entry = files.find((f) => f.path === entryPath) || files.find((f) => f.path.toLowerCase().endsWith("index.html"));
  if (!entry) return "";

  const byNormPath = new Map<string, OtexProjectFile>();
  for (const f of files) {
    byNormPath.set(f.path.replace(/^\.\//, ""), f);
  }
  const entryDir = entry.path.includes("/") ? entry.path.slice(0, entry.path.lastIndexOf("/") + 1) : "";
  const resolveFile = (ref: string): OtexProjectFile | undefined => {
    const clean = ref.replace(/^\.\//, "").replace(/^\//, "");
    return byNormPath.get(clean) || byNormPath.get(entryDir + clean);
  };

  const toAssetDataUri = (assetFile: OtexProjectFile): string | null => {
    const lower = assetFile.path.toLowerCase();
    const content = assetFile.content || "";
    if (/^data:image\//i.test(content.trim())) {
      return content.trim();
    }
    if (lower.endsWith(".svg")) {
      const encoded = encodeURIComponent(content)
        .replace(/'/g, "%27")
        .replace(/"/g, "%22");
      return `data:image/svg+xml;charset=utf-8,${encoded}`;
    }
    return null;
  };

  const inlineCssUrls = (cssText: string): string =>
    cssText.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (full, _q: string, ref: string) => {
      if (/^(https?:|data:|#)/i.test(ref)) return full;
      const asset = resolveFile(ref);
      const uri = asset ? toAssetDataUri(asset) : null;
      return uri ? `url("${uri}")` : full;
    });

  let html = entry.content;

  // Inline local CSS <link rel="stylesheet" href="...">
  html = html.replace(/<link\b[^>]*href=["']([^"']+)["'][^>]*>/gi, (tag, href: string) => {
    if (!/rel=["']stylesheet["']/i.test(tag) || /^(https?:|data:)/i.test(href)) return tag;
    const cssFile = resolveFile(href);
    return cssFile ? `<style data-inlined="${href}">\n${inlineCssUrls(cssFile.content)}\n</style>` : tag;
  });

  // Inline local CSS url(...) inside <style> blocks
  html = html.replace(/<style\b([^>]*)>([\s\S]*?)<\/style>/gi, (_full, attrs: string, body: string) => {
    return `<style${attrs}>${inlineCssUrls(body)}</style>`;
  });

  // Inline local <img src="assets/..."> SVG/image assets
  html = html.replace(/<img\b([^>]*?)src=["']([^"']+)["']([^>]*?)>/gi, (tag, pre: string, src: string, post: string) => {
    if (/^(https?:|data:|blob:)/i.test(src)) return tag;
    const asset = resolveFile(src);
    const uri = asset ? toAssetDataUri(asset) : null;
    return uri ? `<img${pre}src="${uri}"${post}>` : tag;
  });

  // Inline local JS <script src="..."></script>
  html = html.replace(/<script\b([^>]*)src=["']([^"']+)["']([^>]*)><\/script>/gi, (tag, pre: string, src: string, post: string) => {
    if (/^(https?:|data:)/i.test(src)) return tag;
    const jsFile = resolveFile(src);
    if (!jsFile) return tag;
    const isModule = /type=["']module["']/i.test(`${pre} ${post}`);
    return `<script${isModule ? ' type="module"' : ""} data-inlined="${src}">\n${jsFile.content.replace(/<\/script>/gi, "<\\/script>")}\n</script>`;
  });

  // Capture console logs & runtime errors via postMessage (sandboxed, no same-origin cookies exposed)
  const bridge = `<script>
(function(){
  const send = (level, args) => {
    try {
      const text = args.map(a => typeof a === 'object' ? JSON.stringify(a) : String(a)).join(' ');
      parent.postMessage({ source: 'oten-preview', level, text }, '*');
    } catch {}
  };
  ['log','warn','error'].forEach(lv => {
    const orig = console[lv];
    console[lv] = function(...args) { send(lv, args); orig.apply(console, args); };
  });
  window.addEventListener('error', (e) => send('error', [e.message + (e.lineno ? ' (line ' + e.lineno + ')' : '')]));
  window.addEventListener('unhandledrejection', (e) => send('error', ['Unhandled promise: ' + String(e.reason)]));
})();
</script>`;

  if (/<head[^>]*>/i.test(html)) {
    html = html.replace(/<head[^>]*>/i, (m) => `${m}\n${bridge}`);
  } else {
    html = `${bridge}\n${html}`;
  }
  return html;
}

export function LivePreviewPane({
  files,
  entryPath,
  onQuickUpgrade,
  onExportZip,
  disabledActions = false,
}: LivePreviewPaneProps) {
  const [viewport, setViewport] = useState<"desktop" | "tablet" | "mobile">("desktop");
  const [reloadKey, setReloadKey] = useState(0);
  const [showConsole, setShowConsole] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [logs, setLogs] = useState<ConsoleEntry[]>([]);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  const htmlFile = useMemo(
    () =>
      (entryPath ? files.find((f) => f.path === entryPath) : undefined) ||
      files.find((f) => f.path.toLowerCase() === "index.html") ||
      files.find((f) => f.path.toLowerCase().endsWith(".html")),
    [files, entryPath]
  );

  const srcDoc = useMemo(() => {
    if (!htmlFile) return "";
    return inlineWebBundle(files, htmlFile.path);
  }, [files, htmlFile]);

  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== "null" && e.origin !== window.location.origin) return;
      if (!iframeRef.current?.contentWindow || e.source !== iframeRef.current.contentWindow) return;
      const data = e.data as { source?: string; level?: "log" | "warn" | "error"; text?: string } | null;
      if (!data || data.source !== "oten-preview") return;
      setLogs((prev) => [
        ...prev.slice(-80),
        {
          level: data.level === "error" || data.level === "warn" ? data.level : "log",
          text: String(data.text || "").slice(0, 600),
          ts: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
        },
      ]);
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, []);

  if (!htmlFile) {
    return (
      <div className="flex-1 flex items-center justify-center p-8 text-center bg-[var(--j-bg)] text-[var(--j-text-dim)]">
        <div className="max-w-md space-y-2">
          <h3 className="text-sm font-semibold text-[var(--j-text)]">No web preview entry found</h3>
          <p className="text-xs leading-relaxed">
            This project does not have an <span className="font-mono">index.html</span> file yet. For backend/CLI/Python
            projects, use the Terminal tab below to run checks or ask OTen Code to add a web frontend.
          </p>
        </div>
      </div>
    );
  }

  const widthClass = viewport === "desktop" ? "w-full" : viewport === "tablet" ? "w-[768px] max-w-full" : "w-[390px] max-w-full";
  const viewportLabel = viewport === "desktop" ? "100%" : viewport === "tablet" ? "768px" : "390px";
  const errorCount = logs.filter((l) => l.level === "error").length;

  return (
    <div
      className={
        fullscreen
          ? "fixed inset-0 z-[90] flex flex-col bg-[var(--j-bg)]"
          : "flex-1 min-h-0 flex flex-col bg-[var(--j-bg)]"
      }
    >
      <div className="shrink-0 h-10 px-3 border-b border-[var(--j-border)] bg-[var(--j-bg-sub)] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0 text-xs text-[var(--j-text-dim)]">
          <span className="font-mono truncate">{htmlFile.path}</span>
          <span aria-hidden="true">·</span>
          <span className="text-[11px] tabular-nums whitespace-nowrap">{viewportLabel}</span>
          {errorCount > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-[11px] text-red-500 font-medium tabular-nums whitespace-nowrap">
                {errorCount} error{errorCount > 1 ? "s" : ""}
              </span>
            </>
          )}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setViewport("desktop")}
            title="Desktop viewport"
            className={`w-7 h-7 rounded-md flex items-center justify-center cursor-pointer ${
              viewport === "desktop" ? "bg-[var(--j-surface-active)] text-[var(--j-text)]" : "text-[var(--j-text-dim)] hover:text-[var(--j-text)]"
            }`}
          >
            <Monitor className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setViewport("tablet")}
            title="Tablet viewport (768px)"
            className={`w-7 h-7 rounded-md flex items-center justify-center cursor-pointer ${
              viewport === "tablet" ? "bg-[var(--j-surface-active)] text-[var(--j-text)]" : "text-[var(--j-text-dim)] hover:text-[var(--j-text)]"
            }`}
          >
            <Tablet className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setViewport("mobile")}
            title="Mobile viewport (390px)"
            className={`w-7 h-7 rounded-md flex items-center justify-center cursor-pointer ${
              viewport === "mobile" ? "bg-[var(--j-surface-active)] text-[var(--j-text)]" : "text-[var(--j-text-dim)] hover:text-[var(--j-text)]"
            }`}
          >
            <Smartphone className="w-3.5 h-3.5" />
          </button>
          <span className="w-px h-4 bg-[var(--j-border)] mx-1" />
          <button
            type="button"
            onClick={() => {
              setLogs([]);
              setReloadKey((k) => k + 1);
            }}
            title="Reload preview"
            className="h-7 px-2 rounded-md border border-[var(--j-border)] bg-[var(--j-surface)] hover:bg-[var(--j-surface-hover)] text-[11px] text-[var(--j-text)] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className="w-3 h-3" />
            <span className="hidden sm:inline">Reload</span>
          </button>
          <button
            type="button"
            onClick={() => setShowConsole((v) => !v)}
            className={`h-7 px-2 rounded-md border text-[11px] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
              showConsole
                ? "border-[var(--j-border-strong)] bg-[var(--j-surface-active)] text-[var(--j-text)]"
                : "border-[var(--j-border)] bg-[var(--j-surface)] text-[var(--j-text-dim)]"
            }`}
          >
            <Terminal className="w-3 h-3" />
            <span className="tabular-nums hidden sm:inline">Console ({logs.length})</span>
          </button>
          {onExportZip && (
            <button
              type="button"
              onClick={onExportZip}
              title="Export project ZIP"
              className="h-7 px-2 rounded-md border border-[var(--j-border)] bg-[var(--j-surface)] hover:bg-[var(--j-surface-hover)] text-[11px] text-[var(--j-text)] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3 h-3" />
              <span className="hidden md:inline">ZIP</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setFullscreen((v) => !v)}
            title={fullscreen ? "Exit fullscreen" : "Fullscreen preview"}
            className="w-7 h-7 rounded-md border border-[var(--j-border)] bg-[var(--j-surface)] hover:bg-[var(--j-surface-hover)] text-[var(--j-text-dim)] hover:text-[var(--j-text)] flex items-center justify-center cursor-pointer"
          >
            {fullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {onQuickUpgrade && !fullscreen && (
        <div className="shrink-0 px-3 py-1.5 border-b border-[var(--j-border)] bg-[var(--j-bg)] flex items-center gap-1.5 overflow-x-auto">
          <span className="text-[10px] font-medium text-[var(--j-text-faint)] whitespace-nowrap me-1">
            Quick Enhance:
          </span>
          {QUICK_UPGRADES.map((u) => (
            <button
              key={u.label}
              type="button"
              disabled={disabledActions}
              onClick={() => onQuickUpgrade(u.prompt)}
              className="h-6 px-2.5 rounded-md border border-[var(--j-border)] bg-[var(--j-bg-sub)] hover:bg-[var(--j-surface-hover)] text-[11px] text-[var(--j-text-dim)] hover:text-[var(--j-text)] disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {u.label}
            </button>
          ))}
        </div>
      )}

      <div className="flex-1 min-h-0 overflow-auto bg-neutral-200/60 dark:bg-neutral-950/70 flex justify-center p-2">
        <iframe
          ref={iframeRef}
          key={`${htmlFile.path}-${reloadKey}-${htmlFile.updated_at}`}
          title="OTen Code Live Preview"
          sandbox="allow-scripts allow-forms allow-modals"
          srcDoc={srcDoc}
          className={`${widthClass} h-full min-h-[360px] bg-white border border-[var(--j-border)] rounded-md`}
        />
      </div>

      {showConsole && (
        <div className="shrink-0 h-36 border-t border-[var(--j-border)] bg-[var(--j-bg-sub)] flex flex-col">
          <div className="shrink-0 h-8 px-3 border-b border-[var(--j-border)] flex items-center justify-between text-[11px] text-[var(--j-text-dim)]">
            <span>Preview Console Output</span>
            <button
              type="button"
              onClick={() => setLogs([])}
              className="inline-flex items-center gap-1 hover:text-[var(--j-text)] cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
              <span>Clear</span>
            </button>
          </div>
          <div className="flex-1 overflow-y-auto px-3 py-1.5 font-mono text-[11px] space-y-1 tabular-nums" dir="ltr">
            {logs.length === 0 ? (
              <div className="text-[var(--j-text-faint)] py-1">No console messages captured yet.</div>
            ) : (
              logs.map((l, i) => (
                <div
                  key={i}
                  className={
                    l.level === "error"
                      ? "text-red-500"
                      : l.level === "warn"
                        ? "text-amber-500"
                        : "text-[var(--j-text)]"
                  }
                >
                  <span className="opacity-50 me-2">{l.ts}</span>
                  <span className="opacity-70 me-2">[{l.level}]</span>
                  <span>{l.text}</span>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
