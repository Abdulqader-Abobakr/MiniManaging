import {
  changePin,
  hasPinConfigured,
  PIN_ALG_NATIVE_SHA256,
  SecureKeyValueStore,
  setupPin,
  shouldAutoLock,
  verifyPin,
} from '../src/services/securityService';

function createMemorySecureStore(): SecureKeyValueStore & {
  dump: () => Record<string, string>;
} {
  const map = new Map<string, string>();
  return {
    getItemAsync: async (key) => map.get(key) ?? null,
    setItemAsync: async (key, val) => {
      map.set(key, val);
    },
    deleteItemAsync: async (key) => {
      map.delete(key);
    },
    dump: () => Object.fromEntries(map.entries()),
  };
}

describe('App Lock Security, Fast Native SHA-256 PIN Hashing & Auto-Lock Logic', () => {
  test('hashes 6-digit PIN with random salt instantly and never stores plaintext PIN', async () => {
    const store = createMemorySecureStore();
    expect(await hasPinConfigured(store)).toBe(false);

    const start = Date.now();
    await setupPin('246810', { store });
    const elapsedMs = Date.now() - start;
    expect(elapsedMs).toBeLessThan(150);

    expect(await hasPinConfigured(store)).toBe(true);
    const savedV2 = JSON.parse(store.dump().mm_sec_pin_record_v2);
    expect(savedV2.alg).toBe(PIN_ALG_NATIVE_SHA256);

    const storedValues = Object.values(store.dump()).join(' ');
    expect(storedValues).not.toContain('246810');

    const ok = await verifyPin('246810', { store });
    expect(ok.success).toBe(true);

    // Also supports Arabic-Indic digits
    const okArabic = await verifyPin('٢٤٦٨١٠', { store });
    expect(okArabic.success).toBe(true);
  });

  test('rejects invalid PIN formats and enforces lockout after 5 failed attempts', async () => {
    const store = createMemorySecureStore();
    await expect(setupPin('1234', { store })).rejects.toThrow(/6 أرقام/);

    await setupPin('135790', { store });
    const baseTime = 1_700_000_000_000;

    for (let i = 1; i <= 4; i++) {
      const res = await verifyPin('000000', { store, nowMs: baseTime + i * 1000 });
      expect(res.success).toBe(false);
      expect(res.remainingAttempts).toBe(5 - i);
    }

    // 5th failure triggers 30s lockout
    const lockedRes = await verifyPin('000000', { store, nowMs: baseTime + 5000 });
    expect(lockedRes.success).toBe(false);
    expect(lockedRes.lockedUntilMs).toBe(baseTime + 35_000);

    // Even correct PIN is blocked during cooldown
    const duringCooldown = await verifyPin('135790', {
      store,
      nowMs: baseTime + 10_000,
    });
    expect(duringCooldown.success).toBe(false);
    expect(duringCooldown.error).toContain('قفل المحاولات مؤقتًا');

    // After cooldown expires, correct PIN succeeds
    const afterCooldown = await verifyPin('135790', {
      store,
      nowMs: baseTime + 36_000,
    });
    expect(afterCooldown.success).toBe(true);
  });

  test('changes PIN only after validating current PIN', async () => {
    const store = createMemorySecureStore();
    await setupPin('112233', { store });

    await expect(changePin('999999', '445566', { store })).rejects.toThrow(/غير صحيح/);

    await changePin('112233', '445566', { store });
    expect((await verifyPin('112233', { store })).success).toBe(false);
    expect((await verifyPin('445566', { store })).success).toBe(true);
  });

  test('transparently migrates legacy PBKDF2 hash to fast native SHA-256 on unlock', async () => {
    const store = createMemorySecureStore();
    await setupPin('654321', { store, iterations: 1_000 });
    expect(JSON.parse(store.dump().mm_sec_pin_record_v2).alg).toBeNull();

    const res = await verifyPin('654321', { store });
    expect(res.success).toBe(true);
    expect(JSON.parse(store.dump().mm_sec_pin_record_v2).alg).toBe(PIN_ALG_NATIVE_SHA256);

    // Subsequent unlock uses fast SHA-256 hash cleanly
    expect((await verifyPin('654321', { store })).success).toBe(true);
    expect((await verifyPin('000000', { store })).success).toBe(false);
  });

  test('evaluates auto-lock timeouts accurately', () => {
    const t0 = 1_700_000_000_000;
    expect(shouldAutoLock(t0, t0 + 100, 0)).toBe(true);
    expect(shouldAutoLock(t0, t0 + 29_000, 30)).toBe(false);
    expect(shouldAutoLock(t0, t0 + 30_000, 30)).toBe(true);
    expect(shouldAutoLock(t0, t0 + 60_000, 60)).toBe(true);
    expect(shouldAutoLock(t0, t0 + 999_999, -1)).toBe(false);
    expect(shouldAutoLock(null, t0 + 60_000, 60)).toBe(false);
  });
});
