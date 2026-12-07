import { DatabaseExecutor } from '../client';
import {
  CreateCustomerInput,
  CurrencyCode,
  Customer,
  CustomerCurrencySummary,
  CustomerWithSummary,
  RawCustomerRow,
  UpdateCustomerInput,
} from '../../types';
import { computeOrderFinancials } from '../../services/financeService';
import { validateCustomerInput } from '../../services/validationService';
import {
  cleanPhoneForStorage,
  getCurrencyOrderIndex,
  getNowIsoString,
  isCurrencyCode,
  isPhoneLikeQuery,
  normalizePhoneForComparison,
  phoneSearchDigits,
} from '../../utils';

function mapCustomerRow(row: RawCustomerRow): Customer {
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    additionalPhone: row.additional_phone,
    notes: row.notes,
    isArchived: row.is_archived === 1,
    archivedAt: row.archived_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function createCustomer(
  db: DatabaseExecutor,
  input: CreateCustomerInput
): Promise<Customer> {
  const validation = validateCustomerInput(input);
  if (!validation.valid) {
    throw new Error(validation.firstError ?? 'بيانات العميل غير صالحة.');
  }

  const now = getNowIsoString();
  const name = input.name.trim();
  const phone = cleanPhoneForStorage(input.phone);
  const additionalPhone = input.additionalPhone?.trim()
    ? cleanPhoneForStorage(input.additionalPhone)
    : null;
  const notes = input.notes?.trim() ? input.notes.trim() : null;

  const result = await db.runAsync(
    `INSERT INTO customers (name, phone, additional_phone, notes, is_archived, archived_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, 0, NULL, ?, ?);`,
    [name, phone, additionalPhone, notes, now, now]
  );

  const created = await getCustomerById(db, result.lastInsertRowId);
  if (!created) {
    throw new Error('تعذر حفظ بيانات العميل.');
  }
  return created;
}

export async function updateCustomer(
  db: DatabaseExecutor,
  customerId: number,
  input: UpdateCustomerInput
): Promise<Customer> {
  const validation = validateCustomerInput(input);
  if (!validation.valid) {
    throw new Error(validation.firstError ?? 'بيانات العميل غير صالحة.');
  }

  const existing = await getCustomerById(db, customerId);
  if (!existing) {
    throw new Error('العميل غير موجود.');
  }

  const now = getNowIsoString();
  const name = input.name.trim();
  const phone = cleanPhoneForStorage(input.phone);
  const additionalPhone = input.additionalPhone?.trim()
    ? cleanPhoneForStorage(input.additionalPhone)
    : null;
  const notes = input.notes?.trim() ? input.notes.trim() : null;

  await db.runAsync(
    `UPDATE customers
     SET name = ?, phone = ?, additional_phone = ?, notes = ?, updated_at = ?
     WHERE id = ?;`,
    [name, phone, additionalPhone, notes, now, customerId]
  );

  const updated = await getCustomerById(db, customerId);
  if (!updated) {
    throw new Error('تعذر تحديث بيانات العميل.');
  }
  return updated;
}

export async function setCustomerArchived(
  db: DatabaseExecutor,
  customerId: number,
  archived: boolean
): Promise<Customer> {
  const existing = await getCustomerById(db, customerId);
  if (!existing) {
    throw new Error('العميل غير موجود.');
  }

  const now = getNowIsoString();
  await db.runAsync(
    `UPDATE customers
     SET is_archived = ?, archived_at = ?, updated_at = ?
     WHERE id = ?;`,
    [archived ? 1 : 0, archived ? now : null, now, customerId]
  );

  const updated = await getCustomerById(db, customerId);
  if (!updated) {
    throw new Error('تعذر تحديث حالة أرشفة العميل.');
  }
  return updated;
}

export async function getCustomerById(
  db: DatabaseExecutor,
  customerId: number
): Promise<Customer | null> {
  const row = await db.getFirstAsync<RawCustomerRow>(
    'SELECT * FROM customers WHERE id = ?;',
    [customerId]
  );
  return row ? mapCustomerRow(row) : null;
}

/**
 * Permanently deletes a customer along with all their orders, items, payments,
 * and status history inside a single atomic SQLite transaction.
 */
export async function deleteCustomer(
  db: DatabaseExecutor,
  customerId: number
): Promise<void> {
  await db.withTransactionAsync(async () => {
    const existing = await db.getFirstAsync<{ id: number }>(
      'SELECT id FROM customers WHERE id = ?;',
      [customerId]
    );
    if (!existing) {
      throw new Error('العميل غير موجود.');
    }

    const orderRows = await db.getAllAsync<{ id: number }>(
      'SELECT id FROM orders WHERE customer_id = ?;',
      [customerId]
    );

    for (const o of orderRows) {
      await db.runAsync('DELETE FROM order_status_history WHERE order_id = ?;', [o.id]);
      await db.runAsync('DELETE FROM order_items WHERE order_id = ?;', [o.id]);
      await db.runAsync(
        'UPDATE payments SET related_payment_id = NULL WHERE order_id = ?;',
        [o.id]
      );
      await db.runAsync('DELETE FROM payments WHERE order_id = ?;', [o.id]);
    }

    await db.runAsync('DELETE FROM orders WHERE customer_id = ?;', [customerId]);
    await db.runAsync('DELETE FROM customers WHERE id = ?;', [customerId]);
  });
}

/**
 * Detects potential duplicate customers by normalized phone number
 * directly in SQLite (checks both primary and additional phone) without loading
 * all customers into memory and without blocking creation.
 */
export async function findCustomersByPhone(
  db: DatabaseExecutor,
  phone: string,
  excludeCustomerId?: number
): Promise<Customer[]> {
  const targetNormalized = normalizePhoneForComparison(phone);
  const targetDigits = phoneSearchDigits(phone);
  if (!targetNormalized && !targetDigits) {
    return [];
  }

  const candidateDigits = targetDigits || targetNormalized;
  const rows =
    excludeCustomerId !== undefined
      ? await db.getAllAsync<RawCustomerRow>(
          `SELECT * FROM customers
           WHERE id != ?
             AND (
               REPLACE(REPLACE(REPLACE(phone, ' ', ''), '-', ''), '+', '') = ?
               OR REPLACE(REPLACE(REPLACE(COALESCE(additional_phone, ''), ' ', ''), '-', ''), '+', '') = ?
               OR phone = ?
               OR additional_phone = ?
             );`,
          [
            excludeCustomerId,
            candidateDigits,
            candidateDigits,
            targetNormalized,
            targetNormalized,
          ]
        )
      : await db.getAllAsync<RawCustomerRow>(
          `SELECT * FROM customers
           WHERE REPLACE(REPLACE(REPLACE(phone, ' ', ''), '-', ''), '+', '') = ?
              OR REPLACE(REPLACE(REPLACE(COALESCE(additional_phone, ''), ' ', ''), '-', ''), '+', '') = ?
              OR phone = ?
              OR additional_phone = ?;`,
          [candidateDigits, candidateDigits, targetNormalized, targetNormalized]
        );

  return rows.map(mapCustomerRow);
}

interface OrderRollupRow {
  customer_id: number;
  currency: string;
  total_amount: number;
  delivery_status: string;
  total_paid: number;
}

export async function listCustomersWithSummary(
  db: DatabaseExecutor,
  options?: { search?: string; includeArchived?: boolean }
): Promise<CustomerWithSummary[]> {
  const includeArchived = options?.includeArchived ?? false;
  const search = options?.search?.trim() ?? '';

  const customerRows = await db.getAllAsync<RawCustomerRow>(
    includeArchived
      ? 'SELECT * FROM customers ORDER BY is_archived ASC, created_at DESC;'
      : 'SELECT * FROM customers WHERE is_archived = 0 ORDER BY created_at DESC;'
  );

  const searchLower = search.toLowerCase();
  const phoneQuery = isPhoneLikeQuery(search);
  const searchDigits = phoneQuery ? phoneSearchDigits(search) : '';

  const filteredCustomers = customerRows
    .map(mapCustomerRow)
    .filter((c) => {
      if (!search) return true;
      const inName = c.name.toLowerCase().includes(searchLower);
      const inNotes = (c.notes ?? '').toLowerCase().includes(searchLower);
      const inPhoneRaw =
        c.phone.includes(search) || (c.additionalPhone ?? '').includes(search);
      const inPhoneDigits =
        phoneQuery &&
        searchDigits.length > 0 &&
        (phoneSearchDigits(c.phone).includes(searchDigits) ||
          phoneSearchDigits(c.additionalPhone ?? '').includes(searchDigits));
      return inName || inNotes || inPhoneRaw || inPhoneDigits;
    });

  if (filteredCustomers.length === 0) {
    return [];
  }

  const orderRollups = await db.getAllAsync<OrderRollupRow>(`
    SELECT
      o.customer_id,
      o.currency,
      o.total_amount,
      o.delivery_status,
      COALESCE(p_agg.total_paid, 0) AS total_paid
    FROM orders o
    LEFT JOIN (
      SELECT order_id, SUM(amount) AS total_paid
      FROM payments
      WHERE is_voided = 0
      GROUP BY order_id
    ) p_agg ON p_agg.order_id = o.id;
  `);

  const rollupsByCustomer = new Map<number, OrderRollupRow[]>();
  for (const row of orderRollups) {
    const list = rollupsByCustomer.get(row.customer_id) ?? [];
    list.push(row);
    rollupsByCustomer.set(row.customer_id, list);
  }

  return filteredCustomers.map((customer) => {
    const rows = rollupsByCustomer.get(customer.id) ?? [];
    const currencyMap = new Map<CurrencyCode, CustomerCurrencySummary>();
    let undeliveredOrdersCount = 0;

    for (const r of rows) {
      if (r.delivery_status === 'not_delivered') {
        undeliveredOrdersCount += 1;
      }
      const currency: CurrencyCode = isCurrencyCode(r.currency) ? r.currency : 'YER';
      const fin = computeOrderFinancials(r.total_amount, r.total_paid);

      const prev = currencyMap.get(currency) ?? {
        currency,
        ordersCount: 0,
        totalAmount: 0,
        totalPaid: 0,
        totalRemaining: 0,
        totalCredit: 0,
      };
      prev.ordersCount += 1;
      prev.totalAmount += fin.totalAmount;
      prev.totalPaid += fin.totalPaid;
      prev.totalRemaining += fin.remainingAmount;
      prev.totalCredit += fin.creditAmount;
      currencyMap.set(currency, prev);
    }

    const financialsByCurrency = Array.from(currencyMap.values()).sort(
      (a, b) => getCurrencyOrderIndex(a.currency) - getCurrencyOrderIndex(b.currency)
    );

    return {
      ...customer,
      ordersCount: rows.length,
      undeliveredOrdersCount,
      financialsByCurrency,
    };
  });
}

export async function getCustomerFinancialSummaries(
  db: DatabaseExecutor,
  customerId: number
): Promise<CustomerCurrencySummary[]> {
  const rows = await db.getAllAsync<OrderRollupRow>(
    `SELECT
       o.customer_id,
       o.currency,
       o.total_amount,
       o.delivery_status,
       COALESCE(SUM(CASE WHEN p.is_voided = 0 THEN p.amount ELSE 0 END), 0) AS total_paid
     FROM orders o
     LEFT JOIN payments p ON p.order_id = o.id
     WHERE o.customer_id = ?
     GROUP BY o.id;`,
    [customerId]
  );

  const currencyMap = new Map<CurrencyCode, CustomerCurrencySummary>();
  for (const r of rows) {
    const currency: CurrencyCode = isCurrencyCode(r.currency) ? r.currency : 'YER';
    const fin = computeOrderFinancials(r.total_amount, r.total_paid);
    const prev = currencyMap.get(currency) ?? {
      currency,
      ordersCount: 0,
      totalAmount: 0,
      totalPaid: 0,
      totalRemaining: 0,
      totalCredit: 0,
    };
    prev.ordersCount += 1;
    prev.totalAmount += fin.totalAmount;
    prev.totalPaid += fin.totalPaid;
    prev.totalRemaining += fin.remainingAmount;
    prev.totalCredit += fin.creditAmount;
    currencyMap.set(currency, prev);
  }

  return Array.from(currencyMap.values()).sort(
    (a, b) => getCurrencyOrderIndex(a.currency) - getCurrencyOrderIndex(b.currency)
  );
}
