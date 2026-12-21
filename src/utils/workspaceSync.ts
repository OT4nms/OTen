import type { LanguageMode, NavTab, ThemeId, WorkspaceSnapshot } from "../types";

const UI_STATE_KEY = "jarvis_ui_state_v1";
const SNAPSHOT_FALLBACK_KEY = "jarvis_workspace_snapshot_fallback_v1";
const IDB_NAME = "jarvis_workspace_db";
const IDB_STORE = "snapshots";
const IDB_KEY = "latest";

export interface PersistedUiState {
  activeTab: NavTab;
  activeConversationId: number | null;
  selectedGameId: number | null;
  chatDraft: string;
  gamePromptDraft: string;
  theme: ThemeId;
  defaultLanguage: LanguageMode;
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
    const current = loadUiState();
    window.localStorage.setItem(UI_STATE_KEY, JSON.stringify({ ...current, ...patch }));
  } catch {
    // Ignore storage quota errors
  }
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
  const key = snapshotStorageKey(userId);
  const fallbackKey = userId ? `${SNAPSHOT_FALLBACK_KEY}_user_${userId}` : SNAPSHOT_FALLBACK_KEY;
  const withTimestamp: WorkspaceSnapshot = {
    ...snapshot,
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
    if (record) return record;
  } catch {
    // Try localStorage fallback
  }

  try {
    const raw = window.localStorage.getItem(fallbackKey);
    if (!raw) return null;
    return JSON.parse(raw) as WorkspaceSnapshot;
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
