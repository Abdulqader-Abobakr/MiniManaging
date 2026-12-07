import { DatabaseExecutor } from '../client';
import {
  CreatePaymentInput,
  CurrencyCode,
  Payment,
  PaymentMethod,
  PaymentTransactionType,
  RawPaymentRow,
} from '../../types';
import { validatePaymentInput } from '../../services/validationService';
import {
  DEFAULT_CURRENCY,
  getNowIsoString,
  isCurrencyCode,
  normalizeDigits,
} from '../../utils';

function mapPaymentRow(row: RawPaymentRow): Payment {
  const currency: CurrencyCode = isCurrencyCode(row.currency) ? row.currency : DEFAULT_CURRENCY;
  const paymentMethod = (row.payment_method as PaymentMethod) || 'cash';
  const transactionType = (row.transaction_type as PaymentTransactionType) || 'payment';

  return {
    id: row.id,
    orderId: row.order_id,
    amount: row.amount,
    currency,
    paymentMethod,
    paymentDate: row.payment_date,
    notes: row.notes,
    transactionType,
    isVoided: row.is_voided === 1,
    voidedAt: row.voided_at,
    voidReason: row.void_reason,
    relatedPaymentId: row.related_payment_id,
    createdAt: row.created_at,
  };
}

/**
 * Records a payment, financial adjustment, or refund transaction for an order.
 * Strictly independent of delivery status:
 * - Inherits order currency so currencies are never mixed on an order.
 * - NEVER alters orders.delivery_status or orders.delivered_at.
 */
export async function addPayment(
  db: DatabaseExecutor,
  input: CreatePaymentInput
): Promise<Payment> {
  const validation = validatePaymentInput(input);
  if (!validation.valid) {
    throw new Error(validation.firstError ?? 'بيانات الدفعة غير صالحة.');
  }

  const paymentId = await db.withTransactionAsync(async () => {
    const order = await db.getFirstAsync<{ id: number; currency: string }>(
      'SELECT id, currency FROM orders WHERE id = ?;',
      [input.orderId]
    );
    if (!order) {
      throw new Error('الطلب غير موجود.');
    }

    const now = getNowIsoString();
    const paymentDate = normalizeDigits(input.paymentDate).trim();
    const notes = input.notes?.trim() ? input.notes.trim() : null;
    const transactionType: PaymentTransactionType = input.transactionType ?? 'payment';

    const result = await db.runAsync(
      `INSERT INTO payments (
         order_id, amount, currency, payment_method, payment_date,
         notes, transaction_type, is_voided, voided_at, void_reason,
         related_payment_id, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, NULL, NULL, ?, ?);`,
      [
        input.orderId,
        Math.trunc(input.amount),
        order.currency,
        input.paymentMethod,
        paymentDate,
        notes,
        transactionType,
        input.relatedPaymentId ?? null,
        now,
      ]
    );

    return result.lastInsertRowId;
  });

  const created = await getPaymentById(db, paymentId);
  if (!created) {
    throw new Error('تعذر حفظ سجل الدفعة.');
  }
  return created;
}

/**
 * Voids an existing payment transaction without deleting it,
 * preserving full financial audit history and NEVER altering delivery status.
 */
export async function voidPayment(
  db: DatabaseExecutor,
  paymentId: number,
  reason?: string | null
): Promise<Payment> {
  const cleanReason = reason?.trim() || 'تم إلغاء المعاملة';

  await db.withTransactionAsync(async () => {
    const existing = await db.getFirstAsync<RawPaymentRow>(
      'SELECT * FROM payments WHERE id = ?;',
      [paymentId]
    );
    if (!existing) {
      throw new Error('المعاملة المالية غير موجودة.');
    }
    if (existing.is_voided === 1) {
      throw new Error('تم إلغاء هذه المعاملة مسبقًا.');
    }

    const now = getNowIsoString();
    await db.runAsync(
      `UPDATE payments
       SET is_voided = 1, voided_at = ?, void_reason = ?
       WHERE id = ?;`,
      [now, cleanReason, paymentId]
    );
  });

  const updated = await getPaymentById(db, paymentId);
  if (!updated) {
    throw new Error('تعذر تحديث حالة المعاملة.');
  }
  return updated;
}

/**
 * Corrects a financial transaction atomically:
 * marks the original transaction voided and creates a replacement
 * transaction referencing the original ID for complete audit traceability.
 */
