/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { EncryptedEnvelope } from './types';

export const KDF_ITERATIONS = 210_000;
export const MASTER_KEY_BYTES = 32;
export const NONCE_BYTES = 12;
export const SALT_BYTES = 16;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function utf8Encode(text: string): Uint8Array {
  return encoder.encode(text);
}

export function utf8Decode(bytes: Uint8Array): string {
  return decoder.decode(bytes);
}

export function randomBytes(length: number): Uint8Array {
  const out = new Uint8Array(length);
  crypto.getRandomValues(out);
  return out;
}

export function wipeBytes(bytes: Uint8Array | null | undefined): void {
  if (!bytes) return;
  bytes.fill(0);
}

function toBufferSource(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export function bytesToHex(bytes: Uint8Array): string {
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

export function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

export async function sha256Bytes(data: Uint8Array): Promise<Uint8Array> {
  const digest = await crypto.subtle.digest('SHA-256', toBufferSource(data));
  return new Uint8Array(digest);
}

export async function sha256Hex(input: string | Uint8Array): Promise<string> {
  const bytes = typeof input === 'string' ? utf8Encode(input) : input;
  return bytesToHex(await sha256Bytes(bytes));
}

export async function deriveKeyFromPassphrase(
  passphrase: string,
  salt: Uint8Array,
  iterations: number = KDF_ITERATIONS
): Promise<Uint8Array> {
  const rawPass = utf8Encode(passphrase);
  try {
    const baseKey = await crypto.subtle.importKey(
      'raw',
      toBufferSource(rawPass),
      'PBKDF2',
      false,
      ['deriveBits']
    );
    const bits = await crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        hash: 'SHA-256',
        salt: toBufferSource(salt),
        iterations,
      },
      baseKey,
      MASTER_KEY_BYTES * 8
    );
    return new Uint8Array(bits);
  } finally {
    wipeBytes(rawPass);
  }
}

export async function deriveVerifier(keyBytes: Uint8Array): Promise<Uint8Array> {
  const label = utf8Encode('oten.v1.verifier');
  const buf = new Uint8Array(keyBytes.length + label.length);
  buf.set(keyBytes, 0);
  buf.set(label, keyBytes.length);
  try {
    return await sha256Bytes(buf);
  } finally {
    wipeBytes(buf);
  }
}

async function importAesKey(keyBytes: Uint8Array, usage: KeyUsage[]): Promise<CryptoKey> {
  if (keyBytes.length !== MASTER_KEY_BYTES) {
    throw new Error('Invalid symmetric key size (expected 32 bytes).');
  }
  return crypto.subtle.importKey(
    'raw',
    toBufferSource(keyBytes),
    { name: 'AES-GCM', length: 256 },
    false,
    usage
  );
}

export async function encryptEnvelope(
  keyBytes: Uint8Array,
  plaintext: Uint8Array,
  aadLabel: string
): Promise<EncryptedEnvelope> {
  const key = await importAesKey(keyBytes, ['encrypt']);
  const iv = randomBytes(NONCE_BYTES);
  const aad = utf8Encode(aadLabel);
  const ct = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: toBufferSource(iv), additionalData: toBufferSource(aad), tagLength: 128 },
    key,
    toBufferSource(plaintext)
  );
  return {
    magic: 'OTEN',
    version: 1,
    alg: 'AES-256-GCM',
    ivB64: bytesToBase64(iv),
    aadB64: bytesToBase64(aad),
    ctB64: bytesToBase64(new Uint8Array(ct)),
  };
}

export async function decryptEnvelope(
  keyBytes: Uint8Array,
  envelope: EncryptedEnvelope,
  expectedAadLabel?: string
): Promise<Uint8Array> {
  if (envelope.magic !== 'OTEN' || envelope.version !== 1 || envelope.alg !== 'AES-256-GCM') {
    throw new Error('Unsupported or corrupted OTEN envelope header.');
  }
  const key = await importAesKey(keyBytes, ['decrypt']);
  const iv = base64ToBytes(envelope.ivB64);
  const aad = base64ToBytes(envelope.aadB64);
  if (expectedAadLabel !== undefined && !constantTimeEqual(aad, utf8Encode(expectedAadLabel))) {
    throw new Error('AAD context mismatch — substitution rejected.');
  }
  const ct = base64ToBytes(envelope.ctB64);
  try {
    const pt = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: toBufferSource(iv), additionalData: toBufferSource(aad), tagLength: 128 },
      key,
      toBufferSource(ct)
    );
    return new Uint8Array(pt);
  } catch {
    throw new Error('Authentication tag failed — wrong key or corrupted ciphertext.');
  }
}

export function generateRecoveryCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = randomBytes(16);
  const chars = Array.from(bytes, (b) => alphabet[b % alphabet.length]);
  wipeBytes(bytes);
  return `${chars.slice(0, 4).join('')}-${chars.slice(4, 8).join('')}-${chars.slice(8, 12).join('')}-${chars.slice(12, 16).join('')}`;
}

export interface SelfTestStep {
  name: string;
  ok: boolean;
  detail: string;
}

