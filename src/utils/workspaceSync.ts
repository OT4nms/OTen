import type { LanguageMode, NavTab, ThemeId, WorkspaceSnapshot } from "../types";
import { hasOptionalCookieConsent } from "./cookieConsent";

const UI_STATE_KEY = "oten_ui_state_v1";
const SNAPSHOT_FALLBACK_KEY = "oten_workspace_snapshot_fallback_v1";
const DELETED_TOMBSTONES_PREFIX = "oten_deleted_conv_tombstones_v1_";
const IDB_NAME = "oten_workspace_db";
const IDB_STORE = "snapshots";
const IDB_KEY = "latest";

export interface PersistedUiState {
  activeTab: NavTab;
  activeConversationId: number | null;
  activeOtexConversationId: number | null;
  activeOtexProjectId: number | null;
  otexIntelligenceMode: "low" | "medium" | "high" | "ultra";
  otexModel: string;
  selectedGameId: number | null;
  chatDraft: string;
  gamePromptDraft: string;
  theme: ThemeId;
  defaultLanguage: LanguageMode;
}

export interface DeletedConvTombstones {
  ids: number[];
  clearedAt: string | null;
}

export function loadUiState(): Partial<PersistedUiState> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(UI_STATE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Partial<PersistedUiState>;
  } catch {
    return {};
  }
}

export function saveUiState(patch: Partial<PersistedUiState>): void {
  if (typeof window === "undefined") return;
  try {
    const optionalAllowed = hasOptionalCookieConsent();
    const sanitizedPatch = { ...patch };
    if (!optionalAllowed) {
      delete sanitizedPatch.chatDraft;
      delete sanitizedPatch.gamePromptDraft;
    }
    const keys = Object.keys(sanitizedPatch);
    if (keys.length === 0) return;
    const current = loadUiState();
    window.localStorage.setItem(UI_STATE_KEY, JSON.stringify({ ...current, ...sanitizedPatch }));
  } catch {
    // Ignore storage quota errors
  }
}

function getTombstoneKey(userId: number): string {
  return `${DELETED_TOMBSTONES_PREFIX}${userId}`;
}

export function getDeletedConvTombstones(userId?: number): DeletedConvTombstones {
  if (typeof window === "undefined" || !userId) {
    return { ids: [], clearedAt: null };
  }
  try {
    const raw = window.localStorage.getItem(getTombstoneKey(userId));
    if (!raw) return { ids: [], clearedAt: null };
    const parsed = JSON.parse(raw) as Partial<DeletedConvTombstones>;
    const ids = Array.isArray(parsed.ids)
      ? parsed.ids.map((n) => Number(n)).filter((n) => Number.isInteger(n) && n > 0)
      : [];
    const clearedAt = typeof parsed.clearedAt === "string" && parsed.clearedAt ? parsed.clearedAt : null;
    return { ids: Array.from(new Set(ids)), clearedAt };
  } catch {
    return { ids: [], clearedAt: null };
  }
}

export function recordDeletedConvTombstone(userId: number, convId: number): void {
  if (typeof window === "undefined" || !userId || !Number.isInteger(convId) || convId <= 0) return;
  try {
    const cur = getDeletedConvTombstones(userId);
    const nextIds = Array.from(new Set([...cur.ids, convId])).slice(-500);
    window.localStorage.setItem(
      getTombstoneKey(userId),
      JSON.stringify({ ids: nextIds, clearedAt: cur.clearedAt })
    );
  } catch {
    // Ignore storage errors
  }
}

export function recordHistoryClearedTombstone(userId: number, removedConvIds: number[] = []): void {
  if (typeof window === "undefined" || !userId) return;
  try {
    const cur = getDeletedConvTombstones(userId);
    const validExtra = removedConvIds.filter((n) => Number.isInteger(n) && n > 0);
    const nextIds = Array.from(new Set([...cur.ids, ...validExtra])).slice(-500);
    window.localStorage.setItem(
      getTombstoneKey(userId),
      JSON.stringify({ ids: nextIds, clearedAt: new Date().toISOString() })
    );
  } catch {
    // Ignore storage errors
  }
}

