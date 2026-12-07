import { DatabaseExecutor } from '../database/client';
import { CURRENT_SCHEMA_VERSION, getCurrentSchemaVersion } from '../database/migrations';
import {
  EXPORTABLE_SETTING_KEYS,
  setSetting,
} from '../database/repositories/settingsRepository';
import {
  BACKUP_FORMAT_IDENTIFIER,
  BACKUP_FORMAT_VERSION,
  BackupEnvelope,
  BackupPayload,
  BackupSummary,
  CurrencyCode,
  EncryptedBackupEnvelope,
  ParsedBackupInspection,
  PlainBackupEnvelope,
  RawCustomerRow,
  RawOrderItemRow,
  RawOrderRow,
  RawOrderStatusHistoryRow,
  RawPaymentRow,
  RawSettingRow,
} from '../types';
import {
  DEFAULT_CURRENCY,
  formatFileTimestamp,
  getNowIsoString,
  isCurrencyCode,
} from '../utils';
import {
  canonicalJsonStringify,
  decryptStringAes256Gcm,
  encryptStringAes256Gcm,
  RandomBytesFn,
  sha256Hex,
} from './cryptoService';
import { computeOrderFinancials, groupCurrencyTotals } from './financeService';
import { validateBackupPassword } from './validationService';

const VALID_DELIVERY_STATUSES = new Set(['not_delivered', 'delivered']);
const VALID_TRANSACTION_TYPES = new Set(['payment', 'adjustment', 'refund']);

/**
 * Exports all non-secret store data consistently inside a read transaction.
 * Strictly excludes device-local PIN/biometric secrets (which live in SecureStore)
 * and device-local backup metadata.
 */
export async function exportBackupPayload(db: DatabaseExecutor): Promise<BackupPayload> {
  return db.withTransactionAsync(async () => {
    const [customers, orders, order_items, payments, order_status_history, allSettings] =
      await Promise.all([
        db.getAllAsync<RawCustomerRow>('SELECT * FROM customers ORDER BY id ASC;'),
        db.getAllAsync<RawOrderRow>('SELECT * FROM orders ORDER BY id ASC;'),
        db.getAllAsync<RawOrderItemRow>('SELECT * FROM order_items ORDER BY id ASC;'),
        db.getAllAsync<RawPaymentRow>('SELECT * FROM payments ORDER BY id ASC;'),
        db.getAllAsync<RawOrderStatusHistoryRow>(
          'SELECT * FROM order_status_history ORDER BY id ASC;'
        ),
        db.getAllAsync<RawSettingRow>(
          'SELECT key, value, updated_at FROM settings ORDER BY key ASC;'
        ),
      ]);

    const settings = allSettings.filter((row) => EXPORTABLE_SETTING_KEYS.has(row.key));

    return {
      customers,
      orders,
      order_items,
      payments,
      order_status_history,
      settings,
    };
  });
}

export function computeBackupSummary(
  payload: BackupPayload,
  meta: {
    createdAt: string;
    appVersion: string;
    schemaVersion: number;
    encrypted: boolean;
  }
): BackupSummary {
  const paidByOrder = new Map<number, number>();
  for (const p of payload.payments) {
    if (p.is_voided === 0) {
      paidByOrder.set(p.order_id, (paidByOrder.get(p.order_id) ?? 0) + Math.trunc(p.amount));
    }
  }

  let deliveredOrdersCount = 0;
  let undeliveredOrdersCount = 0;
  const remainingEntries: { currency: CurrencyCode; amount: number }[] = [];

  for (const o of payload.orders) {
    if (o.delivery_status === 'delivered') {
      deliveredOrdersCount += 1;
    } else {
      undeliveredOrdersCount += 1;
    }

    const totalPaid = paidByOrder.get(o.id) ?? 0;
    const fin = computeOrderFinancials(o.total_amount, totalPaid);
    if (fin.remainingAmount > 0) {
      const currency: CurrencyCode = isCurrencyCode(o.currency)
        ? o.currency
        : DEFAULT_CURRENCY;
      remainingEntries.push({ currency, amount: fin.remainingAmount });
    }
  }

  return {
    customersCount: payload.customers.length,
    ordersCount: payload.orders.length,
    deliveredOrdersCount,
    undeliveredOrdersCount,
    paymentsCount: payload.payments.length,
    remainingByCurrency: groupCurrencyTotals(remainingEntries),
    createdAt: meta.createdAt,
    appVersion: meta.appVersion,
    schemaVersion: meta.schemaVersion,
    encrypted: meta.encrypted,
  };
}

