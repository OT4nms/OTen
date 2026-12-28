import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Check, Code2, Copy, Image as ImageIcon, Loader2, Search, Send } from "lucide-react";
import { api } from "../../api/client";
import type { OtexMediaImage } from "../../types";

interface MediaLibraryPaneProps {
  onUseInChat: (img: OtexMediaImage) => void;
  onNotify: (msg: string) => void;
  onError: (msg: string) => void;
}

const QUICK_TOPICS = [
  { label: "Medical Clinic", query: "modern doctor clinic consultation" },
  { label: "Restaurant", query: "luxury restaurant interior food" },
  { label: "Coffee Shop", query: "coffee shop barista latte" },
  { label: "Architecture", query: "minimalist modern architecture interior" },
  { label: "Fitness Gym", query: "modern gym fitness training" },
  { label: "Fashion", query: "minimalist fashion studio editorial" },
  { label: "Workspace", query: "minimalist creative studio workspace" },
  { label: "Travel", query: "luxury travel landscape sunset" },
];

export function MediaLibraryPane({ onUseInChat, onNotify, onError }: MediaLibraryPaneProps) {
  const [query, setQuery] = useState("modern doctor clinic consultation");
  const [orientation, setOrientation] = useState<"landscape" | "portrait" | "any">("landscape");
  const [images, setImages] = useState<OtexMediaImage[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const runSearch = useCallback(
    async (q: string, orient: "landscape" | "portrait" | "any") => {
      const clean = q.trim();
      if (!clean) return;
      setLoading(true);
      setSearched(true);
      try {
        const res = await api.otex.searchMedia(clean, { limit: 9, orientation: orient });
        setImages(Array.isArray(res.images) ? res.images : []);
      } catch (err) {
        onError(err instanceof Error ? err.message : "Failed to search photos.");
        setImages([]);
      } finally {
        setLoading(false);
      }
    },
    [onError]
  );

  useEffect(() => {
    void runSearch("modern doctor clinic consultation", "landscape");
  }, [runSearch]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void runSearch(query, orientation);
  };

  const handleCopy = async (id: string, value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      onNotify(`${label} copied to clipboard.`);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1600);
    } catch {
      onError("Clipboard access denied.");
    }
  };

  return (
    <div className="flex-1 min-h-0 overflow-y-auto p-5 bg-[var(--j-bg)] text-[var(--j-text)] space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--j-border)] pb-4">
        <div>
          <h2 className="text-lg font-display font-bold flex items-center gap-2">
            <ImageIcon className="w-4 h-4" />
            <span>Media Library</span>
          </h2>
          <p className="text-xs text-[var(--j-text-dim)] mt-0.5">
            Search verified high-resolution photography to copy into your code or send directly to OTEX Code.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-lg bg-[var(--j-bg-sub)] border border-[var(--j-border)]">
          {(["landscape", "portrait", "any"] as const).map((opt) => (
            <button
              key={opt}
              type="button"
              onClick={() => {
                setOrientation(opt);
                void runSearch(query, opt);
              }}
              className={`px-2.5 py-1 rounded-md text-xs font-medium capitalize cursor-pointer whitespace-nowrap ${
                orientation === opt
                  ? "bg-[var(--j-surface-active)] text-[var(--j-text)]"
                  : "text-[var(--j-text-dim)] hover:text-[var(--j-text)]"
              }`}
            >
              {opt}
            </button>
          ))}
        </div>
      </div>

      <form onSubmit={handleSubmit} className="flex items-center gap-2 max-w-2xl">
        <div className="flex-1 flex items-center gap-2 h-10 px-3 rounded-xl border border-[var(--j-border)] bg-[var(--j-surface)] focus-within:border-[var(--j-border-strong)]">
          <Search className="w-4 h-4 text-[var(--j-text-faint)] shrink-0" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search real photos (e.g. modern dental clinic, luxury watch, cafe)..."
            className="flex-1 min-w-0 bg-transparent text-sm text-[var(--j-text)] placeholder-[var(--j-text-faint)] focus:outline-none"
          />
        </div>
        <button
          type="submit"
          disabled={loading || !query.trim()}
          className="h-10 px-4 rounded-xl bg-[var(--j-accent)] text-[var(--j-accent-fg)] text-xs font-semibold hover:bg-[var(--j-accent-hover)] disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
        >
          {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
          <span>Search</span>
        </button>
      </form>

      <div className="flex flex-wrap gap-1.5">
        {QUICK_TOPICS.map((topic) => (
          <button
            key={topic.label}
            type="button"
            onClick={() => {
              setQuery(topic.query);
              void runSearch(topic.query, orientation);
            }}
            className="px-2.5 py-1 rounded-lg border border-[var(--j-border)] bg-[var(--j-bg-sub)] hover:bg-[var(--j-surface-hover)] text-xs text-[var(--j-text-dim)] hover:text-[var(--j-text)] transition-colors cursor-pointer whitespace-nowrap"
          >
            {topic.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="aspect-[16/10] rounded-xl border border-[var(--j-border)] bg-[var(--j-surface)] animate-pulse"
            />
          ))}
        </div>
      ) : images.length === 0 && searched ? (
        <div className="py-16 text-center rounded-xl border border-[var(--j-border)] bg-[var(--j-bg-sub)]">
          <ImageIcon className="w-8 h-8 mx-auto text-[var(--j-text-faint)] mb-2" />
          <p className="text-sm font-medium text-[var(--j-text)]">No matching photos found</p>
          <p className="text-xs text-[var(--j-text-dim)] mt-1">Try simpler English keywords like &ldquo;modern clinic&rdquo; or &ldquo;coffee shop&rdquo;.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {images.map((img) => {
            const safeAlt = img.alt.replace(/"/g, "&quot;");
            const htmlSnippet = `<img src="${img.url}" alt="${safeAlt}" referrerpolicy="no-referrer" loading="lazy" class="w-full h-full object-cover" />`;
            return (
              <div
                key={img.id}
                className="group rounded-xl border border-[var(--j-border)] bg-[var(--j-surface)] overflow-hidden flex flex-col"
              >
                <div className="relative aspect-[16/10] bg-[var(--j-bg-sub)] overflow-hidden">
                  <img
                    src={img.thumbnail_url || img.url}
                    alt={img.alt}
                    referrerPolicy="no-referrer"
                    loading="lazy"
                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                  />
                </div>
                <div className="p-3 space-y-2.5 flex-1 flex flex-col justify-between">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[var(--j-text)] truncate">{img.alt}</p>
                    <p className="text-[11px] text-[var(--j-text-faint)] tabular-nums mt-0.5 truncate">
                      {img.width}×{img.height} · {img.source}
                      {img.photographer ? ` · ${img.photographer}` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleCopy(`url-${img.id}`, img.url, "Image URL")}
                      className="flex-1 h-7 px-2 rounded-md border border-[var(--j-border)] bg-[var(--j-bg)] hover:bg-[var(--j-surface-hover)] text-[11px] text-[var(--j-text)] inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      {copiedId === `url-${img.id}` ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                      <span>URL</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCopy(`tag-${img.id}`, htmlSnippet, "HTML <img> tag")}
                      className="flex-1 h-7 px-2 rounded-md border border-[var(--j-border)] bg-[var(--j-bg)] hover:bg-[var(--j-surface-hover)] text-[11px] text-[var(--j-text)] inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      {copiedId === `tag-${img.id}` ? <Check className="w-3 h-3 text-emerald-500" /> : <Code2 className="w-3 h-3" />}
                      <span>Tag</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onUseInChat(img)}
                      className="flex-1 h-7 px-2 rounded-md bg-[var(--j-accent)] text-[var(--j-accent-fg)] hover:bg-[var(--j-accent-hover)] text-[11px] font-medium inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <Send className="w-3 h-3" />
                      <span>Use</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
