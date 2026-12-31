/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export enum ModuleId {
  Auth = 'AUTH',
  Crypto = 'CRYPTO',
  Vault = 'VAULT',
  Integrity = 'INTEGRITY',
  Monitor = 'MONITOR',
  Backup = 'BACKUP',
  Recovery = 'RECOVERY',
  Config = 'CONFIG',
  Logger = 'LOGGER',
  Ui = 'UI',
}

export enum LogLevel {
  Info = 'INFO',
  Warn = 'WARN',
  Error = 'ERROR',
  Security = 'SECURITY',
}

export enum AppView {
  Dashboard = 'dashboard',
  Projects = 'projects',
  Vault = 'vault',
  Passwords = 'passwords',
  Notes = 'notes',
  Integrity = 'integrity',
  Monitor = 'monitor',
  Backups = 'backups',
  Audit = 'audit',
  Settings = 'settings',
  Native = 'native',
}

export interface EncryptedEnvelope {
  magic: 'OTEN';
  version: 1;
  alg: 'AES-256-GCM';
  ivB64: string;
  aadB64: string;
  ctB64: string;
}

export interface AuthRecord {
  version: 1;
  accountName: string;
  createdAt: string;
  updatedAt: string;
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  saltB64: string;
  wrappedMasterKey: EncryptedEnvelope;
  verifierB64: string;
  failedAttempts: number;
  lockoutUntilMs: number;
  lastUnlockAt: string | null;
}

export interface VaultItemRecord {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  sha256Plain: string;
  sha256Cipher: string;
  createdAt: string;
  updatedAt: string;
  blobKey?: string;
  envelope?: EncryptedEnvelope;
}

export interface VaultRecord {
  id: string;
  name: string;
  description: string;
  createdAt: string;
  updatedAt: string;
  wrappedDek: EncryptedEnvelope;
  items: Record<string, VaultItemRecord>;
}

export interface VaultStore {
  version: 1;
  vaults: Record<string, VaultRecord>;
}

export interface BaselineEntry {
  vaultName: string;
  itemName: string;
  sizeBytes: number;
  sha256Cipher: string;
  recordedAt: string;
}

export interface IntegrityBaseline {
  version: 1;
  createdAt: string;
  scope: string;
  entries: Record<string, BaselineEntry>;
  manifestDigest: string;
}

export interface BackupRecord {
  id: string;
  label: string;
  createdAt: string;
  vaultCount: number;
  fileCount: number;
  totalCipherBytes: number;
  manifestSha256: string;
  snapshotJson: string;
}

export interface RecoverySlot {
  id: string;
  saltB64: string;
  codeHashB64: string;
  wrappedMasterKey: EncryptedEnvelope;
  used: boolean;
  usedAt: string | null;
}

export interface RecoveryStore {
  version: 1;
  generatedAt: string;
  slots: RecoverySlot[];
}

export interface ConfigSchema {
  autolock_minutes: number;
  max_auth_attempts: number;
  lockout_base_seconds: number;
  backup_retention: number;
  require_confirm_destructive: boolean;
  dpapi_key_wrapping: boolean;
  verify_integrity_on_read: boolean;
  offline_mode_enforced: boolean;
  update_require_signature: boolean;
}

export interface LogEntry {
  seq: number;
  timestamp: string;
  level: LogLevel;
  module: ModuleId;
  action: string;
  detail: string;
  prevHash: string;
  hash: string;
}

export interface MonitorCheckItem {
  check: string;
  state: 'OK' | 'WARN' | 'INFO';
  detail: string;
}

export interface IntegrityCheckResult {
  scope: string;
  baselineFound: boolean;
  baselineCreatedAt: string | null;
  verified: string[];
  modified: string[];
  added: string[];
  missing: string[];
  corruptedLive: string[];
}

export interface EncryptedSecretRecord {
  id: string;
  createdAt: string;
  updatedAt: string;
  pinned?: boolean;
  envelope: EncryptedEnvelope;
}

export interface PasswordEntry {
  id: string;
  title: string;
  username: string;
  url: string;
  password: string;
  notes: string;
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface EncryptedNote {
  id: string;
  title: string;
  body: string;
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
}