export async function createBackupFileContent(
  db: DatabaseExecutor,
  options: {
    appVersion: string;
    password?: string | null;
    randomBytes?: RandomBytesFn;
    iterations?: number;
  }
): Promise<{
  content: string;
  filename: string;
  envelope: BackupEnvelope;
  summary: BackupSummary;
}> {
  const password = options.password?.trim() ? options.password : null;
  if (password !== null) {
    const passErr = validateBackupPassword(password);
    if (passErr) {
      throw new Error(passErr);
    }
  }

  const [payload, schemaVersion] = await Promise.all([
    exportBackupPayload(db),
    getCurrentSchemaVersion(db),
  ]);

  const createdAt = getNowIsoString();
  const canonicalPayload = canonicalJsonStringify(payload);
  const checksum = sha256Hex(canonicalPayload);

  let envelope: BackupEnvelope;
  if (password !== null) {
    const enc = encryptStringAes256Gcm(canonicalPayload, password, {
      randomBytes: options.randomBytes,
      iterations: options.iterations,
    });
    const encryptedEnvelope: EncryptedBackupEnvelope = {
      format: BACKUP_FORMAT_IDENTIFIER,
      formatVersion: BACKUP_FORMAT_VERSION,
      appVersion: options.appVersion,
      schemaVersion,
      createdAt,
      encrypted: true,
      kdf: {
        algorithm: 'PBKDF2-SHA256',
        iterations: enc.iterations,
        salt: enc.saltBase64,
      },
      cipher: {
        algorithm: 'AES-256-GCM',
        iv: enc.ivBase64,
      },
      checksum,
      payload: enc.ciphertextBase64,
    };
    envelope = encryptedEnvelope;
  } else {
    const plainEnvelope: PlainBackupEnvelope = {
      format: BACKUP_FORMAT_IDENTIFIER,
      formatVersion: BACKUP_FORMAT_VERSION,
      appVersion: options.appVersion,
      schemaVersion,
      createdAt,
      encrypted: false,
      checksum,
      payload,
    };
    envelope = plainEnvelope;
  }

  const summary = computeBackupSummary(payload, {
    createdAt,
    appVersion: options.appVersion,
    schemaVersion,
    encrypted: envelope.encrypted,
  });

  const suffix = envelope.encrypted ? '_encrypted' : '';
  const filename = `Shumoukh_Backup_${formatFileTimestamp()}${suffix}.mmbackup.json`;

  return {
    content: JSON.stringify(envelope),
    filename,
    envelope,
    summary,
  };
}

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Validates complete structural, type, constraint, and referential integrity
 * of a backup payload BEFORE touching the database.
 */
