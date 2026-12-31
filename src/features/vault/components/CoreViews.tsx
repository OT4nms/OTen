/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  Download,
  Eye,
  EyeOff,
  FileLock2,
  FolderInput,
  FolderKanban,
  FolderOutput,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Star,
  Trash2,
  Upload,
} from 'lucide-react';
import { downloadLocalFile, utf8Encode } from '../core/crypto';
import { listFavoriteProjects, toggleFavoriteProject } from '../core/personalVault';
import {
  createVault,
  importFilesToVault,
  listVaultItems,
  listVaults,
  putVaultItem,
  readVaultItem,
  recordBaseline,
  simulateTamper,
  verifyIntegrity,
} from '../core/securityCore';
import { readJson, STORAGE_KEYS, writeJson } from '../core/storage';
import { AppView, IntegrityCheckResult, MonitorCheckItem } from '../core/types';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MiB`;
}

// Helper to recursively read dropped files/folders from Windows File Explorer.
interface EntryLike {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  file?: (cb: (f: File) => void, err?: (e: unknown) => void) => void;
  createReader?: () => {
    readEntries: (cb: (entries: EntryLike[]) => void, err?: (e: unknown) => void) => void;
  };
}

async function readDroppedEntries(dataTransfer: DataTransfer): Promise<{
  rootFolderName: string | null;
  files: Array<{ relPath: string; file: File }>;
}> {
  const results: Array<{ relPath: string; file: File }> = [];
  let rootFolderName: string | null = null;

  const walk = async (entry: EntryLike, prefix: string): Promise<void> => {
    if (entry.isFile && entry.file) {
      const f = await new Promise<File>((resolve, reject) => {
        entry.file!(resolve, reject);
      });
      results.push({ relPath: prefix ? `${prefix}/${entry.name}` : entry.name, file: f });
    } else if (entry.isDirectory && entry.createReader) {
      const reader = entry.createReader();
      let batch: EntryLike[] = [];
      do {
        batch = await new Promise<EntryLike[]>((resolve, reject) => {
          reader.readEntries(resolve, reject);
        });
        for (const child of batch) {
          await walk(child, prefix ? `${prefix}/${entry.name}` : entry.name);
        }
      } while (batch.length > 0);
    }
  };

  const items = Array.from(dataTransfer.items);
  const webkitEntries: EntryLike[] = [];
  for (const it of items) {
    const maybeEntry = (it as unknown as { webkitGetAsEntry?: () => EntryLike | null }).webkitGetAsEntry?.();
    if (maybeEntry) webkitEntries.push(maybeEntry);
  }

  if (webkitEntries.length > 0) {
    if (webkitEntries.length === 1 && webkitEntries[0].isDirectory) {
      rootFolderName = webkitEntries[0].name;
      await walk(webkitEntries[0], '');
      // Strip the top root folder prefix inside the project vault so paths look like src/index.ts.
      const stripped = results.map((r) => ({
        file: r.file,
        relPath: r.relPath.startsWith(`${rootFolderName}/`)
          ? r.relPath.slice(rootFolderName!.length + 1)
          : r.relPath,
      }));
      return { rootFolderName, files: stripped };
    }
    for (const entry of webkitEntries) {
      await walk(entry, '');
    }
    return { rootFolderName: null, files: results };
  }

  for (const f of Array.from(dataTransfer.files)) {
    results.push({ relPath: f.name, file: f });
  }
  return { rootFolderName: null, files: results };
}

function fromFolderFileList(fileList: FileList): {
  rootFolderName: string | null;
  files: Array<{ relPath: string; file: File }>;
} {
  const arr = Array.from(fileList);
  if (arr.length === 0) return { rootFolderName: null, files: [] };
  const firstRel = (arr[0] as File & { webkitRelativePath?: string }).webkitRelativePath || '';
  const root = firstRel.includes('/') ? firstRel.split('/')[0] : null;
  const files = arr.map((file) => {
    const rawRel = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
    const stripped = root && rawRel.startsWith(`${root}/`) ? rawRel.slice(root.length + 1) : rawRel;
    return { relPath: stripped, file };
  });
  return { rootFolderName: root, files };
}

// Type-safe helper for Chromium/Edge File System Access API (export decrypted project to real folder).
type DirHandle = {
  getDirectoryHandle: (name: string, opts?: { create?: boolean }) => Promise<DirHandle>;
  getFileHandle: (name: string, opts?: { create?: boolean }) => Promise<{
    createWritable: () => Promise<{ write: (data: Uint8Array) => Promise<void>; close: () => Promise<void> }>;
  }>;
};

async function pickDirectoryHandle(): Promise<DirHandle | null> {
  const win = window as unknown as { showDirectoryPicker?: (opts?: { mode?: string }) => Promise<DirHandle> };
  if (typeof win.showDirectoryPicker !== 'function') return null;
  return win.showDirectoryPicker({ mode: 'readwrite' });
}

// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------

interface DashboardProps {
  accountName: string;
  autolockSec: number;
  posture: MonitorCheckItem[];
  vaultCount: number;
  totalFiles: number;
  backupCount: number;
  onNavigate: (view: AppView) => void;
  onOpenVault: (name: string) => void;
  onQuickBackup: () => Promise<void>;
  onQuickScan: () => Promise<void>;
}

export function DashboardView({
  accountName,
  autolockSec,
  vaultCount,
  totalFiles,
  backupCount,
  onNavigate,
  onOpenVault,
  onQuickBackup,
  onQuickScan,
}: DashboardProps) {
  const [favorites, setFavorites] = useState<string[]>(() => listFavoriteProjects());
  const favSet = new Set(favorites);
  const vaults = [...listVaults()].sort((a, b) => {
    const af = favSet.has(a.name) ? 1 : 0;
    const bf = favSet.has(b.name) ? 1 : 0;
    return bf - af;
  });

  const handleToggleFav = (projectName: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setFavorites(toggleFavoriteProject(projectName));
  };

  const minutes = Math.floor(autolockSec / 60);
  const seconds = autolockSec % 60;

  return (
    <div className="space-y-8 animate-oten-fade">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-[#71717A] mb-1.5">
            Offline workspace · {accountName}
          </p>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#FAFAFA]">
            Security Overview
          </h1>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => void onQuickScan()}
            className="px-4 py-2 text-xs font-medium rounded-lg border border-white/12 text-[#E4E4E7] hover:border-white/30 transition-colors whitespace-nowrap"
          >
            Run Integrity Scan
          </button>
          <button
            type="button"
            onClick={() => void onQuickBackup()}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#FAFAFA] text-[#09090B] hover:bg-[#E4E4E7] transition-colors whitespace-nowrap"
          >
            Create Backup
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="noir-panel rounded-xl p-5">
          <p className="text-xs text-[#71717A]">Stored Projects</p>
          <p className="mt-2 text-2xl font-semibold text-[#FAFAFA] tabular-nums">{vaultCount}</p>
          <p className="mt-1 text-xs text-[#A1A1AA]">Isolated encrypted vaults</p>
        </div>
        <div className="noir-panel rounded-xl p-5">
          <p className="text-xs text-[#71717A]">Sealed Files</p>
          <p className="mt-2 text-2xl font-semibold text-[#FAFAFA] tabular-nums">{totalFiles}</p>
          <p className="mt-1 text-xs text-[#A1A1AA]">AES-256-GCM authenticated</p>
        </div>
        <div className="noir-panel rounded-xl p-5">
          <p className="text-xs text-[#71717A]">Snapshots</p>
          <p className="mt-2 text-2xl font-semibold text-[#FAFAFA] tabular-nums">{backupCount}</p>
          <p className="mt-1 text-xs text-[#A1A1AA]">SHA-256 verified archives</p>
        </div>
        <div className="noir-panel rounded-xl p-5">
          <p className="text-xs text-[#71717A]">Auto-Lock</p>
          <p className="mt-2 text-2xl font-semibold text-[#FAFAFA] tabular-nums font-mono">
            {String(minutes).padStart(2, '0')}:{String(seconds).padStart(2, '0')}
          </p>
          <p className="mt-1 text-xs text-[#A1A1AA]">Key wiped on timeout</p>
        </div>
      </div>

      <div className="noir-panel rounded-xl p-6 flex flex-col">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-sm font-semibold text-[#FAFAFA]">Stored Projects</h2>
          <button
            type="button"
            onClick={() => onNavigate(AppView.Projects)}
            className="text-xs text-[#A1A1AA] hover:text-[#FAFAFA] transition-colors"
          >
            Import / Manage
          </button>
        </div>

        {vaults.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center py-8">
            <FolderInput className="h-6 w-6 text-[#52525B] mb-2.5" />
            <p className="text-sm text-[#D4D4D8]">No projects stored yet</p>
            <p className="text-xs text-[#71717A] mt-1 max-w-[260px]">
              Import a real project folder straight from Windows File Explorer to encrypt and store it safely.
            </p>
            <button
              type="button"
              onClick={() => onNavigate(AppView.Projects)}
              className="mt-4 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#FAFAFA] text-[#09090B] hover:bg-[#E4E4E7] transition-colors"
            >
              Import from Explorer
            </button>
          </div>
        ) : (
          <div className="divide-y divide-white/[0.06] max-h-[360px] overflow-y-auto noir-scroll pr-1">
            {vaults.map((v) => {
              const isFav = favSet.has(v.name);
              return (
                <div
                  key={v.id}
                  onClick={() => onOpenVault(v.name)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onOpenVault(v.name);
                    }
                  }}
                  className="w-full text-left py-3 flex items-center justify-between gap-3 hover:opacity-85 transition-opacity cursor-pointer"
                >
                  <div className="min-w-0 flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={(e) => handleToggleFav(v.name, e)}
                      className={`p-0.5 shrink-0 transition-colors ${
                        isFav ? 'text-[#FAFAFA]' : 'text-[#52525B] hover:text-[#A1A1AA]'
                      }`}
                      aria-label={isFav ? `Unpin ${v.name}` : `Pin ${v.name}`}
                    >
                      <Star className={`h-3.5 w-3.5 ${isFav ? 'fill-[#FAFAFA]' : ''}`} />
                    </button>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#FAFAFA] truncate">{v.name}</p>
                      <p className="text-xs text-[#71717A] truncate">{v.description}</p>
                    </div>
                  </div>
                  <span className="text-xs font-mono text-[#A1A1AA] tabular-nums shrink-0">
                    {v.fileCount} file{v.fileCount === 1 ? '' : 's'}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Projects Management — Real File Explorer Folder & Drag-and-Drop Storage
// ---------------------------------------------------------------------------

interface ProjectsProps {
  onCreateProject: (name: string, desc: string) => Promise<void>;
  onOpenVault: (name: string) => void;
  onRequestDeleteProject: (name: string) => void;
  onMutated?: (message: string) => Promise<void>;
}

export function ProjectsView({
  onCreateProject,
  onOpenVault,
  onRequestDeleteProject,
  onMutated,
}: ProjectsProps) {
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const [skipNoisy, setSkipNoisy] = useState<boolean>(() => {
    const saved = readJson<{ skipNoisy?: boolean }>(STORAGE_KEYS.UI_STATE, {});
    return typeof saved.skipNoisy === 'boolean' ? saved.skipNoisy : true;
  });
  const [dragActive, setDragActive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [progress, setProgress] = useState<{ done: number; total: number; file: string } | null>(null);
  const [summary, setSummary] = useState('');

  const folderInputRef = useRef<HTMLInputElement>(null);
  const filesInputRef = useRef<HTMLInputElement>(null);
  const [favorites, setFavorites] = useState<string[]>(() => listFavoriteProjects());
  const favSet = new Set(favorites);
  const vaults = [...listVaults()].sort((a, b) => {
    const af = favSet.has(a.name) ? 1 : 0;
    const bf = favSet.has(b.name) ? 1 : 0;
    return bf - af;
  });

  const handleToggleFav = (projectName: string) => {
    setFavorites(toggleFavoriteProject(projectName));
  };

  const toggleSkipNoisy = (checked: boolean) => {
    setSkipNoisy(checked);
    const prev = readJson<Record<string, unknown>>(STORAGE_KEYS.UI_STATE, {});
    writeJson(STORAGE_KEYS.UI_STATE, { ...prev, skipNoisy: checked });
  };

  const runFolderImport = async (
    suggestedName: string,
    entries: Array<{ relPath: string; file: File }>
  ) => {
    if (entries.length === 0) {
      setError('No files found in the selected folder.');
      return;
    }
    setError('');
    setSummary('');
    setBusy(true);
    try {
      const cleaned = (name.trim() || suggestedName || `Project-${Date.now()}`)
        .replace(/[^a-zA-Z0-9._ -]/g, '_')
        .trim();
      const safeName = (/^[a-zA-Z0-9]/.test(cleaned) ? cleaned : `Project-${cleaned}`).slice(0, 60);
      const exists = listVaults().some((v) => v.name === safeName);
      if (!exists) {
        await createVault(
          safeName,
          desc.trim() || `Imported from File Explorer (${entries.length} files)`
        );
      }
      const res = await importFilesToVault(safeName, entries, {
        skipNoisyDirs: skipNoisy,
        onProgress: (done, total, currentName) => setProgress({ done, total, file: currentName }),
      });
      setName('');
      setDesc('');
      const msg =
        res.skipped > 0
          ? `Stored '${safeName}': ${res.imported} encrypted, ${res.skipped} skipped (node_modules/.git/dist)`
          : `Stored '${safeName}': ${res.imported} file(s) encrypted with AES-256-GCM.`;
      setSummary(
        res.failed.length > 0 ? `${msg} · ${res.failed.length} failed (over 25 MiB or unsafe path).` : msg
      );
      await onMutated?.(msg);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  const handleFolderPicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fl = e.target.files;
    if (!fl || fl.length === 0) return;
    const { rootFolderName, files } = fromFolderFileList(fl);
    e.target.value = '';
    await runFolderImport(rootFolderName ?? 'Imported-Project', files);
  };

  const handleFilesPicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fl = e.target.files;
    if (!fl || fl.length === 0) return;
    const files = Array.from(fl).map((file) => ({ relPath: file.name, file }));
    e.target.value = '';
    await runFolderImport(name.trim() || 'Stored-Files', files);
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    if (busy) return;
    const { rootFolderName, files } = await readDroppedEntries(e.dataTransfer);
    await runFolderImport(rootFolderName ?? 'Dropped-Project', files);
  };

  const handleCreateEmpty = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || busy) return;
    setError('');
    setBusy(true);
    try {
      await onCreateProject(name.trim(), desc.trim());
      setName('');
      setDesc('');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-7 animate-oten-fade">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-[#FAFAFA]">Projects</h1>
        <p className="mt-1 text-sm text-[#A1A1AA]">
          Store existing project folders directly from Windows File Explorer. Every file is encrypted individually and keeps its folder structure.
        </p>
      </div>

      {/* Hidden real File Explorer pickers */}
      <input
        ref={folderInputRef}
        type="file"
        multiple
        onChange={(e) => void handleFolderPicked(e)}
        className="hidden"
        {...({ webkitdirectory: '', directory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
      />
      <input
        ref={filesInputRef}
        type="file"
        multiple
        onChange={(e) => void handleFilesPicked(e)}
        className="hidden"
      />

      {/* Primary File Explorer Drop Zone & Import */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!dragActive) setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => void handleDrop(e)}
        className={`rounded-2xl border border-dashed p-8 text-center transition-colors ${
          dragActive
            ? 'border-[#FAFAFA] bg-white/[0.06]'
            : 'border-white/20 bg-[#101013] hover:border-white/35'
        }`}
      >
        <FolderInput className="h-8 w-8 text-[#FAFAFA] mx-auto mb-3" />
        <h2 className="text-base font-semibold text-[#FAFAFA]">
          Drop a project folder from File Explorer
        </h2>
        <p className="mt-1.5 text-xs text-[#A1A1AA] max-w-md mx-auto">
          OTen encrypts every file locally in your encrypted IndexedDB vault (up to 25 MiB per file) and preserves all subfolder paths.
        </p>

        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            disabled={busy}
            onClick={() => folderInputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-lg bg-[#FAFAFA] text-[#09090B] px-5 py-2.5 text-sm font-semibold hover:bg-[#E4E4E7] disabled:opacity-40 transition-colors"
          >
            <FolderInput className="h-4 w-4" />
            Import Folder from Explorer
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => filesInputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-lg border border-white/15 text-[#FAFAFA] px-4 py-2.5 text-sm font-medium hover:border-white/35 disabled:opacity-40 transition-colors"
          >
            <Upload className="h-4 w-4" />
            Import Files
          </button>
        </div>

        <label className="mt-4 inline-flex items-center gap-2 text-xs text-[#A1A1AA] cursor-pointer select-none">
          <input
            type="checkbox"
            checked={skipNoisy}
            onChange={(e) => toggleSkipNoisy(e.target.checked)}
            className="accent-[#FAFAFA]"
          />
          Skip heavy build folders (node_modules, .git, dist, build)
        </label>

        {progress && (
          <div className="mt-5 max-w-md mx-auto text-left space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-mono text-[#A1A1AA] tabular-nums">
              <span>Encrypting &amp; auto-saving {progress.done}/{progress.total}</span>
              <span className="truncate max-w-[240px]">{progress.file}</span>
            </div>
            <div className="h-1.5 w-full bg-white/10 rounded-full overflow-hidden">
              <div
                className="h-full bg-[#FAFAFA] transition-all duration-150"
                style={{ width: `${progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0}%` }}
              />
            </div>
          </div>
        )}

        {summary && <p className="mt-4 text-xs text-[#FAFAFA]">{summary}</p>}
        {error && <p className="mt-4 text-xs text-[#FAFAFA] underline underline-offset-4">{error}</p>}
      </div>

      {/* Stored Projects Grid — Always lists ALL saved projects */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[#FAFAFA]">
            All Projects ({vaults.length})
          </h2>
          <span className="text-xs text-[#71717A]">Auto-saved locally</span>
        </div>

        {vaults.length === 0 ? (
          <div className="noir-panel rounded-xl p-10 text-center">
            <FolderKanban className="h-6 w-6 text-[#52525B] mx-auto mb-2.5" />
            <p className="text-sm text-[#E4E4E7]">Your encrypted locker is empty</p>
            <p className="text-xs text-[#71717A] mt-1">Select a folder above to lock your first project inside OTen.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {vaults.map((v) => {
              const isFav = favSet.has(v.name);
              return (
              <div key={v.id} className="noir-panel rounded-xl p-5 flex flex-col justify-between gap-5">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenVault(v.name)}
                      className="text-left text-base font-semibold text-[#FAFAFA] hover:underline underline-offset-4 truncate min-w-0"
                    >
                      {v.name}
                    </button>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleToggleFav(v.name)}
                        className={`p-0.5 transition-colors ${
                          isFav ? 'text-[#FAFAFA]' : 'text-[#52525B] hover:text-[#A1A1AA]'
                        }`}
                        aria-label={isFav ? `Unpin project ${v.name}` : `Pin project ${v.name}`}
                      >
                        <Star className={`h-4 w-4 ${isFav ? 'fill-[#FAFAFA]' : ''}`} />
                      </button>
                      <span className="font-mono text-[11px] text-[#71717A]">#{v.id.slice(0, 6)}</span>
                    </div>
                  </div>
                  <p className="mt-1.5 text-xs text-[#A1A1AA] line-clamp-2">{v.description}</p>
                  <div className="mt-4 flex items-center gap-3 text-xs text-[#71717A] font-mono tabular-nums">
                    <span>{v.fileCount} file{v.fileCount === 1 ? '' : 's'}</span>
                    <span>·</span>
                    <span>{formatBytes(v.totalPlainBytes)}</span>
                    <span>·</span>
                    <span>{v.updatedAt.slice(0, 10)}</span>
                  </div>
                </div>
                <div className="flex items-center justify-between pt-3 border-t border-white/[0.06]">
                  <button
                    type="button"
                    onClick={() => onOpenVault(v.name)}
                    className="text-xs font-medium text-[#FAFAFA] hover:underline underline-offset-4"
                  >
                    Open Stored Files
                  </button>
                  <button
                    type="button"
                    onClick={() => onRequestDeleteProject(v.name)}
                    className="text-[#71717A] hover:text-[#FAFAFA] transition-colors p-1"
                    aria-label={`Delete project ${v.name}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Optional Empty Vault Creator */}
      <form onSubmit={(e) => void handleCreateEmpty(e)} className="noir-panel rounded-xl p-5">
        <p className="text-xs text-[#71717A] mb-3">Optional: create an empty vault container or pre-name your next import</p>
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Custom vault name (optional)"
            className="noir-input md:col-span-4 rounded-lg px-3.5 py-2 text-sm"
          />
          <input
            type="text"
            value={desc}
            onChange={(e) => setDesc(e.target.value)}
            placeholder="Description (optional)"
            className="noir-input md:col-span-6 rounded-lg px-3.5 py-2 text-sm"
          />
          <button
            type="submit"
            disabled={busy || !name.trim()}
            className="md:col-span-2 inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/15 text-[#E4E4E7] px-3 py-2 text-xs font-medium hover:border-white/35 disabled:opacity-35 transition-colors whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            Empty Vault
          </button>
        </div>
      </form>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Encrypted Vault — Browse Stored Folders, Add More, Decrypt & Export Back