export function scrubDeletedFromSnapshot(
  snapshot: WorkspaceSnapshot,
  userId?: number,
  extraDeletedIds: number[] = []
): WorkspaceSnapshot {
  const tomb = getDeletedConvTombstones(userId);
  const blockedIds = new Set<number>([
    ...tomb.ids,
    ...extraDeletedIds.filter((n) => Number.isInteger(n) && n > 0),
    ...(Array.isArray(snapshot.deleted_conversation_ids) ? snapshot.deleted_conversation_ids : []),
  ]);
  const conversations = (snapshot.conversations || []).filter((c) => !blockedIds.has(Number(c.id)));
  const allowedConvIds = new Set(conversations.map((c) => Number(c.id)));
  const messages = (snapshot.messages || []).filter(
    (m) => !blockedIds.has(Number(m.conversation_id)) && allowedConvIds.has(Number(m.conversation_id))
  );
  return {
    ...snapshot,
    conversations,
    messages,
  };
}

function openWorkspaceDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("IndexedDB open failed"));
  });
}

function snapshotStorageKey(userId?: number): string {
  return userId ? `${IDB_KEY}_user_${userId}` : IDB_KEY;
}

export async function saveWorkspaceSnapshotToBrowser(snapshot: WorkspaceSnapshot, userId?: number): Promise<string> {
  if (!hasOptionalCookieConsent()) {
    return "";
  }
  const key = snapshotStorageKey(userId);
  const fallbackKey = userId ? `${SNAPSHOT_FALLBACK_KEY}_user_${userId}` : SNAPSHOT_FALLBACK_KEY;
  const cleanedSnapshot = scrubDeletedFromSnapshot(snapshot, userId);
  const withTimestamp: WorkspaceSnapshot = {
    ...cleanedSnapshot,
    savedAt: new Date().toISOString(),
  };
  try {
    const db = await openWorkspaceDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).put(withTimestamp, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error("IndexedDB write failed"));
    });
    db.close();
  } catch {
    // Fallback to localStorage for environments without IndexedDB
    try {
      window.localStorage.setItem(fallbackKey, JSON.stringify(withTimestamp));
    } catch {
      // Ignore quota errors
    }
  }
  return withTimestamp.savedAt || "";
}

export async function loadWorkspaceSnapshotFromBrowser(userId?: number): Promise<WorkspaceSnapshot | null> {
  if (!hasOptionalCookieConsent()) {
    return null;
  }
  const key = snapshotStorageKey(userId);
  const fallbackKey = userId ? `${SNAPSHOT_FALLBACK_KEY}_user_${userId}` : SNAPSHOT_FALLBACK_KEY;
  try {
    const db = await openWorkspaceDb();
    const record = await new Promise<WorkspaceSnapshot | undefined>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readonly");
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => resolve(req.result as WorkspaceSnapshot | undefined);
      req.onerror = () => reject(req.error || new Error("IndexedDB read failed"));
    });
    db.close();
    if (record) return scrubDeletedFromSnapshot(record, userId);
  } catch {
    // Try localStorage fallback
  }

  try {
    const raw = window.localStorage.getItem(fallbackKey);
    if (!raw) return null;
    return scrubDeletedFromSnapshot(JSON.parse(raw) as WorkspaceSnapshot, userId);
  } catch {
    return null;
  }
}

export async function clearWorkspaceSnapshotFromBrowser(userId?: number): Promise<void> {
  const key = snapshotStorageKey(userId);
  const fallbackKey = userId ? `${SNAPSHOT_FALLBACK_KEY}_user_${userId}` : SNAPSHOT_FALLBACK_KEY;
  try {
    window.localStorage.removeItem(fallbackKey);
  } catch {
    // Ignore storage errors
  }
  try {
    const db = await openWorkspaceDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error("IndexedDB delete failed"));
    });
    db.close();
  } catch {
    // Ignore IndexedDB errors
  }
}
