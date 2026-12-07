import { DatabaseExecutor, SqlParam } from '../client';
import {
  CreateOrderInput,
  CurrencyCode,
  DeliveryStatus,
  OrderFilterOptions,
  OrderItem,
  OrderStatusHistory,
  OrderWithDetails,
  RawOrderItemRow,
  RawOrderRow,
  RawOrderStatusHistoryRow,
  UpdateOrderInput,
} from '../../types';
import { computeOrderFinancials } from '../../services/financeService';
import { validateOrderInput } from '../../services/validationService';
import {
  DEFAULT_CURRENCY,
  getNowIsoString,
  isCurrencyCode,
  isPhoneLikeQuery,
  normalizeDigits,
  phoneSearchDigits,
} from '../../utils';

interface JoinedOrderRow extends RawOrderRow {
  customer_name: string;
  customer_phone: string;
  customer_additional_phone: string | null;
  total_paid: number;
  payments_count: number;
  items_count: number;
}

function mapOrderRow(row: JoinedOrderRow): OrderWithDetails {
  const currency: CurrencyCode = isCurrencyCode(row.currency) ? row.currency : DEFAULT_CURRENCY;
  const deliveryStatus: DeliveryStatus =
    row.delivery_status === 'delivered' ? 'delivered' : 'not_delivered';
  const financials = computeOrderFinancials(row.total_amount, row.total_paid);
  const orderTitle =
    row.order_title && row.order_title.trim().length > 0
      ? row.order_title
      : row.order_details;
  const quantity =
    typeof row.quantity === 'number' && Number.isInteger(row.quantity) && row.quantity > 0
      ? row.quantity
      : null;

  return {
    id: row.id,
    customerId: row.customer_id,
    orderTitle,
    orderDetails: row.order_details,
    quantity,
    notes: row.notes,
    currency,
    deliveryStatus,
    orderDate: row.order_date,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deliveredAt: row.delivered_at,
    customerName: row.customer_name,
    customerPhone: row.customer_phone,
    customerAdditionalPhone: row.customer_additional_phone,
    itemsCount: row.items_count,
    paymentsCount: row.payments_count,
    ...financials,
  };
}

function mapOrderItemRow(row: RawOrderItemRow): OrderItem {
  return {
    id: row.id,
    orderId: row.order_id,
    title: row.title,
    quantity: row.quantity,
    unitPrice: row.unit_price,
    notes: row.notes,
    sortOrder: row.sort_order,
    createdAt: row.created_at,
  };
}

function mapStatusHistoryRow(row: RawOrderStatusHistoryRow): OrderStatusHistory {
  return {
    id: row.id,
    orderId: row.order_id,
    oldStatus:
      row.old_status === 'delivered' || row.old_status === 'not_delivered'
        ? row.old_status
        : null,
    newStatus: row.new_status === 'delivered' ? 'delivered' : 'not_delivered',
    note: row.note,
    changedAt: row.changed_at,
  };
}

/**
 * Uses pre-aggregated derived tables instead of per-row correlated subqueries,
 * scaling cleanly to 5,000+ orders and 15,000+ payments in a single linear pass
 * without Cartesian multiplication.
 */
const BASE_ORDER_SELECT = `
  SELECT
    o.*,
    c.name AS customer_name,
    c.phone AS customer_phone,
    c.additional_phone AS customer_additional_phone,
    COALESCE(p_agg.total_paid, 0) AS total_paid,
    COALESCE(p_agg.payments_count, 0) AS payments_count,
    COALESCE(i_agg.items_count, 0) AS items_count
  FROM orders o
  INNER JOIN customers c ON c.id = o.customer_id
  LEFT JOIN (
    SELECT
      order_id,
      SUM(CASE WHEN is_voided = 0 THEN amount ELSE 0 END) AS total_paid,
      COUNT(*) AS payments_count
    FROM payments
    GROUP BY order_id
  ) p_agg ON p_agg.order_id = o.id
  LEFT JOIN (
    SELECT order_id, COUNT(*) AS items_count
    FROM order_items
    GROUP BY order_id
  ) i_agg ON i_agg.order_id = o.id
`;

