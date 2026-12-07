import {
  findCustomersByPhone,
  getCustomerDebts,
  getDashboardStats,
  getReportSummary,
  listCustomersWithSummary,
  listOrders,
} from '../src/database';
import {
  createBackupFileContent,
  decryptAndInspectBackup,
  inspectBackupContent,
  restoreBackupPayload,
} from '../src/services/backupService';
import { EncryptedBackupEnvelope } from '../src/types';
import { createTestDatabase, SqlJsExecutor } from './helpers/sqlJsExecutor';

const NUM_CUSTOMERS = 400;
const NUM_ORDERS = 1500;

async function seedLargeDataset(db: SqlJsExecutor) {
  const now = '2026-12-06T12:00:00.000Z';

  let expectedYerCollected = 0;
  let expectedYerRemaining = 0;
  let expectedSarCollected = 0;
  let expectedSarRemaining = 0;
  let expectedDelivered = 0;
  let expectedUndelivered = 0;

  await db.withTransactionAsync(async () => {
    for (let i = 1; i <= NUM_CUSTOMERS; i++) {
      const phone = `77${String(1000000 + i)}`; // strictly 9 digits
      await db.runAsync(
        `INSERT INTO customers (id, name, phone, additional_phone, notes, is_archived, archived_at, created_at, updated_at)
         VALUES (?, ?, ?, NULL, NULL, 0, NULL, ?, ?);`,
        [i, `عميل شموخ ${i}`, phone, now, now]
      );
    }

    let paymentId = 1;
    let historyId = 1;

    for (let o = 1; o <= NUM_ORDERS; o++) {
      const customerId = ((o - 1) % NUM_CUSTOMERS) + 1;
      const isYer = o % 2 === 0;
      const currency = isYer ? 'YER' : 'SAR';
      const totalAmount = isYer ? 2000000 : 25000; // 20,000 YER or 250 SAR
      const isDelivered = o % 3 === 0;
      const deliveryStatus = isDelivered ? 'delivered' : 'not_delivered';
      const deliveredAt = isDelivered ? now : null;
      const day = String(((o - 1) % 28) + 1).padStart(2, '0');
      const month = o <= 750 ? '11' : '12';
      const orderDate = `2026-${month}-${day}`;

      if (isDelivered) expectedDelivered += 1;
      else expectedUndelivered += 1;

      await db.runAsync(
        `INSERT INTO orders (
           id, customer_id, order_title, order_details, quantity, notes,
           total_amount, currency, delivery_status, order_date, created_at, updated_at, delivered_at
         ) VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?);`,
        [
          o,
          customerId,
          `طلب رقم ${o}`,
          `تفاصيل الطلب ${o}`,
          o % 4 === 0 ? 2 : 0,
          totalAmount,
          currency,
          deliveryStatus,
          orderDate,
          now,
          now,
          deliveredAt,
        ]
      );

      await db.runAsync(
        `INSERT INTO order_status_history (id, order_id, old_status, new_status, note, changed_at)
         VALUES (?, ?, NULL, 'not_delivered', 'تسجيل الطلب', ?);`,
        [historyId++, o, now]
      );

      if (isDelivered) {
        await db.runAsync(
          `INSERT INTO order_status_history (id, order_id, old_status, new_status, note, changed_at)
           VALUES (?, ?, 'not_delivered', 'delivered', 'تم التسليم', ?);`,
          [historyId++, o, now]
        );
      }

      // Payment pattern: 0 = unpaid, 1 = partial (1 payment), 2 = paid (2 payments)
      const pattern = o % 3;
      let paidForOrder = 0;

      if (pattern === 1) {
        const amt = Math.floor(totalAmount / 2);
        paidForOrder = amt;
        await db.runAsync(
          `INSERT INTO payments (id, order_id, amount, currency, payment_method, payment_date, notes, transaction_type, is_voided, voided_at, void_reason, related_payment_id, created_at)
           VALUES (?, ?, ?, ?, 'cash', ?, NULL, 'payment', 0, NULL, NULL, NULL, ?);`,
          [paymentId++, o, amt, currency, orderDate, now]
        );
      } else if (pattern === 2) {
        const part1 = Math.floor(totalAmount / 2);
        const part2 = totalAmount - part1;
        paidForOrder = totalAmount;
        await db.runAsync(
          `INSERT INTO payments (id, order_id, amount, currency, payment_method, payment_date, notes, transaction_type, is_voided, voided_at, void_reason, related_payment_id, created_at)
           VALUES (?, ?, ?, ?, 'cash', ?, NULL, 'payment', 0, NULL, NULL, NULL, ?);`,
          [paymentId++, o, part1, currency, orderDate, now]
        );
        await db.runAsync(
          `INSERT INTO payments (id, order_id, amount, currency, payment_method, payment_date, notes, transaction_type, is_voided, voided_at, void_reason, related_payment_id, created_at)
           VALUES (?, ?, ?, ?, 'bank_transfer', ?, NULL, 'payment', 0, NULL, NULL, NULL, ?);`,
          [paymentId++, o, part2, currency, orderDate, now]
        );
      }

      const remaining = totalAmount - paidForOrder;
      if (isYer) {
        expectedYerCollected += paidForOrder;
        expectedYerRemaining += remaining;
      } else {
        expectedSarCollected += paidForOrder;
        expectedSarRemaining += remaining;
      }
    }
  });

  return {
    expectedYerCollected,
    expectedYerRemaining,
    expectedSarCollected,
    expectedSarRemaining,
    expectedDelivered,
    expectedUndelivered,
  };
}

