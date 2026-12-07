import {
  addPayment,
  correctPayment,
  createCustomer,
  createOrder,
  getAppSettings,
  getCustomerDebts,
  getDashboardStats,
  getOrderItems,
  getOrderStatusHistory,
  listCustomersWithSummary,
  listOrders,
  listPaymentsByOrder,
  markOrderDelivered,
  setSetting,
} from '../src/database';
import {
  createBackupFileContent,
  decryptAndInspectBackup,
  inspectBackupContent,
  restoreBackupPayload,
} from '../src/services/backupService';
import { EncryptedBackupEnvelope } from '../src/types';
import { createTestDatabase, SqlJsExecutor } from './helpers/sqlJsExecutor';

const FAST_TEST_ITERATIONS = 10_000;

async function seedRichStoreData(db: SqlJsExecutor) {
  await setSetting(db, 'theme_mode', 'dark');
  await setSetting(db, 'default_currency', 'SAR');
  await setSetting(db, 'auto_lock_timeout_sec', '300');

  const c1 = await createCustomer(db, {
    name: 'منى عبد الله',
    phone: '777555111',
    additionalPhone: '733555111',
    notes: 'توصيل صنعاء',
  });
  const c2 = await createCustomer(db, {
    name: 'ياسر الحداد',
    phone: '711888999',
  });

  // Order 1: YER, Delivered, Partially Paid (must stay in BOTH Completed & Debts!)
  const o1 = await createOrder(db, {
    customerId: c1.id,
    orderTitle: 'فستان + حقيبة',
    orderDetails: 'فستان مقاس M مع حقيبة',
    quantity: 2,
    totalAmount: 4500000, // 45,000 YER
    currency: 'YER',
    orderDate: '2026-11-25',
    items: [
      { title: 'فستان', quantity: 1, unitPrice: 3000000 },
      { title: 'حقيبة', quantity: 1, unitPrice: 1500000 },
    ],
    initialPayment: {
      amount: 2000000,
      paymentMethod: 'bank_transfer',
      paymentDate: '2026-11-25',
    },
  });
  await markOrderDelivered(db, o1.id, 'استلمته بنفسها');

  // Order 2: SAR, Undelivered, Fully Paid (must stay in Undelivered, NOT Debts)
  const o2 = await createOrder(db, {
    customerId: c2.id,
    orderTitle: 'سماعة لاسلكية أصلية',
    orderDetails: 'لون أسود',
    quantity: 1,
    totalAmount: 35000, // 350 SAR
    currency: 'SAR',
    orderDate: '2026-12-01',
    initialPayment: {
      amount: 15000,
      paymentMethod: 'cash',
      paymentDate: '2026-12-01',
    },
  });
  const secondPay = await addPayment(db, {
    orderId: o2.id,
    amount: 20000,
    paymentMethod: 'wallet',
    paymentDate: '2026-12-03',
  });
  await correctPayment(db, secondPay.id, {
    amount: 20000,
    paymentMethod: 'bank_transfer',
    paymentDate: '2026-12-03',
  });

  // Order 3: SAR, Undelivered, Unpaid
  const o3 = await createOrder(db, {
    customerId: c1.id,
    orderTitle: 'مستحضرات تجميل',
    orderDetails: 'مجموعة عناية',
    quantity: 4,
    totalAmount: 12000, // 120 SAR
    currency: 'SAR',
    orderDate: '2026-12-05',
  });

  return { c1, c2, o1, o2, o3 };
}