export async function createOrder(
  db: DatabaseExecutor,
  input: CreateOrderInput
): Promise<OrderWithDetails> {
  const validation = validateOrderInput(input);
  if (!validation.valid) {
    throw new Error(validation.firstError ?? 'بيانات الطلب غير صالحة.');
  }

  const orderId = await db.withTransactionAsync(async () => {
    const customer = await db.getFirstAsync<{ id: number }>(
      'SELECT id FROM customers WHERE id = ?;',
      [input.customerId]
    );
    if (!customer) {
      throw new Error('العميل المحدد غير موجود.');
    }

    const now = getNowIsoString();
    const orderDate = normalizeDigits(input.orderDate).trim();
    const orderTitle = input.orderTitle.trim();
    const orderDetails = (input.orderDetails ?? '').trim();
    const quantity =
      input.quantity !== undefined && input.quantity !== null && input.quantity > 0
        ? Math.trunc(input.quantity)
        : 0;
    const notes = input.notes?.trim() ? input.notes.trim() : null;

    const orderResult = await db.runAsync(
      `INSERT INTO orders (
         customer_id, order_title, order_details, quantity, notes, total_amount, currency,
         delivery_status, order_date, created_at, updated_at, delivered_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, 'not_delivered', ?, ?, ?, NULL);`,
      [
        input.customerId,
        orderTitle,
        orderDetails,
        quantity,
        notes,
        Math.trunc(input.totalAmount),
        input.currency,
        orderDate,
        now,
        now,
      ]
    );

    const newOrderId = orderResult.lastInsertRowId;

    if (input.items && input.items.length > 0) {
      for (let i = 0; i < input.items.length; i++) {
        const item = input.items[i];
        await db.runAsync(
          `INSERT INTO order_items (order_id, title, quantity, unit_price, notes, sort_order, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?);`,
          [
            newOrderId,
            item.title.trim(),
            Math.trunc(item.quantity),
            item.unitPrice !== undefined && item.unitPrice !== null
              ? Math.trunc(item.unitPrice)
              : null,
            item.notes?.trim() ? item.notes.trim() : null,
            i,
            now,
          ]
        );
      }
    }

    await db.runAsync(
      `INSERT INTO order_status_history (order_id, old_status, new_status, note, changed_at)
       VALUES (?, NULL, 'not_delivered', ?, ?);`,
      [newOrderId, 'تسجيل الطلب', now]
    );

    if (input.initialPayment && input.initialPayment.amount > 0) {
      const paymentDate = normalizeDigits(input.initialPayment.paymentDate).trim();
      const paymentNotes = input.initialPayment.notes?.trim()
        ? input.initialPayment.notes.trim()
        : 'دفعة أولى عند تسجيل الطلب';

      await db.runAsync(
        `INSERT INTO payments (
           order_id, amount, currency, payment_method, payment_date,
           notes, transaction_type, is_voided, voided_at, void_reason,
           related_payment_id, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, 'payment', 0, NULL, NULL, NULL, ?);`,
        [
          newOrderId,
          Math.trunc(input.initialPayment.amount),
          input.currency,
          input.initialPayment.paymentMethod,
          paymentDate,
          paymentNotes,
          now,
        ]
      );
    }

    return newOrderId;
  });

  const created = await getOrderById(db, orderId);
  if (!created) {
    throw new Error('تعذر استرجاع الطلب بعد حفظه.');
  }
  return created;
}

