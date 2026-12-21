import { useEffect, useId, useState } from "react";
import mermaid from "mermaid";
import { Check, Code2, Copy, Download, GitBranch } from "lucide-react";

let mermaidInitialized = false;

function ensureMermaidInitialized() {
  if (mermaidInitialized) return;
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: "strict",
    theme: "dark",
    flowchart: {
      curve: "basis",
      padding: 16,
    },
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
    themeVariables: {
      darkMode: true,
      background: "#0b0e14",
      primaryColor: "#141a26",
      primaryTextColor: "#eef2f8",
      primaryBorderColor: "#334155",
      secondaryColor: "#111622",
      secondaryTextColor: "#cbd5e1",
      secondaryBorderColor: "#273244",
      tertiaryColor: "#0e131d",
      lineColor: "#94a3b8",
      textColor: "#e2e8f0",
      mainBkg: "#141a26",
      nodeBorder: "#475569",
      clusterBkg: "#0f141e",
      clusterBorder: "#2b3648",
      titleColor: "#f8fafc",
      edgeLabelBackground: "#0b0e14",
      actorBkg: "#141a26",
      actorBorder: "#475569",
      actorTextColor: "#f1f5f9",
      signalColor: "#94a3b8",
      signalTextColor: "#e2e8f0",
      labelBoxBkgColor: "#141a26",
      labelBoxBorderColor: "#475569",
      labelTextColor: "#e2e8f0",
      noteBkgColor: "#1a2232",
      noteBorderColor: "#475569",
      noteTextColor: "#e2e8f0",
    },
  });
  mermaidInitialized = true;
}

function normalizeSvgForDataUrl(rawSvg: string): string {
  let svg = rawSvg.trim();
  if (!/xmlns\s*=\s*["']http:\/\/www\.w3\.org\/2000\/svg["']/i.test(svg)) {
    svg = svg.replace(/<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  // Ensure explicit viewBox-derived width/height fallback for canvas PNG export
  svg = svg
    .replace(/<script\b[\s\S]*?<\/script>/gi, "")
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "");
  return svg;
}

function slugify(title: string): string {
  return (
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 40) || "oten_diagram"
  );
}

interface MermaidDiagramCardProps {
  code: string;
  title?: string;
  summary?: string;
}

export function MermaidDiagramCard({
  code,
  title = "Mermaid Diagram",
  summary,
}: MermaidDiagramCardProps) {
  const rawId = useId();
  const [svgMarkup, setSvgMarkup] = useState<string>("");
  const [renderError, setRenderError] = useState<string | null>(null);
  const [showCode, setShowCode] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    const trimmed = String(code || "").trim();
    if (!trimmed) {
      setRenderError("Empty Mermaid diagram definition.");
      setSvgMarkup("");
      return;
    }

    const renderId = `oten_mmd_${rawId.replace(/[^a-zA-Z0-9_]/g, "")}_${Date.now()}`;
    ensureMermaidInitialized();

    mermaid
      .render(renderId, trimmed)
      .then((res) => {
        if (!active) return;
        setSvgMarkup(normalizeSvgForDataUrl(res.svg));
        setRenderError(null);
      })
      .catch((err) => {
        if (!active) return;
        setSvgMarkup("");
        setRenderError(err instanceof Error ? err.message : "Could not render Mermaid syntax.");
      });

    return () => {
      active = false;
    };
  }, [code, rawId]);

  const dataUrl = svgMarkup
    ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgMarkup)}`
    : "";

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code.trim());
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard may be unavailable inside restricted iframes
    }
  };

  const handleDownloadSvg = () => {
    if (!svgMarkup) return;
    const blob = new Blob([svgMarkup], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${slugify(title)}.svg`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleDownloadPng = () => {
    if (!dataUrl) return;
    const img = new Image();
    img.onload = () => {
      const scale = 2;
      const w = Math.max(400, img.naturalWidth || 960);
      const h = Math.max(240, img.naturalHeight || 540);
      const canvas = document.createElement("canvas");
      canvas.width = w * scale;
      canvas.height = h * scale;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.fillStyle = "#0b0e14";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${slugify(title)}.png`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }, "image/png");
    };
    img.src = dataUrl;
  };

  return (
    <div className="rounded-2xl bg-[var(--j-surface)] border border-[var(--j-border-strong)] p-3.5 space-y-3 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--j-text)] truncate">
            <GitBranch className="w-3.5 h-3.5 shrink-0 text-[var(--j-text-dim)]" />
            <span className="truncate">{title}</span>
            <span className="text-[10px] font-mono uppercase tracking-wider text-[var(--j-text-faint)]">
              · Mermaid (Pro)
            </span>
          </div>
          {summary && <div className="text-[11px] text-[var(--j-text-dim)] truncate mt-0.5">{summary}</div>}
        </div>
        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowCode((v) => !v)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--j-bg)] border border-[var(--j-border)] text-[11px] font-medium text-[var(--j-text)] hover:bg-[var(--j-surface-hover)] cursor-pointer"
          >
            <Code2 className="w-3 h-3" />
            <span>{showCode ? "Hide" : "Code"}</span>
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--j-bg)] border border-[var(--j-border)] text-[11px] font-medium text-[var(--j-text)] hover:bg-[var(--j-surface-hover)] cursor-pointer"
          >
            {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
            <span>{copied ? "Copied" : "Copy"}</span>
          </button>
          {svgMarkup && (
            <>
              <button
                type="button"
                onClick={handleDownloadSvg}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--j-bg)] border border-[var(--j-border)] text-[11px] font-medium text-[var(--j-text)] hover:bg-[var(--j-surface-hover)] cursor-pointer"
              >
                <Download className="w-3 h-3" />
                <span>SVG</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadPng}
                className="j-cta inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--j-accent)] text-[var(--j-accent-fg)] text-[11px] font-semibold hover:bg-[var(--j-accent-hover)] cursor-pointer"
              >
                <Download className="w-3 h-3" />
                <span>PNG</span>
              </button>
            </>
          )}
        </div>
      </div>

      {dataUrl && !renderError ? (
        <div className="rounded-xl overflow-auto border border-[var(--j-border)] bg-[#0b0e14] p-3">
          <img
            src={dataUrl}
            alt={title}
            className="max-w-full h-auto mx-auto block"
          />
        </div>
      ) : renderError ? (
        <div className="rounded-xl border border-amber-500/40 bg-[var(--j-bg)] p-3 space-y-2">
          <div className="text-[11px] font-mono text-amber-300">
            Could not render diagram syntax: {renderError}
          </div>
          <pre className="text-[11px] font-mono text-[var(--j-text-dim)] overflow-x-auto whitespace-pre-wrap">
            {code.trim()}
          </pre>
        </div>
      ) : (
        <div className="rounded-xl border border-[var(--j-border)] bg-[#0b0e14] px-4 py-8 text-center text-xs font-mono text-[var(--j-text-faint)]">
          Rendering diagram...
        </div>
      )}

      {showCode && !renderError && (
        <pre className="rounded-xl border border-[var(--j-border)] bg-[var(--j-bg)] p-3 text-[11px] font-mono text-[var(--j-text-dim)] overflow-x-auto whitespace-pre-wrap">
          {code.trim()}
        </pre>
      )}
    </div>
  );
}
