import { DatabaseExecutor } from '../client';
import {
  CurrencyCode,
  Customer,
  CustomerDebtSummary,
  DeliveryStatus,
  DashboardStats,
  OrderWithDetails,
  RawOrderRow,
  ReportSummary,
} from '../../types';
import { computeOrderFinancials, groupCurrencyTotals } from '../../services/financeService';
import {
  DEFAULT_CURRENCY,
  isCurrencyCode,
  isPhoneLikeQuery,
  normalizeDigits,
  phoneSearchDigits,
} from '../../utils';

interface OrderFinanceRollupRow {
  currency: string;
  delivery_status: string;
  total_amount: number;
  total_paid: number;
  order_date: string;
}

/**
 * Computes real Dashboard statistics directly via a lean SQLite rollup
 * without loading full order descriptions or customer rows into memory.
 */
export async function getDashboardStats(db: DatabaseExecutor): Promise<DashboardStats> {
  const [customerCounts, rollups] = await Promise.all([
    db.getFirstAsync<{
      total_customers: number;
      active_customers: number;
    }>(`
      SELECT
        COUNT(*) AS total_customers,
        COALESCE(SUM(CASE WHEN is_archived = 0 THEN 1 ELSE 0 END), 0) AS active_customers
      FROM customers;
    `),
    db.getAllAsync<OrderFinanceRollupRow>(`
      SELECT
        o.currency,
        o.delivery_status,
        o.total_amount,
        o.order_date,
        COALESCE(p_agg.total_paid, 0) AS total_paid
      FROM orders o
      LEFT JOIN (
        SELECT order_id, SUM(amount) AS total_paid
        FROM payments
        WHERE is_voided = 0
        GROUP BY order_id
      ) p_agg ON p_agg.order_id = o.id;
    `),
  ]);

  let undeliveredOrders = 0;
  let deliveredOrders = 0;
  let paidOrders = 0;
  let partiallyPaidOrders = 0;
  let unpaidOrders = 0;
  let overpaidOrders = 0;

  const collectedEntries: { currency: CurrencyCode; amount: number }[] = [];
  const remainingEntries: { currency: CurrencyCode; amount: number }[] = [];
  const creditEntries: { currency: CurrencyCode; amount: number }[] = [];

  for (const row of rollups) {
    if (row.delivery_status === 'delivered') {
      deliveredOrders += 1;
    } else {
      undeliveredOrders += 1;
    }

    const currency: CurrencyCode = isCurrencyCode(row.currency)
      ? row.currency
      : DEFAULT_CURRENCY;
    const fin = computeOrderFinancials(row.total_amount, row.total_paid);

    if (fin.paymentStatus === 'paid') {
      paidOrders += 1;
    } else if (fin.paymentStatus === 'partially_paid') {
      partiallyPaidOrders += 1;
    } else if (fin.paymentStatus === 'unpaid') {
      unpaidOrders += 1;
    } else {
      overpaidOrders += 1;
    }

    if (fin.totalPaid !== 0) {
      collectedEntries.push({ currency, amount: fin.totalPaid });
    }
    if (fin.remainingAmount > 0) {
      remainingEntries.push({ currency, amount: fin.remainingAmount });
    }
    if (fin.creditAmount > 0) {
      creditEntries.push({ currency, amount: fin.creditAmount });
    }
  }

  return {
    totalCustomers: customerCounts?.total_customers ?? 0,
    activeCustomers: customerCounts?.active_customers ?? 0,
    totalOrders: rollups.length,
    undeliveredOrders,
    deliveredOrders,
    paidOrders,
    partiallyPaidOrders,
    unpaidOrders,
    overpaidOrders,
    totalCollectedByCurrency: groupCurrencyTotals(collectedEntries),
    totalRemainingByCurrency: groupCurrencyTotals(remainingEntries),
    totalCreditByCurrency: groupCurrencyTotals(creditEntries),
  };
}

interface DebtOrderJoinedRow extends RawOrderRow {
  total_paid: number;
  payments_count: number;
  items_count: number;
  c_id: number;
  c_name: string;
  c_phone: string;
  c_additional_phone: string | null;
  c_notes: string | null;
  c_is_archived: number;
  c_archived_at: string | null;
  c_created_at: string;
  c_updated_at: string;
}

/**
 * Queries strictly orders with remaining balance > 0 directly in SQLite,
 * regardless of delivery status, avoiding loading settled orders or debt-free customers.
 */
