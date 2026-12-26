import { useCallback, useEffect, useState, type ChangeEvent } from "react";
import { Download, FileArchive, FileSpreadsheet, FileText, LayoutTemplate, Loader2, Shield, Trash2, Upload } from "lucide-react";
import { api } from "../../api/client";
import type {
  OtexBinaryInspection,
  OtexDocFormat,
  OtexGeneratedDoc,
  OtexProject,
  OtexProjectFile,
  OtexTemplateSummary,
} from "../../types";

interface DocsAndTemplatesPaneProps {
  activeProject: OtexProject | null;
  mode: "templates" | "docs";
  onAppliedTemplate: (project: OtexProject, files: OtexProjectFile[]) => void;
  onNotify: (msg: string) => void;
  onError: (msg: string) => void;
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Failed to read file."));
    reader.readAsDataURL(file);
  });
}

const DOC_FORMATS: Array<{ id: OtexDocFormat; label: string }> = [
  { id: "pdf", label: "PDF" },
  { id: "docx", label: "DOCX" },
  { id: "xlsx", label: "XLSX" },
  { id: "pptx", label: "PPTX" },
  { id: "csv", label: "CSV" },
  { id: "md", label: "Markdown" },
  { id: "txt", label: "TXT" },
  { id: "zip", label: "Project ZIP" },
];

