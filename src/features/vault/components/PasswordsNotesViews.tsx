/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Pin,
  Plus,
  RefreshCw,
  Search,
  StickyNote,
  Trash2,
} from 'lucide-react';
import {
  generateStrongPassword,
  listNotes,
  listPasswords,
  saveNoteEntry,
  savePasswordEntry,
  toggleNotePin,
  togglePasswordPin,
} from '../core/personalVault';
import { evaluatePassphrase } from '../core/securityCore';
import { EncryptedNote, PasswordEntry } from '../core/types';

// ---------------------------------------------------------------------------
// Password Manager (AES-256-GCM encrypted + CSPRNG Generator)
// ---------------------------------------------------------------------------

interface PasswordsViewProps {
  onMutated: (msg: string) => Promise<void>;
  onRequestDeletePassword: (id: string, title: string) => void;
  focusId?: string | null;
  onFocusHandled?: () => void;
}

export function PasswordsView({
  onMutated,
  onRequestDeletePassword,
  focusId,
  onFocusHandled,
}: PasswordsViewProps) {
  const [items, setItems] = useState<PasswordEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [editing, setEditing] = useState<PasswordEntry | null>(null);
  const [showForm, setShowForm] = useState(false);

  // Form fields
  const [title, setTitle] = useState('');
  const [username, setUsername] = useState('');
  const [url, setUrl] = useState('');
  const [password, setPassword] = useState('');
  const [notes, setNotes] = useState('');
  const [genLength, setGenLength] = useState(20);
  const [genSymbols, setGenSymbols] = useState(true);
  const [showFormPass, setShowFormPass] = useState(false);
  const [saving, setSaving] = useState(false);

  const reload = async () => {
    setLoading(true);
    try {
      setItems(await listPasswords());
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void reload();
  }, []);

  useEffect(() => {
    if (!focusId || items.length === 0) return;
    const target = items.find((i) => i.id === focusId);
    if (target) {
      setRevealedIds((prev) => ({ ...prev, [target.id]: true }));
      setQuery(target.title);
      onFocusHandled?.();
    }
  }, [focusId, items, onFocusHandled]);

  const openNewForm = () => {
    setEditing(null);
    setTitle('');
    setUsername('');
    setUrl('');
    setPassword(generateStrongPassword({ length: genLength, upper: true, lower: true, digits: true, symbols: genSymbols }));
    setNotes('');
    setShowFormPass(true);
    setShowForm(true);
  };

  const openEditForm = (entry: PasswordEntry) => {
    setEditing(entry);
    setTitle(entry.title);
    setUsername(entry.username);
    setUrl(entry.url);
    setPassword(entry.password);
    setNotes(entry.notes);
    setShowFormPass(false);
    setShowForm(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !password) return;
    setSaving(true);
    try {
      await savePasswordEntry({
        id: editing?.id,
        title,
        username,
        url,
        password,
        notes,
        pinned: editing?.pinned,
      });
      setShowForm(false);
      await reload();
      await onMutated(editing ? `Updated password '${title.trim()}'.` : `Saved encrypted password '${title.trim()}'.`);
    } finally {
      setSaving(false);
    }
  };

  const handleCopy = async (text: string, key: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
      await onMutated(`Copied ${label} to clipboard.`);
    } catch {
      // Clipboard blocked in rare iframe contexts.
    }
  };

  const filtered = query.trim()
    ? items.filter((it) => {
        const q = query.trim().toLowerCase();
        return (
          it.title.toLowerCase().includes(q) ||
          it.username.toLowerCase().includes(q) ||
          it.url.toLowerCase().includes(q)
        );
      })
    : items;

  const strength = evaluatePassphrase(password);

  return (
    <div className="space-y-6 animate-oten-fade">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#FAFAFA]">Password Manager</h1>
          <p className="mt-1 text-sm text-[#A1A1AA]">
            {items.length} encrypted credential(s) · AES-256-GCM auto-saved locally
          </p>
        </div>
        <button
          type="button"
          onClick={openNewForm}
          className="inline-flex items-center gap-2 rounded-lg bg-[#FAFAFA] text-[#09090B] px-4 py-2 text-xs font-semibold hover:bg-[#E4E4E7] transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="h-3.5 w-3.5" />
          Add Password
        </button>
      </div>

      {showForm && (
        <form onSubmit={(e) => void handleSave(e)} className="noir-panel rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#FAFAFA]">
              {editing ? `Edit "${editing.title}"` : 'New Encrypted Password'}
            </h2>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="text-xs text-[#71717A] hover:text-[#FAFAFA]"
            >
              Cancel
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Site or app name (e.g. GitHub)"
              className="noir-input rounded-lg px-3.5 py-2.5 text-sm"
              required
              autoFocus
            />
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Username or email"
              className="noir-input rounded-lg px-3.5 py-2.5 text-sm"
            />
            <input
              type="text"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="Website URL (optional)"
              className="noir-input rounded-lg px-3.5 py-2.5 text-sm md:col-span-2"
            />
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <input
                  type={showFormPass ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Password"
                  className="noir-input w-full rounded-lg pl-3.5 pr-10 py-2.5 text-sm font-mono"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowFormPass((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#71717A] hover:text-[#FAFAFA]"
                  aria-label="Toggle password visibility"
                >
                  {showFormPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <button
                type="button"
                onClick={() =>
                  setPassword(
                    generateStrongPassword({
                      length: genLength,
                      upper: true,
                      lower: true,
                      digits: true,
                      symbols: genSymbols,
                    })
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3.5 py-2.5 text-xs text-[#FAFAFA] hover:border-white/35 transition-colors whitespace-nowrap"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Generate
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs text-[#A1A1AA]">
              <label className="inline-flex items-center gap-2">
                <span>Length</span>
                <input
                  type="range"
                  min={10}
                  max={40}
                  value={genLength}
                  onChange={(e) => setGenLength(Number(e.target.value))}
                  className="accent-[#FAFAFA] w-24"
                />
                <span className="font-mono text-[#FAFAFA] tabular-nums w-6">{genLength}</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={genSymbols}
                  onChange={(e) => setGenSymbols(e.target.checked)}
                  className="accent-[#FAFAFA]"
                />
                Symbols
              </label>
              {password && (
                <span className="font-mono text-[11px] text-[#FAFAFA] ml-auto">
                  Strength: {strength.label}
                </span>
              )}
            </div>
          </div>

          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Private notes (optional)"
            rows={2}
            className="noir-input w-full rounded-lg px-3.5 py-2.5 text-sm resize-none"
          />

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving || !title.trim() || !password}
              className="px-5 py-2 rounded-lg bg-[#FAFAFA] text-[#09090B] text-xs font-semibold hover:bg-[#E4E4E7] disabled:opacity-40 transition-colors"
            >
              {saving ? 'Encrypting...' : editing ? 'Save Changes' : 'Encrypt & Save'}
            </button>
          </div>
        </form>
      )}

      <div className="noir-panel rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-white/[0.06] flex items-center gap-3">
          <Search className="h-4 w-4 text-[#71717A] shrink-0" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search passwords by site, username, or URL..."
            className="flex-1 bg-transparent text-sm text-[#FAFAFA] outline-none border-none placeholder:text-[#52525B]"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="text-xs text-[#71717A] hover:text-[#FAFAFA]"
            >
              Clear
            </button>
          )}
        </div>

        {loading ? (
          <div className="py-12 text-center text-xs text-[#71717A]">Decrypting passwords...</div>
        ) : filtered.length === 0 ? (
          <div className="py-12 px-6 text-center">
            <KeyRound className="h-6 w-6 text-[#52525B] mx-auto mb-2.5" />
            <p className="text-sm text-[#E4E4E7]">
              {items.length === 0 ? 'No saved passwords yet' : 'No matching passwords'}
            </p>
            <p className="text-xs text-[#71717A] mt-1">
              Click Add Password to generate and store an encrypted login.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-white/[0.06]">
            {filtered.map((entry) => {
              const revealed = Boolean(revealedIds[entry.id]);
              return (
                <div
                  key={entry.id}
                  className="px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-white/[0.02]"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openEditForm(entry)}
                        className="text-sm font-semibold text-[#FAFAFA] hover:underline underline-offset-4 truncate"
                      >
                        {entry.title}
                      </button>
                      {entry.pinned && <Pin className="h-3 w-3 text-[#A1A1AA] shrink-0" />}
                    </div>
                    {entry.username && (
                      <p className="text-xs font-mono text-[#A1A1AA] truncate">{entry.username}</p>
                    )}
                    <p className="text-xs font-mono text-[#D4D4D8] truncate">
                      {revealed ? entry.password : '••••••••••••••••'}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                    <button
                      type="button"
                      onClick={() =>
                        setRevealedIds((prev) => ({ ...prev, [entry.id]: !prev[entry.id] }))
                      }
                      className="p-2 rounded-md border border-white/12 text-[#A1A1AA] hover:text-[#FAFAFA] hover:border-white/30 transition-colors"
                      aria-label={revealed ? 'Hide password' : 'Show password'}
                    >
                      {revealed ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                    {entry.username && (
                      <button
                        type="button"
                        onClick={() => void handleCopy(entry.username, `u-${entry.id}`, 'username')}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-md border border-white/12 text-[#E4E4E7] hover:border-white/30 transition-colors"
                      >
                        {copiedKey === `u-${entry.id}` ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                        User
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleCopy(entry.password, `p-${entry.id}`, 'password')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md bg-[#FAFAFA] text-[#09090B] hover:bg-[#E4E4E7] transition-colors"
                    >
                      {copiedKey === `p-${entry.id}` ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      Copy
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        togglePasswordPin(entry.id);
                        void reload();
                      }}
                      className={`p-2 rounded-md transition-colors ${
                        entry.pinned ? 'text-[#FAFAFA]' : 'text-[#71717A] hover:text-[#FAFAFA]'
                      }`}
                      aria-label={entry.pinned ? 'Unpin password' : 'Pin password'}
                    >
                      <Pin className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onRequestDeletePassword(entry.id, entry.title)}
                      className="p-2 text-[#71717A] hover:text-[#FAFAFA] transition-colors"
                      aria-label={`Delete ${entry.title}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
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
// Encrypted Notes (AES-256-GCM + Auto-Save)
// ---------------------------------------------------------------------------

interface NotesViewProps {
  onMutated: (msg: string) => Promise<void>;
  onRequestDeleteNote: (id: string, title: string) => void;
  focusId?: string | null;
  onFocusHandled?: () => void;
}

export function NotesView({
  onMutated,
  onRequestDeleteNote,
  focusId,
  onFocusHandled,
}: NotesViewProps) {
  const [notes, setNotes] = useState<EncryptedNote[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftBody, setDraftBody] = useState('');
  const [query, setQuery] = useState('');
  const [saveLabel, setSaveLabel] = useState('Auto-saved');
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(true);
  const dirtyRef = useRef(false);
  const timerRef = useRef<number | null>(null);

  const loadAll = async (preferredId?: string | null) => {
    setLoading(true);
    try {
      const list = await listNotes();
      setNotes(list);
      const target =
        (preferredId && list.find((n) => n.id === preferredId)) ||
        (selectedId && list.find((n) => n.id === selectedId)) ||
        list[0] ||
        null;
      if (target) {
        setSelectedId(target.id);
        setDraftTitle(target.title);
        setDraftBody(target.body);
      } else {
        setSelectedId(null);
        setDraftTitle('');
        setDraftBody('');
      }
      dirtyRef.current = false;
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll(focusId);
    if (focusId) onFocusHandled?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusId]);

  const flushSave = async (id: string, title: string, body: string) => {
    setSaveLabel('Encrypting...');
    const saved = await saveNoteEntry({ id, title, body });
    setNotes((prev) => {
      const exists = prev.some((n) => n.id === saved.id);
      const next = exists ? prev.map((n) => (n.id === saved.id ? saved : n)) : [saved, ...prev];
      return next.sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return b.updatedAt.localeCompare(a.updatedAt);
      });
    });
    dirtyRef.current = false;
    setSaveLabel('Auto-saved');
  };

  useEffect(() => {
    if (!selectedId || !dirtyRef.current) return;
    setSaveLabel('Saving...');
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      void flushSave(selectedId, draftTitle, draftBody);
    }, 600);
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, [draftTitle, draftBody, selectedId]);

  const handleCreateNote = async () => {
    if (selectedId && dirtyRef.current) {
      await flushSave(selectedId, draftTitle, draftBody);
    }
    const created = await saveNoteEntry({ title: 'Untitled Note', body: '' });
    setNotes((prev) => [created, ...prev]);
    setSelectedId(created.id);
    setDraftTitle(created.title);
    setDraftBody('');
    dirtyRef.current = false;
    setSaveLabel('Auto-saved');
    await onMutated('Created new encrypted note.');
  };

  const handleSelectNote = async (note: EncryptedNote) => {
    if (note.id === selectedId) return;
    if (selectedId && dirtyRef.current) {
      await flushSave(selectedId, draftTitle, draftBody);
    }
    setSelectedId(note.id);
    setDraftTitle(note.title);
    setDraftBody(note.body);
    dirtyRef.current = false;
    setSaveLabel('Auto-saved');
  };

  const handleCopyBody = async () => {
    try {
      await navigator.clipboard.writeText(draftBody);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
      await onMutated('Note copied to clipboard.');
    } catch {
      // Ignore clipboard denial.
    }
  };

  const visibleNotes = query.trim()
    ? notes.filter((n) => {
        const q = query.trim().toLowerCase();
        return n.title.toLowerCase().includes(q) || n.body.toLowerCase().includes(q);
      })
    : notes;

  const activeNote = notes.find((n) => n.id === selectedId) ?? null;

  return (
    <div className="space-y-6 animate-oten-fade">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#FAFAFA]">Encrypted Notes</h1>
          <p className="mt-1 text-sm text-[#A1A1AA]">
            {notes.length} private note(s) · Encrypted with AES-256-GCM and auto-saved as you type
          </p>
        </div>
        <button
          type="button"
          onClick={() => void handleCreateNote()}
          className="inline-flex items-center gap-2 rounded-lg bg-[#FAFAFA] text-[#09090B] px-4 py-2 text-xs font-semibold hover:bg-[#E4E4E7] transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="h-3.5 w-3.5" />
          New Note
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-4 noir-panel rounded-xl overflow-hidden flex flex-col">
          <div className="px-3.5 py-2.5 border-b border-white/[0.06] flex items-center gap-2.5">
            <Search className="h-3.5 w-3.5 text-[#71717A] shrink-0" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search notes..."
              className="flex-1 bg-transparent text-xs text-[#FAFAFA] outline-none border-none placeholder:text-[#52525B]"
            />
          </div>

          {loading ? (
            <div className="py-10 text-center text-xs text-[#71717A]">Decrypting notes...</div>
          ) : visibleNotes.length === 0 ? (
            <div className="py-10 px-5 text-center">
              <StickyNote className="h-5 w-5 text-[#52525B] mx-auto mb-2" />
              <p className="text-xs text-[#71717A]">
                {notes.length === 0 ? 'Create your first encrypted note.' : 'No matching notes.'}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-white/[0.06] max-h-[460px] overflow-y-auto noir-scroll">
              {visibleNotes.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => void handleSelectNote(n)}
                  className={`w-full text-left px-4 py-3 transition-colors ${
                    n.id === selectedId ? 'bg-white/[0.07]' : 'hover:bg-white/[0.03]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-[#FAFAFA] truncate">{n.title}</span>
                    {n.pinned && <Pin className="h-3 w-3 text-[#A1A1AA] shrink-0" />}
                  </div>
                  <p className="mt-1 text-xs text-[#71717A] truncate">
                    {n.body.trim() || 'Empty note'}
                  </p>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-8 noir-panel rounded-xl p-5 flex flex-col min-h-[420px]">
          {!activeNote ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-12">
              <StickyNote className="h-7 w-7 text-[#52525B] mb-2.5" />
              <p className="text-sm text-[#E4E4E7]">Select or create a note</p>
              <p className="text-xs text-[#71717A] mt-1">
                Store API keys, recovery notes, links, or private drafts safely.
              </p>
            </div>
          ) : (
            <div className="flex-1 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-3 pb-3 border-b border-white/[0.06]">
                <input
                  type="text"
                  value={draftTitle}
                  onChange={(e) => {
                    dirtyRef.current = true;
                    setDraftTitle(e.target.value);
                  }}
                  placeholder="Note title"
                  className="flex-1 bg-transparent text-lg font-semibold text-[#FAFAFA] outline-none border-none placeholder:text-[#52525B]"
                />
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-[11px] font-mono text-[#71717A] mr-1 hidden sm:inline">
                    {saveLabel}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopyBody()}
                    className="p-1.5 rounded-md border border-white/12 text-[#A1A1AA] hover:text-[#FAFAFA]"
                    aria-label="Copy note"
                  >
                    {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      toggleNotePin(activeNote.id);
                      void loadAll(activeNote.id);
                    }}
                    className={`p-1.5 rounded-md border border-white/12 transition-colors ${
                      activeNote.pinned ? 'text-[#FAFAFA]' : 'text-[#71717A] hover:text-[#FAFAFA]'
                    }`}
                    aria-label={activeNote.pinned ? 'Unpin note' : 'Pin note'}
                  >
                    <Pin className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onRequestDeleteNote(activeNote.id, activeNote.title)}
                    className="p-1.5 text-[#71717A] hover:text-[#FAFAFA]"
                    aria-label="Delete note"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              <textarea
                value={draftBody}
                onChange={(e) => {
                  dirtyRef.current = true;
                  setDraftBody(e.target.value);
                }}
                placeholder="Write anything private here — auto-encrypted with AES-256-GCM..."
                className="flex-1 w-full bg-transparent text-sm font-mono text-[#F4F4F5] leading-relaxed outline-none border-none resize-none placeholder:text-[#52525B]"
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