describe('Backup & Restore Integration Tests (Offline Device Transfer & Security)', () => {
  test('exports unencrypted backup and restores accurately to a brand-new phone DB with zero duplicates', async () => {
    const oldPhoneDb = await createTestDatabase();
    const newPhoneDb = await createTestDatabase();

    try {
      const seeded = await seedRichStoreData(oldPhoneDb);
      const oldStats = await getDashboardStats(oldPhoneDb);

      const exported = await createBackupFileContent(oldPhoneDb, {
        appVersion: '1.0.0',
        password: null,
      });

      // Backup must NEVER contain PIN or biometric credentials
      expect(exported.content).not.toContain('pin_hash');
      expect(exported.content).not.toContain('pin_salt');
      expect(exported.content).not.toContain('biometric');

      const inspection = inspectBackupContent(exported.content);
      expect(inspection.requiresPassword).toBe(false);
      expect(inspection.summary?.customersCount).toBe(2);
      expect(inspection.summary?.ordersCount).toBe(3);
      expect(inspection.summary?.deliveredOrdersCount).toBe(1);
      expect(inspection.summary?.undeliveredOrdersCount).toBe(2);
      expect(inspection.summary?.paymentsCount).toBe(4); // initial + initial + voided + corrected
      expect(inspection.summary?.remainingByCurrency).toEqual([
        { currency: 'YER', amount: 2500000 },
        { currency: 'SAR', amount: 12000 },
      ]);

      // Restore onto fresh device DB
      await restoreBackupPayload(newPhoneDb, inspection.payload!, {
        createdAt: inspection.summary!.createdAt,
        appVersion: inspection.summary!.appVersion,
        schemaVersion: inspection.summary!.schemaVersion,
        encrypted: false,
      });

      // Re-restoring the same backup must replace cleanly with ZERO duplicates
      await restoreBackupPayload(newPhoneDb, inspection.payload!, {
        createdAt: inspection.summary!.createdAt,
        appVersion: inspection.summary!.appVersion,
        schemaVersion: inspection.summary!.schemaVersion,
        encrypted: false,
      });

      const newStats = await getDashboardStats(newPhoneDb);
      expect(newStats).toEqual(oldStats);

      const newSettings = await getAppSettings(newPhoneDb);
      expect(newSettings.themeMode).toBe('dark');
      expect(newSettings.defaultCurrency).toBe('SAR');
      expect(newSettings.autoLockTimeoutSec).toBe(300);

      // Verify exact separation of Completed, Undelivered, and Debts + orderTitle & quantity after restore
      const completed = await listOrders(newPhoneDb, { deliveryStatus: 'delivered' });
      const undelivered = await listOrders(newPhoneDb, {
        deliveryStatus: 'not_delivered',
      });
      const debts = await getCustomerDebts(newPhoneDb);

      expect(completed.map((o) => o.id)).toEqual([seeded.o1.id]);
      expect(completed[0].orderTitle).toBe('فستان + حقيبة');
      expect(completed[0].quantity).toBe(2);
      expect(undelivered.map((o) => o.id).sort()).toEqual(
        [seeded.o2.id, seeded.o3.id].sort()
      );
      expect(debts).toHaveLength(1);
      expect(debts[0].customer.id).toBe(seeded.c1.id);
      expect(debts[0].orders.map((o) => o.id).sort()).toEqual(
        [seeded.o1.id, seeded.o3.id].sort()
      );

      // Verify optional items, related payment links, and status history survived intact
      expect(await getOrderItems(newPhoneDb, seeded.o1.id)).toHaveLength(2);
      expect(await getOrderStatusHistory(newPhoneDb, seeded.o1.id)).toHaveLength(2);
      const o2Payments = await listPaymentsByOrder(newPhoneDb, seeded.o2.id);
      expect(o2Payments).toHaveLength(3);
      expect(o2Payments.some((p) => p.relatedPaymentId !== null)).toBe(true);
    } finally {
      oldPhoneDb.close();
      newPhoneDb.close();
    }
  });

  test('encrypts backup with AES-256-GCM, blocks wrong password, and restores with correct password', async () => {
    const sourceDb = await createTestDatabase();
    const targetDb = await createTestDatabase();

    try {
      await seedRichStoreData(sourceDb);
      const secretPass = 'MyShop#2026!';

      const exported = await createBackupFileContent(sourceDb, {
        appVersion: '1.0.0',
        password: secretPass,
        iterations: FAST_TEST_ITERATIONS,
      });

      // Neither password nor customer plaintext may appear in encrypted file
      expect(exported.content).not.toContain(secretPass);
      expect(exported.content).not.toContain('منى عبد الله');
      expect(exported.content).not.toContain('777555111');

      const inspection = inspectBackupContent(exported.content);
      expect(inspection.requiresPassword).toBe(true);
      expect(inspection.envelope.encrypted).toBe(true);

      // Wrong password must fail cleanly
      expect(() =>
        decryptAndInspectBackup(
          inspection.envelope as EncryptedBackupEnvelope,
          'WrongPassword123'
        )
      ).toThrow(/كلمة المرور غير صحيحة/);

      // Target DB remains completely empty
      expect((await getDashboardStats(targetDb)).totalCustomers).toBe(0);

      // Correct password decrypts and restores all data
      const decrypted = decryptAndInspectBackup(
        inspection.envelope as EncryptedBackupEnvelope,
        secretPass
      );
      await restoreBackupPayload(targetDb, decrypted.payload, {
        createdAt: decrypted.summary.createdAt,
        appVersion: decrypted.summary.appVersion,
        schemaVersion: decrypted.summary.schemaVersion,
        encrypted: true,
      });

      expect(await getDashboardStats(targetDb)).toEqual(
        await getDashboardStats(sourceDb)
      );
    } finally {
      sourceDb.close();
      targetDb.close();
    }
  });

  test('safely rejects corrupted JSON, tampered checksums, tampered ciphertext, and invalid foreign keys', async () => {
    const db = await createTestDatabase();
    try {
      await seedRichStoreData(db);

      // 1. Corrupted JSON
      expect(() => inspectBackupContent('{not valid json')).toThrow(/تالف/);

      // 2. Wrong format file
      expect(() => inspectBackupContent(JSON.stringify({ hello: 'world' }))).toThrow(
        /ليس نسخة احتياطية صالحة/
      );

      // 3. Tampered unencrypted payload (checksum mismatch)
      const plain = await createBackupFileContent(db, {
        appVersion: '1.0.0',
        password: null,
      });
      const tamperedObj = JSON.parse(plain.content);
      tamperedObj.payload.customers[0].name = 'اسم معدل بشكل غير مشروع';
      expect(() => inspectBackupContent(JSON.stringify(tamperedObj))).toThrow(
        /سلامة النسخة الاحتياطية/
      );

      // 4. Tampered encrypted ciphertext (GCM auth tag fails)
      const enc = await createBackupFileContent(db, {
        appVersion: '1.0.0',
        password: 'StrongPassword99',
        iterations: FAST_TEST_ITERATIONS,
      });
      const encObj = JSON.parse(enc.content) as EncryptedBackupEnvelope;
      const flippedChar = encObj.payload[0] === 'A' ? 'B' : 'A';
      encObj.payload = flippedChar + encObj.payload.slice(1);
      expect(() => decryptAndInspectBackup(encObj, 'StrongPassword99')).toThrow(
        /كلمة المرور غير صحيحة أو أن ملف النسخة الاحتياطية تالف/
      );

      // 5. Incompatible future schema version
      const futureObj = JSON.parse(plain.content);
      futureObj.schemaVersion = 999;
      expect(() => inspectBackupContent(JSON.stringify(futureObj))).toThrow(
        /غير متوافق/
      );

      // 6. Broken foreign key reference inside payload
      const brokenPayload = JSON.parse(plain.content).payload;
      brokenPayload.orders[0].customer_id = 999999;
      await expect(
        restoreBackupPayload(db, brokenPayload, {
          createdAt: new Date().toISOString(),
          appVersion: '1.0.0',
          schemaVersion: 1,
          encrypted: false,
        })
      ).rejects.toThrow(/تالفة أو غير مترابطة/);
    } finally {
      db.close();
    }
  });

  test('protects existing data via pre-restore safety snapshot and atomic rollback on restore failure', async () => {
    const db = await createTestDatabase();
    const otherDb = await createTestDatabase();

    try {
      // Existing live store data
      const existingCustomer = await createCustomer(db, {
        name: 'بيانات المتجر الحالية المهمة',
        phone: '777000999',
      });
      await createOrder(db, {
        customerId: existingCustomer.id,
        orderTitle: 'طلب مهم حالي',
        orderDetails: 'تفاصيل الطلب المهم',
        quantity: 1,
        totalAmount: 9000000,
        currency: 'YER',
        orderDate: '2026-12-06',
        initialPayment: {
          amount: 4000000,
          paymentMethod: 'cash',
          paymentDate: '2026-12-06',
        },
      });

      // Prepare valid backup from another DB
      await seedRichStoreData(otherDb);
      const otherBackup = await createBackupFileContent(otherDb, {
        appVersion: '1.0.0',
        password: null,
      });
      const inspection = inspectBackupContent(otherBackup.content);

      let safetySnapshotCaptured = '';
      await expect(
        restoreBackupPayload(
          db,
          inspection.payload!,
          {
            createdAt: inspection.summary!.createdAt,
            appVersion: '1.0.0',
            schemaVersion: 1,
            encrypted: false,
          },
          {
            onCreateSafetySnapshot: async (snap) => {
              safetySnapshotCaptured = snap;
            },
            __testFailAfterDelete: true,
          }
        )
      ).rejects.toThrow(/محاكاة فشل/);

      // Pre-restore safety snapshot was created BEFORE deleting anything
      expect(safetySnapshotCaptured).toContain('بيانات المتجر الحالية المهمة');

      // Atomic rollback left current database 100% untouched!
      const customersAfterFailure = await listCustomersWithSummary(db);
      expect(customersAfterFailure).toHaveLength(1);
      expect(customersAfterFailure[0].name).toBe('بيانات المتجر الحالية المهمة');

      const statsAfterFailure = await getDashboardStats(db);
      expect(statsAfterFailure.totalOrders).toBe(1);
      expect(statsAfterFailure.totalRemainingByCurrency).toEqual([
        { currency: 'YER', amount: 5000000 },
      ]);
    } finally {
      db.close();
      otherDb.close();
    }
  });
});