export function DocsAndTemplatesPane({
  activeProject,
  mode,
  onAppliedTemplate,
  onNotify,
  onError,
}: DocsAndTemplatesPaneProps) {
  const [templates, setTemplates] = useState<OtexTemplateSummary[]>([]);
  const [tplFilter, setTplFilter] = useState<string>("all");
  const [applyingId, setApplyingId] = useState<string | null>(null);

  const [docs, setDocs] = useState<OtexGeneratedDoc[]>([]);
  const [docFormat, setDocFormat] = useState<OtexDocFormat>("pdf");
  const [docTitle, setDocTitle] = useState(activeProject ? `${activeProject.name} Report` : "Project Specification");
  const [docContent, setDocContent] = useState("");
  const [generating, setGenerating] = useState(false);

  const [inspectResult, setInspectResult] = useState<
    | { kind: "binary"; report: OtexBinaryInspection }
    | { kind: "zip"; entries: Array<{ path: string; is_dir: boolean }>; count: number }
    | { kind: "sheet"; sheets: Array<{ name: string; rows: number; columns: string[]; preview: Array<Record<string, unknown>> }> }
    | null
  >(null);
  const [inspecting, setInspecting] = useState(false);

  const loadTemplates = useCallback(async () => {
    try {
      const res = await api.otex.listTemplates();
      setTemplates(res.templates);
    } catch {
      // ignore
    }
  }, []);

  const loadDocs = useCallback(async () => {
    try {
      const res = await api.otex.listDocs();
      setDocs(res.docs);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (mode === "templates") void loadTemplates();
    else void loadDocs();
  }, [mode, loadTemplates, loadDocs]);

  const handleApplyTemplate = async (tpl: OtexTemplateSummary, mergeIntoActive: boolean) => {
    setApplyingId(tpl.id);
    try {
      const res = await api.otex.applyTemplate(tpl.id, {
        name: tpl.title,
        project_id: mergeIntoActive && activeProject ? activeProject.id : null,
      });
      onAppliedTemplate(res.project, res.files);
      onNotify(
        mergeIntoActive && activeProject
          ? `Applied "${tpl.title}" files into ${activeProject.name}.`
          : `Created project "${res.project.name}" from template.`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to apply template.");
    } finally {
      setApplyingId(null);
    }
  };

  const handleGenerateDoc = async () => {
    setGenerating(true);
    try {
      const res = await api.otex.generateDoc({
        format: docFormat,
        title: docTitle.trim() || "OTen Document",
        content: docContent,
        project_id: activeProject?.id ?? null,
      });
      setDocs((prev) => [res.doc, ...prev]);
      onNotify(`Generated ${res.doc.filename}.`);
      await api.otex.downloadDoc(res.doc);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to generate document.");
    } finally {
      setGenerating(false);
    }
  };

  const handleInspectFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setInspecting(true);
    setInspectResult(null);
    try {
      const b64 = await readFileAsBase64(file);
      const lower = file.name.toLowerCase();
      if (lower.endsWith(".zip")) {
        const res = await api.otex.inspectZip({ content_base64: b64 });
        setInspectResult({ kind: "zip", entries: res.entries, count: res.extractable_count || 0 });
      } else if (lower.endsWith(".xlsx") || lower.endsWith(".xls") || lower.endsWith(".csv")) {
        const res = await api.otex.inspectSpreadsheet(b64);
        setInspectResult({ kind: "sheet", sheets: res.sheets });
      } else {
        const res = await api.otex.inspectBinary(file.name, b64);
        setInspectResult({ kind: "binary", report: res.report });
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to inspect file.");
    } finally {
      setInspecting(false);
    }
  };

  const handleImportZip = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setInspecting(true);
    try {
      const b64 = await readFileAsBase64(file);
      const res = await api.otex.inspectZip({
        content_base64: b64,
        import_as_project: true,
        name: file.name.replace(/\.zip$/i, ""),
      });
      if (res.project && res.files) {
        onAppliedTemplate(res.project, res.files);
        onNotify(`Imported "${res.project.name}" (${res.files.length} files from ZIP).`);
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to import ZIP archive.");
    } finally {
      setInspecting(false);
    }
  };

  if (mode === "templates") {
    const filtered = templates.filter((t) => tplFilter === "all" || t.category === tplFilter);
    return (
      <div className="flex-1 overflow-y-auto p-5 bg-[var(--j-bg)] text-[var(--j-text)] space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--j-border)] pb-4">
          <div>
            <h2 className="text-lg font-display font-bold flex items-center gap-2">
              <LayoutTemplate className="w-4 h-4" />
              <span>Template Gallery</span>
            </h2>
            <p className="text-xs text-[var(--j-text-dim)] mt-0.5">
              Real multi-file starter projects ready to edit, preview, and export immediately.
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[var(--j-bg-sub)] border border-[var(--j-border)]">
            {["all", "website", "dashboard", "api", "game", "docs"].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setTplFilter(cat)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium capitalize cursor-pointer whitespace-nowrap ${
                  tplFilter === cat
                    ? "bg-[var(--j-surface-active)] text-[var(--j-text)]"
                    : "text-[var(--j-text-dim)] hover:text-[var(--j-text)]"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((tpl) => (
            <article
              key={tpl.id}
              className="rounded-xl border border-[var(--j-border)] bg-[var(--j-surface)] p-4 flex flex-col justify-between gap-4"
            >
              <div className="space-y-2">
                <div className="text-[11px] text-[var(--j-text-faint)] capitalize">
                  {tpl.category} · {tpl.file_count} files · {tpl.tags.slice(0, 2).join(" / ")}
                </div>
                <h3 className="text-sm font-semibold text-[var(--j-text)]">{tpl.title}</h3>
                <p className="text-xs text-[var(--j-text-dim)] leading-relaxed">{tpl.description}</p>
                <div className="text-[11px] font-mono text-[var(--j-text-faint)] truncate">
                  {tpl.file_paths.join(", ")}
                </div>
              </div>
              <div className="flex items-center gap-2 pt-2 border-t border-[var(--j-border)]">
                <button
                  type="button"
                  disabled={applyingId === tpl.id}
                  onClick={() => void handleApplyTemplate(tpl, false)}
                  className="flex-1 h-8 px-3 rounded-md bg-[var(--j-accent)] text-[var(--j-accent-fg)] text-xs font-semibold hover:bg-[var(--j-accent-hover)] cursor-pointer disabled:opacity-50"
                >
                  {applyingId === tpl.id ? "Creating..." : "Create Project"}
                </button>
                {activeProject && (
                  <button
                    type="button"
                    disabled={applyingId === tpl.id}
                    onClick={() => void handleApplyTemplate(tpl, true)}
                    className="h-8 px-3 rounded-md border border-[var(--j-border)] bg-[var(--j-bg-sub)] hover:bg-[var(--j-surface-hover)] text-xs font-medium text-[var(--j-text)] cursor-pointer whitespace-nowrap"
                  >
                    Add to Current
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto p-5 bg-[var(--j-bg)] text-[var(--j-text)] space-y-6">
      <section className="space-y-3 border-b border-[var(--j-border)] pb-6">
        <div>
          <h2 className="text-lg font-display font-bold flex items-center gap-2">
            <FileText className="w-4 h-4" />
            <span>Documents &amp; Export Generator</span>
          </h2>
          <p className="text-xs text-[var(--j-text-dim)] mt-0.5">
            Generate real downloadable PDF, DOCX, XLSX, PPTX, CSV, Markdown, TXT, or full project ZIP archives.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="md:col-span-2 space-y-1">
            <label className="text-[11px] font-medium text-[var(--j-text-dim)]">Title</label>
            <input
              type="text"
              value={docTitle}
              onChange={(e) => setDocTitle(e.target.value)}
              className="w-full h-9 px-3 rounded-md border border-[var(--j-border)] bg-[var(--j-surface)] text-xs text-[var(--j-text)]"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-[var(--j-text-dim)]">Format</label>
            <select
              value={docFormat}
              onChange={(e) => setDocFormat(e.target.value as OtexDocFormat)}
              className="w-full h-9 px-2.5 rounded-md border border-[var(--j-border)] bg-[var(--j-surface)] text-xs text-[var(--j-text)]"
            >
              {DOC_FORMATS.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {docFormat !== "zip" && (
          <textarea
            rows={5}
            value={docContent}
            onChange={(e) => setDocContent(e.target.value)}
            placeholder="Write or paste markdown/report content (leave blank to export a summary of the active project)..."
            className="w-full p-3 rounded-md border border-[var(--j-border)] bg-[var(--j-surface)] text-xs font-mono text-[var(--j-text)]"
          />
        )}

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={generating}
            onClick={() => void handleGenerateDoc()}
            className="h-9 px-4 rounded-md bg-[var(--j-accent)] text-[var(--j-accent-fg)] text-xs font-semibold hover:bg-[var(--j-accent-hover)] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {generating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
            <span>Generate &amp; Download {docFormat.toUpperCase()}</span>
          </button>
          {activeProject && (
            <span className="text-xs text-[var(--j-text-faint)]">
              Attached project: <span className="text-[var(--j-text-dim)]">{activeProject.name}</span>
            </span>
          )}
        </div>

        {docs.length > 0 && (
          <div className="pt-2 space-y-1.5">
            <div className="text-[11px] font-semibold text-[var(--j-text-dim)]">Generated Files</div>
            <div className="divide-y divide-[var(--j-border)] border border-[var(--j-border)] rounded-lg overflow-hidden">
              {docs.slice(0, 10).map((d) => (
                <div key={d.id} className="px-3 py-2 flex items-center justify-between gap-2 bg-[var(--j-surface)] text-xs">
                  <div className="min-w-0">
                    <div className="font-medium text-[var(--j-text)] truncate">{d.filename}</div>
                    <div className="text-[11px] text-[var(--j-text-faint)] tabular-nums">
                      {d.format.toUpperCase()} · {(d.size_bytes / 1024).toFixed(1)} KB
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => void api.otex.downloadDoc(d)}
                      className="h-7 px-2.5 rounded-md border border-[var(--j-border)] hover:bg-[var(--j-surface-hover)] text-[11px] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Download className="w-3 h-3" />
                      <span>Download</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void api.otex.deleteDoc(d.id).then(() => setDocs((prev) => prev.filter((x) => x.id !== d.id)));
                      }}
                      className="w-7 h-7 rounded-md hover:bg-red-500/15 text-[var(--j-text-faint)] hover:text-red-500 flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      <section className="space-y-3">
        <div>
          <h3 className="text-sm font-semibold flex items-center gap-2">
            <Shield className="w-4 h-4" />
            <span>Safe File, Archive &amp; Executable Inspector</span>
          </h3>
          <p className="text-xs text-[var(--j-text-dim)] mt-0.5">
            Inspect EXE/PE/ELF headers, architecture, section tables, XLSX/CSV sheets, or ZIP contents without executing
            anything.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="h-9 px-3.5 rounded-md border border-[var(--j-border)] bg-[var(--j-surface)] hover:bg-[var(--j-surface-hover)] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer">
            <Upload className="w-3.5 h-3.5" />
            <span>Inspect File (EXE, DLL, PDF, XLSX, ZIP)</span>
            <input type="file" onChange={(e) => void handleInspectFile(e)} className="hidden" />
          </label>
          <label className="h-9 px-3.5 rounded-md border border-[var(--j-border)] bg-[var(--j-surface)] hover:bg-[var(--j-surface-hover)] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer">
            <FileArchive className="w-3.5 h-3.5" />
            <span>Import ZIP as Project</span>
            <input type="file" accept=".zip" onChange={(e) => void handleImportZip(e)} className="hidden" />
          </label>
          {inspecting && <Loader2 className="w-4 h-4 animate-spin text-[var(--j-text-dim)]" />}
        </div>

        {inspectResult?.kind === "binary" && (
          <div className="rounded-lg border border-[var(--j-border)] bg-[var(--j-surface)] p-4 text-xs space-y-2">
            <div className="font-mono font-semibold text-[var(--j-text)]">{inspectResult.report.filename}</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[var(--j-text-dim)] tabular-nums">
              <div>Format: <span className="text-[var(--j-text)]">{inspectResult.report.format}</span></div>
              <div>Architecture: <span className="text-[var(--j-text)]">{inspectResult.report.architecture}</span></div>
              <div>Subsystem: <span className="text-[var(--j-text)]">{inspectResult.report.subsystem}</span></div>
              <div>Size: <span className="text-[var(--j-text)]">{(inspectResult.report.size_bytes / 1024).toFixed(1)} KB</span></div>
              <div className="sm:col-span-2">Signature: <span className="text-[var(--j-text)]">{inspectResult.report.signature_status}</span></div>
              {inspectResult.report.sections.length > 0 && (
                <div className="sm:col-span-2 font-mono">Sections: {inspectResult.report.sections.join(", ")}</div>
              )}
            </div>
            {inspectResult.report.printable_hints.length > 0 && (
              <div className="pt-2 border-t border-[var(--j-border)] font-mono text-[11px] text-[var(--j-text-faint)] max-h-28 overflow-y-auto">
                {inspectResult.report.printable_hints.join(" · ")}
              </div>
            )}
            <p className="text-[11px] text-[var(--j-text-faint)]">{inspectResult.report.capabilities_note}</p>
          </div>
        )}

        {inspectResult?.kind === "zip" && (
          <div className="rounded-lg border border-[var(--j-border)] bg-[var(--j-surface)] p-4 text-xs space-y-2">
            <div className="font-semibold">
              Archive entries: {inspectResult.entries.length} · Extractable code/text files: {inspectResult.count}
            </div>
            <div className="max-h-40 overflow-y-auto font-mono text-[11px] text-[var(--j-text-dim)] space-y-0.5">
              {inspectResult.entries.slice(0, 60).map((e, i) => (
                <div key={i}>{e.path}</div>
              ))}
            </div>
          </div>
        )}

        {inspectResult?.kind === "sheet" && (
          <div className="rounded-lg border border-[var(--j-border)] bg-[var(--j-surface)] p-4 text-xs space-y-3">
            {inspectResult.sheets.map((s) => (
              <div key={s.name} className="space-y-1.5">
                <div className="font-semibold flex items-center gap-1.5">
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>{s.name} ({s.rows} rows)</span>
                </div>
                <div className="overflow-x-auto border border-[var(--j-border)] rounded">
                  <table className="w-full text-[11px] border-collapse">
                    <thead>
                      <tr className="bg-[var(--j-bg-sub)]">
                        {s.columns.slice(0, 8).map((col) => (
                          <th key={col} className="px-2 py-1 text-left border-b border-[var(--j-border)]">{col}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {s.preview.slice(0, 8).map((row, rIdx) => (
                        <tr key={rIdx} className="border-b border-[var(--j-border)] last:border-b-0">
                          {s.columns.slice(0, 8).map((col) => (
                            <td key={col} className="px-2 py-1 truncate max-w-[160px]">{String(row[col] ?? "")}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