export function validateBackupPayload(raw: unknown): BackupPayload {
  if (!isObjectRecord(raw)) {
    throw new Error('بنية بيانات النسخة الاحتياطية غير صالحة.');
  }

  const requiredArrays = [
    'customers',
    'orders',
    'order_items',
    'payments',
    'order_status_history',
    'settings',
  ] as const;

  for (const key of requiredArrays) {
    if (!Array.isArray(raw[key])) {
      throw new Error(`بيانات النسخة الاحتياطية ناقصة (الجدول المفقود: ${key}).`);
    }
  }

  const payload = raw as unknown as BackupPayload;

  const customerIds = new Set<number>();
  for (const c of payload.customers) {
    if (
      !isObjectRecord(c) ||
      !Number.isInteger(c.id) ||
      c.id <= 0 ||
      typeof c.name !== 'string' ||
      !c.name.trim() ||
      typeof c.phone !== 'string' ||
      !c.phone.trim() ||
      (c.is_archived !== 0 && c.is_archived !== 1) ||
      typeof c.created_at !== 'string' ||
      typeof c.updated_at !== 'string'
    ) {
      throw new Error('بيانات أحد العملاء داخل النسخة الاحتياطية تالفة أو غير مكتملة.');
    }
    if (customerIds.has(c.id)) {
      throw new Error('يوجد تكرار في معرفات العملاء داخل ملف النسخة الاحتياطية.');
    }
    customerIds.add(c.id);
  }

  const orderIds = new Set<number>();
  for (const o of payload.orders) {
    const hasTitle = typeof o.order_title === 'string' && o.order_title.trim().length > 0;
    const hasDetails = typeof o.order_details === 'string' && o.order_details.trim().length > 0;
    const validQuantity =
      o.quantity === undefined ||
      o.quantity === null ||
      (Number.isInteger(o.quantity) && o.quantity >= 0);
    if (
      !isObjectRecord(o) ||
      !Number.isInteger(o.id) ||
      o.id <= 0 ||
      !Number.isInteger(o.customer_id) ||
      !customerIds.has(o.customer_id) ||
      typeof o.order_details !== 'string' ||
      (!hasTitle && !hasDetails) ||
      !validQuantity ||
      !Number.isInteger(o.total_amount) ||
      o.total_amount <= 0 ||
      typeof o.currency !== 'string' ||
      !isCurrencyCode(o.currency) ||
      !VALID_DELIVERY_STATUSES.has(o.delivery_status) ||
      typeof o.order_date !== 'string' ||
      typeof o.created_at !== 'string' ||
      typeof o.updated_at !== 'string'
    ) {
      throw new Error('بيانات أحد الطلبات داخل النسخة الاحتياطية تالفة أو غير مترابطة.');
    }
    if (orderIds.has(o.id)) {
      throw new Error('يوجد تكرار في معرفات الطلبات داخل ملف النسخة الاحتياطية.');
    }
    orderIds.add(o.id);
  }

  const itemIds = new Set<number>();
  for (const item of payload.order_items) {
    if (
      !isObjectRecord(item) ||
      !Number.isInteger(item.id) ||
      item.id <= 0 ||
      !Number.isInteger(item.order_id) ||
      !orderIds.has(item.order_id) ||
      typeof item.title !== 'string' ||
      !Number.isInteger(item.quantity) ||
      item.quantity <= 0 ||
      typeof item.created_at !== 'string'
    ) {
      throw new Error('بيانات عناصر الطلبات داخل النسخة الاحتياطية غير صالحة.');
    }
    if (itemIds.has(item.id)) {
      throw new Error('يوجد تكرار في معرفات عناصر الطلبات.');
    }
    itemIds.add(item.id);
  }

  const paymentIds = new Set<number>();
  for (const p of payload.payments) {
    if (
      !isObjectRecord(p) ||
      !Number.isInteger(p.id) ||
      p.id <= 0 ||
      !Number.isInteger(p.order_id) ||
      !orderIds.has(p.order_id) ||
      !Number.isInteger(p.amount) ||
      p.amount === 0 ||
      typeof p.currency !== 'string' ||
      !isCurrencyCode(p.currency) ||
      typeof p.payment_method !== 'string' ||
      typeof p.payment_date !== 'string' ||
      !VALID_TRANSACTION_TYPES.has(p.transaction_type) ||
      (p.is_voided !== 0 && p.is_voided !== 1) ||
      typeof p.created_at !== 'string'
    ) {
      throw new Error('بيانات إحدى الدفعات داخل النسخة الاحتياطية تالفة أو غير صالحة.');
    }
    if (paymentIds.has(p.id)) {
      throw new Error('يوجد تكرار في معرفات الدفعات داخل ملف النسخة الاحتياطية.');
    }
    paymentIds.add(p.id);
  }

  for (const p of payload.payments) {
    if (
      p.related_payment_id !== null &&
      p.related_payment_id !== undefined &&
      (!Number.isInteger(p.related_payment_id) || !paymentIds.has(p.related_payment_id))
    ) {
      throw new Error('مرجع معاملة مرتبطة داخل النسخة الاحتياطية غير صالح.');
    }
  }

  const historyIds = new Set<number>();
  for (const h of payload.order_status_history) {
    if (
      !isObjectRecord(h) ||
      !Number.isInteger(h.id) ||
      h.id <= 0 ||
      !Number.isInteger(h.order_id) ||
      !orderIds.has(h.order_id) ||
      (h.old_status !== null && !VALID_DELIVERY_STATUSES.has(h.old_status)) ||
      !VALID_DELIVERY_STATUSES.has(h.new_status) ||
      typeof h.changed_at !== 'string'
    ) {
      throw new Error('بيانات سجل تغييرات حالة الطلب داخل النسخة الاحتياطية غير صالحة.');
    }
    if (historyIds.has(h.id)) {
      throw new Error('يوجد تكرار في معرفات سجل تغييرات الطلبات.');
    }
    historyIds.add(h.id);
  }

  for (const s of payload.settings) {
    if (!isObjectRecord(s) || typeof s.key !== 'string' || typeof s.value !== 'string') {
      throw new Error('بيانات الإعدادات داخل النسخة الاحتياطية غير صالحة.');
    }
  }

  return payload;
}