export async function getCustomerDebts(
  db: DatabaseExecutor,
  search?: string
): Promise<CustomerDebtSummary[]> {
  const rows = await db.getAllAsync<DebtOrderJoinedRow>(`
    SELECT
      o.*,
      COALESCE(p_agg.total_paid, 0) AS total_paid,
      COALESCE(p_agg.payments_count, 0) AS payments_count,
      0 AS items_count,
      c.id AS c_id,
      c.name AS c_name,
      c.phone AS c_phone,
      c.additional_phone AS c_additional_phone,
      c.notes AS c_notes,
      c.is_archived AS c_is_archived,
      c.archived_at AS c_archived_at,
      c.created_at AS c_created_at,
      c.updated_at AS c_updated_at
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
    WHERE COALESCE(p_agg.total_paid, 0) < o.total_amount
    ORDER BY o.order_date DESC, o.created_at DESC, o.id DESC;
  `);

  if (rows.length === 0) {
    return [];
  }

  const ordersByCustomer = new Map<number, OrderWithDetails[]>();
  const customerMap = new Map<number, Customer>();

  for (const row of rows) {
    const currency: CurrencyCode = isCurrencyCode(row.currency)
      ? row.currency
      : DEFAULT_CURRENCY;
    const deliveryStatus: DeliveryStatus =
      row.delivery_status === 'delivered' ? 'delivered' : 'not_delivered';
    const financials = computeOrderFinancials(row.total_amount, row.total_paid);
    if (financials.remainingAmount <= 0) continue;

    if (!customerMap.has(row.c_id)) {
      customerMap.set(row.c_id, {
        id: row.c_id,
        name: row.c_name,
        phone: row.c_phone,
        additionalPhone: row.c_additional_phone,
        notes: row.c_notes,
        isArchived: row.c_is_archived === 1,
        archivedAt: row.c_archived_at,
        createdAt: row.c_created_at,
        updatedAt: row.c_updated_at,
      });
    }

    const orderTitle =
      row.order_title && row.order_title.trim().length > 0
        ? row.order_title
        : row.order_details;
    const quantity =
      typeof row.quantity === 'number' && Number.isInteger(row.quantity) && row.quantity > 0
        ? row.quantity
        : null;

    const order: OrderWithDetails = {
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
      customerName: row.c_name,
      customerPhone: row.c_phone,
      customerAdditionalPhone: row.c_additional_phone,
      itemsCount: row.items_count,
      paymentsCount: row.payments_count,
      ...financials,
    };

    const list = ordersByCustomer.get(row.c_id) ?? [];
    list.push(order);
    ordersByCustomer.set(row.c_id, list);
  }

  const searchTrimmed = search?.trim() ?? '';
  const searchLower = searchTrimmed.toLowerCase();
  const phoneQuery = isPhoneLikeQuery(searchTrimmed);
  const searchDigits = phoneQuery ? phoneSearchDigits(searchTrimmed) : '';

  const summaries: CustomerDebtSummary[] = [];

  for (const [customerId, orders] of ordersByCustomer.entries()) {
    const customer = customerMap.get(customerId);
    if (!customer) continue;

    if (searchTrimmed) {
      const inName = customer.name.toLowerCase().includes(searchLower);
      const inPhoneRaw =
        customer.phone.includes(searchTrimmed) ||
        (customer.additionalPhone ?? '').includes(searchTrimmed);
      const inPhoneDigits =
        searchDigits.length > 0 &&
        (phoneSearchDigits(customer.phone).includes(searchDigits) ||
          phoneSearchDigits(customer.additionalPhone ?? '').includes(searchDigits));
      const inOrderDetails = orders.some(
        (o) =>
          o.orderTitle.toLowerCase().includes(searchLower) ||
          o.orderDetails.toLowerCase().includes(searchLower)
      );
      if (!inName && !inPhoneRaw && !inPhoneDigits && !inOrderDetails) {
        continue;
      }
    }

    const remainingByCurrency = groupCurrencyTotals(
      orders.map((o) => ({ currency: o.currency, amount: o.remainingAmount }))
    );

    summaries.push({
      customer,
      unpaidOrdersCount: orders.length,
      remainingByCurrency,
      orders,
    });
  }

  summaries.sort((a, b) => {
    const latestA = a.orders[0]?.orderDate ?? '';
    const latestB = b.orders[0]?.orderDate ?? '';
    if (b.unpaidOrdersCount !== a.unpaidOrdersCount) {
      return b.unpaidOrdersCount - a.unpaidOrdersCount;
    }
    return latestB.localeCompare(latestA);
  });

  return summaries;
}

