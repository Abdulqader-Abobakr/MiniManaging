import * as ExpoCrypto from 'expo-crypto';
import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';
import { AutoLockTimeoutSec } from '../types';
import { normalizeDigits } from '../utils';
import {
  base64ToBytes,
  bytesToBase64,
  constantTimeEqual,
  defaultRandomBytes,
  deriveKeyPbkdf2,
  RandomBytesFn,
  sha256Hex,
} from './cryptoService';
import { validatePin } from './validationService';

// Single consolidated Keystore entry for fast 1-read / 1-write Android SecureStore performance
const KEY_PIN_RECORD_V2 = 'mm_sec_pin_record_v2';

// Legacy v1 keys (read-only fallback for seamless migration)
const KEY_PIN_SALT_V1 = 'mm_sec_pin_salt_v1';
const KEY_PIN_HASH_V1 = 'mm_sec_pin_hash_v1';
const KEY_PIN_ITERATIONS_V1 = 'mm_sec_pin_iterations_v1';
const KEY_FAILED_ATTEMPTS_V1 = 'mm_sec_failed_attempts_v1';
const KEY_LOCKOUT_UNTIL_V1 = 'mm_sec_lockout_until_v1';

const KEY_BIOMETRIC_ENABLED = 'mm_sec_biometric_enabled_v1';

export const PIN_ALG_NATIVE_SHA256 = 'sha256-v2';
export const PIN_HASH_ITERATIONS = 2_000;
const PIN_SALT_BYTES = 32;
const MAX_ATTEMPTS_BEFORE_LOCKOUT = 5;

export interface SecureKeyValueStore {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
}

export const expoSecureStoreAdapter: SecureKeyValueStore = {
  getItemAsync: (key) => SecureStore.getItemAsync(key),
  setItemAsync: (key, value) => SecureStore.setItemAsync(key, value),
  deleteItemAsync: (key) => SecureStore.deleteItemAsync(key),
};

export interface PinVerificationResult {
  success: boolean;
  error?: string;
  lockedUntilMs?: number;
  remainingAttempts?: number;
}

export interface BiometricCapability {
  available: boolean;
  enrolled: boolean;
  label: string;
}

interface StoredPinRecord {
  salt: string | null;
  hash: string | null;
  alg: string | null;
  iterations: number | null;
  failedAttempts: number;
  lockoutUntilMs: number | null;
}

// In-memory cache for the default SecureStore adapter (holds salted hash only — never plaintext)
let defaultStoreCache: StoredPinRecord | null = null;

export function clearPinMemoryCache(): void {
  defaultStoreCache = null;
}

/**
 * Computes salted SHA-256 using native Android/iOS hardware-accelerated ExpoCrypto
 * (< 2ms even in Expo Go / Dev mode), with identical pure-JS SHA-256 fallback for Jest.
 */