export async function correctPayment(
  db: DatabaseExecutor,
  originalPaymentId: number,
  corrected: {
    amount: number;
    paymentMethod: PaymentMethod;
    paymentDate: string;
    notes?: string | null;
  },
  reason?: string | null
): Promise<Payment> {
  const cleanReason = reason?.trim() || 'تعديل المعاملة';

  const replacementId = await db.withTransactionAsync(async () => {
    const original = await db.getFirstAsync<RawPaymentRow>(
      'SELECT * FROM payments WHERE id = ?;',
      [originalPaymentId]
    );
    if (!original) {
      throw new Error('المعاملة الأصلية غير موجودة.');
    }
    if (original.is_voided === 1) {
      throw new Error('لا يمكن تعديل معاملة ملغاة بالفعل.');
    }

    const validation = validatePaymentInput({
      orderId: original.order_id,
      amount: corrected.amount,
      paymentMethod: corrected.paymentMethod,
      paymentDate: corrected.paymentDate,
      notes: corrected.notes ?? cleanReason,
      transactionType: 'payment',
    });
    if (!validation.valid) {
      throw new Error(validation.firstError ?? 'بيانات التعديل غير صالحة.');
    }

    const now = getNowIsoString();
    await db.runAsync(
      `UPDATE payments
       SET is_voided = 1, voided_at = ?, void_reason = ?
       WHERE id = ?;`,
      [now, cleanReason, originalPaymentId]
    );

    const mergedNotes = corrected.notes?.trim() ? corrected.notes.trim() : null;

    const res = await db.runAsync(
      `INSERT INTO payments (
         order_id, amount, currency, payment_method, payment_date,
         notes, transaction_type, is_voided, voided_at, void_reason,
         related_payment_id, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, 'payment', 0, NULL, NULL, ?, ?);`,
      [
        original.order_id,
        Math.trunc(corrected.amount),
        original.currency,
        corrected.paymentMethod,
        normalizeDigits(corrected.paymentDate).trim(),
        mergedNotes,
        originalPaymentId,
        now,
      ]
    );

    return res.lastInsertRowId;
  });

  const created = await getPaymentById(db, replacementId);
  if (!created) {
    throw new Error('تعذر استرجاع المعاملة المعدلة.');
  }
  return created;
}

/**
 * Permanently deletes a payment transaction after user confirmation.
 * NEVER modifies the parent order's delivery status.
 */
export async function deletePayment(
  db: DatabaseExecutor,
  paymentId: number
): Promise<void> {
  await db.withTransactionAsync(async () => {
    const existing = await db.getFirstAsync<{ id: number }>(
      'SELECT id FROM payments WHERE id = ?;',
      [paymentId]
    );
    if (!existing) {
      throw new Error('المعاملة المالية غير موجودة.');
    }
    await db.runAsync(
      'UPDATE payments SET related_payment_id = NULL WHERE related_payment_id = ?;',
      [paymentId]
    );
    await db.runAsync('DELETE FROM payments WHERE id = ?;', [paymentId]);
  });
}

export async function getPaymentById(
  db: DatabaseExecutor,
  paymentId: number
): Promise<Payment | null> {
  const row = await db.getFirstAsync<RawPaymentRow>(
    'SELECT * FROM payments WHERE id = ?;',
    [paymentId]
  );
  return row ? mapPaymentRow(row) : null;
}

export async function listPaymentsByOrder(
  db: DatabaseExecutor,
  orderId: number
): Promise<Payment[]> {
  const rows = await db.getAllAsync<RawPaymentRow>(
    'SELECT * FROM payments WHERE order_id = ? ORDER BY payment_date DESC, created_at DESC, id DESC;',
    [orderId]
  );
  return rows.map(mapPaymentRow);
}

export interface CustomerPaymentWithOrder extends Payment {
  orderTitle: string;
  orderDetails: string;
}

export async function listPaymentsByCustomer(
  db: DatabaseExecutor,
  customerId: number
): Promise<CustomerPaymentWithOrder[]> {
  const rows = await db.getAllAsync<
    RawPaymentRow & { order_title: string; order_details: string }
  >(
    `SELECT p.*, o.order_title, o.order_details
     FROM payments p
     INNER JOIN orders o ON o.id = p.order_id
     WHERE o.customer_id = ?
     ORDER BY p.payment_date DESC, p.created_at DESC, p.id DESC;`,
    [customerId]
  );

  return rows.map((row) => ({
    ...mapPaymentRow(row),
    orderTitle: row.order_title || row.order_details,
    orderDetails: row.order_details,
  }));
}
