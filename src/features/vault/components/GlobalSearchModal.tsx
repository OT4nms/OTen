/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FileLock2, FolderKanban, KeyRound, Search, Star, StickyNote, X } from 'lucide-react';
import { listFavoriteProjects, listNotes, listPasswords } from '../core/personalVault';
import { listVaultItems, listVaults } from '../core/securityCore';
import { AppView, EncryptedNote, PasswordEntry } from '../core/types';

export interface SearchJumpTarget {
  view: AppView;
  vaultName?: string;
  itemId?: string;
}

interface GlobalSearchModalProps {
  open: boolean;
  onClose: () => void;
  onJump: (target: SearchJumpTarget) => void;
}

interface SearchRow {
  key: string;
  group: 'Project' | 'File' | 'Password' | 'Note';
  title: string;
  subtitle: string;
  starred?: boolean;
  target: SearchJumpTarget;
}

export function GlobalSearchModal({ open, onClose, onJump }: GlobalSearchModalProps) {
  const [query, setQuery] = useState('');
  const [passwords, setPasswords] = useState<PasswordEntry[]>([]);
  const [notes, setNotes] = useState<EncryptedNote[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    window.setTimeout(() => inputRef.current?.focus(), 20);
    let active = true;
    void Promise.all([listPasswords().catch(() => []), listNotes().catch(() => [])]).then(
      ([pws, ns]) => {
        if (!active) return;
        setPasswords(pws);
        setNotes(ns);
      }
    );
    return () => {
      active = false;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const allRows = useMemo<SearchRow[]>(() => {
    const favorites = new Set(listFavoriteProjects());
    const rows: SearchRow[] = [];
    const vaults = listVaults();
    for (const v of vaults) {
      rows.push({
        key: `proj:${v.id}`,
        group: 'Project',
        title: v.name,
        subtitle: `${v.fileCount} file(s) · ${v.description}`,
        starred: favorites.has(v.name),
        target: { view: AppView.Vault, vaultName: v.name },
      });
      for (const it of listVaultItems(v.name)) {
        rows.push({
          key: `file:${v.id}:${it.id}`,
          group: 'File',
          title: it.name,
          subtitle: v.name,
          target: { view: AppView.Vault, vaultName: v.name, itemId: it.name },
        });
      }
    }
    for (const pw of passwords) {
      rows.push({
        key: `pw:${pw.id}`,
        group: 'Password',
        title: pw.title,
        subtitle: pw.username || pw.url || 'Encrypted credential',
        starred: pw.pinned,
        target: { view: AppView.Passwords, itemId: pw.id },
      });
    }
    for (const n of notes) {
      rows.push({
        key: `note:${n.id}`,
        group: 'Note',
        title: n.title,
        subtitle: n.body.trim().slice(0, 72) || 'Encrypted note',
        starred: n.pinned,
        target: { view: AppView.Notes, itemId: n.id },
      });
    }
    return rows;
  }, [passwords, notes]);

  if (!open) return null;

  const q = query.trim().toLowerCase();
  const matches = (q
    ? allRows.filter(
        (r) =>
          r.title.toLowerCase().includes(q) ||
          r.subtitle.toLowerCase().includes(q) ||
          r.group.toLowerCase().includes(q)
      )
    : allRows
  ).slice(0, 30);

  const iconFor = (group: SearchRow['group']) => {
    switch (group) {
      case 'Project':
        return <FolderKanban className="h-4 w-4 text-[#FAFAFA] shrink-0" />;
      case 'File':
        return <FileLock2 className="h-4 w-4 text-[#A1A1AA] shrink-0" />;
      case 'Password':
        return <KeyRound className="h-4 w-4 text-[#FAFAFA] shrink-0" />;
      case 'Note':
        return <StickyNote className="h-4 w-4 text-[#FAFAFA] shrink-0" />;
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 flex items-start justify-center pt-[12vh] px-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl noir-surface rounded-2xl overflow-hidden animate-oten-enter"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3.5 border-b border-white/10 flex items-center gap-3">
          <Search className="h-4 w-4 text-[#A1A1AA] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search projects, files, passwords, and notes..."
            className="flex-1 bg-transparent text-sm text-[#FAFAFA] outline-none border-none placeholder:text-[#71717A]"
          />
          <button
            type="button"
            onClick={onClose}
            className="text-[#71717A] hover:text-[#FAFAFA] p-1"
            aria-label="Close search"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[380px] overflow-y-auto noir-scroll divide-y divide-white/[0.06]">
          {matches.length === 0 ? (
            <p className="py-10 text-center text-xs text-[#71717A]">
              No matches found in your encrypted workspace.
            </p>
          ) : (
            matches.map((row) => (
              <button
                key={row.key}
                type="button"
                onClick={() => {
                  onJump(row.target);
                  onClose();
                }}
                className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-white/[0.05] transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  {iconFor(row.group)}
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="text-sm text-[#FAFAFA] truncate font-medium">{row.title}</p>
                      {row.starred && <Star className="h-3 w-3 text-[#FAFAFA] fill-[#FAFAFA] shrink-0" />}
                    </div>
                    <p className="text-xs text-[#71717A] truncate">{row.subtitle}</p>
                  </div>
                </div>
                <span className="font-mono text-[11px] text-[#71717A] shrink-0">{row.group}</span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