async function computeSaltedPinHashHex(pin: string, saltBase64: string): Promise<string> {
  const material = `shumoukh-pin-v2:${saltBase64}:${pin}`;
  if (typeof ExpoCrypto.digestStringAsync === 'function') {
    try {
      return await ExpoCrypto.digestStringAsync(
        ExpoCrypto.CryptoDigestAlgorithm.SHA256,
        material
      );
    } catch {
      // Fallback to identical pure-JS SHA-256
    }
  }
  return sha256Hex(material);
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim().toLowerCase();
  const len = Math.floor(clean.length / 2);
  const out = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

async function savePinRecordV2(
  store: SecureKeyValueStore,
  record: StoredPinRecord
): Promise<void> {
  if (store === expoSecureStoreAdapter) {
    defaultStoreCache = record;
  }
  await store.setItemAsync(KEY_PIN_RECORD_V2, JSON.stringify(record));
}

async function loadPinRecord(store: SecureKeyValueStore): Promise<StoredPinRecord> {
  const isDefault = store === expoSecureStoreAdapter;
  if (isDefault && defaultStoreCache) {
    return defaultStoreCache;
  }

  // Fast path: 1 single SecureStore read
  const rawV2 = await store.getItemAsync(KEY_PIN_RECORD_V2);
  if (rawV2) {
    try {
      const parsed = JSON.parse(rawV2) as Partial<StoredPinRecord>;
      const record: StoredPinRecord = {
        salt: typeof parsed.salt === 'string' ? parsed.salt : null,
        hash: typeof parsed.hash === 'string' ? parsed.hash : null,
        alg: typeof parsed.alg === 'string' ? parsed.alg : null,
        iterations: typeof parsed.iterations === 'number' ? parsed.iterations : null,
        failedAttempts: typeof parsed.failedAttempts === 'number' ? parsed.failedAttempts : 0,
        lockoutUntilMs:
          typeof parsed.lockoutUntilMs === 'number' ? parsed.lockoutUntilMs : null,
      };
      if (isDefault) {
        defaultStoreCache = record;
      }
      return record;
    } catch {
      // Fall through to legacy keys if v2 JSON was malformed
    }
  }

  // Fallback path for existing installs created before v2 single-key storage
  const [salt, hash, iterationsRaw, failedRaw, lockoutRaw] = await Promise.all([
    store.getItemAsync(KEY_PIN_SALT_V1),
    store.getItemAsync(KEY_PIN_HASH_V1),
    store.getItemAsync(KEY_PIN_ITERATIONS_V1),
    store.getItemAsync(KEY_FAILED_ATTEMPTS_V1),
    store.getItemAsync(KEY_LOCKOUT_UNTIL_V1),
  ]);

  const parsedIter = iterationsRaw ? Number(iterationsRaw) : NaN;
  const parsedLockout = lockoutRaw ? Number(lockoutRaw) : NaN;
  const record: StoredPinRecord = {
    salt,
    hash,
    alg: null,
    iterations: Number.isFinite(parsedIter) ? parsedIter : null,
    failedAttempts: Number(failedRaw ?? '0') || 0,
    lockoutUntilMs: Number.isFinite(parsedLockout) ? parsedLockout : null,
  };

  if (isDefault) {
    defaultStoreCache = record;
  }
  return record;
}

export async function preloadPinRecord(
  store: SecureKeyValueStore = expoSecureStoreAdapter
): Promise<void> {
  try {
    await loadPinRecord(store);
  } catch {
    // Best effort preload
  }
}

export async function hasPinConfigured(
  store: SecureKeyValueStore = expoSecureStoreAdapter
): Promise<boolean> {
  const record = await loadPinRecord(store);
  return Boolean(record.salt && record.hash);
}

/**
 * Hashes and stores a 6-digit PIN using a 256-bit random salt and native SHA-256
 * in a single Android Keystore entry for instant first-time setup and instant unlock.
 * Plaintext PIN is NEVER stored anywhere.
 */
export async function setupPin(
  rawPin: string,
  options?: {
    store?: SecureKeyValueStore;
    randomBytes?: RandomBytesFn;
    iterations?: number;
  }
): Promise<void> {
  const store = options?.store ?? expoSecureStoreAdapter;
  const randomBytes = options?.randomBytes ?? defaultRandomBytes;

  const pin = normalizeDigits(rawPin).trim();
  const error = validatePin(pin);
  if (error) {
    throw new Error(error);
  }

  const salt = randomBytes(PIN_SALT_BYTES);
  const saltBase64 = bytesToBase64(salt);

  // Explicit iterations option supported for legacy PBKDF2 migration tests
  if (options?.iterations !== undefined) {
    const derived = deriveKeyPbkdf2(pin, salt, options.iterations, 32);
    const legacyRecord: StoredPinRecord = {
      salt: saltBase64,
      hash: bytesToBase64(derived),
      alg: null,
      iterations: options.iterations,
      failedAttempts: 0,
      lockoutUntilMs: null,
    };
    await savePinRecordV2(store, legacyRecord);
    return;
  }

  const hashHex = await computeSaltedPinHashHex(pin, saltBase64);
  const record: StoredPinRecord = {
    salt: saltBase64,
    hash: hashHex,
    alg: PIN_ALG_NATIVE_SHA256,
    iterations: null,
    failedAttempts: 0,
    lockoutUntilMs: null,
  };

  await savePinRecordV2(store, record);
}

export async function verifyPin(
  rawPin: string,
  options?: {
    store?: SecureKeyValueStore;
    nowMs?: number;
  }
): Promise<PinVerificationResult> {
  const store = options?.store ?? expoSecureStoreAdapter;
  const nowMs = options?.nowMs ?? Date.now();
  const isDefault = store === expoSecureStoreAdapter;

  const record = await loadPinRecord(store);

  if (record.lockoutUntilMs !== null && nowMs < record.lockoutUntilMs) {
    const remainingSec = Math.ceil((record.lockoutUntilMs - nowMs) / 1000);
    return {
      success: false,
      lockedUntilMs: record.lockoutUntilMs,
      error: `تم قفل المحاولات مؤقتًا. حاول مجددًا بعد ${remainingSec} ثانية.`,
    };
  }

  const pin = normalizeDigits(rawPin).trim();
  const validationError = validatePin(pin);
  if (validationError) {
    return { success: false, error: validationError };
  }

  if (!record.salt || !record.hash) {
    return { success: false, error: 'لم يتم إعداد رمز PIN بعد.' };
  }

  let matched = false;
  let needsUpgrade = false;

  if (record.alg === PIN_ALG_NATIVE_SHA256) {
    const actualHex = await computeSaltedPinHashHex(pin, record.salt);
    matched = constantTimeEqual(hexToBytes(actualHex), hexToBytes(record.hash));
  } else {
    // Legacy PBKDF2 hash: verify once then immediately upgrade to fast native SHA-256
    const iterations = record.iterations ?? PIN_HASH_ITERATIONS;
    const salt = base64ToBytes(record.salt);
    const expectedHash = base64ToBytes(record.hash);
    const actualHash = deriveKeyPbkdf2(pin, salt, iterations, expectedHash.length);
    matched = constantTimeEqual(actualHash, expectedHash);
    if (matched) {
      needsUpgrade = true;
    }
  }

  if (matched) {
    const shouldPersist =
      needsUpgrade || record.failedAttempts > 0 || record.lockoutUntilMs !== null;

    if (shouldPersist) {
      const nextRecord: StoredPinRecord = {
        ...record,
        failedAttempts: 0,
        lockoutUntilMs: null,
      };
      if (needsUpgrade) {
        nextRecord.hash = await computeSaltedPinHashHex(pin, record.salt);
        nextRecord.alg = PIN_ALG_NATIVE_SHA256;
        nextRecord.iterations = null;
      }

      if (isDefault) {
        // Persist in background so unlocking transitions instantaneously
        defaultStoreCache = nextRecord;
        void savePinRecordV2(store, nextRecord).catch(() => undefined);
      } else {
        await savePinRecordV2(store, nextRecord);
      }
    }

    return { success: true };
  }

  const nextAttempts = record.failedAttempts + 1;
  let nextLockoutUntil: number | null = record.lockoutUntilMs;

  if (nextAttempts >= MAX_ATTEMPTS_BEFORE_LOCKOUT) {
    const cooldownSec = nextAttempts >= 10 ? 120 : 30;
    nextLockoutUntil = nowMs + cooldownSec * 1000;
    await savePinRecordV2(store, {
      ...record,
      failedAttempts: nextAttempts,
      lockoutUntilMs: nextLockoutUntil,
    });
    return {
      success: false,
      lockedUntilMs: nextLockoutUntil,
      remainingAttempts: 0,
      error: `تم تجاوز عدد المحاولات. يرجى الانتظار ${cooldownSec} ثانية.`,
    };
  }

  await savePinRecordV2(store, {
    ...record,
    failedAttempts: nextAttempts,
  });

  const remainingAttempts = MAX_ATTEMPTS_BEFORE_LOCKOUT - nextAttempts;
  return {
    success: false,
    remainingAttempts,
    error: `رمز PIN غير صحيح. المحاولات المتبقية: ${remainingAttempts}`,
  };
}

export async function changePin(
  currentPin: string,
  newPin: string,
  options?: {
    store?: SecureKeyValueStore;
    randomBytes?: RandomBytesFn;
  }
): Promise<void> {
  const store = options?.store ?? expoSecureStoreAdapter;
  const check = await verifyPin(currentPin, { store });
  if (!check.success) {
    throw new Error(check.error ?? 'رمز PIN الحالي غير صحيح.');
  }

  const newPinErr = validatePin(newPin);
  if (newPinErr) {
    throw new Error(newPinErr);
  }

  await setupPin(newPin, options);
}

export async function isBiometricEnabled(
  store: SecureKeyValueStore = expoSecureStoreAdapter
): Promise<boolean> {
  const val = await store.getItemAsync(KEY_BIOMETRIC_ENABLED);
  return val === '1';
}

export async function setBiometricEnabled(
  enabled: boolean,
  store: SecureKeyValueStore = expoSecureStoreAdapter
): Promise<void> {
  await store.setItemAsync(KEY_BIOMETRIC_ENABLED, enabled ? '1' : '0');
}

export async function getBiometricCapability(): Promise<BiometricCapability> {
  try {
    const hasHardware = await LocalAuthentication.hasHardwareAsync();
    if (!hasHardware) {
      return { available: false, enrolled: false, label: 'البصمة غير مدعومة على هذا الجهاز' };
    }
    const enrolled = await LocalAuthentication.isEnrolledAsync();
    const types = await LocalAuthentication.supportedAuthenticationTypesAsync();
    const hasFingerprint = types.includes(
      LocalAuthentication.AuthenticationType.FINGERPRINT
    );
    const hasFace = types.includes(
      LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION
    );

    const label = hasFingerprint
      ? 'بصمة الإصبع'
      : hasFace
      ? 'التعرف على الوجه'
      : 'المصادقة الحيوية';

    return {
      available: hasHardware && enrolled,
      enrolled,
      label,
    };
  } catch {
    return { available: false, enrolled: false, label: 'المصادقة الحيوية غير متوفرة' };
  }
}

export async function authenticateWithBiometrics(): Promise<{
  success: boolean;
  error?: string;
}> {
  try {
    const capability = await getBiometricCapability();
    if (!capability.available) {
      return {
        success: false,
        error: 'المصادقة الحيوية غير متاحة أو غير مفعّلة في إعدادات الهاتف.',
      };
    }

    const result = await LocalAuthentication.authenticateAsync({
      promptMessage: 'فتح تطبيق إدارة شموخ',
      cancelLabel: 'استخدام رمز PIN',
      disableDeviceFallback: true,
    });

    if (result.success) {
      return { success: true };
    }
    return {
      success: false,
      error:
        result.error === 'user_cancel' || result.error === 'system_cancel'
          ? undefined
          : 'فشلت المصادقة الحيوية. يرجى استخدام رمز PIN.',
    };
  } catch {
    return {
      success: false,
      error: 'تعذر استخدام المصادقة الحيوية. استخدم رمز PIN.',
    };
  }
}

export function shouldAutoLock(
  backgroundedAtMs: number | null,
  nowMs: number,
  timeoutSec: AutoLockTimeoutSec
): boolean {
  if (timeoutSec === -1) {
    return false;
  }
  if (backgroundedAtMs === null) {
    return false;
  }
  if (timeoutSec === 0) {
    return true;
  }
  const elapsedMs = nowMs - backgroundedAtMs;
  return elapsedMs >= timeoutSec * 1000;
}
