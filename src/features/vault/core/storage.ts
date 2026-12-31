/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

const PREFIX = 'oten.desktop.v1.';

export const STORAGE_KEYS = {
  AUTH: `${PREFIX}auth`,
  VAULTS: `${PREFIX}vaults`,
  BASELINES: `${PREFIX}baselines`,
  BACKUPS: `${PREFIX}backups`,
  RECOVERY: `${PREFIX}recovery`,
  CONFIG: `${PREFIX}config`,
  LOGS: `${PREFIX}logs`,
  UI_STATE: `${PREFIX}ui`,
  PASSWORDS: `${PREFIX}passwords`,
  NOTES: `${PREFIX}notes`,
  FAVORITES: `${PREFIX}favorites`,
  SESSION_2FA: `${PREFIX}session_2fa`,
} as const;

export function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function writeJson<T>(key: string, value: T): void {
  const serialized = JSON.stringify(value);
  window.localStorage.setItem(key, serialized);
  if (window.localStorage.getItem(key) !== serialized) {
    throw new Error('Local metadata verification failed after write.');
  }
}

export function hasKey(key: string): boolean {
  return window.localStorage.getItem(key) !== null;
}

export function getStorageUsageBytes(): number {
  let total = 0;
  for (let i = 0; i < window.localStorage.length; i++) {
    const key = window.localStorage.key(i);
    if (key && key.startsWith(PREFIX)) {
      total += key.length + (window.localStorage.getItem(key) ?? '').length;
    }
  }
  return total;
}

export function resetAllOtenStorage(): void {
  const remove: string[] = [];
  for (let i = 0; i < window.localStorage.length; i++) {
    const key = window.localStorage.key(i);
    if (key && key.startsWith(PREFIX)) {
      remove.push(key);
    }
  }
  for (const key of remove) {
    window.localStorage.removeItem(key);
  }
}
