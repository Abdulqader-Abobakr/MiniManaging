export type CurrencyCode =
  | 'YER'
  | 'SAR'
  | 'USD'
  | 'AED'
  | 'EGP'
  | 'JOD'
  | 'KWD'
  | 'EUR';

export interface CurrencyInfo {
  code: CurrencyCode;
  nameAr: string;
  symbol: string;
  decimals: number;
  isPrimary?: boolean;
}

/**
 * Strictly two delivery statuses as required.
 * No shipping/logistics/tracking statuses are permitted.
 */
export type DeliveryStatus = 'not_delivered' | 'delivered';

/**
 * Financial status is always derived from order total and active payments,
 * completely independent from delivery status.
 */
export type PaymentStatus = 'unpaid' | 'partially_paid' | 'paid' | 'overpaid';

export type PaymentMethod = 'cash' | 'bank_transfer' | 'wallet' | 'card' | 'other';

export type PaymentTransactionType = 'payment' | 'adjustment' | 'refund';

export type ThemeMode = 'light' | 'dark' | 'system';

/**
 * Auto-lock timeout in seconds:
 * - 0: immediate when going to background
 * - 30 / 60 / 300 / 900: seconds
 * - -1: disabled (manual lock only)
 */
export type AutoLockTimeoutSec = 0 | 30 | 60 | 300 | 900 | -1;

export interface Customer {
  id: number;
  name: string;
  phone: string;
  additionalPhone: string | null;
  notes: string | null;
  isArchived: boolean;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateCustomerInput {
  name: string;
  phone: string;
  additionalPhone?: string | null;
  notes?: string | null;
}

export interface UpdateCustomerInput {
  name: string;
  phone: string;
  additionalPhone?: string | null;
  notes?: string | null;
}

export interface OrderItemInput {
  title: string;
  quantity: number;
  unitPrice?: number | null;
  notes?: string | null;
}

export interface OrderItem {
  id: number;
  orderId: number;
  title: string;
  quantity: number;
  unitPrice: number | null;
  notes: string | null;
  sortOrder: number;
  createdAt: string;
}

export interface Order {
  id: number;
  customerId: number;
  orderTitle: string;
  orderDetails: string;
  quantity: number | null;
  notes: string | null;
  /** Stored as integer minor units (scale = 100) to avoid floating-point errors */
  totalAmount: number;
  currency: CurrencyCode;
  deliveryStatus: DeliveryStatus;
  orderDate: string;
  createdAt: string;
  updatedAt: string;
  deliveredAt: string | null;
}

export interface OrderFinancials {
  totalAmount: number;
  totalPaid: number;
  remainingAmount: number;
  creditAmount: number;
  netBalance: number;
  paymentStatus: PaymentStatus;
}

export interface OrderWithDetails extends Order, OrderFinancials {
  customerName: string;
  customerPhone: string;
  customerAdditionalPhone: string | null;
  itemsCount: number;
  paymentsCount: number;
}

export interface CreateOrderInput {
  customerId: number;
  orderTitle: string;
  orderDetails?: string;
  quantity?: number | null;
  notes?: string | null;
  totalAmount: number;
  currency: CurrencyCode;
  orderDate: string;
  items?: OrderItemInput[];
  initialPayment?: {
    amount: number;
    paymentMethod: PaymentMethod;
    paymentDate: string;
    notes?: string | null;
  } | null;
}

export interface UpdateOrderInput {
  customerId: number;
  orderTitle: string;
  orderDetails?: string;
  quantity?: number | null;
  notes?: string | null;
  totalAmount: number;
  currency: CurrencyCode;
  orderDate: string;
  items?: OrderItemInput[];
}

export interface Payment {
  id: number;
  orderId: number;
  /** Signed integer minor units: positive for payments, negative for refunds, signed for adjustments */
  amount: number;
  currency: CurrencyCode;
  paymentMethod: PaymentMethod;
  paymentDate: string;
  notes: string | null;
  transactionType: PaymentTransactionType;
  isVoided: boolean;
  voidedAt: string | null;
  voidReason: string | null;
  relatedPaymentId: number | null;
  createdAt: string;
}

export interface CreatePaymentInput {
  orderId: number;
  amount: number;
  paymentMethod: PaymentMethod;
  paymentDate: string;
  notes?: string | null;
  transactionType?: PaymentTransactionType;
  relatedPaymentId?: number | null;
}

export interface OrderStatusHistory {
  id: number;
  orderId: number;
  oldStatus: DeliveryStatus | null;
  newStatus: DeliveryStatus;
  note: string | null;
  changedAt: string;
}

export interface CurrencyTotal {
  currency: CurrencyCode;
  amount: number;
}

export interface CustomerCurrencySummary {
  currency: CurrencyCode;
  ordersCount: number;
  totalAmount: number;
  totalPaid: number;
  totalRemaining: number;
  totalCredit: number;
}

export interface CustomerWithSummary extends Customer {
  ordersCount: number;
  undeliveredOrdersCount: number;
  financialsByCurrency: CustomerCurrencySummary[];
}

export interface DashboardStats {
  totalCustomers: number;
  activeCustomers: number;
  totalOrders: number;
  undeliveredOrders: number;
  deliveredOrders: number;
  paidOrders: number;
  partiallyPaidOrders: number;
  unpaidOrders: number;
  overpaidOrders: number;
  totalCollectedByCurrency: CurrencyTotal[];
  totalRemainingByCurrency: CurrencyTotal[];
  totalCreditByCurrency: CurrencyTotal[];
}

export interface CustomerDebtSummary {
  customer: Customer;
  unpaidOrdersCount: number;
  remainingByCurrency: CurrencyTotal[];
  orders: OrderWithDetails[];
}

export type ReportPeriod = 'today' | 'week' | 'month' | 'custom';

export interface ReportSummary {
  startDate: string;
  endDate: string;
  overallTotalOrders: number;
  overallUndeliveredOrders: number;
  overallDeliveredOrders: number;
  overallCollectedByCurrency: CurrencyTotal[];
  overallRemainingByCurrency: CurrencyTotal[];
  ordersInPeriodCount: number;
  undeliveredInPeriodCount: number;
  deliveredInPeriodCount: number;
  paidInPeriodCount: number;
  partiallyPaidInPeriodCount: number;
  unpaidInPeriodCount: number;
  overpaidInPeriodCount: number;
  ordersTotalInPeriodByCurrency: CurrencyTotal[];
  collectedInPeriodByCurrency: CurrencyTotal[];
  remainingInPeriodByCurrency: CurrencyTotal[];
}

export interface AppSettings {
  themeMode: ThemeMode;
  defaultCurrency: CurrencyCode;
  autoLockTimeoutSec: AutoLockTimeoutSec;
  lastBackupAt: string | null;
  lastBackupStatus: string | null;
  lastBackupFilename: string | null;
  lastRestoreAt: string | null;
  lastRestoreStatus: string | null;
}

export interface OrderFilterOptions {
  deliveryStatus?: DeliveryStatus;
  paymentStatus?: PaymentStatus | 'all';
  customerId?: number;
  search?: string;
  dateFrom?: string;
  dateTo?: string;
  sortBy?: 'date_desc' | 'date_asc' | 'delivered_desc';
}
