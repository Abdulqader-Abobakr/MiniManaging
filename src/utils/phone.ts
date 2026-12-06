import { normalizeDigits } from './money';

export function normalizePhoneForComparison(raw: string): string {
  const digitsConverted = normalizeDigits(raw).trim();
  const stripped = digitsConverted.replace(/[\s\-().]/g, '');
  if (stripped.startsWith('00')) {
    return `+${stripped.slice(2)}`;
  }
  return stripped;
}

export function cleanPhoneForStorage(raw: string): string {
  return normalizeDigits(raw).trim().replace(/\s+/g, ' ');
}

export function phoneSearchDigits(raw: string): string {
  return normalizeDigits(raw).replace(/\D/g, '');
}