export function inspectBackupContent(rawText: string): ParsedBackupInspection {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('الملف المحدد ليس ملف JSON صالحًا أو أنه تالف.');
  }

  if (!isObjectRecord(parsed)) {
    throw new Error('بنية ملف النسخة الاحتياطية غير معروفة.');
  }

  if (parsed.format !== BACKUP_FORMAT_IDENTIFIER) {
    throw new Error('هذا الملف ليس نسخة احتياطية صالحة صادرة عن التطبيق.');
  }

  if (
    typeof parsed.formatVersion !== 'number' ||
    parsed.formatVersion !== BACKUP_FORMAT_VERSION
  ) {
    throw new Error(
      `إصدار تنسيق النسخة الاحتياطية (${String(parsed.formatVersion)}) غير مدعوم في هذا الإصدار من التطبيق.`
    );
  }

  if (
    typeof parsed.schemaVersion !== 'number' ||
    !Number.isInteger(parsed.schemaVersion) ||
    parsed.schemaVersion < 1 ||
    parsed.schemaVersion > CURRENT_SCHEMA_VERSION
  ) {
    throw new Error(
      `إصدار مخطط قاعدة البيانات (${String(parsed.schemaVersion)}) غير متوافق مع التطبيق الحالي.`
    );
  }

  if (
    typeof parsed.checksum !== 'string' ||
    !/^[0-9a-f]{64}$/i.test(parsed.checksum) ||
    typeof parsed.createdAt !== 'string' ||
    typeof parsed.appVersion !== 'string' ||
    typeof parsed.encrypted !== 'boolean'
  ) {
    throw new Error('ترويسة ملف النسخة الاحتياطية ناقصة أو تالفة.');
  }

  if (parsed.encrypted) {
    const env = parsed as unknown as EncryptedBackupEnvelope;
    if (
      !isObjectRecord(env.kdf) ||
      env.kdf.algorithm !== 'PBKDF2-SHA256' ||
      typeof env.kdf.iterations !== 'number' ||
      typeof env.kdf.salt !== 'string' ||
      !isObjectRecord(env.cipher) ||
      env.cipher.algorithm !== 'AES-256-GCM' ||
      typeof env.cipher.iv !== 'string' ||
      typeof env.payload !== 'string'
    ) {
      throw new Error('بيانات التشفير في ملف النسخة الاحتياطية ناقصة أو تالفة.');
    }

    return {
      envelope: env,
      requiresPassword: true,
    };
  }

  const plainEnv = parsed as unknown as PlainBackupEnvelope;
  const computedChecksum = sha256Hex(canonicalJsonStringify(plainEnv.payload));
  if (computedChecksum.toLowerCase() !== plainEnv.checksum.toLowerCase()) {
    throw new Error(
      'فشل التحقق من سلامة النسخة الاحتياطية: يبدو أن الملف تعرض للتلف أو التعديل.'
    );
  }

  const payload = validateBackupPayload(plainEnv.payload);
  const summary = computeBackupSummary(payload, {
    createdAt: plainEnv.createdAt,
    appVersion: plainEnv.appVersion,
    schemaVersion: plainEnv.schemaVersion,
    encrypted: false,
  });

  return {
    envelope: plainEnv,
    requiresPassword: false,
    payload,
    summary,
  };
}