// ---------------------------------------------------------------------------

interface VaultProps {
  selectedVault: string;
  onSelectVault: (name: string) => void;
  onMutated: (message: string) => Promise<void>;
  onRequestDeleteItem: (vault: string, item: string) => void;
  onNavigateProjects: () => void;
  focusFile?: string | null;
  onFocusFileHandled?: () => void;
}

export function VaultView({
  selectedVault,
  onSelectVault,
  onMutated,
  onRequestDeleteItem,
  onNavigateProjects,
  focusFile,
  onFocusFileHandled,
}: VaultProps) {
  const vaults = listVaults();
  const activeVault = vaults.some((v) => v.name === selectedVault)
    ? selectedVault
    : vaults[0]?.name ?? '';
  const allItems = activeVault ? listVaultItems(activeVault) : [];

  const [query, setQuery] = useState('');
  const [decryptedView, setDecryptedView] = useState<{
    name: string;
    text: string;
    sha256: string;
    isBinary: boolean;
  } | null>(null);
  const [revealText, setRevealText] = useState(true);
  const [error, setError] = useState('');
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [busy, setBusy] = useState(false);

  const fileRef = useRef<HTMLInputElement>(null);
  const folderRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!focusFile) return;
    setQuery(focusFile);
    onFocusFileHandled?.();
  }, [focusFile, onFocusFileHandled]);

  if (vaults.length === 0) {
    return (
      <div className="space-y-6 animate-oten-fade">
        <h1 className="text-2xl font-semibold tracking-tight text-[#FAFAFA]">Encrypted Vault</h1>
        <div className="noir-panel rounded-xl p-12 text-center">
          <FileLock2 className="h-7 w-7 text-[#52525B] mx-auto mb-3" />
          <p className="text-sm text-[#E4E4E7]">No stored projects yet</p>
          <p className="text-xs text-[#71717A] mt-1">
            Import a folder from File Explorer inside Projects to encrypt and store it here.
          </p>
          <button
            type="button"
            onClick={onNavigateProjects}
            className="mt-4 px-4 py-2 text-xs font-semibold rounded-lg bg-[#FAFAFA] text-[#09090B] hover:bg-[#E4E4E7] transition-colors"
          >
            Import from Explorer
          </button>
        </div>
      </div>
    );
  }

  const visibleItems = query.trim()
    ? allItems.filter((it) => it.name.toLowerCase().includes(query.trim().toLowerCase()))
    : allItems;

  const totalSize = allItems.reduce((s, it) => s + it.sizeBytes, 0);

  const handleImportFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fl = e.target.files;
    if (!fl || fl.length === 0 || !activeVault) return;
    const entries = Array.from(fl).map((file) => ({ relPath: file.name, file }));
    e.target.value = '';
    setError('');
    setBusy(true);
    try {
      const res = await importFilesToVault(activeVault, entries, {
        skipNoisyDirs: false,
        onProgress: (done, total) => setProgress({ done, total }),
      });
      await onMutated(`Added ${res.imported} encrypted file(s) to '${activeVault}'.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  const handleImportFolder = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fl = e.target.files;
    if (!fl || fl.length === 0 || !activeVault) return;
    const { rootFolderName, files } = fromFolderFileList(fl);
    e.target.value = '';
    const prefixed = rootFolderName
      ? files.map((f) => ({ file: f.file, relPath: `${rootFolderName}/${f.relPath}` }))
      : files;
    setError('');
    setBusy(true);
    try {
      const res = await importFilesToVault(activeVault, prefixed, {
        skipNoisyDirs: true,
        onProgress: (done, total) => setProgress({ done, total }),
      });
      await onMutated(`Imported folder into '${activeVault}': ${res.imported} file(s) sealed.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  const handleOpenItem = async (filePath: string) => {
    setError('');
    try {
      const res = await readVaultItem(activeVault, filePath);
      const isBinary =
        !res.item.mimeType.startsWith('text/') &&
        !/\.(txt|md|json|js|ts|tsx|jsx|css|html|xml|yml|yaml|env|ini|cfg|sql|py|cpp|hpp|h|c|rs|go|sh|ps1|cmd|csv|svg)$/i.test(
          filePath
        );
      setDecryptedView({
        name: res.item.name,
        text: isBinary
          ? `Binary file (${formatBytes(res.item.sizeBytes)} · ${res.item.mimeType || 'application/octet-stream'}). Use Download to save it back to File Explorer.`
          : res.text,
        sha256: res.item.sha256Plain,
        isBinary,
      });
      setRevealText(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDownloadItem = async (filePath: string) => {
    setError('');
    try {
      const res = await readVaultItem(activeVault, filePath);
      const leaf = filePath.split('/').pop() ?? filePath;
      downloadLocalFile(leaf, res.data, res.item.mimeType || 'application/octet-stream');
      await onMutated(`Re-downloaded '${leaf}' from OTen.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleExportWholeProject = async () => {
    setError('');
    setBusy(true);
    try {
      const targetRoot = await pickDirectoryHandle();
      if (!targetRoot) {
        setError('Folder export requires Microsoft Edge or Chrome. Use individual Download buttons otherwise.');
        return;
      }
      const projectDir = await targetRoot.getDirectoryHandle(activeVault, { create: true });
      for (let i = 0; i < allItems.length; i++) {
        const item = allItems[i];
        setProgress({ done: i, total: allItems.length });
        const { data } = await readVaultItem(activeVault, item.name);
        const parts = item.name.split('/');
        const leaf = parts.pop()!;
        let cursor: DirHandle = projectDir;
        for (const folder of parts) {
          cursor = await cursor.getDirectoryHandle(folder, { create: true });
        }
        const fh = await cursor.getFileHandle(leaf, { create: true });
        const writable = await fh.createWritable();
        await writable.write(data);
        await writable.close();
      }
      await onMutated(`Exported decrypted '${activeVault}' (${allItems.length} files) to Explorer.`);
    } catch (err) {
      if ((err as { name?: string })?.name !== 'AbortError') {
        setError(err instanceof Error ? err.message : String(err));
      }
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  return (
    <div className="space-y-6 animate-oten-fade">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#FAFAFA]">Encrypted Vault</h1>
          <p className="mt-1 text-sm text-[#A1A1AA]">
            {allItems.length} stored file(s) · {formatBytes(totalSize)} auto-saved inside <span className="text-[#FAFAFA]">{activeVault}</span> · Click any file to open or re-install
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <select
            value={activeVault}
            onChange={(e) => {
              onSelectVault(e.target.value);
              setDecryptedView(null);
              setQuery('');
            }}
            className="noir-input rounded-lg px-3 py-2 text-sm"
            aria-label="Select project vault"
          >
            {vaults.map((v) => (
              <option key={v.id} value={v.name}>
                {v.name} ({v.fileCount})
              </option>
            ))}
          </select>

          <input ref={folderRef} type="file" multiple onChange={(e) => void handleImportFolder(e)} className="hidden"
            {...({ webkitdirectory: '', directory: '' } as React.InputHTMLAttributes<HTMLInputElement>)} />
          <input ref={fileRef} type="file" multiple onChange={(e) => void handleImportFiles(e)} className="hidden" />

          <button
            type="button"
            disabled={busy}
            onClick={() => folderRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#FAFAFA] text-[#09090B] px-3.5 py-2 text-xs font-semibold hover:bg-[#E4E4E7] disabled:opacity-40 transition-colors whitespace-nowrap"
          >
            <FolderInput className="h-3.5 w-3.5" />
            Add Folder
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 text-[#E4E4E7] px-3.5 py-2 text-xs font-medium hover:border-white/35 disabled:opacity-40 transition-colors whitespace-nowrap"
          >
            <Upload className="h-3.5 w-3.5" />
            Add Files
          </button>
          {allItems.length > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleExportWholeProject()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 text-[#E4E4E7] px-3.5 py-2 text-xs font-medium hover:border-white/35 disabled:opacity-40 transition-colors whitespace-nowrap"
            >
              <FolderOutput className="h-3.5 w-3.5" />
              Export to Explorer
            </button>
          )}
        </div>
      </div>

      {progress && (
        <div className="noir-panel rounded-lg px-4 py-3 text-xs font-mono text-[#A1A1AA] tabular-nums">
          Processing {progress.done}/{progress.total} files...
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-white/25 bg-white/[0.04] px-4 py-3 text-xs text-[#FAFAFA]">
          {error}
        </div>
      )}

      <div className="noir-panel rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-white/[0.06] flex items-center gap-3">
          <Search className="h-4 w-4 text-[#71717A] shrink-0" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter stored files and folder paths..."
            className="flex-1 bg-transparent text-sm text-[#FAFAFA] outline-none border-none placeholder:text-[#52525B]"
          />
          <span className="text-xs font-mono text-[#71717A] tabular-nums shrink-0">
            {visibleItems.length}/{allItems.length}
          </span>
        </div>

        {visibleItems.length === 0 ? (
          <div className="py-12 px-6 text-center text-xs text-[#71717A]">
            {allItems.length === 0
              ? 'No files stored yet. Click "Add Folder" or "Add Files" to import directly from Windows File Explorer.'
              : 'No files match your filter.'}
          </div>
        ) : (
          <div className="divide-y divide-white/[0.06] max-h-[460px] overflow-y-auto noir-scroll">
            {visibleItems.map((item) => {
              const lastSlash = item.name.lastIndexOf('/');
              const dirPart = lastSlash >= 0 ? item.name.slice(0, lastSlash + 1) : '';
              const filePart = lastSlash >= 0 ? item.name.slice(lastSlash + 1) : item.name;
              const isSelected = decryptedView?.name === item.name;
              return (
                <div
                  key={item.id}
                  onClick={() => void handleOpenItem(item.name)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      void handleOpenItem(item.name);
                    }
                  }}
                  className={`px-5 py-3 flex items-center justify-between gap-4 cursor-pointer transition-colors ${
                    isSelected ? 'bg-white/[0.06]' : 'hover:bg-white/[0.03]'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-sm font-mono truncate">
                      <span className="text-[#71717A]">{dirPart}</span>
                      <span className="text-[#FAFAFA]">{filePart}</span>
                    </p>
                    <p className="text-[11px] font-mono text-[#71717A] tabular-nums mt-0.5">
                      {formatBytes(item.sizeBytes)} · sha256 {item.sha256Cipher.slice(0, 14)}...
                    </p>
                  </div>
                  <div
                    className="flex items-center gap-1.5 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => void handleDownloadItem(item.name)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md bg-[#FAFAFA] text-[#09090B] hover:bg-[#E4E4E7] transition-colors whitespace-nowrap"
                      aria-label={`Download or re-install ${item.name}`}
                    >
                      <Download className="h-3.5 w-3.5" />
                      Install
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleOpenItem(item.name)}
                      className="px-2.5 py-1.5 text-xs rounded-md border border-white/12 text-[#E4E4E7] hover:border-white/30 transition-colors"
                    >
                      Open
                    </button>
                    <button
                      type="button"
                      onClick={() => onRequestDeleteItem(activeVault, item.name)}
                      className="p-1.5 text-[#71717A] hover:text-[#FAFAFA] transition-colors"
                      aria-label={`Delete ${item.name}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {decryptedView && (
        <div className="noir-panel rounded-xl p-5 animate-oten-fade">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold font-mono text-[#FAFAFA] truncate">
                {decryptedView.name}
              </p>
              <p className="text-[11px] font-mono text-[#71717A] truncate">
                SHA-256 verified · {decryptedView.sha256}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              <button
                type="button"
                onClick={() => void handleDownloadItem(decryptedView.name)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md bg-[#FAFAFA] text-[#09090B] hover:bg-[#E4E4E7] transition-colors whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                Download / Re-install
              </button>
              {!decryptedView.isBinary && (
                <button
                  type="button"
                  onClick={() => setRevealText((r) => !r)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-md border border-white/12 text-[#D4D4D8] hover:text-white"
                >
                  {revealText ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  {revealText ? 'Hide' : 'Reveal'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setDecryptedView(null)}
                className="px-2.5 py-1.5 text-xs rounded-md border border-white/12 text-[#D4D4D8] hover:text-white"
              >
                Close
              </button>
            </div>
          </div>
          <pre className="bg-[#08080A] border border-white/10 rounded-lg p-4 text-xs font-mono text-[#F4F4F5] whitespace-pre-wrap break-words max-h-72 overflow-y-auto noir-scroll">
            {revealText ? decryptedView.text : '••••••••••••••••••••••••••••••••'}
          </pre>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// File Integrity Checker
// ---------------------------------------------------------------------------

interface IntegrityProps {
  onMutated: (msg: string) => Promise<void>;
  onRequestTamperTest: (vault: string, file: string) => void;
}

export function IntegrityView({ onMutated, onRequestTamperTest }: IntegrityProps) {
  const [report, setReport] = useState<IntegrityCheckResult | null>(null);
  const [busy, setBusy] = useState(false);
  const vaults = listVaults();
  const firstFile = vaults
    .map((v) => ({ vault: v.name, items: listVaultItems(v.name) }))
    .find((x) => x.items.length > 0);

  const handleBaseline = async () => {
    setBusy(true);
    try {
      const base = await recordBaseline();
      setReport(await verifyIntegrity());
      await onMutated(`Baseline recorded (${Object.keys(base.entries).length} files).`);
    } finally {
      setBusy(false);
    }
  };

  const handleScan = async () => {
    setBusy(true);
    try {
      setReport(await verifyIntegrity());
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6 animate-oten-fade">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#FAFAFA]">Integrity Checker</h1>
          <p className="mt-1 text-sm text-[#A1A1AA]">
            Detect modified, missing, or corrupted ciphertext using SHA-256 baseline digests.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleBaseline()}
            className="px-4 py-2 text-xs font-medium rounded-lg border border-white/12 text-[#E4E4E7] hover:border-white/30 transition-colors whitespace-nowrap"
          >
            Record Baseline
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleScan()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#FAFAFA] text-[#09090B] hover:bg-[#E4E4E7] transition-colors whitespace-nowrap"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Verify Now
          </button>
        </div>
      </div>

      {!report ? (
        <div className="noir-panel rounded-xl p-12 text-center">
          <ShieldCheck className="h-7 w-7 text-[#52525B] mx-auto mb-3" />
          <p className="text-sm text-[#E4E4E7]">Run a baseline or verification scan</p>
          <p className="text-xs text-[#71717A] mt-1">
            OTen compares live SHA-256 ciphertext hashes against your recorded snapshot.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="noir-panel rounded-xl p-4">
              <p className="text-xs text-[#71717A]">Verified Intact</p>
              <p className="mt-1.5 text-2xl font-semibold tabular-nums text-[#FAFAFA]">{report.verified.length}</p>
            </div>
            <div className="noir-panel rounded-xl p-4">
              <p className="text-xs text-[#71717A]">Corrupted Live</p>
              <p className="mt-1.5 text-2xl font-semibold tabular-nums text-[#FAFAFA]">{report.corruptedLive.length}</p>
            </div>
            <div className="noir-panel rounded-xl p-4">
              <p className="text-xs text-[#71717A]">Modified</p>
              <p className="mt-1.5 text-2xl font-semibold tabular-nums text-[#FAFAFA]">{report.modified.length}</p>
            </div>
            <div className="noir-panel rounded-xl p-4">
              <p className="text-xs text-[#71717A]">Missing / Added</p>
              <p className="mt-1.5 text-2xl font-semibold tabular-nums text-[#FAFAFA]">
                {report.missing.length} / {report.added.length}
              </p>
            </div>
          </div>

          <div className="noir-panel rounded-xl p-6 space-y-2.5 text-xs font-mono max-h-80 overflow-y-auto noir-scroll">
            {report.corruptedLive.map((p) => (
              <div key={`c-${p}`} className="text-[#FAFAFA]">CORRUPTED · {p}</div>
            ))}
            {report.modified.map((p) => (
              <div key={`m-${p}`} className="text-[#FAFAFA]">MODIFIED · {p}</div>
            ))}
            {report.missing.map((p) => (
              <div key={`x-${p}`} className="text-[#D4D4D8]">MISSING · {p}</div>
            ))}
            {report.added.map((p) => (
              <div key={`a-${p}`} className="text-[#A1A1AA]">ADDED · {p}</div>
            ))}
            {report.verified.map((p) => (
              <div key={`v-${p}`} className="text-[#71717A]">INTACT · {p}</div>
            ))}
            {report.verified.length === 0 &&
              report.modified.length === 0 &&
              report.corruptedLive.length === 0 &&
              report.added.length === 0 &&
              report.missing.length === 0 && (
                <p className="text-[#71717A]">No sealed files found in scope.</p>
              )}
          </div>
        </div>
      )}

      {firstFile && (
        <div className="noir-panel rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-[#FAFAFA]">Tamper Detection Drill</p>
            <p className="text-xs text-[#A1A1AA] mt-0.5">
              Flip 1 bit in <span className="font-mono text-[#FAFAFA]">{firstFile.vault}/{firstFile.items[0].name}</span> to verify OTen rejects corrupted files and lets you recover from Backup.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onRequestTamperTest(firstFile.vault, firstFile.items[0].name)}
            className="px-3.5 py-2 text-xs font-medium rounded-lg border border-white/15 text-[#E4E4E7] hover:border-white/35 transition-colors whitespace-nowrap shrink-0"
          >
            Test Tamper Detection
          </button>
        </div>
      )}
    </div>
  );
}

export { putVaultItem, simulateTamper, utf8Encode };
