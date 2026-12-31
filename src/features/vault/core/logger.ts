/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { sha256Hex } from './crypto';
import { readJson, STORAGE_KEYS, writeJson } from './storage';
import { LogEntry, LogLevel, ModuleId } from './types';

const GENESIS_HASH = '0'.repeat(64);
const MAX_ENTRIES = 500;

function redact(detail: string): string {
  return detail
    .replace(/password\s*[=:]\s*\S+/gi, 'password=[REDACTED]')
    .replace(/passphrase\s*[=:]\s*\S+/gi, 'passphrase=[REDACTED]')
    .replace(/secret\s*[=:]\s*\S+/gi, 'secret=[REDACTED]')
    .replace(/key\s*[=:]\s*[A-Za-z0-9+/=_-]{16,}/gi, 'key=[REDACTED]')
    .slice(0, 240);
}

async function computeHash(e: Omit<LogEntry, 'hash'>): Promise<string> {
  return sha256Hex(`${e.seq}|${e.timestamp}|${e.level}|${e.module}|${e.action}|${e.detail}|${e.prevHash}`);
}

export function loadLogs(): LogEntry[] {
  return readJson<LogEntry[]>(STORAGE_KEYS.LOGS, []);
}

export async function appendLog(
  level: LogLevel,
  module: ModuleId,
  action: string,
  detail: string
): Promise<LogEntry> {
  const existing = loadLogs();
  const prev = existing[existing.length - 1] ?? null;
  const base: Omit<LogEntry, 'hash'> = {
    seq: prev ? prev.seq + 1 : 1,
    timestamp: new Date().toISOString(),
    level,
    module,
    action: action.toUpperCase().replace(/[^A-Z0-9_:-]/g, '_'),
    detail: redact(detail),
    prevHash: prev ? prev.hash : GENESIS_HASH,
  };
  const full: LogEntry = { ...base, hash: await computeHash(base) };
  const next = [...existing, full];
  if (next.length > MAX_ENTRIES) {
    next.splice(0, next.length - MAX_ENTRIES);
  }
  writeJson(STORAGE_KEYS.LOGS, next);
  return full;
}

export async function verifyLogChain(): Promise<{
  valid: boolean;
  checkedCount: number;
  brokenAtSeq: number | null;
  reason: string;
  tipHash: string;
}> {
  const entries = loadLogs();
  if (entries.length === 0) {
    return {
      valid: true,
      checkedCount: 0,
      brokenAtSeq: null,
      reason: 'Audit chain is empty (genesis state).',
      tipHash: GENESIS_HASH,
    };
  }
  let expectedPrev = entries[0].prevHash;
  if (entries[0].seq === 1 && entries[0].prevHash !== GENESIS_HASH) {
    return {
      valid: false,
      checkedCount: 1,
      brokenAtSeq: entries[0].seq,
      reason: 'Genesis entry hash link mismatch.',
      tipHash: entries[entries.length - 1].hash,
    };
  }
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    if (e.prevHash !== expectedPrev) {
      return {
        valid: false,
        checkedCount: i + 1,
        brokenAtSeq: e.seq,
        reason: `Hash chain broken at seq #${e.seq}.`,
        tipHash: entries[entries.length - 1].hash,
      };
    }
    const check = await computeHash({
      seq: e.seq,
      timestamp: e.timestamp,
      level: e.level,
      module: e.module,
      action: e.action,
      detail: e.detail,
      prevHash: e.prevHash,
    });
    if (check !== e.hash) {
      return {
        valid: false,
        checkedCount: i + 1,
        brokenAtSeq: e.seq,
        reason: `Entry payload modified at seq #${e.seq}.`,
        tipHash: entries[entries.length - 1].hash,
      };
    }
    expectedPrev = e.hash;
  }
  return {
    valid: true,
    checkedCount: entries.length,
    brokenAtSeq: null,
    reason: `All ${entries.length} entries verified against SHA-256 chain.`,
    tipHash: entries[entries.length - 1].hash,
  };
}
