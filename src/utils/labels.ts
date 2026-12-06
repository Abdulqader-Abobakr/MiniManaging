import {
  AutoLockTimeoutSec,
  DeliveryStatus,
  PaymentMethod,
  PaymentStatus,
  PaymentTransactionType,
  ThemeMode,
} from '../types';

export const DELIVERY_STATUS_LABELS: Record<DeliveryStatus, string> = {
  not_delivered: 'لم يتم التسليم',
  delivered: 'تم التسليم',
};

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  unpaid: 'غير مدفوع',
  partially_paid: 'مدفوع جزئيًا',
  paid: 'مدفوع بالكامل',
  overpaid: 'رصيد دائن',
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: 'نقدًا',
  bank_transfer: 'تحويل بنكي / صرافة',
  wallet: 'محفظة إلكترونية',
  card: 'بطاقة بنكية',
  other: 'طريقة أخرى',
};

export const PAYMENT_METHOD_LIST: readonly { value: PaymentMethod; label: string }[] = [
  { value: 'cash', label: PAYMENT_METHOD_LABELS.cash },
  { value: 'bank_transfer', label: PAYMENT_METHOD_LABELS.bank_transfer },
  { value: 'wallet', label: PAYMENT_METHOD_LABELS.wallet },
  { value: 'card', label: PAYMENT_METHOD_LABELS.card },
  { value: 'other', label: PAYMENT_METHOD_LABELS.other },
] as const;

export const TRANSACTION_TYPE_LABELS: Record<PaymentTransactionType, string> = {
  payment: 'دفعة',
  adjustment: 'تعديل مالي',
  refund: 'استرداد',
};

export const THEME_MODE_LABELS: Record<ThemeMode, string> = {
  light: 'الوضع الفاتح',
  dark: 'الوضع الداكن',
  system: 'افتراضي النظام',
};

export const AUTO_LOCK_OPTIONS: readonly { value: AutoLockTimeoutSec; label: string }[] = [
  { value: 0, label: 'فوري عند الخروج من التطبيق' },
  { value: 30, label: 'بعد 30 ثانية' },
  { value: 60, label: 'بعد دقيقة واحدة' },
  { value: 300, label: 'بعد 5 دقائق' },
  { value: 900, label: 'بعد 15 دقيقة' },
  { value: -1, label: 'قفل يدوي فقط' },
] as const;

export function getAutoLockLabel(timeout: AutoLockTimeoutSec): string {
  return AUTO_LOCK_OPTIONS.find((item) => item.value === timeout)?.label ?? 'بعد دقيقة واحدة';
}
