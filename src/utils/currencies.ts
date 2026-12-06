import { CurrencyCode, CurrencyInfo } from '../types';

export const DEFAULT_CURRENCY: CurrencyCode = 'YER';

export const CURRENCIES: readonly CurrencyInfo[] = [
  { code: 'YER', nameAr: 'ريال يمني', symbol: 'ر.ي', decimals: 2, isPrimary: true },
  { code: 'SAR', nameAr: 'ريال سعودي', symbol: 'ر.س', decimals: 2, isPrimary: true },
  { code: 'USD', nameAr: 'دولار أمريكي', symbol: '$', decimals: 2 },
  { code: 'AED', nameAr: 'درهم إماراتي', symbol: 'د.إ', decimals: 2 },
  { code: 'EGP', nameAr: 'جنيه مصري', symbol: 'ج.م', decimals: 2 },
  { code: 'JOD', nameAr: 'دينار أردني', symbol: 'د.أ', decimals: 2 },
  { code: 'KWD', nameAr: 'دينار كويتي', symbol: 'د.ك', decimals: 2 },
  { code: 'EUR', nameAr: 'يورو', symbol: '€', decimals: 2 },
] as const;

const CURRENCY_MAP: Record<CurrencyCode, CurrencyInfo> = CURRENCIES.reduce(
  (acc, item) => {
    acc[item.code] = item;
    return acc;
  },
  {} as Record<CurrencyCode, CurrencyInfo>
);

export function getCurrencyInfo(code: string): CurrencyInfo {
  if (isCurrencyCode(code)) {
    return CURRENCY_MAP[code];
  }
  return CURRENCY_MAP[DEFAULT_CURRENCY];
}

export function isCurrencyCode(code: string): code is CurrencyCode {
  return Object.prototype.hasOwnProperty.call(CURRENCY_MAP, code);
}

export function getCurrencyOrderIndex(code: CurrencyCode): number {
  const index = CURRENCIES.findIndex((c) => c.code === code);
  return index === -1 ? 999 : index;
}
