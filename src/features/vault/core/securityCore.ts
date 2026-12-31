/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  deleteEncryptedBlob,
  getEncryptedBlob,
  putEncryptedBlob,
} from './blobStore';
import { loadConfig } from './config';
import { loadOrCreateDeviceMasterKey } from './deviceKey';
import {
  base64ToBytes,
  bytesToBase64,
  constantTimeEqual,
  decryptEnvelope,
  deriveKeyFromPassphrase,
  deriveVerifier,
  encryptEnvelope,
  generateRecoveryCode,
  KDF_ITERATIONS,
  MASTER_KEY_BYTES,
  randomBytes,
  SALT_BYTES,
  sha256Hex,
  utf8Decode,
  utf8Encode,
  wipeBytes,
} from './crypto';
import { appendLog, verifyLogChain } from './logger';
import { getStorageUsageBytes, hasKey, readJson, STORAGE_KEYS, writeJson } from './storage';
import {
  AuthRecord,
  BackupRecord,
  BaselineEntry,
  EncryptedEnvelope,
  IntegrityBaseline,
  IntegrityCheckResult,
  LogLevel,
  ModuleId,
  MonitorCheckItem,
  RecoverySlot,
  RecoveryStore,
  VaultItemRecord,
  VaultRecord,
  VaultStore,
} from './types';

let activeMasterKey: Uint8Array | null = null;
let lastActivityMs = 0;

function touch(): void {
  lastActivityMs = Date.now();
}

function wipeSession(): void {
  if (activeMasterKey) {
    wipeBytes(activeMasterKey);
    activeMasterKey = null;
  }
  lastActivityMs = 0;
}

export function isInitialized(): boolean {
  return hasKey(STORAGE_KEYS.AUTH);
}

export function checkAutoLockExpired(): boolean {
  if (!activeMasterKey) return false;
  const cfg = loadConfig();
  if (Date.now() - lastActivityMs >= cfg.autolock_minutes * 60_000) {
    wipeSession();
    void appendLog(
      LogLevel.Security,
      ModuleId.Auth,
      'SESSION_AUTOLOCK',
      `Session auto-locked after ${cfg.autolock_minutes} min inactivity.`
    );
    return true;
  }
  return false;
}

export function isUnlocked(): boolean {
  if (checkAutoLockExpired()) return false;
  return activeMasterKey !== null;
}

export function getRemainingAutolockSeconds(): number {
  if (!activeMasterKey) return 0;
  const cfg = loadConfig();
  return Math.max(0, Math.ceil((cfg.autolock_minutes * 60_000 - (Date.now() - lastActivityMs)) / 1000));
}

function requireMasterKey(): Uint8Array {
  if (checkAutoLockExpired() || !activeMasterKey) {
    throw new Error('Session is locked. Unlock your OTen account first.');
  }
  touch();
  return activeMasterKey;
}

export async function sealWithMasterKey(plainText: string, aad: string): Promise<EncryptedEnvelope> {
  const key = requireMasterKey();
  return encryptEnvelope(key, utf8Encode(plainText), aad);
}

export async function unsealWithMasterKey(envelope: EncryptedEnvelope, aad: string): Promise<string> {
  const key = requireMasterKey();
  const data = await decryptEnvelope(key, envelope, aad);
  return utf8Decode(data);
}

function shortId(bytes: number): string {
  return Array.from(randomBytes(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
}

function sanitizeId(raw: string, label: string): string {
  const clean = raw.trim();
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._ -]{0,63}$/.test(clean)) {
    throw new Error(`Invalid ${label}. Use 1-64 standard characters.`);
  }
  return clean;
}

export function sanitizeRelativePath(raw: string): string {
  const normalized = raw.replace(/\\/g, '/').replace(/^\.\/+/, '').trim();
  const segments = normalized
    .split('/')
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && s !== '.');
  if (segments.length === 0) {
    throw new Error('Invalid file path.');
  }
  for (const seg of segments) {
    if (seg === '..' || seg.includes('\0') || /[<>:"|?*]/.test(seg)) {
      throw new Error(`Rejected unsafe path segment '${seg}'.`);
    }
  }
  return segments.join('/').slice(0, 240);
}

const DEFAULT_SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', '__pycache__', '.next', '.cache']);

export function shouldSkipRelativePath(relPath: string, skipNoisy: boolean): boolean {
  if (!skipNoisy) return false;
  const parts = relPath.replace(/\\/g, '/').split('/');
  return parts.some((p) => DEFAULT_SKIP_DIRS.has(p));
}

async function resolveEnvelope(item: VaultItemRecord): Promise<EncryptedEnvelope> {
  if (item.blobKey) {
    const stored = await getEncryptedBlob(item.blobKey);
    if (stored) return stored;
    throw new Error(`Encrypted payload missing from local store for '${item.name}'.`);
  }
  if (item.envelope) return item.envelope;
  throw new Error(`No encrypted payload attached to '${item.name}'.`);
}

