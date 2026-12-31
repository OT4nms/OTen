/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { sealWithMasterKey, unsealWithMasterKey } from './securityCore';
import { readJson, STORAGE_KEYS, writeJson } from './storage';
import { EncryptedNote, EncryptedSecretRecord, PasswordEntry } from './types';

function makeId(prefix: string): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${prefix}-${hex}`;
}

// ---------------------------------------------------------------------------
// CSPRNG Password Generator
// ---------------------------------------------------------------------------

export function generateStrongPassword(options: {
  length: number;
  upper: boolean;
  lower: boolean;
  digits: boolean;
  symbols: boolean;
}): string {
  let charset = '';
  const pools: string[] = [];
  if (options.lower) {
    const p = 'abcdefghijkmnopqrstuvwxyz';
    charset += p;
    pools.push(p);
  }
  if (options.upper) {
    const p = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
    charset += p;
    pools.push(p);
  }
  if (options.digits) {
    const p = '23456789';
    charset += p;
    pools.push(p);
  }
  if (options.symbols) {
    const p = '!@#$%^&*()-_=+[]{}';
    charset += p;
    pools.push(p);
  }
  if (!charset) {
    charset = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!@#$%&*';
    pools.push('abcdefghijkmnopqrstuvwxyz', '23456789');
  }

  const len = Math.max(8, Math.min(64, Math.floor(options.length)));
  const buf = crypto.getRandomValues(new Uint32Array(len));
  const chars = new Array<string>(len);
  for (let i = 0; i < len; i++) {
    chars[i] = charset[buf[i] % charset.length];
  }
  // Guarantee at least one character from each enabled pool.
  const pickBuf = crypto.getRandomValues(new Uint32Array(pools.length));
  for (let i = 0; i < pools.length && i < len; i++) {
    const pool = pools[i];
    chars[i] = pool[pickBuf[i] % pool.length];
  }
  // Fisher-Yates shuffle using CSPRNG.
  const shuf = crypto.getRandomValues(new Uint32Array(len));
  for (let i = len - 1; i > 0; i--) {
    const j = shuf[i] % (i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }
  return chars.join('');
}

// ---------------------------------------------------------------------------
// Encrypted Password Manager (AES-256-GCM)
// ---------------------------------------------------------------------------

function loadPasswordRecords(): EncryptedSecretRecord[] {
  return readJson<EncryptedSecretRecord[]>(STORAGE_KEYS.PASSWORDS, []);
}

function savePasswordRecords(records: EncryptedSecretRecord[]): void {
  writeJson(STORAGE_KEYS.PASSWORDS, records);
}

export async function listPasswords(): Promise<PasswordEntry[]> {
  const records = loadPasswordRecords();
  const out: PasswordEntry[] = [];
  for (const rec of records) {
    try {
      const json = await unsealWithMasterKey(rec.envelope, `oten:pw:${rec.id}`);
      const payload = JSON.parse(json) as {
        title: string;
        username: string;
        url: string;
        password: string;
        notes: string;
      };
      out.push({
        id: rec.id,
        title: payload.title || 'Untitled',
        username: payload.username || '',
        url: payload.url || '',
        password: payload.password || '',
        notes: payload.notes || '',
        pinned: Boolean(rec.pinned),
        createdAt: rec.createdAt,
        updatedAt: rec.updatedAt,
      });
    } catch {
      // Skip any unreadable entry created under a different device key.
    }
  }
  return out.sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return b.updatedAt.localeCompare(a.updatedAt);
  });
}

export async function savePasswordEntry(input: {
  id?: string;
  title: string;
  username: string;
  url: string;
  password: string;
  notes: string;
  pinned?: boolean;
}): Promise<PasswordEntry> {
  const records = loadPasswordRecords();
  const id = input.id || makeId('pw');
  const now = new Date().toISOString();
  const existing = records.find((r) => r.id === id);
  const payload = {
    title: input.title.trim().slice(0, 100) || 'Untitled',
    username: input.username.trim().slice(0, 160),
    url: input.url.trim().slice(0, 300),
    password: input.password,
    notes: input.notes.slice(0, 2000),
  };
  const envelope = await sealWithMasterKey(JSON.stringify(payload), `oten:pw:${id}`);
  const pinned = typeof input.pinned === 'boolean' ? input.pinned : Boolean(existing?.pinned);
  const nextRec: EncryptedSecretRecord = {
    id,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    pinned,
    envelope,
  };
  const nextList = existing
    ? records.map((r) => (r.id === id ? nextRec : r))
    : [nextRec, ...records];
  savePasswordRecords(nextList);
  return { id, ...payload, pinned, createdAt: nextRec.createdAt, updatedAt: now };
}

export function togglePasswordPin(id: string): void {
  const records = loadPasswordRecords();
  savePasswordRecords(
    records.map((r) =>
      r.id === id ? { ...r, pinned: !r.pinned, updatedAt: new Date().toISOString() } : r
    )
  );
}

export function deletePasswordEntry(id: string): void {
  savePasswordRecords(loadPasswordRecords().filter((r) => r.id !== id));
}

// ---------------------------------------------------------------------------
// Encrypted Notes (AES-256-GCM + Auto-Save)
// ---------------------------------------------------------------------------

function loadNoteRecords(): EncryptedSecretRecord[] {
  return readJson<EncryptedSecretRecord[]>(STORAGE_KEYS.NOTES, []);
}

function saveNoteRecords(records: EncryptedSecretRecord[]): void {
  writeJson(STORAGE_KEYS.NOTES, records);
}

export async function listNotes(): Promise<EncryptedNote[]> {
  const records = loadNoteRecords();
  const out: EncryptedNote[] = [];
  for (const rec of records) {
    try {
      const json = await unsealWithMasterKey(rec.envelope, `oten:note:${rec.id}`);
      const payload = JSON.parse(json) as { title: string; body: string };
      out.push({
        id: rec.id,
        title: payload.title || 'Untitled Note',
        body: payload.body || '',
        pinned: Boolean(rec.pinned),
        createdAt: rec.createdAt,
        updatedAt: rec.updatedAt,
      });
    } catch {
      // Skip unreadable entries.
    }
  }
  return out.sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return b.updatedAt.localeCompare(a.updatedAt);
  });
}

export async function saveNoteEntry(input: {
  id?: string;
  title: string;
  body: string;
  pinned?: boolean;
}): Promise<EncryptedNote> {
  const records = loadNoteRecords();
  const id = input.id || makeId('note');
  const now = new Date().toISOString();
  const existing = records.find((r) => r.id === id);
  const payload = {
    title: input.title.trim().slice(0, 120) || 'Untitled Note',
    body: input.body.slice(0, 50_000),
  };
  const envelope = await sealWithMasterKey(JSON.stringify(payload), `oten:note:${id}`);
  const pinned = typeof input.pinned === 'boolean' ? input.pinned : Boolean(existing?.pinned);
  const nextRec: EncryptedSecretRecord = {
    id,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    pinned,
    envelope,
  };
  const nextList = existing
    ? records.map((r) => (r.id === id ? nextRec : r))
    : [nextRec, ...records];
  saveNoteRecords(nextList);
  return { id, ...payload, pinned, createdAt: nextRec.createdAt, updatedAt: now };
}

export function toggleNotePin(id: string): void {
  const records = loadNoteRecords();
  saveNoteRecords(
    records.map((r) =>
      r.id === id ? { ...r, pinned: !r.pinned, updatedAt: new Date().toISOString() } : r
    )
  );
}

export function deleteNoteEntry(id: string): void {
  saveNoteRecords(loadNoteRecords().filter((r) => r.id !== id));
}

// ---------------------------------------------------------------------------
// Favorite / Pinned Projects
// ---------------------------------------------------------------------------

export function listFavoriteProjects(): string[] {
  return readJson<string[]>(STORAGE_KEYS.FAVORITES, []);
}

export function toggleFavoriteProject(projectName: string): string[] {
  const current = listFavoriteProjects();
  const next = current.includes(projectName)
    ? current.filter((n) => n !== projectName)
    : [projectName, ...current];
  writeJson(STORAGE_KEYS.FAVORITES, next);
  return next;
}
