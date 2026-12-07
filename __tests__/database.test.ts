import {
  addPayment,
  correctPayment,
  createCustomer,
  createOrder,
  deleteCustomer,
  deleteOrder,
  deletePayment,
  findCustomersByPhone,
  getCustomerById,
  getCustomerDebts,
  getDashboardStats,
  getOrderById,
  getOrderStatusHistory,
  getReportSummary,
  listCustomersWithSummary,
  listOrders,
  listPaymentsByOrder,
  markOrderDelivered,
  markOrderUndelivered,
  setCustomerArchived,
  updateCustomer,
  updateOrder,
  voidPayment,
} from '../src/database';
import { sanitizePhoneInput } from '../src/services/validationService';
import { createTestDatabase, SqlJsExecutor } from './helpers/sqlJsExecutor';

describe('SQLite Database, Business Rules, 9-Digit Phone, Delete & Delivery/Payment Independence', () => {
  let db: SqlJsExecutor;

  beforeEach(async () => {
    db = await createTestDatabase();
  });

  afterEach(() => {
    db.close();
  });

  test('enforces max 9-digit phone numbers, supports duplicate warning, search, and archiving', async () => {
    // Rejects phone exceeding 9 digits
    await expect(
      createCustomer(db, {
        name: 'عميل برقم طويل',
        phone: '7771234567',
      })
    ).rejects.toThrow(/لا يتجاوز 9 أرقام/);

    expect(sanitizePhoneInput('٧٧٧-١٢٣-٤٥٦٩٩')).toBe('777123456');

    const c1 = await createCustomer(db, {
      name: 'أحمد العولقي',
      phone: '777123456',
      additionalPhone: '733111222',
      notes: 'عميل مميز',
    });

    const dupes = await findCustomersByPhone(db, '٧٧٧١٢٣٤٥٦');
    expect(dupes).toHaveLength(1);
    expect(dupes[0].id).toBe(c1.id);

    expect(await findCustomersByPhone(db, '777123456', c1.id)).toHaveLength(0);

    const c2 = await createCustomer(db, {
      name: 'خالد العولقي',
      phone: '777123456',
    });
    expect(c2.id).not.toBe(c1.id);

    await updateCustomer(db, c1.id, {
      name: 'أحمد سالم العولقي',
      phone: '777123456',
      notes: 'تم التحديث',
    });

    const searched = await listCustomersWithSummary(db, { search: 'سالم' });
    expect(searched).toHaveLength(1);
    expect(searched[0].name).toBe('أحمد سالم العولقي');

    await setCustomerArchived(db, c2.id, true);
    expect(await listCustomersWithSummary(db, { includeArchived: false })).toHaveLength(1);
    expect(await listCustomersWithSummary(db, { includeArchived: true })).toHaveLength(2);
  });

  test('enforces strict independence between Delivery Status and Payment Status (all 4 mandatory scenarios)', async () => {
    const customer = await createCustomer(db, {
      name: 'سارة محمد',
      phone: '770001122',
    });

    // Scenario 1: Fully paid (100 SAR), NOT delivered -> stays in Undelivered, not in Completed, not in Debts
    const order1 = await createOrder(db, {
      customerId: customer.id,
      orderTitle: 'حقيبة جلدية',
      orderDetails: 'لون بني مقاس وسط',
      quantity: 1,
      totalAmount: 10000,
      currency: 'SAR',
      orderDate: '2026-12-01',
      initialPayment: {
        amount: 10000,
        paymentMethod: 'bank_transfer',
        paymentDate: '2026-12-01',
      },
    });

    expect(order1.orderTitle).toBe('حقيبة جلدية');
    expect(order1.quantity).toBe(1);
    expect(order1.deliveryStatus).toBe('not_delivered');
    expect(order1.paymentStatus).toBe('paid');
    expect(order1.remainingAmount).toBe(0);

    let undelivered = await listOrders(db, { deliveryStatus: 'not_delivered' });
    let completed = await listOrders(db, { deliveryStatus: 'delivered' });
    let debts = await getCustomerDebts(db);

    expect(undelivered.map((o) => o.id)).toContain(order1.id);
    expect(completed.map((o) => o.id)).not.toContain(order1.id);
    expect(debts).toHaveLength(0);

    // Scenario 2: Partially paid (40/100 SAR), then marked Delivered -> appears in BOTH Completed AND Debts
    const order2 = await createOrder(db, {
      customerId: customer.id,
      orderTitle: 'ساعة يد + عطر',
      orderDetails: 'طقم هدية',
      quantity: 2,
      totalAmount: 10000,
      currency: 'SAR',
      orderDate: '2026-12-02',
      initialPayment: {
        amount: 4000,
        paymentMethod: 'cash',
        paymentDate: '2026-12-02',
      },
    });

    const deliveredOrder2 = await markOrderDelivered(db, order2.id);
    expect(deliveredOrder2.deliveryStatus).toBe('delivered');
    expect(deliveredOrder2.deliveredAt).not.toBeNull();
    expect(deliveredOrder2.totalPaid).toBe(4000);
    expect(deliveredOrder2.remainingAmount).toBe(6000);
    expect(deliveredOrder2.paymentStatus).toBe('partially_paid');
    expect(await listPaymentsByOrder(db, order2.id)).toHaveLength(1);

    completed = await listOrders(db, { deliveryStatus: 'delivered' });
    debts = await getCustomerDebts(db);
    expect(completed.map((o) => o.id)).toContain(order2.id);
    expect(debts).toHaveLength(1);
    expect(debts[0].orders.map((o) => o.id)).toContain(order2.id);

    // Scenario 3: Unpaid (0/100 SAR), optional quantity omitted (null), marked Delivered -> appears in Completed AND Debts simultaneously
    const order3 = await createOrder(db, {
      customerId: customer.id,
      orderTitle: 'حذاء رياضي',
      orderDetails: 'مقاس 42',
      totalAmount: 10000,
      currency: 'SAR',
      orderDate: '2026-12-03',
    });
    expect(order3.quantity).toBeNull();
    const deliveredOrder3 = await markOrderDelivered(db, order3.id);
    expect(deliveredOrder3.deliveryStatus).toBe('delivered');
    expect(deliveredOrder3.paymentStatus).toBe('unpaid');
    expect(deliveredOrder3.remainingAmount).toBe(10000);

    completed = await listOrders(db, { deliveryStatus: 'delivered' });
    debts = await getCustomerDebts(db);
    expect(completed.map((o) => o.id)).toEqual(expect.arrayContaining([order2.id, order3.id]));
    expect(debts[0].unpaidOrdersCount).toBe(2);
    expect(debts[0].remainingByCurrency).toEqual([{ currency: 'SAR', amount: 16000 }]);

    // Scenario 4: Paying remaining 60 SAR on delivered order2 -> stays Delivered, becomes Paid, removed from Debts
    const deliveredAtBefore = deliveredOrder2.deliveredAt;
    await addPayment(db, {
      orderId: order2.id,
      amount: 6000,
      paymentMethod: 'cash',
      paymentDate: '2026-12-05',
    });

    const settledOrder2 = await getOrderById(db, order2.id);
    expect(settledOrder2?.deliveryStatus).toBe('delivered');
    expect(settledOrder2?.deliveredAt).toBe(deliveredAtBefore);
    expect(settledOrder2?.paymentStatus).toBe('paid');
    expect(settledOrder2?.remainingAmount).toBe(0);

    debts = await getCustomerDebts(db);
    expect(debts[0].orders.map((o) => o.id)).toEqual([order3.id]);

    // Reopening delivery works cleanly WITHOUT requiring a reason string and leaves payments untouched
    const reopened = await markOrderUndelivered(db, order2.id);
    expect(reopened.deliveryStatus).toBe('not_delivered');
    expect(reopened.paymentStatus).toBe('paid');

    const history2 = await getOrderStatusHistory(db, order2.id);
    expect(history2).toHaveLength(3);
  });

  test('supports reason-free payment edit/void and clean deletion of payments, orders, and customers', async () => {
    const customer = await createCustomer(db, {
      name: 'فهد الحميري',
      phone: '711223344',
    });

    const order = await createOrder(db, {
      customerId: customer.id,
      orderTitle: 'مستلزمات إلكترونية',
      orderDetails: 'شاحن سريع + كيبل',
      quantity: 3,
      totalAmount: 5000000, // 50,000 YER
      currency: 'YER',
      orderDate: '2026-12-04',
    });

    expect(order.quantity).toBe(3);

    const p1 = await addPayment(db, {
      orderId: order.id,
      amount: 2000000,
      paymentMethod: 'cash',
      paymentDate: '2026-12-04',
    });

    // Cannot change order currency after payment exists
    await expect(
      updateOrder(db, order.id, {
        customerId: customer.id,
        orderTitle: order.orderTitle,
        orderDetails: order.orderDetails,
        quantity: order.quantity,
        totalAmount: 5000000,
        currency: 'SAR',
        orderDate: order.orderDate,
      })
    ).rejects.toThrow(/لا يمكن تغيير عملة الطلب/);

    // Correcting payment works WITHOUT requiring a reason string
    const replacement = await correctPayment(db, p1.id, {
      amount: 2500000,
      paymentMethod: 'bank_transfer',
      paymentDate: '2026-12-04',
    });
    expect(replacement.relatedPaymentId).toBe(p1.id);

    const afterCorrection = await getOrderById(db, order.id);
    expect(afterCorrection?.totalPaid).toBe(2500000);
    expect(afterCorrection?.remainingAmount).toBe(2500000);

    // Voiding payment works WITHOUT requiring a reason string
    await voidPayment(db, replacement.id);
    expect((await getOrderById(db, order.id))?.totalPaid).toBe(0);

    // Permanently deleting a payment updates financials cleanly
    const p3 = await addPayment(db, {
      orderId: order.id,
      amount: 1000000,
      paymentMethod: 'cash',
      paymentDate: '2026-12-05',
    });
    expect((await getOrderById(db, order.id))?.totalPaid).toBe(1000000);
    await deletePayment(db, p3.id);
    expect((await getOrderById(db, order.id))?.totalPaid).toBe(0);

    // Permanently deleting an order cleans up payments and status history atomically
    await deleteOrder(db, order.id);
    expect(await getOrderById(db, order.id)).toBeNull();
    expect(await listPaymentsByOrder(db, order.id)).toHaveLength(0);

    // Permanently deleting a customer with active orders cleans everything atomically
    await createOrder(db, {
      customerId: customer.id,
      orderTitle: 'طلب ثانٍ',
      quantity: 1,
      totalAmount: 1000000,
      currency: 'YER',
      orderDate: '2026-12-06',
      initialPayment: {
        amount: 500000,
        paymentMethod: 'cash',
        paymentDate: '2026-12-06',
      },
    });
    await deleteCustomer(db, customer.id);
    expect(await getCustomerById(db, customer.id)).toBeNull();
    expect((await getDashboardStats(db)).totalOrders).toBe(0);
    expect((await getDashboardStats(db)).totalCustomers).toBe(0);
  });

  test('computes real Dashboard stats, Reports by period, and persists data across restart', async () => {
    const c1 = await createCustomer(db, { name: 'عميل 1', phone: '771111111' });
    const c2 = await createCustomer(db, { name: 'عميل 2', phone: '772222222' });

    await createOrder(db, {
      customerId: c1.id,
      orderTitle: 'طلب يمني',
      orderDetails: 'تفاصيل يمني',
      quantity: 2,
      totalAmount: 1000000,
      currency: 'YER',
      orderDate: '2026-12-01',
      initialPayment: {
        amount: 1200000,
        paymentMethod: 'cash',
        paymentDate: '2026-12-01',
      },
    });

    const oSar = await createOrder(db, {
      customerId: c2.id,
      orderTitle: 'طلب سعودي',
      orderDetails: 'تفاصيل سعودي',
      quantity: 1,
      totalAmount: 50000,
      currency: 'SAR',
      orderDate: '2026-12-06',
      initialPayment: {
        amount: 20000,
        paymentMethod: 'bank_transfer',
        paymentDate: '2026-12-06',
      },
    });
    await markOrderDelivered(db, oSar.id);

    const stats = await getDashboardStats(db);
    expect(stats.totalCustomers).toBe(2);
    expect(stats.totalOrders).toBe(2);
    expect(stats.undeliveredOrders).toBe(1);
    expect(stats.deliveredOrders).toBe(1);
    expect(stats.overpaidOrders).toBe(1);
    expect(stats.partiallyPaidOrders).toBe(1);
    expect(stats.totalCollectedByCurrency).toEqual([
      { currency: 'YER', amount: 1200000 },
      { currency: 'SAR', amount: 20000 },
    ]);
    expect(stats.totalRemainingByCurrency).toEqual([{ currency: 'SAR', amount: 30000 }]);
    expect(stats.totalCreditByCurrency).toEqual([{ currency: 'YER', amount: 200000 }]);

    const dec6Report = await getReportSummary(db, '2026-12-06', '2026-12-06');
    expect(dec6Report.ordersInPeriodCount).toBe(1);
    expect(dec6Report.collectedInPeriodByCurrency).toEqual([
      { currency: 'SAR', amount: 20000 },
    ]);
    expect(dec6Report.overallTotalOrders).toBe(2);

    const persistedBytes = db.exportBinary();
    const reopenedDb = await createTestDatabase(persistedBytes);
    try {
      const reopenedStats = await getDashboardStats(reopenedDb);
      expect(reopenedStats).toEqual(stats);
    } finally {
      reopenedDb.close();
    }
  });
});