export async function updateOrder(
  db: DatabaseExecutor,
  orderId: number,
  input: UpdateOrderInput
): Promise<OrderWithDetails> {
  const validation = validateOrderInput({
    ...input,
    initialPayment: null,
  });
  if (!validation.valid) {
    throw new Error(validation.firstError ?? 'بيانات الطلب غير صالحة.');
  }

  await db.withTransactionAsync(async () => {
    const existing = await db.getFirstAsync<RawOrderRow>(
      'SELECT * FROM orders WHERE id = ?;',
      [orderId]
    );
    if (!existing) {
      throw new Error('الطلب غير موجود.');
    }

    const customer = await db.getFirstAsync<{ id: number }>(
      'SELECT id FROM customers WHERE id = ?;',
      [input.customerId]
    );
    if (!customer) {
      throw new Error('العميل المحدد غير موجود.');
    }

    if (existing.currency !== input.currency) {
      const paymentCount = await db.getFirstAsync<{ cnt: number }>(
        'SELECT COUNT(*) AS cnt FROM payments WHERE order_id = ?;',
        [orderId]
      );
      if ((paymentCount?.cnt ?? 0) > 0) {
        throw new Error(
          'لا يمكن تغيير عملة الطلب بعد تسجيل دفعات عليه للحفاظ على دقة الحسابات المالية.'
        );
      }
    }

    const now = getNowIsoString();
    const orderDate = normalizeDigits(input.orderDate).trim();
    const orderTitle = input.orderTitle.trim();
    const orderDetails = (input.orderDetails ?? '').trim();
    const quantity =
      input.quantity !== undefined && input.quantity !== null && input.quantity > 0
        ? Math.trunc(input.quantity)
        : 0;
    const notes = input.notes?.trim() ? input.notes.trim() : null;

    await db.runAsync(
      `UPDATE orders
       SET customer_id = ?, order_title = ?, order_details = ?, quantity = ?, notes = ?,
           total_amount = ?, currency = ?, order_date = ?, updated_at = ?
       WHERE id = ?;`,
      [
        input.customerId,
        orderTitle,
        orderDetails,
        quantity,
        notes,
        Math.trunc(input.totalAmount),
        input.currency,
        orderDate,
        now,
        orderId,
      ]
    );

    if (input.items !== undefined) {
      await db.runAsync('DELETE FROM order_items WHERE order_id = ?;', [orderId]);
      for (let i = 0; i < input.items.length; i++) {
        const item = input.items[i];
        await db.runAsync(
          `INSERT INTO order_items (order_id, title, quantity, unit_price, notes, sort_order, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?);`,
          [
            orderId,
            item.title.trim(),
            Math.trunc(item.quantity),
            item.unitPrice !== undefined && item.unitPrice !== null
              ? Math.trunc(item.unitPrice)
              : null,
            item.notes?.trim() ? item.notes.trim() : null,
            i,
            now,
          ]
        );
      }
    }
  });

  const updated = await getOrderById(db, orderId);
  if (!updated) {
    throw new Error('تعذر تحديث بيانات الطلب.');
  }
  return updated;
}

export async function updateOrderNotes(
  db: DatabaseExecutor,
  orderId: number,
  notes: string | null
): Promise<OrderWithDetails> {
  const existing = await db.getFirstAsync<{ id: number }>(
    'SELECT id FROM orders WHERE id = ?;',
    [orderId]
  );
  if (!existing) {
    throw new Error('الطلب غير موجود.');
  }

  const now = getNowIsoString();
  const cleanNotes = notes?.trim() ? notes.trim() : null;
  await db.runAsync('UPDATE orders SET notes = ?, updated_at = ? WHERE id = ?;', [
    cleanNotes,
    now,
    orderId,
  ]);

  const updated = await getOrderById(db, orderId);
  if (!updated) {
    throw new Error('تعذر تحديث ملاحظات الطلب.');
  }
  return updated;
}

/**
 * Marks an order as delivered.
 * Strictly independent of financial/payment status:
 * - Updates delivery_status to 'delivered'
 * - Records delivered_at timestamp
 * - Logs status change in order_status_history
 * - NEVER modifies payments or creates any automatic payment
 */
