/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { appendLog } from './logger';
import { readJson, STORAGE_KEYS, writeJson } from './storage';
import { ConfigSchema, LogLevel, ModuleId } from './types';

export const SUPPORT_EMAIL = 'support.otenai@gmail.com';

export function buildSupportMailto(subject: string, accountName?: string): string {
  const bodyLines = [
    'Hello OTen Support,',
    '',
    'I would like to request a password or username reset for my OTen account.',
    accountName ? `Current username: ${accountName}` : '',
    '',
    'Thank you.',
  ].filter(Boolean);
  return `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(bodyLines.join('\n'))}`;
}

export const DEFAULT_CONFIG: ConfigSchema = {
  autolock_minutes: 10,
  max_auth_attempts: 5,
  lockout_base_seconds: 15,
  backup_retention: 10,
  require_confirm_destructive: true,
  dpapi_key_wrapping: true,
  verify_integrity_on_read: true,
  offline_mode_enforced: true,
  update_require_signature: true,
};

export function loadConfig(): ConfigSchema {
  return { ...DEFAULT_CONFIG, ...readJson<Partial<ConfigSchema>>(STORAGE_KEYS.CONFIG, {}) };
}

export async function updateConfig<K extends keyof ConfigSchema>(
  key: K,
  value: ConfigSchema[K]
): Promise<ConfigSchema> {
  const next = { ...loadConfig(), [key]: value };
  writeJson(STORAGE_KEYS.CONFIG, next);
  await appendLog(LogLevel.Security, ModuleId.Config, 'CONFIG_UPDATE', `${key}=${String(value)}`);
  return next;
}

export async function resetConfig(): Promise<ConfigSchema> {
  writeJson(STORAGE_KEYS.CONFIG, DEFAULT_CONFIG);
  await appendLog(LogLevel.Security, ModuleId.Config, 'CONFIG_RESET', 'Restored hardened defaults.');
  return { ...DEFAULT_CONFIG };
}