export async function runCryptoSelfTest(): Promise<{ passed: boolean; steps: SelfTestStep[] }> {
  const steps: SelfTestStep[] = [];
  const key = randomBytes(MASTER_KEY_BYTES);
  const sample = utf8Encode('OTEN-SELFTEST-VECTOR-V1');
  try {
    const env = await encryptEnvelope(key, sample, 'selftest:v1');
    const dec = await decryptEnvelope(key, env, 'selftest:v1');
    const rtOk = constantTimeEqual(sample, dec);
    steps.push({
      name: 'AEAD Round-Trip (AES-256-GCM)',
      ok: rtOk,
      detail: rtOk ? 'Decrypted bytes match original payload.' : 'Byte mismatch detected.',
    });

    const ctBytes = base64ToBytes(env.ctB64);
    ctBytes[0] ^= 0xff;
    let tamperRejected = false;
    try {
      await decryptEnvelope(key, { ...env, ctB64: bytesToBase64(ctBytes) }, 'selftest:v1');
    } catch {
      tamperRejected = true;
    }
    steps.push({
      name: 'Ciphertext Tamper Rejection',
      ok: tamperRejected,
      detail: tamperRejected ? 'Single-bit flip rejected by 128-bit auth tag.' : 'Tampering accepted.',
    });

    let aadRejected = false;
    try {
      await decryptEnvelope(key, env, 'selftest:wrong-context');
    } catch {
      aadRejected = true;
    }
    steps.push({
      name: 'AAD Context Binding',
      ok: aadRejected,
      detail: aadRejected ? 'Relocated envelope rejected.' : 'Context mismatch accepted.',
    });

    const hashOk =
      (await sha256Hex('')) === 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
    steps.push({
      name: 'SHA-256 FIPS 180-4 Vector',
      ok: hashOk,
      detail: hashOk ? 'Known empty-input digest verified.' : 'Digest mismatch.',
    });

    const rngOk = !constantTimeEqual(randomBytes(16), randomBytes(16));
    steps.push({
      name: 'CSPRNG Nonce Uniqueness',
      ok: rngOk,
      detail: rngOk ? 'Distinct random nonces generated.' : 'Duplicate nonce observed.',
    });

    wipeBytes(dec);
    return { passed: steps.every((s) => s.ok), steps };
  } finally {
    wipeBytes(key);
    wipeBytes(sample);
  }
}

export async function runUpdateSignatureCheck(): Promise<{
  algorithm: string;
  validOk: boolean;
  tamperedRejected: boolean;
  fingerprint: string;
}> {
  const manifest = JSON.stringify({
    product: 'OTen',
    version: '1.0.0',
    platform: 'windows-x64',
    built: '2026-12-27T00:00:00Z',
  });
  const tampered = manifest.replace('1.0.0', '1.0.1');
  const mBytes = utf8Encode(manifest);
  const tBytes = utf8Encode(tampered);

  try {
    const pair = (await crypto.subtle.generateKey(
      { name: 'Ed25519' } as unknown as AlgorithmIdentifier,
      true,
      ['sign', 'verify']
    )) as CryptoKeyPair;
    const rawPub = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
    const sig = await crypto.subtle.sign(
      { name: 'Ed25519' } as unknown as AlgorithmIdentifier,
      pair.privateKey,
      toBufferSource(mBytes)
    );
    const validOk = await crypto.subtle.verify(
      { name: 'Ed25519' } as unknown as AlgorithmIdentifier,
      pair.publicKey,
      sig,
      toBufferSource(mBytes)
    );
    const badOk = await crypto.subtle.verify(
      { name: 'Ed25519' } as unknown as AlgorithmIdentifier,
      pair.publicKey,
      sig,
      toBufferSource(tBytes)
    );
    return {
      algorithm: 'Ed25519 (native C++20 uses libsodium crypto_sign_verify_detached)',
      validOk,
      tamperedRejected: !badOk,
      fingerprint: (await sha256Hex(rawPub)).slice(0, 16),
    };
  } catch {
    const pair = await crypto.subtle.generateKey(
      { name: 'ECDSA', namedCurve: 'P-256' },
      true,
      ['sign', 'verify']
    );
    const rawPub = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
    const sig = await crypto.subtle.sign(
      { name: 'ECDSA', hash: 'SHA-256' },
      pair.privateKey,
      toBufferSource(mBytes)
    );
    const validOk = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      pair.publicKey,
      sig,
      toBufferSource(mBytes)
    );
    const badOk = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      pair.publicKey,
      sig,
      toBufferSource(tBytes)
    );
    return {
      algorithm: 'ECDSA P-256 / SHA-256 (browser fallback; native uses Ed25519)',
      validOk,
      tamperedRejected: !badOk,
      fingerprint: (await sha256Hex(rawPub)).slice(0, 16),
    };
  }
}

export function downloadLocalFile(filename: string, content: string | Uint8Array, mime: string): void {
  const part: BlobPart = typeof content === 'string' ? content : toBufferSource(content);
  const blob = new Blob([part], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