export async function markOrderDelivered(
  db: DatabaseExecutor,
  orderId: number,
  note?: string | null
): Promise<OrderWithDetails> {
  await db.withTransactionAsync(async () => {
    const existing = await db.getFirstAsync<{ delivery_status: string }>(
      'SELECT delivery_status FROM orders WHERE id = ?;',
      [orderId]
    );
    if (!existing) {
      throw new Error('الطلب غير موجود.');
    }
    if (existing.delivery_status === 'delivered') {
      throw new Error('تم تسليم هذا الطلب مسبقًا.');
    }

    const now = getNowIsoString();
    await db.runAsync(
      `UPDATE orders
       SET delivery_status = 'delivered', delivered_at = ?, updated_at = ?
       WHERE id = ?;`,
      [now, now, orderId]
    );

    await db.runAsync(
      `INSERT INTO order_status_history (order_id, old_status, new_status, note, changed_at)
       VALUES (?, 'not_delivered', 'delivered', ?, ?);`,
      [orderId, note?.trim() ? note.trim() : 'تم تسليم الطلب للعميل', now]
    );
  });

  const updated = await getOrderById(db, orderId);
  if (!updated) {
    throw new Error('تعذر تحديث حالة تسليم الطلب.');
  }
  return updated;
}

/**
 * Reverts a delivered order back to 'not_delivered' after user confirmation.
 * Keeps complete audit history and NEVER touches payment records.
 */
export async function markOrderUndelivered(
  db: DatabaseExecutor,
  orderId: number,
  reason?: string | null
): Promise<OrderWithDetails> {
  const cleanReason = reason?.trim() || 'إعادة الطلب إلى غير المسلمة';

  await db.withTransactionAsync(async () => {
    const existing = await db.getFirstAsync<{ delivery_status: string }>(
      'SELECT delivery_status FROM orders WHERE id = ?;',
      [orderId]
    );
    if (!existing) {
      throw new Error('الطلب غير موجود.');
    }
    if (existing.delivery_status === 'not_delivered') {
      throw new Error('الطلب موجود بالفعل ضمن الطلبات غير المسلمة.');
    }

    const now = getNowIsoString();
    await db.runAsync(
      `UPDATE orders
       SET delivery_status = 'not_delivered', delivered_at = NULL, updated_at = ?
       WHERE id = ?;`,
      [now, orderId]
    );

    await db.runAsync(
      `INSERT INTO order_status_history (order_id, old_status, new_status, note, changed_at)
       VALUES (?, 'delivered', 'not_delivered', ?, ?);`,
      [orderId, cleanReason, now]
    );
  });

  const updated = await getOrderById(db, orderId);
  if (!updated) {
    throw new Error('تعذر تحديث حالة تسليم الطلب.');
  }
  return updated;
}

/**
 * Permanently deletes an order along with its associated items, payments, and status history
 * inside a single atomic SQLite transaction.
 */
export async function deleteOrder(
  db: DatabaseExecutor,
  orderId: number
): Promise<void> {
  await db.withTransactionAsync(async () => {
    const existing = await db.getFirstAsync<{ id: number }>(
      'SELECT id FROM orders WHERE id = ?;',
      [orderId]
    );
    if (!existing) {
      throw new Error('الطلب غير موجود.');
    }

    await db.runAsync('DELETE FROM order_status_history WHERE order_id = ?;', [orderId]);
    await db.runAsync('DELETE FROM order_items WHERE order_id = ?;', [orderId]);
    await db.runAsync(
      'UPDATE payments SET related_payment_id = NULL WHERE order_id = ?;',
      [orderId]
    );
    await db.runAsync('DELETE FROM payments WHERE order_id = ?;', [orderId]);
    await db.runAsync('DELETE FROM orders WHERE id = ?;', [orderId]);
  });
}

export async function getOrderById(
  db: DatabaseExecutor,
  orderId: number
): Promise<OrderWithDetails | null> {
  const row = await db.getFirstAsync<JoinedOrderRow>(
    `${BASE_ORDER_SELECT} WHERE o.id = ?;`,
    [orderId]
  );
  return row ? mapOrderRow(row) : null;
}

