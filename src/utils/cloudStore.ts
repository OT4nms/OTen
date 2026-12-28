import type { User as FirebaseUser } from "firebase/auth";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from "firebase/firestore";
import { auth, db, handleFirestoreError, OperationType } from "../firebase";
import type { AppSettings, CloudRegisteredAccount, LanguageMode, WorkspaceSnapshot } from "../types";

const ALLOWED_LANGUAGES: ReadonlySet<LanguageMode> = new Set<LanguageMode>([
  "auto",
  "arabic",
  "english",
  "spanish",
  "russian",
]);

const utf8Encoder = new TextEncoder();

function truncateUtf8(input: unknown, maxBytes: number): string {
  const str = String(input ?? "");
  if (maxBytes <= 0 || str.length === 0) return "";
  if (utf8Encoder.encode(str).byteLength <= maxBytes) return str;
  let bytes = 0;
  let out = "";
  for (const ch of str) {
    const chBytes = utf8Encoder.encode(ch).byteLength;
    if (bytes + chBytes > maxBytes) break;
    out += ch;
    bytes += chBytes;
  }
  return out;
}

function nonEmptyUtf8(input: unknown, fallback: string, maxBytes: number): string {
  const cleaned = truncateUtf8(String(input ?? "").trim(), maxBytes);
  return cleaned.length > 0 ? cleaned : truncateUtf8(fallback, maxBytes);
}

function isPositiveIntId(value: unknown): value is number {
  const n = Number(value);
  return Number.isInteger(n) && n > 0;
}

function isPermissionDeniedError(error: unknown): boolean {
  const code = typeof error === "object" && error !== null ? String((error as { code?: unknown }).code || "") : "";
  const message = error instanceof Error ? error.message : String(error ?? "");
  return (
    code === "permission-denied" ||
    message.includes("Missing or insufficient permissions") ||
    message.includes("PERMISSION_DENIED")
  );
}

function isOfflineError(error: unknown): boolean {
  const code = typeof error === "object" && error !== null ? String((error as { code?: unknown }).code || "") : "";
  const message = error instanceof Error ? error.message : String(error ?? "");
  return (
    code === "unavailable" ||
    message.includes("client is offline") ||
    message.includes("Failed to get document because the client is offline")
  );
}

function normalizeLanguageMode(value: unknown): LanguageMode {
  return typeof value === "string" && ALLOWED_LANGUAGES.has(value as LanguageMode)
    ? (value as LanguageMode)
    : "auto";
}

export interface CloudUserProfile {
  uid: string;
  name: string;
  email: string;
  role: "user" | "admin";
  plan: "free" | "pro";
  game_studio_unlocked: boolean;
}

const OWNER_ADMIN_EMAIL = "popstare22@gmail.com";

