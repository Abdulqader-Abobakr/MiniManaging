import {
  CreateCustomerInput,
  CreateOrderInput,
  CreatePaymentInput,
  OrderItemInput,
  PaymentMethod,
} from '../types';
import { isCurrencyCode, isValidDateString, normalizeDigits } from '../utils';

export const MAX_PHONE_DIGITS = 9;
export const MIN_PHONE_DIGITS = 6;

export interface ValidationResult {
  valid: boolean;
  errors: Record<string, string>;
  firstError: string | null;
}

function buildResult(errors: Record<string, string>): ValidationResult {
  const keys = Object.keys(errors);
  return {
    valid: keys.length === 0,
    errors,
    firstError: keys.length > 0 ? errors[keys[0]] : null,
  };
}

const VALID_PAYMENT_METHODS: ReadonlySet<PaymentMethod> = new Set([
  'cash',
  'bank_transfer',
  'wallet',
  'card',
  'other',
]);

export function sanitizePhoneInput(raw: string): string {
  return normalizeDigits(raw).replace(/\D/g, '').slice(0, MAX_PHONE_DIGITS);
}

export function validateCustomerInput(input: CreateCustomerInput): ValidationResult {
  const errors: Record<string, string> = {};

  const name = input.name.trim();
  const phone = normalizeDigits(input.phone).trim();
  const additionalPhone = input.additionalPhone
    ? normalizeDigits(input.additionalPhone).trim()
    : '';

  if (name.length < 2) {
    errors.name = 'يرجى إدخال اسم العميل الكامل (حرفين على الأقل).';
  } else if (name.length > 120) {
    errors.name = 'اسم العميل طويل جدًا (الحد الأقصى 120 حرفًا).';
  }

  const phoneDigits = phone.replace(/\D/g, '');
  if (!phone) {
    errors.phone = 'يرجى إدخال رقم هاتف الجوال.';
  } else if (phoneDigits.length > MAX_PHONE_DIGITS) {
    errors.phone = `رقم الهاتف يجب ألا يتجاوز ${MAX_PHONE_DIGITS} أرقام.`;
  } else if (phoneDigits.length < MIN_PHONE_DIGITS) {
    errors.phone = `رقم الهاتف غير مكتمل (أدخل من ${MIN_PHONE_DIGITS} إلى ${MAX_PHONE_DIGITS} أرقام).`;
  }

  if (additionalPhone) {
    const addDigits = additionalPhone.replace(/\D/g, '');
    if (addDigits.length > MAX_PHONE_DIGITS) {
      errors.additionalPhone = `رقم الهاتف الإضافي يجب ألا يتجاوز ${MAX_PHONE_DIGITS} أرقام.`;
    } else if (addDigits.length < MIN_PHONE_DIGITS) {
      errors.additionalPhone = 'رقم الهاتف الإضافي غير مكتمل.';
    }
  }

  return buildResult(errors);
}

export function validateOrderItems(items?: OrderItemInput[]): string | null {
  if (!items || items.length === 0) {
    return null;
  }
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (!item.title || !item.title.trim()) {
      return `يرجى إدخال اسم العنصر رقم ${i + 1}.`;
    }
    if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
      return `كمية العنصر رقم ${i + 1} يجب أن تكون عددًا صحيحًا موجبًا.`;
    }
    if (
      item.unitPrice !== undefined &&
      item.unitPrice !== null &&
      (!Number.isInteger(item.unitPrice) || item.unitPrice < 0)
    ) {
      return `سعر العنصر رقم ${i + 1} غير صالح.`;
    }
  }
  return null;
}

export function validateOrderInput(input: CreateOrderInput): ValidationResult {
  const errors: Record<string, string> = {};

  if (!Number.isInteger(input.customerId) || input.customerId <= 0) {
    errors.customerId = 'يرجى اختيار عميل أو إدخال بيانات عميل جديد.';
  }

  if (!input.orderTitle || input.orderTitle.trim().length < 2) {
    errors.orderTitle = 'يرجى إدخال اسم الطلب.';
  }

  if (
    input.quantity !== undefined &&
    input.quantity !== null &&
    (!Number.isInteger(input.quantity) || input.quantity <= 0)
  ) {
    errors.quantity = 'يرجى إدخال كمية صحيحة (1 على الأقل) أو ترك الحقل فارغًا.';
  }

  if (!Number.isInteger(input.totalAmount) || input.totalAmount <= 0) {
    errors.totalAmount = 'يرجى إدخال المبلغ الإجمالي المطلوب (أكبر من صفر).';
  }

  if (!input.currency || !isCurrencyCode(input.currency)) {
    errors.currency = 'يرجى اختيار العملة.';
  }

  if (!isValidDateString(input.orderDate)) {
    errors.orderDate = 'تاريخ الطلب غير صالح (الصيغة المطلوبة YYYY-MM-DD).';
  }

  const itemsError = validateOrderItems(input.items);
  if (itemsError) {
    errors.items = itemsError;
  }

  if (input.initialPayment) {
    if (!Number.isInteger(input.initialPayment.amount) || input.initialPayment.amount < 0) {
      errors.initialPaymentAmount = 'المبلغ المدفوع عند تسجيل الطلب غير صالح.';
    }
    if (!VALID_PAYMENT_METHODS.has(input.initialPayment.paymentMethod)) {
      errors.initialPaymentMethod = 'طريقة الدفع المختارة غير صالحة.';
    }
    if (!isValidDateString(input.initialPayment.paymentDate)) {
      errors.initialPaymentDate = 'تاريخ الدفعة غير صالح.';
    }
  }

  return buildResult(errors);
}

export function validatePaymentInput(input: CreatePaymentInput): ValidationResult {
  const errors: Record<string, string> = {};
  const txType = input.transactionType ?? 'payment';

  if (!Number.isInteger(input.orderId) || input.orderId <= 0) {
    errors.orderId = 'معرف الطلب غير صالح.';
  }

  if (!Number.isInteger(input.amount) || input.amount === 0) {
    errors.amount = 'يرجى إدخال مبلغ صحيح لا يساوي صفرًا.';
  } else if (txType === 'payment' && input.amount <= 0) {
    errors.amount = 'مبلغ الدفعة يجب أن يكون أكبر من صفر.';
  } else if (txType === 'refund' && input.amount >= 0) {
    errors.amount = 'مبلغ الاسترداد يجب أن يكون قيمة سالبة لتقليل المدفوع.';
  }

  if (!VALID_PAYMENT_METHODS.has(input.paymentMethod)) {
    errors.paymentMethod = 'يرجى اختيار طريقة دفع صالحة.';
  }

  if (!isValidDateString(input.paymentDate)) {
    errors.paymentDate = 'تاريخ الدفعة غير صالح (YYYY-MM-DD).';
  }

  return buildResult(errors);
}

export function validatePin(pin: string): string | null {
  const normalized = normalizeDigits(pin).trim();
  if (!/^\d{6}$/.test(normalized)) {
    return 'يجب أن يتكون رمز PIN من 6 أرقام بالضبط.';
  }
  return null;
}

export function validateBackupPassword(password: string): string | null {
  if (password.length < 6) {
    return 'يجب أن تتكون كلمة مرور النسخة الاحتياطية من 6 أحرف على الأقل.';
  }
  return null;
}
