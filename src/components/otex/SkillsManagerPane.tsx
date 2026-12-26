import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import {
  AlertTriangle,
  Check,
  Download,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { api } from "../../api/client";
import type {
  OtexIntelligenceMode,
  OtexLoadedSkillInfo,
  OtexSkill,
  OtexSkillWarningResponse,
} from "../../types";

interface SkillsManagerPaneProps {
  activeProjectId: number | null;
  intelligenceMode: OtexIntelligenceMode;
  onNotify: (msg: string) => void;
  onError: (msg: string) => void;
}

type SkillFilter = "all" | "enabled" | "builtin" | "custom";

const NEW_SKILL_TEMPLATE = `---
name: My Custom Skill
description: Concise summary of when the AI Agent should load this skill.
category: custom
version: 1.0.0
tags: [custom, workflow]
keywords: [example, pattern, convention]
---

# My Custom Skill

- Clear guideline 1 the AI Agent should follow.
- Clear guideline 2 for architecture, style, or safety.
- Clear verification step before completing the task.
`;

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Failed to read file."));
    reader.readAsDataURL(file);
  });
}

export function SkillsManagerPane({
  activeProjectId,
  intelligenceMode,
  onNotify,
  onError,
}: SkillsManagerPaneProps) {
  const [skills, setSkills] = useState<OtexSkill[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<SkillFilter>("all");
  const [search, setSearch] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);
  const [resetting, setResetting] = useState(false);

  // Create / Edit modal state
  const [editorMode, setEditorMode] = useState<null | { kind: "create" } | { kind: "edit"; skill: OtexSkill }>(null);
  const [editorMd, setEditorMd] = useState("");
  const [savingEditor, setSavingEditor] = useState(false);

  // Import modal / security confirmation state
  const [showPasteImport, setShowPasteImport] = useState(false);
  const [pasteMd, setPasteMd] = useState("");
  const [importing, setImporting] = useState(false);
  const [pendingWarning, setPendingWarning] = useState<{
    action: "create" | "import";
    payload: { skill_md: string; filename?: string };
    report: OtexSkillWarningResponse;
  } | null>(null);

  // Auto-match test box
  const [matchInput, setMatchInput] = useState("");
  const [matching, setMatching] = useState(false);
  const [matchedSkills, setMatchedSkills] = useState<OtexLoadedSkillInfo[] | null>(null);
  const [matchedChars, setMatchedChars] = useState(0);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadSkills = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.otex.skills.list();
      setSkills(res.skills);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to load skills.");
    } finally {
      setLoading(false);
    }
  }, [onError]);

  useEffect(() => {
    void loadSkills();
  }, [loadSkills]);

  const counts = useMemo(() => {
    const enabled = skills.filter((s) => s.is_enabled && s.is_installed).length;
    const builtin = skills.filter((s) => s.source === "builtin").length;
    const custom = skills.filter((s) => s.source !== "builtin").length;
    return { total: skills.length, enabled, builtin, custom };
  }, [skills]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return skills.filter((s) => {
      if (filter === "enabled" && !(s.is_enabled && s.is_installed)) return false;
      if (filter === "builtin" && s.source !== "builtin") return false;
      if (filter === "custom" && s.source === "builtin") return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q) ||
        s.tags.some((t) => t.toLowerCase().includes(q)) ||
        s.keywords.some((k) => k.toLowerCase().includes(q))
      );
    });
  }, [skills, filter, search]);

  const openEditSkill = async (skill: OtexSkill) => {
    setBusyId(skill.id);
    try {
      const res = await api.otex.skills.get(skill.id);
      setEditorMd(res.skill.skill_md || "");
      setEditorMode({ kind: "edit", skill: res.skill });
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to read SKILL.md.");
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveEditor = async () => {
    if (!editorMode || !editorMd.trim()) return;
    setSavingEditor(true);
    try {
      if (editorMode.kind === "create") {
        const res = await api.otex.skills.create({ skill_md: editorMd });
        if ("warning_required" in res) {
          setPendingWarning({
            action: "create",
            payload: { skill_md: editorMd },
            report: res,
          });
          return;
        }
        setSkills((prev) => [res.skill, ...prev]);
        setEditorMode(null);
        onNotify(`Created skill "${res.skill.name}".`);
      } else {
        const res = await api.otex.skills.update(editorMode.skill.id, { skill_md: editorMd });
        setSkills((prev) => prev.map((s) => (s.id === res.skill.id ? res.skill : s)));
        setEditorMode(null);
        onNotify(`Updated skill "${res.skill.name}".`);
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to save skill.");
    } finally {
      setSavingEditor(false);
    }
  };

  const handleConfirmWarning = async () => {
    if (!pendingWarning) return;
    setSavingEditor(true);
    try {
      const res =
        pendingWarning.action === "create"
          ? await api.otex.skills.create({
              skill_md: pendingWarning.payload.skill_md,
              confirm_warnings: true,
            })
          : await api.otex.skills.import({
              skill_md: pendingWarning.payload.skill_md,
              filename: pendingWarning.payload.filename || "SKILL.md",
              confirm_warnings: true,
            });
      if ("warning_required" in res) return;
      setSkills((prev) => [res.skill, ...prev]);
      setPendingWarning(null);
      setEditorMode(null);
      setShowPasteImport(false);
      setPasteMd("");
      onNotify(`Saved skill "${res.skill.name}" (scripts are never auto-executed).`);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to save skill.");
    } finally {
      setSavingEditor(false);
    }
  };

  const handleImportFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setImporting(true);
    try {
      const b64 = await readFileAsBase64(file);
      const res = await api.otex.skills.import({
        filename: file.name,
        content_base64: b64,
      });
      if ("warning_required" in res) {
        setPendingWarning({
          action: "import",
          payload: { skill_md: res.skill_md || "", filename: file.name },
          report: res,
        });
        return;
      }
      setSkills((prev) => [res.skill, ...prev]);
      onNotify(`Imported skill "${res.skill.name}".`);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to import skill file.");
    } finally {
      setImporting(false);
    }
  };

  const handlePasteImport = async () => {
    if (!pasteMd.trim()) return;
    setImporting(true);
    try {
      const res = await api.otex.skills.import({
        filename: "SKILL.md",
        skill_md: pasteMd,
      });
      if ("warning_required" in res) {
        setPendingWarning({
          action: "import",
          payload: { skill_md: res.skill_md || pasteMd, filename: "SKILL.md" },
          report: res,
        });
        return;
      }
      setSkills((prev) => [res.skill, ...prev]);
      setShowPasteImport(false);
      setPasteMd("");
      onNotify(`Imported skill "${res.skill.name}".`);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to import SKILL.md.");
    } finally {
      setImporting(false);
    }
  };

  const handleToggleEnabled = async (skill: OtexSkill) => {
    setBusyId(skill.id);
    try {
      const res = await api.otex.skills.toggle(skill.id, {
        is_installed: true,
        is_enabled: !skill.is_enabled,
      });
      setSkills((prev) => prev.map((s) => (s.id === skill.id ? res.skill : s)));
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to toggle skill.");
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteOrUninstall = async (skill: OtexSkill) => {
    setBusyId(skill.id);
    try {
      const res = await api.otex.skills.remove(skill.id);
      if (res.deleted) {
        setSkills((prev) => prev.filter((s) => s.id !== skill.id));
        onNotify(`Deleted skill "${skill.name}".`);
      } else {
        setSkills((prev) =>
          prev.map((s) => (s.id === skill.id ? { ...s, is_installed: false, is_enabled: false } : s))
        );
        onNotify(`Uninstalled built-in skill "${skill.name}".`);
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to remove skill.");
    } finally {
      setBusyId(null);
    }
  };

  const handleDownloadSkill = async (skill: OtexSkill) => {
    try {
      const res = await api.otex.skills.get(skill.id);
      const blob = new Blob([res.skill.skill_md || ""], { type: "text/markdown;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${skill.slug}-SKILL.md`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to download skill.");
    }
  };

  const handleResetBuiltins = async () => {
    setResetting(true);
    try {
      const res = await api.otex.skills.resetBuiltins();
      setSkills(res.skills);
      onNotify("Restored all 15 built-in skills.");
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to restore built-ins.");
    } finally {
      setResetting(false);
    }
  };

  const handleTestMatch = async () => {
    if (!matchInput.trim()) return;
    setMatching(true);
    try {
      const res = await api.otex.skills.match({
        message: matchInput.trim(),
        project_id: activeProjectId,
        intelligence_mode: intelligenceMode,
      });
      setMatchedSkills(res.loaded_skills);
      setMatchedChars(res.total_chars_used);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to test skill matching.");
    } finally {
      setMatching(false);
    }
  };

  return (
    <div className="flex-1 min-h-0 overflow-y-auto bg-[var(--j-bg)] text-[var(--j-text)]">
      <input
        ref={fileInputRef}
        type="file"
        accept=".md,.zip"
        onChange={(e) => void handleImportFile(e)}
        className="hidden"
      />

      <div className="max-w-4xl mx-auto px-5 py-6 space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--j-border)] pb-4">
          <div className="space-y-1">
            <h1 className="font-display text-lg font-semibold tracking-tight text-[var(--j-text)]">
              Skills Manager
            </h1>
            <p className="text-xs text-[var(--j-text-dim)] tabular-nums">
              {counts.enabled} enabled · {counts.builtin} built-in · {counts.custom} custom/imported · SKILL.md format
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setEditorMd(NEW_SKILL_TEMPLATE);
                setEditorMode({ kind: "create" });
              }}
              className="h-8 px-3 rounded-lg bg-[var(--j-accent)] text-[var(--j-accent-fg)] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Create Skill</span>
            </button>
            <button
              type="button"
              disabled={importing}
              onClick={() => fileInputRef.current?.click()}
              className="h-8 px-3 rounded-lg border border-[var(--j-border)] bg-[var(--j-surface)] hover:bg-[var(--j-surface-hover)] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Import .md / .zip</span>
            </button>
            <button
              type="button"
              onClick={() => setShowPasteImport((v) => !v)}
              className="h-8 px-3 rounded-lg border border-[var(--j-border)] hover:bg-[var(--j-surface-hover)] text-xs text-[var(--j-text-dim)] hover:text-[var(--j-text)] cursor-pointer whitespace-nowrap"
            >
              Paste SKILL.md
            </button>
            <button
              type="button"
              disabled={resetting}
              onClick={() => void handleResetBuiltins()}
              title="Restore default built-in skills"
              className="h-8 w-8 rounded-lg border border-[var(--j-border)] hover:bg-[var(--j-surface-hover)] flex items-center justify-center text-[var(--j-text-dim)] hover:text-[var(--j-text)] cursor-pointer"
            >
              <RotateCcw className={`w-3.5 h-3.5 ${resetting ? "animate-spin" : ""}`} />
            </button>
          </div>
        </div>

        {/* Paste SKILL.md panel */}
        {showPasteImport && (
          <div className="rounded-xl border border-[var(--j-border)] bg-[var(--j-surface)] p-4 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[var(--j-text)]">Import SKILL.md text</span>
              <button type="button" onClick={() => setShowPasteImport(false)} className="text-[var(--j-text-faint)] cursor-pointer">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <textarea
              rows={7}
              value={pasteMd}
              onChange={(e) => setPasteMd(e.target.value)}
              placeholder={NEW_SKILL_TEMPLATE}
              className="w-full p-3 rounded-lg border border-[var(--j-border)] bg-[var(--j-bg)] text-xs font-mono text-[var(--j-text)]"
            />
            <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--j-text-faint)]">
              <span>Validated before saving. Embedded scripts are never executed automatically.</span>
              <button
                type="button"
                disabled={importing || !pasteMd.trim()}
                onClick={() => void handlePasteImport()}
                className="h-8 px-3 rounded-lg bg-[var(--j-accent)] text-[var(--j-accent-fg)] text-xs font-medium cursor-pointer disabled:opacity-40"
              >
                {importing ? "Validating..." : "Validate & Import"}
              </button>
            </div>
          </div>
        )}

        {/* Auto-Match Tester */}
        <div className="rounded-xl border border-[var(--j-border)] bg-[var(--j-bg-sub)]/60 p-3.5 space-y-2.5">
          <div className="flex items-center gap-2 text-xs text-[var(--j-text-dim)]">
            <Sparkles className="w-3.5 h-3.5 text-[var(--j-text)]" />
            <span>Test automatic skill loading ({intelligenceMode.toUpperCase()} budget)</span>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={matchInput}
              onChange={(e) => setMatchInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void handleTestMatch();
              }}
              placeholder="e.g. Build a secure React + TypeScript login API with PostgreSQL tests"
              className="flex-1 h-8 px-3 rounded-lg border border-[var(--j-border)] bg-[var(--j-bg)] text-xs text-[var(--j-text)]"
            />
            <button
              type="button"
              disabled={matching || !matchInput.trim()}
              onClick={() => void handleTestMatch()}
              className="h-8 px-3 rounded-lg border border-[var(--j-border)] bg-[var(--j-surface)] hover:bg-[var(--j-surface-hover)] text-xs font-medium cursor-pointer disabled:opacity-40"
            >
              {matching ? "Checking..." : "Test Match"}
            </button>
          </div>
          {matchedSkills !== null && (
            <div className="text-xs text-[var(--j-text-dim)] pt-1">
              {matchedSkills.length === 0 ? (
                <span>No skills auto-loaded for that prompt (minimal context used).</span>
              ) : (
                <div className="space-y-1">
                  <div className="text-[11px] text-[var(--j-text-faint)] tabular-nums">
                    Auto-loaded {matchedSkills.length} skill{matchedSkills.length === 1 ? "" : "s"} · {matchedChars} chars
                  </div>
                  <div className="space-y-0.5 font-mono text-[11px]">
                    {matchedSkills.map((ms) => (
                      <div key={ms.slug} className="flex flex-wrap items-center gap-2">
                        <span className="text-[var(--j-text)] font-medium">{ms.name}</span>
                        <span aria-hidden="true">·</span>
                        <span>{ms.load_level}</span>
                        <span aria-hidden="true">·</span>
                        <span className="text-[var(--j-text-faint)]">{ms.reason}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Filter & Search Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[var(--j-bg-sub)] border border-[var(--j-border)]">
            {(
              [
                { id: "all", label: "All" },
                { id: "enabled", label: "Enabled" },
                { id: "builtin", label: "Built-in" },
                { id: "custom", label: "Custom" },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setFilter(t.id)}
                className={`h-7 px-3 rounded-md text-xs font-medium cursor-pointer whitespace-nowrap ${
                  filter === t.id
                    ? "bg-[var(--j-surface-active)] text-[var(--j-text)]"
                    : "text-[var(--j-text-dim)] hover:text-[var(--j-text)]"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-[var(--j-border)] bg-[var(--j-surface)] w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-[var(--j-text-faint)]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search skills or keywords..."
              className="flex-1 min-w-0 bg-transparent text-xs focus:outline-none"
            />
          </div>
        </div>

        {/* Skills List */}
        {loading ? (
          <div className="py-12 flex items-center justify-center gap-2 text-xs text-[var(--j-text-faint)]">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Loading skills...</span>
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-12 text-center text-xs text-[var(--j-text-faint)] border border-[var(--j-border)] rounded-xl">
            No matching skills found.
          </div>
        ) : (
          <div className="border border-[var(--j-border)] rounded-xl divide-y divide-[var(--j-border)] overflow-hidden">
            {filtered.map((skill) => {
              const active = skill.is_installed && skill.is_enabled;
              return (
                <div
                  key={skill.id}
                  className="px-4 py-3 bg-[var(--j-surface)] hover:bg-[var(--j-surface-hover)]/60 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-semibold text-[var(--j-text)]">{skill.name}</span>
                      <span aria-hidden="true" className="text-[var(--j-text-faint)]">·</span>
                      <span className="text-[11px] text-[var(--j-text-faint)] capitalize">{skill.source}</span>
                      <span aria-hidden="true" className="text-[var(--j-text-faint)]">·</span>
                      <span className="text-[11px] text-[var(--j-text-faint)] capitalize">{skill.category}</span>
                      <span aria-hidden="true" className="text-[var(--j-text-faint)]">·</span>
                      <span className="text-[11px] font-mono tabular-nums text-[var(--j-text-faint)]">
                        {skill.char_count} chars
                      </span>
                      {skill.validation_warnings.length > 0 && (
                        <>
                          <span aria-hidden="true" className="text-[var(--j-text-faint)]">·</span>
                          <span className="text-[11px] text-amber-600 dark:text-amber-400 inline-flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3" />
                            <span>{skill.validation_warnings.length} warning{skill.validation_warnings.length === 1 ? "" : "s"}</span>
                          </span>
                        </>
                      )}
                    </div>
                    <p className="text-xs text-[var(--j-text-dim)] leading-snug">{skill.description}</p>
                    {!skill.is_installed && (
                      <div className="text-[11px] text-[var(--j-text-faint)]">Uninstalled</div>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={busyId === skill.id}
                      onClick={() => void handleToggleEnabled(skill)}
                      className={`h-7 px-2.5 rounded-md border text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                        active
                          ? "border-[var(--j-border-strong)] bg-[var(--j-accent)] text-[var(--j-accent-fg)]"
                          : "border-[var(--j-border)] bg-[var(--j-bg)] text-[var(--j-text-dim)] hover:text-[var(--j-text)]"
                      }`}
                    >
                      {active && <Check className="w-3 h-3" />}
                      <span>{!skill.is_installed ? "Install" : active ? "Enabled" : "Disabled"}</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyId === skill.id}
                      onClick={() => void openEditSkill(skill)}
                      title="Edit SKILL.md"
                      className="h-7 w-7 rounded-md border border-[var(--j-border)] hover:bg-[var(--j-bg)] flex items-center justify-center text-[var(--j-text-dim)] hover:text-[var(--j-text)] cursor-pointer"
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDownloadSkill(skill)}
                      title="Download SKILL.md"
                      className="h-7 w-7 rounded-md border border-[var(--j-border)] hover:bg-[var(--j-bg)] flex items-center justify-center text-[var(--j-text-dim)] hover:text-[var(--j-text)] cursor-pointer"
                    >
                      <Download className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      disabled={busyId === skill.id || (!skill.is_installed && skill.source === "builtin")}
                      onClick={() => void handleDeleteOrUninstall(skill)}
                      title={skill.source === "builtin" ? "Uninstall built-in skill" : "Delete skill"}
                      className="h-7 w-7 rounded-md border border-[var(--j-border)] hover:bg-red-500/15 hover:text-red-500 flex items-center justify-center text-[var(--j-text-faint)] cursor-pointer disabled:opacity-35"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Create / Edit SKILL.md Modal */}
      {editorMode && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-2xl rounded-2xl border border-[var(--j-border-strong)] bg-[var(--j-surface)] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-[var(--j-text)]">
                {editorMode.kind === "create" ? "Create Custom Skill (SKILL.md)" : `Edit ${editorMode.skill.name} (SKILL.md)`}
              </h2>
              <button type="button" onClick={() => setEditorMode(null)} className="text-[var(--j-text-faint)] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <textarea
              rows={15}
              value={editorMd}
              onChange={(e) => setEditorMd(e.target.value)}
              className="w-full p-3 rounded-lg border border-[var(--j-border)] bg-[var(--j-bg)] text-xs font-mono leading-5 text-[var(--j-text)]"
            />
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--j-border)] text-[11px] text-[var(--j-text-faint)]">
              <span>Supports YAML frontmatter: name, description, category, version, tags, keywords.</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditorMode(null)}
                  className="h-8 px-3 rounded-lg border border-[var(--j-border)] text-xs cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={savingEditor || !editorMd.trim()}
                  onClick={() => void handleSaveEditor()}
                  className="h-8 px-4 rounded-lg bg-[var(--j-accent)] text-[var(--j-accent-fg)] text-xs font-semibold cursor-pointer disabled:opacity-40"
                >
                  {savingEditor ? "Saving..." : "Save SKILL.md"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Security Validation Warning Modal */}
      {pendingWarning && (
        <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl border border-amber-500/40 bg-[var(--j-surface)] p-5 space-y-4">
            <div className="flex items-start gap-2.5 text-amber-600 dark:text-amber-400">
              <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h2 className="font-display text-base font-semibold text-[var(--j-text)]">
                  Skill security validation warnings
                </h2>
                <p className="text-xs text-[var(--j-text-dim)]">
                  Review these findings before saving. Scripts inside imported skills are NEVER executed automatically.
                </p>
              </div>
            </div>
            <ul className="list-disc list-inside space-y-1 text-xs text-[var(--j-text-dim)] bg-[var(--j-bg)] border border-[var(--j-border)] rounded-lg p-3">
              {pendingWarning.report.warnings.map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--j-border)]">
              <button
                type="button"
                onClick={() => setPendingWarning(null)}
                className="h-8 px-3 rounded-lg border border-[var(--j-border)] text-xs cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingEditor}
                onClick={() => void handleConfirmWarning()}
                className="h-8 px-4 rounded-lg bg-amber-600 text-white text-xs font-semibold hover:bg-amber-500 cursor-pointer disabled:opacity-40"
              >
                {savingEditor ? "Saving..." : "Save as text-only skill"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