export function decryptAndInspectBackup(
  envelope: EncryptedBackupEnvelope,
  password: string
): { payload: BackupPayload; summary: BackupSummary } {
  if (!password) {
    throw new Error('يرجى إدخال كلمة مرور النسخة الاحتياطية.');
  }

  const decryptedCanonical = decryptStringAes256Gcm(
    envelope.payload,
    password,
    envelope.kdf.salt,
    envelope.cipher.iv,
    envelope.kdf.iterations
  );

  const computedChecksum = sha256Hex(decryptedCanonical);
  if (computedChecksum.toLowerCase() !== envelope.checksum.toLowerCase()) {
    throw new Error('فشل التحقق من سلامة البيانات بعد فك التشفير.');
  }

  let parsedPayload: unknown;
  try {
    parsedPayload = JSON.parse(decryptedCanonical);
  } catch {
    throw new Error('محتوى النسخة الاحتياطية بعد فك التشفير تالف.');
  }

  const payload = validateBackupPayload(parsedPayload);
  const summary = computeBackupSummary(payload, {
    createdAt: envelope.createdAt,
    appVersion: envelope.appVersion,
    schemaVersion: envelope.schemaVersion,
    encrypted: true,
  });

  return { payload, summary };
}

export interface RestoreOptions {
  /** Called before replacing DB so caller can save a pre-restore safety snapshot on disk */
  onCreateSafetySnapshot?: (snapshotJson: string) => Promise<void>;
  /** Internal test hook to simulate a mid-transaction error and verify atomic rollback */
  __testFailAfterDelete?: boolean;
}

/**
 * Atomically replaces local SQLite store data with the validated backup payload.
 * Guarantees:
 * - Pre-validates entire backup BEFORE deleting any existing data.
 * - Creates optional pre-restore safety snapshot of existing data.
 * - Executes complete replace inside a single atomic SQLite transaction with FK verification.
 * - Leaves current database 100% untouched on ANY error.
 * - Preserves original IDs and relationships with zero duplication.
 * - NEVER touches SecureStore PIN or biometric credentials.
 */
