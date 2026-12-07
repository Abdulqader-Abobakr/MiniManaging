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

/**
 * Returns true only when the user's query looks like a phone number or numeric ID
 * (digits and optional phone punctuation only), preventing text queries like "أيفون 15"
 * from falsely matching phone numbers containing "15".
 */
export function isPhoneLikeQuery(raw: string): boolean {
  const normalized = normalizeDigits(raw).trim();
  return normalized.length > 0 && /^[\d\s+\-()]+$/.test(normalized) && /\d/.test(normalized);
}
