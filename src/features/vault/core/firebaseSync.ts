/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { api } from '../../../api/client';

export interface VaultUserLike {
  uid: string;
  email: string;
  displayName?: string | null;
  emailVerified?: boolean;
}

export interface SyncedProjectMeta {
  id: string;
  ownerId: string;
  name: string;
  description: string;
  fileCount: number;
  totalPlainBytes: number;
}

export interface TwoFactorLockState {
  twoFactorEnabled: boolean;
  totpKeyHash: string;
  lockedAt?: unknown;
}

const MAX_PROJECT_NAME_LEN = 64;
const MAX_PROJECT_DESC_LEN = 140;
const ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

function cleanId(raw: string): string {
  const safe = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
  return ID_REGEX.test(safe) ? safe : 'proj-item';
}

function clampString(raw: string, max: number): string {
  return String(raw || '').trim().slice(0, max);
}

export async function syncPrivateProfile(_user: VaultUserLike, _preferredUsername?: string): Promise<void> {
  // Profile identity is managed by the active OTen account session.
}

export async function syncProjectMetadata(project: {
  id: string;
  name: string;
  description: string;
  fileCount: number;
  totalPlainBytes: number;
}): Promise<void> {
  const id = cleanId(project.id);
  const name = clampString(project.name, MAX_PROJECT_NAME_LEN) || 'Untitled Project';
  const description = clampString(project.description, MAX_PROJECT_DESC_LEN);
  const fileCount = Math.max(0, Math.min(100000, Math.round(project.fileCount)));
  const totalPlainBytes = Math.max(0, Math.min(50000000000, Math.round(project.totalPlainBytes)));
  await api.vault.upsertProject({ id, name, description, fileCount, totalPlainBytes });
}

export async function deleteSyncedProjectMetadata(projectIdRaw: string): Promise<void> {
  const id = cleanId(projectIdRaw);
  await api.vault.deleteProject(id);
}

export async function listSyncedProjects(): Promise<SyncedProjectMeta[]> {
  const res = await api.vault.listProjects();
  return Array.isArray(res?.projects) ? res.projects : [];
}

export async function getTwoFactorLock(_uid: string): Promise<TwoFactorLockState | null> {
  const res = await api.vault.getTwoFactorStatus();
  if (!res) return null;
  return {
    twoFactorEnabled: Boolean(res.two_factor_enabled),
    totpKeyHash: String(res.totp_key_hash || ''),
    lockedAt: res.locked_at || undefined,
  };
}

export async function lockTwoFactorInCloud(_uid: string, totpKeyHash: string): Promise<void> {
  await api.vault.lockTwoFactor(totpKeyHash);
}