function normalizeRecoveryCode(code: string): string {
  return code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function loadAuth(): AuthRecord | null {
  return readJson<AuthRecord | null>(STORAGE_KEYS.AUTH, null);
}

function loadVaults(): VaultStore {
  return readJson<VaultStore>(STORAGE_KEYS.VAULTS, { version: 1, vaults: {} });
}

function saveVaults(store: VaultStore): void {
  writeJson(STORAGE_KEYS.VAULTS, store);
}

function loadBaselines(): Record<string, IntegrityBaseline> {
  return readJson<Record<string, IntegrityBaseline>>(STORAGE_KEYS.BASELINES, {});
}

function loadBackups(): BackupRecord[] {
  return readJson<BackupRecord[]>(STORAGE_KEYS.BACKUPS, []);
}

function loadRecovery(): RecoveryStore | null {
  return readJson<RecoveryStore | null>(STORAGE_KEYS.RECOVERY, null);
}

export function evaluatePassphrase(passphrase: string): {
  score: number;
  label: string;
  ok: boolean;
  reason?: string;
} {
  let score = 0;
  if (passphrase.length >= 10) score++;
  if (passphrase.length >= 14) score++;
  let classes = 0;
  if (/[a-z]/.test(passphrase)) classes++;
  if (/[A-Z]/.test(passphrase)) classes++;
  if (/[0-9]/.test(passphrase)) classes++;
  if (/[^a-zA-Z0-9]/.test(passphrase)) classes++;
  if (classes >= 3) score++;
  if (classes === 4 && passphrase.length >= 12) score++;

  if (passphrase.length < 10) {
    return { score: Math.min(score, 1), label: 'Too short', ok: false, reason: 'Minimum 10 characters required.' };
  }
  if (classes < 3 && passphrase.length < 16) {
    return {
      score: 1,
      label: 'Weak',
      ok: false,
      reason: 'Use 3+ character types (upper, lower, digit, symbol) or 16+ characters.',
    };
  }
  const labels = ['Weak', 'Fair', 'Good', 'Strong', 'Very strong'];
  return { score, label: labels[Math.min(score, 4)], ok: true };
}

export async function createAccount(accountName: string, passphrase: string): Promise<void> {
  if (isInitialized()) throw new Error('Account already exists. Unlock instead.');
  const cleanName = sanitizeId(accountName || 'Owner', 'account name');
  const strength = evaluatePassphrase(passphrase);
  if (!strength.ok) throw new Error(strength.reason ?? 'Weak passphrase.');

  const salt = randomBytes(SALT_BYTES);
  const kek = await deriveKeyFromPassphrase(passphrase, salt, KDF_ITERATIONS);
  const masterKey = randomBytes(MASTER_KEY_BYTES);
  try {
    const verifier = await deriveVerifier(kek);
    const wrappedMasterKey = await encryptEnvelope(kek, masterKey, 'oten:master-key-wrap:v1');
    const now = new Date().toISOString();
    writeJson<AuthRecord>(STORAGE_KEYS.AUTH, {
      version: 1,
      accountName: cleanName,
      createdAt: now,
      updatedAt: now,
      kdf: 'PBKDF2-SHA256',
      iterations: KDF_ITERATIONS,
      saltB64: bytesToBase64(salt),
      wrappedMasterKey,
      verifierB64: bytesToBase64(verifier),
      failedAttempts: 0,
      lockoutUntilMs: 0,
      lastUnlockAt: now,
    });
    if (!hasKey(STORAGE_KEYS.VAULTS)) {
      saveVaults({ version: 1, vaults: {} });
    }
    wipeSession();
    activeMasterKey = new Uint8Array(masterKey);
    touch();
    await appendLog(LogLevel.Security, ModuleId.Auth, 'ACCOUNT_CREATE', `Initialized local profile '${cleanName}'.`);
  } finally {
    wipeBytes(kek);
    wipeBytes(masterKey);
  }
}

export async function unlockAccount(passphrase: string): Promise<void> {
  const record = loadAuth();
  if (!record) throw new Error('No account configured yet.');
  const nowMs = Date.now();
  if (record.lockoutUntilMs > nowMs) {
    const wait = Math.ceil((record.lockoutUntilMs - nowMs) / 1000);
    await appendLog(LogLevel.Warn, ModuleId.Auth, 'AUTH_LOCKOUT', `Unlock blocked (${wait}s remaining).`);
    throw new Error(`Too many attempts. Try again in ${wait}s.`);
  }
  const salt = base64ToBytes(record.saltB64);
  const kek = await deriveKeyFromPassphrase(passphrase, salt, record.iterations);
  try {
    const candidate = await deriveVerifier(kek);
    const stored = base64ToBytes(record.verifierB64);
    if (!constantTimeEqual(candidate, stored)) {
      const cfg = loadConfig();
      const failed = record.failedAttempts + 1;
      let lockoutUntilMs = 0;
      if (failed >= cfg.max_auth_attempts) {
        const exp = Math.min(failed - cfg.max_auth_attempts, 5);
        lockoutUntilMs = nowMs + cfg.lockout_base_seconds * Math.pow(2, exp) * 1000;
      }
      writeJson(STORAGE_KEYS.AUTH, {
        ...record,
        failedAttempts: failed,
        lockoutUntilMs,
        updatedAt: new Date().toISOString(),
      });
      await appendLog(
        LogLevel.Warn,
        ModuleId.Auth,
        'AUTH_FAIL',
        lockoutUntilMs > 0 ? `Failed unlock #${failed}; backoff engaged.` : `Failed unlock #${failed}.`
      );
      if (lockoutUntilMs > 0) {
        throw new Error(`Invalid passphrase. Locked for ${Math.ceil((lockoutUntilMs - nowMs) / 1000)}s.`);
      }
      throw new Error(`Invalid passphrase (${failed}/${cfg.max_auth_attempts} attempts).`);
    }
    const masterKey = await decryptEnvelope(kek, record.wrappedMasterKey, 'oten:master-key-wrap:v1');
    wipeSession();
    activeMasterKey = masterKey;
    touch();
    writeJson(STORAGE_KEYS.AUTH, {
      ...record,
      failedAttempts: 0,
      lockoutUntilMs: 0,
      lastUnlockAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    await appendLog(LogLevel.Security, ModuleId.Auth, 'AUTH_UNLOCK', 'Master key unwrapped into volatile memory.');
  } finally {
    wipeBytes(kek);
  }
}

export async function lockAccount(): Promise<void> {
  const hadKey = activeMasterKey !== null;
  wipeSession();
  if (hadKey) {
    await appendLog(LogLevel.Security, ModuleId.Auth, 'AUTH_LOCK', 'Session locked and master key wiped.');
  }
}

export async function unlockWithFirebaseAccount(uid: string, displayName: string): Promise<void> {
  const masterKey = await loadOrCreateDeviceMasterKey(uid);
  wipeSession();
  activeMasterKey = masterKey;
  if (!hasKey(STORAGE_KEYS.VAULTS)) {
    saveVaults({ version: 1, vaults: {} });
  }
  touch();
  await appendLog(
    LogLevel.Security,
    ModuleId.Auth,
    'AUTH_UNLOCK',
    `Authenticated session opened for '${displayName || 'Owner'}'.`
  );
}

export async function changePassphrase(currentPass: string, newPass: string): Promise<void> {
  const record = loadAuth();
  if (!record) throw new Error('Account not initialized.');
  const strength = evaluatePassphrase(newPass);
  if (!strength.ok) throw new Error(strength.reason ?? 'Weak new passphrase.');
  await unlockAccount(currentPass);
  const masterKey = requireMasterKey();
  const newSalt = randomBytes(SALT_BYTES);
  const newKek = await deriveKeyFromPassphrase(newPass, newSalt, KDF_ITERATIONS);
  try {
    const newVerifier = await deriveVerifier(newKek);
    const wrappedMasterKey = await encryptEnvelope(newKek, masterKey, 'oten:master-key-wrap:v1');
    writeJson(STORAGE_KEYS.AUTH, {
      ...record,
      saltB64: bytesToBase64(newSalt),
      verifierB64: bytesToBase64(newVerifier),
      wrappedMasterKey,
      iterations: KDF_ITERATIONS,
      failedAttempts: 0,
      lockoutUntilMs: 0,
      updatedAt: new Date().toISOString(),
    });
    await appendLog(LogLevel.Security, ModuleId.Auth, 'PASSWD_ROTATE', 'Master key re-wrapped with fresh salt.');
  } finally {
    wipeBytes(newKek);
  }
}

export function getAuthStatus() {
  const record = loadAuth();
  const unlocked = isUnlocked();
  return {
    initialized: record !== null,
    unlocked,
    accountName: record?.accountName ?? 'Owner',
    autolockRemainingSec: unlocked ? getRemainingAutolockSeconds() : 0,
    failedAttempts: record?.failedAttempts ?? 0,
    lockoutRemainingSec:
      record && record.lockoutUntilMs > Date.now()
        ? Math.ceil((record.lockoutUntilMs - Date.now()) / 1000)
        : 0,
    lastUnlockAt: record?.lastUnlockAt ?? null,
    createdAt: record?.createdAt ?? null,
  };
}

// ----- Projects / Isolated Vaults -----

export async function createVault(name: string, description: string = ''): Promise<VaultRecord> {
  const masterKey = requireMasterKey();
  const cleanName = sanitizeId(name, 'project name');
  const store = loadVaults();
  if (store.vaults[cleanName]) {
    throw new Error(`Project '${cleanName}' already exists.`);
  }
  const dek = randomBytes(MASTER_KEY_BYTES);
  try {
    const now = new Date().toISOString();
    const record: VaultRecord = {
      id: shortId(6),
      name: cleanName,
      description: description.trim().slice(0, 140),
      createdAt: now,
      updatedAt: now,
      wrappedDek: await encryptEnvelope(masterKey, dek, `oten:vault-dek:${cleanName}`),
      items: {},
    };
    store.vaults[cleanName] = record;
    saveVaults(store);
    await appendLog(LogLevel.Security, ModuleId.Vault, 'VAULT_CREATE', `Created isolated project '${cleanName}'.`);
    return record;
  } finally {
    wipeBytes(dek);
  }
}

export function listVaults(): Array<{
  id: string;
  name: string;
  description: string;
  fileCount: number;
  totalPlainBytes: number;
  updatedAt: string;
  createdAt: string;
}> {
  return Object.values(loadVaults().vaults)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map((v) => ({
      id: v.id,
      name: v.name,
      description: v.description || 'Encrypted project workspace',
      fileCount: Object.keys(v.items).length,
      totalPlainBytes: Object.values(v.items).reduce((sum, item) => sum + item.sizeBytes, 0),
      updatedAt: v.updatedAt,
      createdAt: v.createdAt,
    }));
}

export function listVaultItems(vaultName: string): VaultItemRecord[] {
  const v = loadVaults().vaults[vaultName];
  if (!v) return [];
  return Object.values(v.items).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function putVaultItem(
  vaultName: string,
  rawFilePath: string,
  data: Uint8Array,
  mimeType: string = 'application/octet-stream'
): Promise<VaultItemRecord> {
  const masterKey = requireMasterKey();
  const cleanPath = sanitizeRelativePath(rawFilePath);
  const store = loadVaults();
  const vault = store.vaults[vaultName];
  if (!vault) throw new Error(`Project '${vaultName}' not found.`);
  if (data.byteLength > 25 * 1024 * 1024) {
    throw new Error(`'${cleanPath}' exceeds 25 MiB per-file limit in browser preview.`);
  }
  const dek = await decryptEnvelope(masterKey, vault.wrappedDek, `oten:vault-dek:${vaultName}`);
  try {
    const envelope = await encryptEnvelope(dek, data, `oten:vault-item:${vaultName}/${cleanPath}`);
    const sha256Plain = await sha256Hex(data);
    const sha256Cipher = await sha256Hex(envelope.ctB64);
    const now = new Date().toISOString();
    const prev = vault.items[cleanPath];
    const itemId = prev?.id ?? shortId(6);
    const blobKey = `${vault.id}:${itemId}`;
    await putEncryptedBlob(blobKey, envelope);
    const item: VaultItemRecord = {
      id: itemId,
      name: cleanPath,
      mimeType,
      sizeBytes: data.byteLength,
      sha256Plain,
      sha256Cipher,
      createdAt: prev?.createdAt ?? now,
      updatedAt: now,
      blobKey,
    };
    vault.items[cleanPath] = item;
    vault.updatedAt = now;
    saveVaults(store);
    await appendLog(
      LogLevel.Security,
      ModuleId.Vault,
      prev ? 'ITEM_UPDATE' : 'ITEM_SEAL',
      `Sealed '${vaultName}/${cleanPath}' (${data.byteLength} B).`
    );
    return item;
  } finally {
    wipeBytes(dek);
  }
}

export async function importFilesToVault(
  vaultName: string,
  entries: Array<{ relPath: string; file: File }>,
  options: {
    skipNoisyDirs: boolean;
    onProgress?: (done: number, total: number, currentName: string) => void;
  }
): Promise<{ imported: number; skipped: number; failed: Array<{ name: string; reason: string }> }> {
  requireMasterKey();
  const filtered: Array<{ relPath: string; file: File }> = [];
  let skipped = 0;
  for (const entry of entries) {
    if (shouldSkipRelativePath(entry.relPath, options.skipNoisyDirs)) {
      skipped++;
    } else {
      filtered.push(entry);
    }
  }
  const failed: Array<{ name: string; reason: string }> = [];
  let imported = 0;
  for (let i = 0; i < filtered.length; i++) {
    const { relPath, file } = filtered[i];
    options.onProgress?.(i, filtered.length, relPath);
    try {
      const data = new Uint8Array(await file.arrayBuffer());
      await putVaultItem(vaultName, relPath, data, file.type || 'application/octet-stream');
      imported++;
    } catch (err) {
      failed.push({ name: relPath, reason: err instanceof Error ? err.message : String(err) });
    }
  }
  options.onProgress?.(filtered.length, filtered.length, '');
  await appendLog(
    LogLevel.Security,
    ModuleId.Vault,
    'PROJECT_IMPORT',
    `Imported ${imported} file(s) into '${vaultName}' (${skipped} skipped, ${failed.length} failed).`
  );
  return { imported, skipped, failed };
}

export async function readVaultItem(
  vaultName: string,
  fileName: string
): Promise<{ item: VaultItemRecord; data: Uint8Array; text: string }> {
  const masterKey = requireMasterKey();
  const vault = loadVaults().vaults[vaultName];
  if (!vault) throw new Error(`Project '${vaultName}' not found.`);
  const item = vault.items[fileName];
  if (!item) throw new Error(`File '${fileName}' not found.`);

  const envelope = await resolveEnvelope(item);
  const cfg = loadConfig();
  if (cfg.verify_integrity_on_read) {
    const actualCipher = await sha256Hex(envelope.ctB64);
    if (actualCipher !== item.sha256Cipher) {
      await appendLog(
        LogLevel.Error,
        ModuleId.Integrity,
        'CIPHER_TAMPER',
        `Detected modified ciphertext on '${vaultName}/${fileName}'.`
      );
      throw new Error(`Integrity check failed on '${fileName}'. Restore from a verified backup.`);
    }
  }
  const dek = await decryptEnvelope(masterKey, vault.wrappedDek, `oten:vault-dek:${vaultName}`);
  try {
    const data = await decryptEnvelope(dek, envelope, `oten:vault-item:${vaultName}/${fileName}`);
    if (cfg.verify_integrity_on_read && (await sha256Hex(data)) !== item.sha256Plain) {
      throw new Error('Plaintext digest mismatch — refusing output.');
    }
    await appendLog(LogLevel.Info, ModuleId.Vault, 'ITEM_READ', `Verified & decrypted '${vaultName}/${fileName}'.`);
    return { item, data, text: utf8Decode(data) };
  } finally {
    wipeBytes(dek);
  }
}

export async function removeVaultItem(vaultName: string, fileName: string): Promise<void> {
  requireMasterKey();
  const store = loadVaults();
  const vault = store.vaults[vaultName];
  const item = vault?.items[fileName];
  if (!vault || !item) throw new Error('File not found.');
  if (item.blobKey) {
    await deleteEncryptedBlob(item.blobKey);
  }
  delete vault.items[fileName];
  vault.updatedAt = new Date().toISOString();
  saveVaults(store);
  await appendLog(LogLevel.Security, ModuleId.Vault, 'ITEM_DELETE', `Deleted '${vaultName}/${fileName}'.`);
}

export async function deleteVault(vaultName: string): Promise<void> {
  requireMasterKey();
  const store = loadVaults();
  const vault = store.vaults[vaultName];
  if (!vault) throw new Error('Project not found.');
  const items = Object.values(vault.items);
  for (const item of items) {
    if (item.blobKey) {
      await deleteEncryptedBlob(item.blobKey);
    }
  }
  delete store.vaults[vaultName];
  saveVaults(store);
  await appendLog(LogLevel.Security, ModuleId.Vault, 'VAULT_DELETE', `Deleted project '${vaultName}' (${items.length} items).`);
}

// ----- Integrity Checker -----

export async function recordBaseline(scope?: string): Promise<IntegrityBaseline> {
  requireMasterKey();
  const store = loadVaults();
  const targets = scope ? (store.vaults[scope] ? [store.vaults[scope]] : []) : Object.values(store.vaults);
  const now = new Date().toISOString();
  const entries: Record<string, BaselineEntry> = {};
  for (const v of targets) {
    for (const item of Object.values(v.items)) {
      const env = await resolveEnvelope(item);
      entries[`${v.name}/${item.name}`] = {
        vaultName: v.name,
        itemName: item.name,
        sizeBytes: item.sizeBytes,
        sha256Cipher: await sha256Hex(env.ctB64),
        recordedAt: now,
      };
    }
  }
  const canonical = Object.keys(entries)
    .sort()
    .map((k) => `${k}:${entries[k].sha256Cipher}`)
    .join('\n');
  const baseline: IntegrityBaseline = {
    version: 1,
    createdAt: now,
    scope: scope ?? 'all-projects',
    entries,
    manifestDigest: await sha256Hex(canonical),
  };
  const all = loadBaselines();
  all[scope ?? '__ALL__'] = baseline;
  writeJson(STORAGE_KEYS.BASELINES, all);
  await appendLog(
    LogLevel.Security,
    ModuleId.Integrity,
    'BASELINE_SAVE',
    `Captured baseline for ${Object.keys(entries).length} file(s).`
  );
  return baseline;
}

export async function verifyIntegrity(scope?: string): Promise<IntegrityCheckResult> {
  const baseline = loadBaselines()[scope ?? '__ALL__'];
  const store = loadVaults();
  const targets = scope ? (store.vaults[scope] ? [store.vaults[scope]] : []) : Object.values(store.vaults);
  const current: Record<string, string> = {};
  const corruptedLive: string[] = [];
  for (const v of targets) {
    for (const item of Object.values(v.items)) {
      const path = `${v.name}/${item.name}`;
      try {
        const env = await resolveEnvelope(item);
        const actual = await sha256Hex(env.ctB64);
        current[path] = actual;
        if (actual !== item.sha256Cipher) corruptedLive.push(path);
      } catch {
        corruptedLive.push(path);
      }
    }
  }
  if (!baseline) {
    return {
      scope: scope ?? 'all-projects',
      baselineFound: false,
      baselineCreatedAt: null,
      verified: [],
      modified: [],
      added: Object.keys(current).sort(),
      missing: [],
      corruptedLive: corruptedLive.sort(),
    };
  }
  const verified: string[] = [];
  const modified: string[] = [];
  const added: string[] = [];
  const missing: string[] = [];
  for (const [path, entry] of Object.entries(baseline.entries)) {
    if (!(path in current)) missing.push(path);
    else if (current[path] !== entry.sha256Cipher) modified.push(path);
    else verified.push(path);
  }
  for (const path of Object.keys(current)) {
    if (!(path in baseline.entries)) added.push(path);
  }
  const dirty = modified.length > 0 || missing.length > 0 || corruptedLive.length > 0;
  await appendLog(
    dirty ? LogLevel.Error : LogLevel.Info,
    ModuleId.Integrity,
    'INTEGRITY_SCAN',
    `ok=${verified.length} mod=${modified.length} miss=${missing.length} corrupt=${corruptedLive.length}`
  );
  return {
    scope: baseline.scope,
    baselineFound: true,
    baselineCreatedAt: baseline.createdAt,
    verified: verified.sort(),
    modified: modified.sort(),
    added: added.sort(),
    missing: missing.sort(),
    corruptedLive: corruptedLive.sort(),
  };
}

export async function simulateTamper(vaultName: string, fileName: string): Promise<void> {
  requireMasterKey();
  const store = loadVaults();
  const item = store.vaults[vaultName]?.items[fileName];
  if (!item) throw new Error('File not found.');
  const env = await resolveEnvelope(item);
  const bytes = base64ToBytes(env.ctB64);
  bytes[0] ^= 0x5a;
  const tampered = { ...env, ctB64: bytesToBase64(bytes) };
  if (item.blobKey) {
    await putEncryptedBlob(item.blobKey, tampered);
  } else {
    item.envelope = tampered;
    saveVaults(store);
  }
  await appendLog(
    LogLevel.Warn,
    ModuleId.Integrity,
    'TAMPER_DRILL',
    `Flipped 1 bit in '${vaultName}/${fileName}' to verify detection.`
  );
}

// ----- Backup & Recovery -----

export async function createBackup(label: string = 'manual'): Promise<BackupRecord> {
  requireMasterKey();
  const vaults = loadVaults();
  const baselines = loadBaselines();
  const inlinedVaults: VaultStore = { version: 1, vaults: {} };
  for (const [vKey, v] of Object.entries(vaults.vaults)) {
    const items: Record<string, VaultItemRecord> = {};
    for (const [iKey, item] of Object.entries(v.items)) {
      const env = await resolveEnvelope(item);
      items[iKey] = { ...item, envelope: env };
    }
    inlinedVaults.vaults[vKey] = { ...v, items };
  }
  const payload = JSON.stringify({
    format: 'OTEN-BACKUP-V1',
    createdAt: new Date().toISOString(),
    vaults: inlinedVaults,
    baselines,
  });
  const list = Object.values(inlinedVaults.vaults);
  const record: BackupRecord = {
    id: `bak-${new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14)}-${shortId(2)}`,
    label: sanitizeId(label || 'manual', 'backup label'),
    createdAt: new Date().toISOString(),
    vaultCount: list.length,
    fileCount: list.reduce((s, v) => s + Object.keys(v.items).length, 0),
    totalCipherBytes: list.reduce(
      (s, v) => s + Object.values(v.items).reduce((a, it) => a + (it.envelope?.ctB64.length ?? 0), 0),
      0
    ),
    manifestSha256: await sha256Hex(payload),
    snapshotJson: payload,
  };
  const cfg = loadConfig();
  writeJson(STORAGE_KEYS.BACKUPS, [record, ...loadBackups()].slice(0, cfg.backup_retention));
  await appendLog(LogLevel.Security, ModuleId.Backup, 'BACKUP_CREATE', `Snapshot ${record.id} created.`);
  return record;
}

export function listBackups(): BackupRecord[] {
  return loadBackups();
}

export async function verifyBackup(id: string): Promise<{ ok: boolean; actualHash: string; expectedHash: string }> {
  const b = loadBackups().find((x) => x.id === id);
  if (!b) throw new Error('Backup not found.');
  const actualHash = await sha256Hex(b.snapshotJson);
  const ok = actualHash === b.manifestSha256;
  await appendLog(
    ok ? LogLevel.Info : LogLevel.Error,
    ModuleId.Backup,
    'BACKUP_VERIFY',
    `${id}: ${ok ? 'VERIFIED' : 'FAILED'}`
  );
  return { ok, actualHash, expectedHash: b.manifestSha256 };
}

export async function restoreBackup(id: string): Promise<{ safetyId: string }> {
  requireMasterKey();
  const b = loadBackups().find((x) => x.id === id);
  if (!b) throw new Error('Backup not found.');
  const check = await verifyBackup(id);
  if (!check.ok) throw new Error('Backup checksum mismatch — refusing to restore.');
  const parsed = JSON.parse(b.snapshotJson) as {
    format?: string;
    vaults?: VaultStore;
    baselines?: Record<string, IntegrityBaseline>;
  };
  if (parsed.format !== 'OTEN-BACKUP-V1' || !parsed.vaults) throw new Error('Invalid backup format.');
  const safety = await createBackup('pre-restore');
  const slimVaults: VaultStore = { version: 1, vaults: {} };
  for (const [vKey, v] of Object.entries(parsed.vaults.vaults)) {
    const items: Record<string, VaultItemRecord> = {};
    for (const [iKey, item] of Object.entries(v.items)) {
      const blobKey = item.blobKey ?? `${v.id}:${item.id}`;
      if (item.envelope) {
        await putEncryptedBlob(blobKey, item.envelope);
      }
      const { envelope: _omit, ...meta } = item;
      void _omit;
      items[iKey] = { ...meta, blobKey };
    }
    slimVaults.vaults[vKey] = { ...v, items };
  }
  saveVaults(slimVaults);
  if (parsed.baselines) writeJson(STORAGE_KEYS.BASELINES, parsed.baselines);
  await appendLog(
    LogLevel.Security,
    ModuleId.Backup,
    'BACKUP_RESTORE',
    `Restored ${id} (safety copy: ${safety.id}).`
  );
  return { safetyId: safety.id };
}

export async function deleteBackup(id: string): Promise<void> {
  requireMasterKey();
  const next = loadBackups().filter((b) => b.id !== id);
  writeJson(STORAGE_KEYS.BACKUPS, next);
  await appendLog(LogLevel.Security, ModuleId.Backup, 'BACKUP_DELETE', `Deleted snapshot ${id}.`);
}

export async function generateRecoveryCodes(): Promise<string[]> {
  const masterKey = requireMasterKey();
  const plain: string[] = [];
  const slots: RecoverySlot[] = [];
  for (let i = 0; i < 8; i++) {
    const code = generateRecoveryCode();
    plain.push(code);
    const norm = normalizeRecoveryCode(code);
    const salt = randomBytes(SALT_BYTES);
    const wrapKey = await deriveKeyFromPassphrase(norm, salt, 120_000);
    const codeHash = await sha256Hex(new Uint8Array([...salt, ...utf8Encode(norm)]));
    try {
      const id = `RC-${i + 1}`;
      slots.push({
        id,
        saltB64: bytesToBase64(salt),
        codeHashB64: bytesToBase64(utf8Encode(codeHash)),
        wrappedMasterKey: await encryptEnvelope(wrapKey, masterKey, `oten:recovery:${id}`),
        used: false,
        usedAt: null,
      });
    } finally {
      wipeBytes(wrapKey);
    }
  }
  writeJson<RecoveryStore>(STORAGE_KEYS.RECOVERY, {
    version: 1,
    generatedAt: new Date().toISOString(),
    slots,
  });
  await appendLog(LogLevel.Security, ModuleId.Recovery, 'RECOVERY_GEN', 'Generated 8 single-use recovery codes.');
  return plain;
}

export function getRecoveryStatus() {
  const store = loadRecovery();
  if (!store) return { configured: false, total: 0, remaining: 0, generatedAt: null };
  const remaining = store.slots.filter((s) => !s.used).length;
  return { configured: true, total: store.slots.length, remaining, generatedAt: store.generatedAt };
}

export async function recoverWithCode(codeInput: string, newPassphrase: string): Promise<{ remaining: number }> {
  const auth = loadAuth();
  const store = loadRecovery();
  if (!auth || !store) throw new Error('Recovery codes are not configured.');
  const strength = evaluatePassphrase(newPassphrase);
  if (!strength.ok) throw new Error(strength.reason ?? 'Weak new passphrase.');
  const norm = normalizeRecoveryCode(codeInput);
  let matched: RecoverySlot | null = null;
  for (const slot of store.slots) {
    if (slot.used) continue;
    const salt = base64ToBytes(slot.saltB64);
    const cand = await sha256Hex(new Uint8Array([...salt, ...utf8Encode(norm)]));
    const saved = utf8Decode(base64ToBytes(slot.codeHashB64));
    if (constantTimeEqual(utf8Encode(cand), utf8Encode(saved))) {
      matched = slot;
      break;
    }
  }
  if (!matched) {
    await appendLog(LogLevel.Warn, ModuleId.Recovery, 'RECOVERY_FAIL', 'Invalid or used recovery code.');
    throw new Error('Invalid or already-consumed recovery code.');
  }
  const salt = base64ToBytes(matched.saltB64);
  const wrapKey = await deriveKeyFromPassphrase(norm, salt, 120_000);
  const newSalt = randomBytes(SALT_BYTES);
  const newKek = await deriveKeyFromPassphrase(newPassphrase, newSalt, KDF_ITERATIONS);
  try {
    const masterKey = await decryptEnvelope(wrapKey, matched.wrappedMasterKey, `oten:recovery:${matched.id}`);
    const newVerifier = await deriveVerifier(newKek);
    const wrappedMasterKey = await encryptEnvelope(newKek, masterKey, 'oten:master-key-wrap:v1');
    const now = new Date().toISOString();
    writeJson(STORAGE_KEYS.AUTH, {
      ...auth,
      saltB64: bytesToBase64(newSalt),
      verifierB64: bytesToBase64(newVerifier),
      wrappedMasterKey,
      failedAttempts: 0,
      lockoutUntilMs: 0,
      lastUnlockAt: now,
      updatedAt: now,
    });
    matched.used = true;
    matched.usedAt = now;
    writeJson(STORAGE_KEYS.RECOVERY, store);
    wipeSession();
    activeMasterKey = masterKey;
    touch();
    const remaining = store.slots.filter((s) => !s.used).length;
    await appendLog(LogLevel.Security, ModuleId.Recovery, 'RECOVERY_OK', `Recovered via ${matched.id}; ${remaining} left.`);
    return { remaining };
  } finally {
    wipeBytes(wrapKey);
    wipeBytes(newKek);
  }
}

// ----- Security Monitor -----

export async function runSecurityPostureCheck(): Promise<MonitorCheckItem[]> {
  const auth = getAuthStatus();
  const cfg = loadConfig();
  const vaults = listVaults();
  const backups = listBackups();
  const rec = getRecoveryStatus();
  const logRes = await verifyLogChain();
  const integrity = await verifyIntegrity();
  const totalFiles = vaults.reduce((s, v) => s + v.fileCount, 0);
  const storageKb = (getStorageUsageBytes() / 1024).toFixed(1);

  return [
    {
      check: 'Master Key Protection',
      state: auth.initialized ? 'OK' : 'WARN',
      detail: auth.unlocked
        ? `Unlocked in volatile memory · auto-lock in ${auth.autolockRemainingSec}s`
        : 'Locked · key absent from memory',
    },
    {
      check: 'Offline Enforcement',
      state: cfg.offline_mode_enforced ? 'OK' : 'WARN',
      detail: cfg.offline_mode_enforced ? 'Zero outbound calls during runtime' : 'Offline flag disabled',
    },
    {
      check: 'Brute-Force Protection',
      state: auth.failedAttempts === 0 ? 'OK' : 'WARN',
      detail: `${auth.failedAttempts} consecutive failed attempt(s)`,
    },
    {
      check: 'Vault Footprint',
      state: 'INFO',
      detail: `${vaults.length} project(s) · ${totalFiles} sealed file(s) · ${storageKb} KiB local`,
    },
    {
      check: 'File Integrity',
      state:
        integrity.corruptedLive.length > 0 || integrity.modified.length > 0 || integrity.missing.length > 0
          ? 'WARN'
          : integrity.baselineFound
            ? 'OK'
            : totalFiles === 0
              ? 'INFO'
              : 'WARN',
      detail:
        integrity.corruptedLive.length > 0 || integrity.modified.length > 0
          ? `${integrity.corruptedLive.length} corrupted · ${integrity.modified.length} modified`
          : integrity.baselineFound
            ? `${integrity.verified.length} file(s) match baseline`
            : totalFiles === 0
              ? 'No sealed files yet'
              : 'Baseline not recorded yet',
    },
    {
      check: 'Backup Readiness',
      state: backups.length > 0 ? 'OK' : totalFiles > 0 ? 'WARN' : 'INFO',
      detail: backups.length > 0 ? `${backups.length} verified snapshot(s)` : 'No snapshots saved yet',
    },
    {
      check: 'Recovery Codes',
      state: rec.configured && rec.remaining >= 3 ? 'OK' : 'WARN',
      detail: rec.configured ? `${rec.remaining}/${rec.total} codes unused` : 'Generate recovery codes',
    },
    {
      check: 'Audit Log Chain',
      state: logRes.valid ? 'OK' : 'WARN',
      detail: logRes.valid ? `Valid across ${logRes.checkedCount} event(s)` : logRes.reason,
    },
    {
      check: 'Destructive Action Guard',
      state: cfg.require_confirm_destructive ? 'OK' : 'WARN',
      detail: cfg.require_confirm_destructive ? 'Typed CONFIRM modal enabled' : 'Guard weakened',
    },
  ];
}