export async function restoreBackupPayload(
  db: DatabaseExecutor,
  payload: BackupPayload,
  meta: {
    createdAt: string;
    appVersion: string;
    schemaVersion: number;
    encrypted: boolean;
  },
  options?: RestoreOptions
): Promise<BackupSummary> {
  const validated = validateBackupPayload(payload);

  if (options?.onCreateSafetySnapshot) {
    try {
      const currentPayload = await exportBackupPayload(db);
      const safetyEnvelope = {
        safetySnapshotCreatedAt: getNowIsoString(),
        payload: currentPayload,
      };
      await options.onCreateSafetySnapshot(JSON.stringify(safetyEnvelope));
    } catch {
      // Safety snapshot best-effort; never corrupt DB if disk cache is unavailable
    }
  }

  await db.withTransactionAsync(async () => {
    await db.execAsync('PRAGMA foreign_keys = ON;');

    // Clear in strict child -> parent order to satisfy foreign key constraints
    await db.runAsync('DELETE FROM order_status_history;');
    await db.runAsync('DELETE FROM order_items;');
    await db.runAsync('UPDATE payments SET related_payment_id = NULL;');
    await db.runAsync('DELETE FROM payments;');
    await db.runAsync('DELETE FROM orders;');
    await db.runAsync('DELETE FROM customers;');

    for (const key of EXPORTABLE_SETTING_KEYS) {
      await db.runAsync('DELETE FROM settings WHERE key = ?;', [key]);
    }

    if (options?.__testFailAfterDelete) {
      throw new Error('محاكاة فشل أثناء الاستعادة للتحقق من حماية البيانات.');
    }

    for (const c of validated.customers) {
      await db.runAsync(
        `INSERT INTO customers (
           id, name, phone, additional_phone, notes,
           is_archived, archived_at, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);`,
        [
          c.id,
          c.name,
          c.phone,
          c.additional_phone ?? null,
          c.notes ?? null,
          c.is_archived,
          c.archived_at ?? null,
          c.created_at,
          c.updated_at,
        ]
      );
    }

    for (const o of validated.orders) {
      const resolvedTitle =
        typeof o.order_title === 'string' && o.order_title.trim().length > 0
          ? o.order_title.trim()
          : o.order_details;
      const resolvedQty =
        typeof o.quantity === 'number' && Number.isInteger(o.quantity) && o.quantity >= 0
          ? o.quantity
          : 0;
      await db.runAsync(
        `INSERT INTO orders (
           id, customer_id, order_title, order_details, quantity, notes, total_amount,
           currency, delivery_status, order_date, created_at, updated_at, delivered_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
        [
          o.id,
          o.customer_id,
          resolvedTitle,
          o.order_details,
          resolvedQty,
          o.notes ?? null,
          o.total_amount,
          o.currency,
          o.delivery_status,
          o.order_date,
          o.created_at,
          o.updated_at,
          o.delivered_at ?? null,
        ]
      );
    }

    for (const item of validated.order_items) {
      await db.runAsync(
        `INSERT INTO order_items (
           id, order_id, title, quantity, unit_price, notes, sort_order, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?);`,
        [
          item.id,
          item.order_id,
          item.title,
          item.quantity,
          item.unit_price ?? null,
          item.notes ?? null,
          item.sort_order ?? 0,
          item.created_at,
        ]
      );
    }

    // Two-pass insert for payments so related_payment_id references work in any order
    for (const p of validated.payments) {
      await db.runAsync(
        `INSERT INTO payments (
           id, order_id, amount, currency, payment_method, payment_date,
           notes, transaction_type, is_voided, voided_at, void_reason,
           related_payment_id, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?);`,
        [
          p.id,
          p.order_id,
          p.amount,
          p.currency,
          p.payment_method,
          p.payment_date,
          p.notes ?? null,
          p.transaction_type,
          p.is_voided,
          p.voided_at ?? null,
          p.void_reason ?? null,
          p.created_at,
        ]
      );
    }

    for (const p of validated.payments) {
      if (p.related_payment_id !== null && p.related_payment_id !== undefined) {
        await db.runAsync('UPDATE payments SET related_payment_id = ? WHERE id = ?;', [
          p.related_payment_id,
          p.id,
        ]);
      }
    }

    for (const h of validated.order_status_history) {
      await db.runAsync(
        `INSERT INTO order_status_history (
           id, order_id, old_status, new_status, note, changed_at
         ) VALUES (?, ?, ?, ?, ?, ?);`,
        [h.id, h.order_id, h.old_status ?? null, h.new_status, h.note ?? null, h.changed_at]
      );
    }

    const now = getNowIsoString();
    for (const s of validated.settings) {
      if (EXPORTABLE_SETTING_KEYS.has(s.key)) {
        await db.runAsync(
          `INSERT INTO settings (key, value, updated_at)
           VALUES (?, ?, ?)
           ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at;`,
          [s.key, s.value, s.updated_at || now]
        );
      }
    }

    const fkViolations = await db.getAllAsync<Record<string, unknown>>(
      'PRAGMA foreign_key_check;'
    );
    if (fkViolations.length > 0) {
      throw new Error('فشل التحقق من العلاقات المرجعية لقاعدة البيانات أثناء الاستعادة.');
    }
  });

  const now = getNowIsoString();
  await setSetting(db, 'last_restore_at', now);
  await setSetting(db, 'last_restore_status', 'نجحت الاستعادة');

  return computeBackupSummary(validated, meta);
}