export async function getOrderItems(
  db: DatabaseExecutor,
  orderId: number
): Promise<OrderItem[]> {
  const rows = await db.getAllAsync<RawOrderItemRow>(
    'SELECT * FROM order_items WHERE order_id = ? ORDER BY sort_order ASC, id ASC;',
    [orderId]
  );
  return rows.map(mapOrderItemRow);
}

export async function getOrderStatusHistory(
  db: DatabaseExecutor,
  orderId: number
): Promise<OrderStatusHistory[]> {
  const rows = await db.getAllAsync<RawOrderStatusHistoryRow>(
    'SELECT * FROM order_status_history WHERE order_id = ? ORDER BY changed_at DESC, id DESC;',
    [orderId]
  );
  return rows.map(mapStatusHistoryRow);
}

export async function listOrders(
  db: DatabaseExecutor,
  filters?: OrderFilterOptions
): Promise<OrderWithDetails[]> {
  const whereClauses: string[] = [];
  const params: SqlParam[] = [];

  if (filters?.deliveryStatus) {
    whereClauses.push('o.delivery_status = ?');
    params.push(filters.deliveryStatus);
  }

  if (filters?.customerId !== undefined) {
    whereClauses.push('o.customer_id = ?');
    params.push(filters.customerId);
  }

  if (filters?.dateFrom) {
    whereClauses.push('o.order_date >= ?');
    params.push(normalizeDigits(filters.dateFrom).trim());
  }

  if (filters?.dateTo) {
    whereClauses.push('o.order_date <= ?');
    params.push(normalizeDigits(filters.dateTo).trim());
  }

  const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

  let orderBySql = 'ORDER BY o.order_date DESC, o.created_at DESC, o.id DESC';
  if (filters?.sortBy === 'date_asc') {
    orderBySql = 'ORDER BY o.order_date ASC, o.created_at ASC, o.id ASC';
  } else if (filters?.sortBy === 'delivered_desc') {
    orderBySql = 'ORDER BY o.delivered_at DESC, o.id DESC';
  }

  const rows = await db.getAllAsync<JoinedOrderRow>(
    `${BASE_ORDER_SELECT} ${whereSql} ${orderBySql};`,
    params
  );

  let orders = rows.map(mapOrderRow);

  if (filters?.paymentStatus && filters.paymentStatus !== 'all') {
    orders = orders.filter((o) => o.paymentStatus === filters.paymentStatus);
  }

  const search = filters?.search?.trim() ?? '';
  if (search) {
    const searchLower = search.toLowerCase();
    const phoneQuery = isPhoneLikeQuery(search);
    const searchDigits = phoneQuery ? phoneSearchDigits(search) : '';

    orders = orders.filter((o) => {
      const inCustomer = o.customerName.toLowerCase().includes(searchLower);
      const inTitle = o.orderTitle.toLowerCase().includes(searchLower);
      const inDetails = o.orderDetails.toLowerCase().includes(searchLower);
      const inNotes = (o.notes ?? '').toLowerCase().includes(searchLower);
      const inPhoneRaw =
        o.customerPhone.includes(search) ||
        (o.customerAdditionalPhone ?? '').includes(search);
      const inPhoneDigits =
        phoneQuery &&
        searchDigits.length > 0 &&
        (phoneSearchDigits(o.customerPhone).includes(searchDigits) ||
          phoneSearchDigits(o.customerAdditionalPhone ?? '').includes(searchDigits));
      const inId = phoneQuery && String(o.id) === searchDigits;
      return inCustomer || inTitle || inDetails || inNotes || inPhoneRaw || inPhoneDigits || inId;
    });
  }

  return orders;
}

export async function getRecentOrders(
  db: DatabaseExecutor,
  limit = 6
): Promise<OrderWithDetails[]> {
  const rows = await db.getAllAsync<JoinedOrderRow>(
    `${BASE_ORDER_SELECT} ORDER BY o.created_at DESC, o.id DESC LIMIT ?;`,
    [limit]
  );
  return rows.map(mapOrderRow);
}
