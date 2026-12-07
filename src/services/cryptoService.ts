import { gcm } from '@noble/ciphers/aes';
import { pbkdf2 } from '@noble/hashes/pbkdf2';
import { sha256 } from '@noble/hashes/sha256';
import { bytesToHex, bytesToUtf8, utf8ToBytes } from '@noble/hashes/utils';

export type RandomBytesFn = (length: number) => Uint8Array;

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const BASE64_LOOKUP = new Uint8Array(256).fill(255);
for (let i = 0; i < BASE64_CHARS.length; i++) {
  BASE64_LOOKUP[BASE64_CHARS.charCodeAt(i)] = i;
}

export function bytesToBase64(bytes: Uint8Array): string {
  const len = bytes.length;
  if (len === 0) return '';
  const chunks: string[] = [];
  const CHUNK_TRIPLETS = 4096; // 12KB raw -> 16KB base64 per chunk to minimize GC pressure
  for (let offset = 0; offset < len; offset += CHUNK_TRIPLETS * 3) {
    const end = Math.min(len, offset + CHUNK_TRIPLETS * 3);
    let chunk = '';
    for (let i = offset; i < end; i += 3) {
      const b0 = bytes[i];
      const b1 = i + 1 < len ? bytes[i + 1] : 0;
      const b2 = i + 2 < len ? bytes[i + 2] : 0;

      const triple = (b0 << 16) | (b1 << 8) | b2;
      chunk +=
        BASE64_CHARS[(triple >> 18) & 0x3f] +
        BASE64_CHARS[(triple >> 12) & 0x3f] +
        (i + 1 < len ? BASE64_CHARS[(triple >> 6) & 0x3f] : '=') +
        (i + 2 < len ? BASE64_CHARS[triple & 0x3f] : '=');
    }
    chunks.push(chunk);
  }
  return chunks.join('');
}

export function base64ToBytes(base64: string): Uint8Array {
  const clean = base64.replace(/[\r\n\s]/g, '');
  if (clean.length === 0) {
    return new Uint8Array(0);
  }
  if (clean.length % 4 !== 0) {
    throw new Error('بيانات Base64 غير صالحة.');
  }

  let padding = 0;
  if (clean.endsWith('==')) padding = 2;
  else if (clean.endsWith('=')) padding = 1;

  const byteLength = (clean.length / 4) * 3 - padding;
  const out = new Uint8Array(byteLength);
  let outIndex = 0;

  for (let i = 0; i < clean.length; i += 4) {
    const c0 = BASE64_LOOKUP[clean.charCodeAt(i)];
    const c1 = BASE64_LOOKUP[clean.charCodeAt(i + 1)];
    const isPad2 = clean[i + 2] === '=';
    const isPad3 = clean[i + 3] === '=';
    const c2 = isPad2 ? 0 : BASE64_LOOKUP[clean.charCodeAt(i + 2)];
    const c3 = isPad3 ? 0 : BASE64_LOOKUP[clean.charCodeAt(i + 3)];

    if (c0 === 255 || c1 === 255 || (!isPad2 && c2 === 255) || (!isPad3 && c3 === 255)) {
      throw new Error('بيانات Base64 تالفة.');
    }

    const triple = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3;
    if (outIndex < byteLength) out[outIndex++] = (triple >> 16) & 0xff;
    if (outIndex < byteLength) out[outIndex++] = (triple >> 8) & 0xff;
    if (outIndex < byteLength) out[outIndex++] = triple & 0xff;
  }

  return out;
}

/**
 * Generates cryptographically secure random bytes.
 * Uses Expo Crypto on React Native and WebCrypto / Node crypto fallback in tests.
 */
export function defaultRandomBytes(length: number): Uint8Array {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const ExpoCrypto = require('expo-crypto') as {
      getRandomBytes?: (byteCount: number) => Uint8Array;
    };
    if (ExpoCrypto && typeof ExpoCrypto.getRandomBytes === 'function') {
      return ExpoCrypto.getRandomBytes(length);
    }
  } catch {
    // Fallback to global crypto in Node/Jest environment
  }

  const gCrypto = (globalThis as { crypto?: { getRandomValues?: (arr: Uint8Array) => Uint8Array } })
    .crypto;
  if (gCrypto && typeof gCrypto.getRandomValues === 'function') {
    const buf = new Uint8Array(length);
    gCrypto.getRandomValues(buf);
    return buf;
  }

  throw new Error('لا يتوفر مولد أرقام عشوائية آمن على هذا الجهاز.');
}

export function sha256Hex(text: string): string {
  return bytesToHex(sha256(utf8ToBytes(text)));
}

export function deriveKeyPbkdf2(
  secret: string,
  salt: Uint8Array,
  iterations: number,
  keyLength = 32
): Uint8Array {
  return pbkdf2(sha256, utf8ToBytes(secret), salt, {
    c: iterations,
    dkLen: keyLength,
  });
}

export function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

export const BACKUP_PBKDF2_ITERATIONS = 15_000;
export const BACKUP_SALT_BYTES = 16;
export const BACKUP_IV_BYTES = 12;

export interface AesGcmEncryptionResult {
  ciphertextBase64: string;
  saltBase64: string;
  ivBase64: string;
  iterations: number;
}

export function encryptStringAes256Gcm(
  plaintext: string,
  password: string,
  options?: { iterations?: number; randomBytes?: RandomBytesFn }
): AesGcmEncryptionResult {
  const iterations = options?.iterations ?? BACKUP_PBKDF2_ITERATIONS;
  const randomBytes = options?.randomBytes ?? defaultRandomBytes;

  const salt = randomBytes(BACKUP_SALT_BYTES);
  const iv = randomBytes(BACKUP_IV_BYTES);
  const key = deriveKeyPbkdf2(password, salt, iterations, 32);

  const cipher = gcm(key, iv);
  const ciphertext = cipher.encrypt(utf8ToBytes(plaintext));

  return {
    ciphertextBase64: bytesToBase64(ciphertext),
    saltBase64: bytesToBase64(salt),
    ivBase64: bytesToBase64(iv),
    iterations,
  };
}

export function decryptStringAes256Gcm(
  ciphertextBase64: string,
  password: string,
  saltBase64: string,
  ivBase64: string,
  iterations: number
): string {
  if (!Number.isInteger(iterations) || iterations < 1_000 || iterations > 2_000_000) {
    throw new Error('معاملات التشفير في الملف غير صالحة.');
  }

  let salt: Uint8Array;
  let iv: Uint8Array;
  let ciphertext: Uint8Array;
  try {
    salt = base64ToBytes(saltBase64);
    iv = base64ToBytes(ivBase64);
    ciphertext = base64ToBytes(ciphertextBase64);
  } catch {
    throw new Error('ملف النسخة الاحتياطية المشفر تالف.');
  }

  if (salt.length < 8 || iv.length !== 12 || ciphertext.length < 16) {
    throw new Error('بنية التشفير في ملف النسخة الاحتياطية غير صالحة.');
  }

  const key = deriveKeyPbkdf2(password, salt, iterations, 32);
  try {
    const cipher = gcm(key, iv);
    const plaintextBytes = cipher.decrypt(ciphertext);
    return bytesToUtf8(plaintextBytes);
  } catch {
    throw new Error('كلمة المرور غير صحيحة أو أن ملف النسخة الاحتياطية تالف.');
  }
}

export function canonicalJsonStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJsonStringify(item)).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  const pairs = keys.map(
    (key) => `${JSON.stringify(key)}:${canonicalJsonStringify(obj[key])}`
  );
  return `{${pairs.join(',')}}`;
}
