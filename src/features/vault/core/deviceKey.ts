/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

const KEY_DB_NAME = 'oten.vault.devicekey.v1';
const KEY_DB_VERSION = 1;
const KEY_STORE = 'keys';

interface StoredWrappedKey {
  kek: CryptoKey; // non-extractable AES-256-GCM key managed by browser WebCrypto
  iv: Uint8Array;
  wrappedMasterKey: ArrayBuffer;
}

function openKeyDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(KEY_DB_NAME, KEY_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(KEY_STORE)) {
        db.createObjectStore(KEY_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open local device keystore.'));
  });
}

async function readRecord(uid: string): Promise<StoredWrappedKey | null> {
  const db = await openKeyDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(KEY_STORE, 'readonly');
    const req = tx.objectStore(KEY_STORE).get(uid);
    req.onsuccess = () => {
      db.close();
      resolve((req.result as StoredWrappedKey | undefined) ?? null);
    };
    req.onerror = () => {
      db.close();
      reject(req.error ?? new Error('Failed to read local device key.'));
    };
  });
}

async function writeRecord(uid: string, record: StoredWrappedKey): Promise<void> {
  const db = await openKeyDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(KEY_STORE, 'readwrite');
    tx.objectStore(KEY_STORE).put(record, uid);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Failed to persist local device key.'));
    };
  });
}

export async function clearAllDeviceKeys(): Promise<void> {
  const db = await openKeyDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(KEY_STORE, 'readwrite');
    tx.objectStore(KEY_STORE).clear();
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Failed to clear device keys.'));
    };
  });
}

/**
 * Unwraps (or creates on first sign-in) a per-user 32-byte AES-256-GCM master
 * key protected by a non-extractable Web Crypto CryptoKey stored in IndexedDB.
 * Plaintext master keys are never persisted to localStorage.
 */
export async function loadOrCreateDeviceMasterKey(uid: string): Promise<Uint8Array> {
  const existing = await readRecord(uid);
  if (existing) {
    const ivCopy = new Uint8Array(existing.iv.byteLength);
    ivCopy.set(existing.iv);
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: ivCopy },
      existing.kek,
      existing.wrappedMasterKey
    );
    return new Uint8Array(plain);
  }

  const kek = await crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
  const masterKey = crypto.getRandomValues(new Uint8Array(32));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const wrappedMasterKey = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    kek,
    masterKey
  );
  await writeRecord(uid, { kek, iv, wrappedMasterKey });
  return masterKey;
}

function totpKeyId(uid: string): string {
  return `totp:${uid}`;
}

export async function saveTotpSecret(uid: string, secret: string): Promise<void> {
  // Ensure the per-user non-extractable KEK exists.
  await loadOrCreateDeviceMasterKey(uid);
  const parent = await readRecord(uid);
  if (!parent) throw new Error('Device keystore unavailable.');
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(secret);
  const wrapped = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    parent.kek,
    encoded
  );
  await writeRecord(totpKeyId(uid), {
    kek: parent.kek,
    iv,
    wrappedMasterKey: wrapped,
  });
}

export async function loadTotpSecret(uid: string): Promise<string | null> {
  const rec = await readRecord(totpKeyId(uid));
  if (!rec) return null;
  try {
    const ivCopy = new Uint8Array(rec.iv.byteLength);
    ivCopy.set(rec.iv);
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: ivCopy },
      rec.kek,
      rec.wrappedMasterKey
    );
    return new TextDecoder().decode(plain);
  } catch {
    return null;
  }
}

export async function clearTotpSecret(uid: string): Promise<void> {
  const db = await openKeyDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(KEY_STORE, 'readwrite');
    tx.objectStore(KEY_STORE).delete(totpKeyId(uid));
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Failed to remove 2FA secret.'));
    };
  });
}