export async function getReportSummary(
  db: DatabaseExecutor,
  rawStartDate: string,
  rawEndDate: string
): Promise<ReportSummary> {
  const startDate = normalizeDigits(rawStartDate).trim();
  const endDate = normalizeDigits(rawEndDate).trim();

  const [allRollups, periodPayments] = await Promise.all([
    db.getAllAsync<OrderFinanceRollupRow>(`
      SELECT
        o.currency,
        o.delivery_status,
        o.total_amount,
        o.order_date,
        COALESCE(p_agg.total_paid, 0) AS total_paid
      FROM orders o
      LEFT JOIN (
        SELECT order_id, SUM(amount) AS total_paid
        FROM payments
        WHERE is_voided = 0
        GROUP BY order_id
      ) p_agg ON p_agg.order_id = o.id;
    `),
    db.getAllAsync<{ currency: string; total_collected: number }>(
      `SELECT currency, COALESCE(SUM(amount), 0) AS total_collected
       FROM payments
       WHERE is_voided = 0 AND payment_date >= ? AND payment_date <= ?
       GROUP BY currency;`,
      [startDate, endDate]
    ),
  ]);

  let overallUndeliveredOrders = 0;
  let overallDeliveredOrders = 0;
  const overallCollectedEntries: { currency: CurrencyCode; amount: number }[] = [];
  const overallRemainingEntries: { currency: CurrencyCode; amount: number }[] = [];

  let ordersInPeriodCount = 0;
  let undeliveredInPeriodCount = 0;
  let deliveredInPeriodCount = 0;
  let paidInPeriodCount = 0;
  let partiallyPaidInPeriodCount = 0;
  let unpaidInPeriodCount = 0;
  let overpaidInPeriodCount = 0;

  const ordersTotalInPeriodEntries: { currency: CurrencyCode; amount: number }[] = [];
  const remainingInPeriodEntries: { currency: CurrencyCode; amount: number }[] = [];

  for (const row of allRollups) {
    const currency: CurrencyCode = isCurrencyCode(row.currency)
      ? row.currency
      : DEFAULT_CURRENCY;
    const fin = computeOrderFinancials(row.total_amount, row.total_paid);
    const isDelivered = row.delivery_status === 'delivered';

    if (isDelivered) {
      overallDeliveredOrders += 1;
    } else {
      overallUndeliveredOrders += 1;
    }
    if (fin.totalPaid !== 0) {
      overallCollectedEntries.push({ currency, amount: fin.totalPaid });
    }
    if (fin.remainingAmount > 0) {
      overallRemainingEntries.push({ currency, amount: fin.remainingAmount });
    }

    if (row.order_date >= startDate && row.order_date <= endDate) {
      ordersInPeriodCount += 1;
      if (isDelivered) deliveredInPeriodCount += 1;
      else undeliveredInPeriodCount += 1;

      if (fin.paymentStatus === 'paid') paidInPeriodCount += 1;
      else if (fin.paymentStatus === 'partially_paid') partiallyPaidInPeriodCount += 1;
      else if (fin.paymentStatus === 'unpaid') unpaidInPeriodCount += 1;
      else overpaidInPeriodCount += 1;

      ordersTotalInPeriodEntries.push({ currency, amount: fin.totalAmount });
      if (fin.remainingAmount > 0) {
        remainingInPeriodEntries.push({ currency, amount: fin.remainingAmount });
      }
    }
  }

  const collectedInPeriodEntries = periodPayments.map((row) => ({
    currency: isCurrencyCode(row.currency) ? row.currency : DEFAULT_CURRENCY,
    amount: row.total_collected,
  }));

  return {
    startDate,
    endDate,
    overallTotalOrders: allRollups.length,
    overallUndeliveredOrders,
    overallDeliveredOrders,
    overallCollectedByCurrency: groupCurrencyTotals(overallCollectedEntries),
    overallRemainingByCurrency: groupCurrencyTotals(overallRemainingEntries),
    ordersInPeriodCount,
    undeliveredInPeriodCount,
    deliveredInPeriodCount,
    paidInPeriodCount,
    partiallyPaidInPeriodCount,
    unpaidInPeriodCount,
    overpaidInPeriodCount,
    ordersTotalInPeriodByCurrency: groupCurrencyTotals(ordersTotalInPeriodEntries),
    collectedInPeriodByCurrency: groupCurrencyTotals(collectedInPeriodEntries),
    remainingInPeriodByCurrency: groupCurrencyTotals(remainingInPeriodEntries),
  };
}
