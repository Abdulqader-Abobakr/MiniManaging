import { DatabaseExecutor } from '../client';
import { AppSettings, AutoLockTimeoutSec, CurrencyCode, ThemeMode } from '../../types';
import { DEFAULT_CURRENCY, getNowIsoString, isCurrencyCode } from '../../utils';

/**
 * Only non-secret application settings are stored in SQLite.
 * PIN hashes, salts, and biometric credentials strictly reside in Expo SecureStore
 * and are never included in settings or backups.
 */
export const EXPORTABLE_SETTING_KEYS = new Set<string>([
  'theme_mode',
  'default_currency',
  'auto_lock_timeout_sec',
]);

export const DEVICE_LOCAL_SETTING_KEYS = new Set<string>([
  'last_backup_at',
  'last_backup_status',
  'last_backup_filename',
  'last_restore_at',
  'last_restore_status',
]);

const ALLOWED_SETTING_KEYS = new Set<string>([
  ...EXPORTABLE_SETTING_KEYS,
  ...DEVICE_LOCAL_SETTING_KEYS,
]);

const VALID_LOCK_TIMEOUTS: ReadonlySet<AutoLockTimeoutSec> = new Set([0, 30, 60, 300, 900, -1]);

export async function getSetting(db: DatabaseExecutor, key: string): Promise<string | null> {
  const row = await db.getFirstAsync<{ value: string }>(
    'SELECT value FROM settings WHERE key = ?;',
    [key]
  );
  return row ? row.value : null;
}

export async function setSetting(
  db: DatabaseExecutor,
  key: string,
  value: string
): Promise<void> {
  if (!ALLOWED_SETTING_KEYS.has(key)) {
    throw new Error(`مفتاح الإعداد غير مسموح به: ${key}`);
  }
  const now = getNowIsoString();
  await db.runAsync(
    `INSERT INTO settings (key, value, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at;`,
    [key, value, now]
  );
}

export async function getAppSettings(db: DatabaseExecutor): Promise<AppSettings> {
  const rows = await db.getAllAsync<{ key: string; value: string }>(
    'SELECT key, value FROM settings;'
  );
  const map = new Map<string, string>(rows.map((r) => [r.key, r.value]));

  const rawTheme = map.get('theme_mode') as ThemeMode | undefined;
  const themeMode: ThemeMode = rawTheme === 'dark' ? 'dark' : 'light';

  const rawCurrency = map.get('default_currency') ?? DEFAULT_CURRENCY;
  const defaultCurrency: CurrencyCode = isCurrencyCode(rawCurrency)
    ? rawCurrency
    : DEFAULT_CURRENCY;

  const parsedTimeout = Number(map.get('auto_lock_timeout_sec') ?? '60') as AutoLockTimeoutSec;
  const autoLockTimeoutSec: AutoLockTimeoutSec = VALID_LOCK_TIMEOUTS.has(parsedTimeout)
    ? parsedTimeout
    : 60;

  return {
    themeMode,
    defaultCurrency,
    autoLockTimeoutSec,
    lastBackupAt: map.get('last_backup_at') ?? null,
    lastBackupStatus: map.get('last_backup_status') ?? null,
    lastBackupFilename: map.get('last_backup_filename') ?? null,
    lastRestoreAt: map.get('last_restore_at') ?? null,
    lastRestoreStatus: map.get('last_restore_status') ?? null,
  };
}