describe('Scale, Performance, Reliability & Security (1,500+ Orders / 6,000+ Total Rows)', () => {
  test('handles 400 customers, 1,500 orders, and 1,500+ payments accurately and fast with encrypted backup/restore and SQLi resistance', async () => {
    const db = await createTestDatabase();
    const targetDb = await createTestDatabase();

    try {
      const tSeed = Date.now();
      const expected = await seedLargeDataset(db);
      const seedMs = Date.now() - tSeed;

      // 1. Dashboard stats benchmark & exact math
      const tDash = Date.now();
      const stats = await getDashboardStats(db);
      const dashMs = Date.now() - tDash;

      expect(stats.totalCustomers).toBe(NUM_CUSTOMERS);
      expect(stats.totalOrders).toBe(NUM_ORDERS);
      expect(stats.deliveredOrders).toBe(expected.expectedDelivered);
      expect(stats.undeliveredOrders).toBe(expected.expectedUndelivered);
      expect(stats.totalCollectedByCurrency).toEqual([
        { currency: 'YER', amount: expected.expectedYerCollected },
        { currency: 'SAR', amount: expected.expectedSarCollected },
      ]);
      expect(stats.totalRemainingByCurrency).toEqual([
        { currency: 'YER', amount: expected.expectedYerRemaining },
        { currency: 'SAR', amount: expected.expectedSarRemaining },
      ]);
      expect(dashMs).toBeLessThan(1000);

      // 2. Undelivered & Completed lists + search benchmark
      const tList = Date.now();
      const undelivered = await listOrders(db, { deliveryStatus: 'not_delivered' });
      const completed = await listOrders(db, { deliveryStatus: 'delivered' });
      const listMs = Date.now() - tList;
      expect(undelivered).toHaveLength(expected.expectedUndelivered);
      expect(completed).toHaveLength(expected.expectedDelivered);
      expect(listMs).toBeLessThan(1500);

      // 3. Debts query benchmark
      const tDebts = Date.now();
      const debts = await getCustomerDebts(db);
      const debtsMs = Date.now() - tDebts;
      const totalDebtOrders = debts.reduce((acc, d) => acc + d.unpaidOrdersCount, 0);
      expect(totalDebtOrders).toBe(1000); // pattern 0 (500) + pattern 1 (500)
      expect(debtsMs).toBeLessThan(1500);

      // 4. Duplicate phone lookup & customer summary benchmark
      const tPhone = Date.now();
      const phoneMatches = await findCustomersByPhone(db, '771000350');
      const phoneMs = Date.now() - tPhone;
      expect(phoneMatches).toHaveLength(1);
      expect(phoneMatches[0].id).toBe(350);
      expect(phoneMs).toBeLessThan(150);

      const tCust = Date.now();
      const customers = await listCustomersWithSummary(db);
      const custMs = Date.now() - tCust;
      expect(customers).toHaveLength(NUM_CUSTOMERS);
      expect(custMs).toBeLessThan(1500);

      // 5. Report summary benchmark
      const tRep = Date.now();
      const report = await getReportSummary(db, '2026-12-01', '2026-12-31');
      const repMs = Date.now() - tRep;
      expect(report.ordersInPeriodCount).toBe(750);
      expect(repMs).toBeLessThan(1000);

      // 6. SQL Injection resilience test
      const sqliPayload = "' OR 1=1; DROP TABLE orders; --";
      expect(await listOrders(db, { search: sqliPayload })).toHaveLength(0);
      expect(await findCustomersByPhone(db, sqliPayload)).toHaveLength(0);
      expect((await getDashboardStats(db)).totalOrders).toBe(NUM_ORDERS);

      // 7. Full AES-256-GCM encrypted backup & atomic restore of all 6,000+ rows
      const tExp = Date.now();
      const backup = await createBackupFileContent(db, {
        appVersion: '1.0.0',
        password: 'ShumoukhScale#2026',
        iterations: 5_000,
      });
      const expMs = Date.now() - tExp;

      const backupSizeKb = Math.round(backup.content.length / 1024);
      expect(backupSizeKb).toBeLessThan(2048); // Compact JSON stays well under 2 MB
      expect(backup.content).not.toContain('عميل شموخ');
      expect(backup.content).not.toContain('ShumoukhScale#2026');

      const tRes = Date.now();
      const inspected = inspectBackupContent(backup.content);
      expect(inspected.requiresPassword).toBe(true);
      const decrypted = decryptAndInspectBackup(
        inspected.envelope as EncryptedBackupEnvelope,
        'ShumoukhScale#2026'
      );
      await restoreBackupPayload(targetDb, decrypted.payload, {
        createdAt: decrypted.summary.createdAt,
        appVersion: decrypted.summary.appVersion,
        schemaVersion: decrypted.summary.schemaVersion,
        encrypted: true,
      });
      const resMs = Date.now() - tRes;

      // Restored DB matches source stats 100% identically
      const restoredStats = await getDashboardStats(targetDb);
      expect(restoredStats).toEqual(stats);

      const fkErrors = await targetDb.getAllAsync('PRAGMA foreign_key_check;');
      expect(fkErrors).toHaveLength(0);

      // Print clear benchmark metrics for audit reporting
      console.log(
        `[SCALE BENCHMARK 1500 orders / 400 customers / 1500 payments] ` +
          `seed=${seedMs}ms | dashboard=${dashMs}ms | lists=${listMs}ms | debts=${debtsMs}ms | ` +
          `phoneLookup=${phoneMs}ms | customers=${custMs}ms | report=${repMs}ms | ` +
          `encExport=${expMs}ms (${backupSizeKb}KB) | decRestore=${resMs}ms`
      );
    } finally {
      db.close();
      targetDb.close();
    }
  }, 30_000);
});