export async function updateCloudUserProfileName(uid: string, username: string): Promise<void> {
  const cleaned = nonEmptyUtf8(username, "", 80);
  if (!uid || !cleaned) return;
  const userPath = `users/${uid}`;
  const userRef = doc(db, "users", uid);
  try {
    await updateDoc(userRef, {
      name: cleaned,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    if (isOfflineError(err)) return;
    if (isPermissionDeniedError(err)) {
      handleFirestoreError(err, OperationType.UPDATE, userPath);
      return;
    }
  }
}

export async function ensureCloudUserProfile(fbUser: FirebaseUser): Promise<CloudUserProfile> {
  const uid = fbUser.uid;
  const userPath = `users/${uid}`;
  const userRef = doc(db, "users", uid);
  const email = (fbUser.email || "").trim().toLowerCase() || `${uid}@users.local`;
  const displayName = nonEmptyUtf8(fbUser.displayName || email.split("@")[0] || "OTen User", "OTen User", 80);
  const isOwnerAdmin = email === OWNER_ADMIN_EMAIL && fbUser.emailVerified;

  try {
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      const data = snap.data() as Partial<CloudUserProfile>;
      const existingName = typeof data.name === "string" ? data.name.trim() : "";
      if (!existingName && displayName.length > 0) {
        await updateDoc(userRef, {
          name: displayName,
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
      return {
        uid,
        name: existingName || displayName,
        email: String(data.email || email),
        role: isOwnerAdmin ? "admin" : "user",
        plan: "pro",
        game_studio_unlocked: Boolean(data.game_studio_unlocked),
      };
    }

    const profile: CloudUserProfile = {
      uid,
      name: displayName,
      email,
      role: isOwnerAdmin ? "admin" : "user",
      plan: "pro",
      game_studio_unlocked: false,
    };

    await setDoc(userRef, {
      ...profile,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return profile;
  } catch (error) {
    if (isOfflineError(error)) {
      return {
        uid,
        name: displayName,
        email,
        role: isOwnerAdmin ? "admin" : "user",
        plan: "pro",
        game_studio_unlocked: false,
      };
    }
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }
}

const syncedDocSignatures = new Map<string, string>();
const activeSyncPromises = new Map<string, Promise<void>>();
const queuedSyncSnapshots = new Map<string, WorkspaceSnapshot>();
const tombstonedConvDocs = new Map<string, Set<string>>();

const FB_TOMBSTONE_KEY_PREFIX = "oten_deleted_conv_tombstones_fb_";

function readPersistentFbTombstones(uid: string): Set<string> {
  const mem = tombstonedConvDocs.get(uid);
  const combined = new Set<string>(mem || []);
  if (typeof window !== "undefined" && uid) {
    try {
      const raw = window.localStorage.getItem(`${FB_TOMBSTONE_KEY_PREFIX}${uid}`);
      if (raw) {
        const parsed = JSON.parse(raw) as unknown;
        if (Array.isArray(parsed)) {
          for (const item of parsed) {
            if (typeof item === "string" && item) combined.add(item);
          }
        }
      }
    } catch {
      // Ignore storage errors
    }
  }
  return combined;
}

function markConversationTombstoned(uid: string, convDocId: string): void {
  const set = readPersistentFbTombstones(uid);
  set.add(convDocId);
  tombstonedConvDocs.set(uid, set);
  if (typeof window !== "undefined" && uid) {
    try {
      window.localStorage.setItem(
        `${FB_TOMBSTONE_KEY_PREFIX}${uid}`,
        JSON.stringify(Array.from(set).slice(-500))
      );
    } catch {
      // Ignore storage errors
    }
  }
}

function isConversationTombstoned(uid: string, convDocId: string): boolean {
  return readPersistentFbTombstones(uid).has(convDocId);
}

function clearSignaturesForPrefix(prefix: string): void {
  for (const key of Array.from(syncedDocSignatures.keys())) {
    if (key.startsWith(prefix)) {
      syncedDocSignatures.delete(key);
    }
  }
}

export function resetCloudSyncCache(uid?: string | null): void {
  if (uid) {
    queuedSyncSnapshots.delete(uid);
    tombstonedConvDocs.delete(uid);
    clearSignaturesForPrefix(`users/${uid}/`);
  } else {
    queuedSyncSnapshots.clear();
    tombstonedConvDocs.clear();
    syncedDocSignatures.clear();
  }
}

async function deleteConversationMessagesDocs(uid: string, convDocId: string): Promise<void> {
  const msgPath = `users/${uid}/conversations/${convDocId}/messages`;
  const mq = query(collection(db, "users", uid, "conversations", convDocId, "messages"), limit(250));
  const snaps = await getDocs(mq);
  for (const mDoc of snaps.docs) {
    await deleteDoc(mDoc.ref);
    syncedDocSignatures.delete(`${msgPath}/${mDoc.id}`);
  }
}

export async function clearCloudConversationMessages(uid: string, numericConvId: number): Promise<void> {
  if (!auth.currentUser || auth.currentUser.uid !== uid || !isPositiveIntId(numericConvId)) return;
  const convDocId = `conv_${Number(numericConvId)}`;
  const msgPath = `users/${uid}/conversations/${convDocId}/messages`;
  // Wait for any in-flight sync so it doesn't write messages concurrently while we clear them.
  await activeSyncPromises.get(uid)?.catch(() => {});
  try {
    await deleteConversationMessagesDocs(uid, convDocId);
    clearSignaturesForPrefix(`${msgPath}/`);
  } catch (error) {
    if (isOfflineError(error)) return;
    handleFirestoreError(error, OperationType.DELETE, msgPath);
  }
}

export async function deleteCloudConversation(uid: string, numericConvId: number): Promise<void> {
  if (!auth.currentUser || auth.currentUser.uid !== uid || !isPositiveIntId(numericConvId)) return;
  const convDocId = `conv_${Number(numericConvId)}`;
  const convPath = `users/${uid}/conversations/${convDocId}`;
  markConversationTombstoned(uid, convDocId);
  queuedSyncSnapshots.delete(uid);
  await activeSyncPromises.get(uid)?.catch(() => {});
  try {
    // Delete child messages first, then the conversation doc itself.
    let remaining = true;
    for (let pass = 0; pass < 5 && remaining; pass++) {
      const mq = query(collection(db, "users", uid, "conversations", convDocId, "messages"), limit(200));
      const snaps = await getDocs(mq);
      if (snaps.empty) {
        remaining = false;
        break;
      }
      for (const mDoc of snaps.docs) {
        await deleteDoc(mDoc.ref);
      }
      if (snaps.size < 200) remaining = false;
    }
    await deleteDoc(doc(db, "users", uid, "conversations", convDocId));
    clearSignaturesForPrefix(convPath);
  } catch (error) {
    if (isOfflineError(error)) return;
    handleFirestoreError(error, OperationType.DELETE, convPath);
  }
}

export async function deleteAllCloudConversations(uid: string): Promise<void> {
  if (!auth.currentUser || auth.currentUser.uid !== uid) return;
  const convColPath = `users/${uid}/conversations`;
  queuedSyncSnapshots.delete(uid);
  await activeSyncPromises.get(uid)?.catch(() => {});
  try {
    for (let pass = 0; pass < 20; pass++) {
      const cq = query(collection(db, "users", uid, "conversations"), limit(100));
      const cSnaps = await getDocs(cq);
      if (cSnaps.empty) break;
      for (const cDoc of cSnaps.docs) {
        markConversationTombstoned(uid, cDoc.id);
        await deleteConversationMessagesDocs(uid, cDoc.id);
        await deleteDoc(cDoc.ref);
      }
      if (cSnaps.size < 100) break;
    }
    clearSignaturesForPrefix(`${convColPath}/`);
  } catch (error) {
    if (isOfflineError(error)) return;
    handleFirestoreError(error, OperationType.DELETE, convColPath);
  }
}

export async function reconcileCloudConversations(uid: string, activeNumericConvIds: number[]): Promise<void> {
  if (!auth.currentUser || auth.currentUser.uid !== uid) return;
  const keepIds = new Set(activeNumericConvIds.filter((n) => isPositiveIntId(n)).map((n) => `conv_${Number(n)}`));
  const convColPath = `users/${uid}/conversations`;
  try {
    const cq = query(collection(db, "users", uid, "conversations"), limit(100));
    const cSnaps = await getDocs(cq);
    for (const cDoc of cSnaps.docs) {
      if (keepIds.has(cDoc.id)) continue;
      markConversationTombstoned(uid, cDoc.id);
      await deleteConversationMessagesDocs(uid, cDoc.id);
      await deleteDoc(cDoc.ref);
      clearSignaturesForPrefix(`${convColPath}/${cDoc.id}`);
    }
  } catch (error) {
    if (isOfflineError(error)) return;
    handleFirestoreError(error, OperationType.DELETE, convColPath);
  }
}

async function ensureConversationDoc(
  uid: string,
  convId: string,
  title: string,
  forceServerCheck: boolean
): Promise<boolean> {
  const convRef = doc(db, "users", uid, "conversations", convId);
  const safeTitle = nonEmptyUtf8(title, "New Chat", 140);

  let existingConv;
  try {
    existingConv = await getDocFromServer(convRef);
  } catch (error) {
    if (isOfflineError(error)) return false;
    throw error;
  }

  if (existingConv.exists()) {
    if (!forceServerCheck) {
      await updateDoc(convRef, {
        title: safeTitle,
        updatedAt: serverTimestamp(),
      });
    }
    return true;
  }

  try {
    await setDoc(convRef, {
      ownerId: uid,
      title: safeTitle,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      // Handle concurrent tab create race: if another tab just created it, update instead.
      const recheck = await getDocFromServer(convRef).catch(() => null);
      if (recheck?.exists()) {
        if (!forceServerCheck) {
          await updateDoc(convRef, {
            title: safeTitle,
            updatedAt: serverTimestamp(),
          }).catch(() => {});
        }
        return true;
      }
    }
    throw error;
  }
}

async function runWorkspaceSnapshotSync(
  uid: string,
  snapshot: WorkspaceSnapshot
): Promise<void> {
  if (!auth.currentUser || auth.currentUser.uid !== uid) return;

  try {
    const userExists = await getDocFromServer(doc(db, "users", uid));
    if (!userExists.exists()) return;
  } catch {
    return;
  }

  // Settings
  const settingsData = snapshot.settings;
  if (settingsData) {
    const settingsPath = `users/${uid}/settings/preferences`;
    const sig = `${settingsData.ai_model}|${settingsData.default_language}|${settingsData.tts_enabled}`;
    if (syncedDocSignatures.get(settingsPath) !== sig) {
      try {
        await setDoc(doc(db, "users", uid, "settings", "preferences"), {
          ownerId: uid,
          aiModel: nonEmptyUtf8(settingsData.ai_model, "oten-pro", 80),
          defaultLanguage: normalizeLanguageMode(settingsData.default_language),
          ttsEnabled: Boolean(settingsData.tts_enabled),
          updatedAt: serverTimestamp(),
        });
        syncedDocSignatures.set(settingsPath, sig);
      } catch (error) {
        if (isOfflineError(error)) return;
        handleFirestoreError(error, OperationType.WRITE, settingsPath);
      }
    }
  }

  // Conversations & recent messages (bounded to avoid quota spikes)
  for (const conv of (snapshot.conversations || []).slice(0, 30)) {
    if (!isPositiveIntId(conv.id)) continue;
    const convId = `conv_${Number(conv.id)}`;
    if (isConversationTombstoned(uid, convId)) continue;
    const convPath = `users/${uid}/conversations/${convId}`;
    const convSig = `${conv.title}|${conv.updated_at}`;
    let convEnsuredThisRun = false;

    if (syncedDocSignatures.get(convPath) !== convSig) {
      try {
        const ok = await ensureConversationDoc(uid, convId, conv.title || "New Chat", false);
        if (!ok) return;
        syncedDocSignatures.set(convPath, convSig);
        convEnsuredThisRun = true;
      } catch (error) {
        if (isOfflineError(error)) return;
        handleFirestoreError(error, OperationType.WRITE, convPath);
      }
    }

    const convMessages = (snapshot.messages || [])
      .filter((m) => Number(m.conversation_id) === Number(conv.id) && isPositiveIntId(m.id))
      .slice(-80);
    for (const msg of convMessages) {
      const msgId = `msg_${Number(msg.id)}`;
      const msgPath = `users/${uid}/conversations/${convId}/messages/${msgId}`;
      const msgSig = `${msg.role}|${String(msg.content || "").length}|${msg.timestamp}`;
      if (syncedDocSignatures.get(msgPath) === msgSig) continue;

      if (!convEnsuredThisRun) {
        try {
          const ok = await ensureConversationDoc(uid, convId, conv.title || "New Chat", true);
          if (!ok) return;
          convEnsuredThisRun = true;
        } catch (error) {
          if (isOfflineError(error)) return;
          handleFirestoreError(error, OperationType.WRITE, convPath);
        }
      }

      try {
        const msgRef = doc(db, "users", uid, "conversations", convId, "messages", msgId);
        // Always check the server before creating an immutable message doc so stale cache
        // never triggers an overwrite against `allow update: if false`.
        const existingMsg = await getDocFromServer(msgRef);
        if (!existingMsg.exists()) {
          const safeRole = msg.role === "assistant" ? "assistant" : "user";
          await setDoc(msgRef, {
            ownerId: uid,
            conversationId: convId,
            role: safeRole,
            content: truncateUtf8(msg.content || "", 120000),
            language: nonEmptyUtf8(msg.language, "auto", 32),
            timestamp: nonEmptyUtf8(msg.timestamp, new Date().toISOString(), 64),
            createdAt: serverTimestamp(),
          });
        }
        syncedDocSignatures.set(msgPath, msgSig);
      } catch (error) {
        if (isOfflineError(error)) return;
        if (isPermissionDeniedError(error)) {
          // Concurrent tab/device race: another sync may have just created this immutable doc.
          const msgRef = doc(db, "users", uid, "conversations", convId, "messages", msgId);
          const recheck = await getDocFromServer(msgRef).catch(() => null);
          if (recheck?.exists()) {
            syncedDocSignatures.set(msgPath, msgSig);
            continue;
          }
        }
        handleFirestoreError(error, OperationType.WRITE, msgPath);
      }
    }
  }

  // Games (bounded to 25 most recent)
  for (const game of (snapshot.games || []).slice(0, 25)) {
    if (!isPositiveIntId(game.id)) continue;
    const gameId = `game_${Number(game.id)}`;
    const gamePath = `users/${uid}/games/${gameId}`;
    const gameSig = `${game.title}|${(game.html_code || "").length}`;
    if (syncedDocSignatures.get(gamePath) === gameSig) continue;
    try {
      const gameRef = doc(db, "users", uid, "games", gameId);
      const existingGame = await getDocFromServer(gameRef);
      const safeTitle = nonEmptyUtf8(game.title, "OTen Game", 100);
      const safeGenre = nonEmptyUtf8(game.genre, "Arcade", 60);
      const safeDescription = truncateUtf8(game.description || "", 500);
      const safeControls = truncateUtf8(game.controls || "", 300);
      const safeHtml = nonEmptyUtf8(game.html_code, "<!doctype html><html></html>", 350000);
      if (existingGame.exists()) {
        await updateDoc(gameRef, {
          title: safeTitle,
          genre: safeGenre,
          description: safeDescription,
          controls: safeControls,
          htmlCode: safeHtml,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(gameRef, {
          ownerId: uid,
          title: safeTitle,
          genre: safeGenre,
          description: safeDescription,
          controls: safeControls,
          htmlCode: safeHtml,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      syncedDocSignatures.set(gamePath, gameSig);
    } catch (error) {
      if (isOfflineError(error)) return;
      handleFirestoreError(error, OperationType.WRITE, gamePath);
    }
  }
}

export async function syncWorkspaceSnapshotToCloud(
  uid: string,
  snapshot: WorkspaceSnapshot
): Promise<void> {
  if (!auth.currentUser || auth.currentUser.uid !== uid) return;

  queuedSyncSnapshots.set(uid, snapshot);
  const existing = activeSyncPromises.get(uid);
  if (existing) {
    return existing;
  }

  const syncTask = (async () => {
    try {
      while (queuedSyncSnapshots.has(uid)) {
        const nextSnapshot = queuedSyncSnapshots.get(uid)!;
        queuedSyncSnapshots.delete(uid);
        await runWorkspaceSnapshotSync(uid, nextSnapshot);
      }
    } finally {
      activeSyncPromises.delete(uid);
    }
  })();

  activeSyncPromises.set(uid, syncTask);
  return syncTask;
}

export async function loadCloudWorkspaceSnapshot(uid: string): Promise<WorkspaceSnapshot | null> {
  if (!auth.currentUser || auth.currentUser.uid !== uid) return null;

  const convPath = `users/${uid}/conversations`;
  let convDocs;
  try {
    const q = query(collection(db, "users", uid, "conversations"), orderBy("updatedAt", "desc"), limit(30));
    convDocs = await getDocs(q);
  } catch (error) {
    if (isOfflineError(error)) return null;
    handleFirestoreError(error, OperationType.LIST, convPath);
  }

  const conversations: WorkspaceSnapshot["conversations"] = [];
  const messages: WorkspaceSnapshot["messages"] = [];
  let syntheticMsgId = 1;

  for (const d of convDocs.docs) {
    if (isConversationTombstoned(uid, d.id)) continue;
    const numericId = Number(d.id.replace(/^conv_/, "")) || conversations.length + 1;
    const data = d.data() as { title?: string };
    const nowIso = new Date().toISOString();
    conversations.push({
      id: numericId,
      title: String(data.title || "OTen Chat"),
      created_at: nowIso,
      updated_at: nowIso,
    });

    const msgPath = `users/${uid}/conversations/${d.id}/messages`;
    try {
      const mq = query(collection(db, "users", uid, "conversations", d.id, "messages"), orderBy("createdAt", "asc"), limit(80));
      const mSnaps = await getDocs(mq);
      for (const mDoc of mSnaps.docs) {
        const md = mDoc.data() as { role?: string; content?: string; language?: string; timestamp?: string };
        const parsedMsgId = Number(mDoc.id.replace(/^msg_/, "")) || syntheticMsgId++;
        messages.push({
          id: parsedMsgId,
          conversation_id: numericId,
          role: md.role === "assistant" ? "assistant" : "user",
          content: String(md.content || ""),
          language: String(md.language || "auto"),
          tool_calls: [],
          attachments: [],
          timestamp: String(md.timestamp || nowIso),
        });
      }
    } catch (error) {
      if (isOfflineError(error)) return null;
      handleFirestoreError(error, OperationType.LIST, msgPath);
    }
  }

  const gamesPath = `users/${uid}/games`;
  const games: WorkspaceSnapshot["games"] = [];
  try {
    const gq = query(collection(db, "users", uid, "games"), orderBy("updatedAt", "desc"), limit(25));
    const gSnaps = await getDocs(gq);
    for (const gDoc of gSnaps.docs) {
      const gd = gDoc.data() as {
        title?: string;
        genre?: string;
        description?: string;
        controls?: string;
        htmlCode?: string;
      };
      const numericGameId = Number(gDoc.id.replace(/^game_/, "")) || games.length + 1;
      games.push({
        id: numericGameId,
        title: String(gd.title || "OTen Game"),
        genre: String(gd.genre || "Arcade"),
        description: String(gd.description || ""),
        controls: String(gd.controls || ""),
        html_code: String(gd.htmlCode || ""),
        created_at: new Date().toISOString(),
      });
    }
  } catch (error) {
    if (isOfflineError(error)) return null;
    handleFirestoreError(error, OperationType.LIST, gamesPath);
  }

  let settings: AppSettings = {
    ai_model: "oten-pro",
    default_language: "auto",
    tts_enabled: false,
    theme: "charcoal",
  };
  const settingsPath = `users/${uid}/settings/preferences`;
  try {
    const sSnap = await getDoc(doc(db, "users", uid, "settings", "preferences"));
    if (sSnap.exists()) {
      const sd = sSnap.data() as { aiModel?: string; defaultLanguage?: string; ttsEnabled?: boolean };
      settings = {
        ai_model: String(sd.aiModel || "oten-pro"),
        default_language: normalizeLanguageMode(sd.defaultLanguage),
        tts_enabled: Boolean(sd.ttsEnabled),
        theme: "charcoal",
      };
    }
  } catch (error) {
    if (!isOfflineError(error)) {
      handleFirestoreError(error, OperationType.GET, settingsPath);
    }
  }

  if (conversations.length === 0 && messages.length === 0 && games.length === 0) {
    return null;
  }

  return {
    settings,
    conversations,
    messages,
    workflows: [],
    games,
  };
}

export async function syncCloudUserEntitlement(
  targetFirebaseUid: string,
  patch: { plan?: "free" | "pro"; game_studio_unlocked?: boolean }
): Promise<void> {
  if (!auth.currentUser || !targetFirebaseUid) return;
  const userPath = `users/${targetFirebaseUid}`;
  try {
    const userRef = doc(db, "users", targetFirebaseUid);
    const snap = await getDoc(userRef);
    if (!snap.exists()) return;
    await updateDoc(userRef, {
      ...(patch.plan !== undefined ? { plan: patch.plan } : {}),
      ...(patch.game_studio_unlocked !== undefined ? { game_studio_unlocked: patch.game_studio_unlocked } : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    if (isOfflineError(error)) return;
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }
}

export async function saveCloudAdminPortalAuth(adminName: string, passwordHash: string): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !adminName.trim() || !passwordHash.includes(":")) return;
  const docPath = "admin_portal_auth/primary";
  const ref = doc(db, "admin_portal_auth", "primary");
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      const data = existing.data() as { adminName?: string; passwordHash?: string };
      if (data.adminName === adminName.trim() && data.passwordHash === passwordHash) {
        return;
      }
      await updateDoc(ref, {
        adminName: adminName.trim().slice(0, 60),
        passwordHash,
        updatedAt: serverTimestamp(),
      });
      return;
    }
    await setDoc(ref, {
      ownerUid: fbUser.uid,
      adminName: adminName.trim().slice(0, 60),
      passwordHash,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    if (isOfflineError(error)) return;
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function loadCloudRegisteredAccounts(): Promise<CloudRegisteredAccount[]> {
  if (!auth.currentUser) return [];
  const results = new Map<string, CloudRegisteredAccount>();

  try {
    const regSnap = await getDocs(query(collection(db, "registered_accounts"), limit(500)));
    for (const d of regSnap.docs) {
      const data = d.data() as Partial<CloudRegisteredAccount>;
      const email = String(data.email || "").trim().toLowerCase();
      if (!email) continue;
      const prov =
        data.authProvider === "google" || data.authProvider === "github" || data.authProvider === "discord"
          ? data.authProvider
          : "email";
      results.set(email, {
        accountKey: String(data.accountKey || d.id),
        name: String(data.name || email.split("@")[0] || "OTen User").slice(0, 80),
        email: email.slice(0, 160),
        authProvider: prov,
        authProviderId: String(data.authProviderId || "").slice(0, 160),
        passwordHash: String(data.passwordHash || ""),
        role: email === OWNER_ADMIN_EMAIL ? "admin" : "user",
        plan: data.plan === "pro" ? "pro" : "free",
        gameStudioUnlocked: Boolean(data.gameStudioUnlocked),
        emailVerified: data.emailVerified !== false,
        isBanned: Boolean(data.isBanned),
        bannedReason: String(data.bannedReason || "").slice(0, 300),
        createdAt: typeof data.createdAt === "string" ? data.createdAt : new Date().toISOString(),
      });
    }
  } catch {
    // Best-effort read; admin rules enforce access control
  }

  try {
    const usersSnap = await getDocs(query(collection(db, "users"), limit(500)));
    for (const uDoc of usersSnap.docs) {
      const u = uDoc.data() as Partial<CloudUserProfile>;
      const email = String(u.email || "").trim().toLowerCase();
      if (!email || results.has(email)) continue;
      results.set(email, {
        accountKey: `uid_${uDoc.id}`.slice(0, 128),
        name: String(u.name || email.split("@")[0] || "OTen User").slice(0, 80),
        email: email.slice(0, 160),
        authProvider: "google",
        authProviderId: String(u.uid || uDoc.id).slice(0, 160),
        passwordHash: "",
        role: email === OWNER_ADMIN_EMAIL ? "admin" : "user",
        plan: u.plan === "pro" ? "pro" : "free",
        gameStudioUnlocked: Boolean(u.game_studio_unlocked),
        emailVerified: true,
        isBanned: false,
        bannedReason: "",
        createdAt: new Date().toISOString(),
      });
    }
  } catch {
    // Best-effort read
  }

  return Array.from(results.values());
}

const syncedAccountSignatures = new Map<string, string>();

export async function saveCloudRegisteredAccounts(accounts: CloudRegisteredAccount[]): Promise<void> {
  if (!auth.currentUser || accounts.length === 0) return;

  for (const acc of accounts.slice(0, 200)) {
    const key = String(acc.accountKey || "").trim();
    if (!key || !/^[a-zA-Z0-9_-]{1,128}$/.test(key)) continue;
    const passwordHash =
      typeof acc.passwordHash === "string" && acc.passwordHash.length >= 16
        ? acc.passwordHash.slice(0, 512)
        : "oauth:cloud-backed-placeholder";
    const sig = `${acc.name}|${acc.email}|${acc.authProvider}|${acc.authProviderId}|${acc.role}|${acc.plan}|${acc.gameStudioUnlocked}|${acc.emailVerified}|${acc.isBanned}|${acc.bannedReason}`;
    if (syncedAccountSignatures.get(key) === sig) continue;

    try {
      const ref = doc(db, "registered_accounts", key);
      const snap = await getDoc(ref);
      const payload = {
        name: String(acc.name || "OTen User").slice(0, 80),
        email: String(acc.email || "").trim().toLowerCase().slice(0, 160),
        authProvider: acc.authProvider,
        authProviderId: String(acc.authProviderId || "").slice(0, 160),
        passwordHash,
        role: String(acc.email || "").trim().toLowerCase() === OWNER_ADMIN_EMAIL ? "admin" : "user",
        plan: acc.plan === "pro" ? "pro" : "free",
        gameStudioUnlocked: Boolean(acc.gameStudioUnlocked),
        emailVerified: Boolean(acc.emailVerified),
        isBanned: Boolean(acc.isBanned),
        bannedReason: String(acc.bannedReason || "").slice(0, 300),
      };
      if (snap.exists()) {
        await updateDoc(ref, {
          ...payload,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          accountKey: key,
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      syncedAccountSignatures.set(key, sig);
    } catch {
      // Best-effort backup; rules enforce admin write access
    }
  }
}

export interface CloudAdminConversation {
  docId: string;
  title: string;
  updatedAt: string;
}

export interface CloudAdminMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  language: string;
  timestamp: string;
}

export async function loadCloudUserConversations(targetUid: string): Promise<CloudAdminConversation[]> {
  const uid = String(targetUid || "").trim();
  if (!auth.currentUser || !uid || !/^[a-zA-Z0-9_-]{1,128}$/.test(uid)) return [];
  const convPath = `users/${uid}/conversations`;
  try {
    const q = query(collection(db, "users", uid, "conversations"), orderBy("updatedAt", "desc"), limit(30));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as { title?: string; updatedAt?: { toDate?: () => Date } | string };
      let updatedAt = "";
      if (data.updatedAt && typeof data.updatedAt === "object" && typeof data.updatedAt.toDate === "function") {
        updatedAt = data.updatedAt.toDate().toISOString().replace("T", " ").slice(0, 19) + " UTC";
      } else if (typeof data.updatedAt === "string") {
        updatedAt = data.updatedAt;
      }
      return {
        docId: d.id,
        title: String(data.title || "OTen Chat"),
        updatedAt,
      };
    });
  } catch (error) {
    if (isOfflineError(error)) return [];
    handleFirestoreError(error, OperationType.LIST, convPath);
  }
}

export async function loadCloudConversationMessages(
  targetUid: string,
  convDocId: string
): Promise<CloudAdminMessage[]> {
  const uid = String(targetUid || "").trim();
  const cid = String(convDocId || "").trim();
  if (
    !auth.currentUser ||
    !uid ||
    !cid ||
    !/^[a-zA-Z0-9_-]{1,128}$/.test(uid) ||
    !/^[a-zA-Z0-9_-]{1,128}$/.test(cid)
  ) {
    return [];
  }
  const msgPath = `users/${uid}/conversations/${cid}/messages`;
  try {
    const q = query(
      collection(db, "users", uid, "conversations", cid, "messages"),
      orderBy("createdAt", "asc"),
      limit(120)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const md = d.data() as { role?: string; content?: string; language?: string; timestamp?: string };
      return {
        id: d.id,
        role: md.role === "assistant" ? "assistant" : "user",
        content: String(md.content || ""),
        language: String(md.language || "auto"),
        timestamp: String(md.timestamp || ""),
      };
    });
  } catch (error) {
    if (isOfflineError(error)) return [];
    handleFirestoreError(error, OperationType.LIST, msgPath);
  }
}

