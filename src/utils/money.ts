import { CurrencyCode } from '../types';
import { getCurrencyInfo } from './currencies';

/**
 * All monetary amounts are stored as integer minor units (value * 100)
 * to guarantee exact arithmetic without IEEE-754 floating-point drift.
 */
export const MONEY_SCALE = 100;

const ARABIC_DIGITS_MAP: Record<string, string> = {
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
  '۰': '0',
  '۱': '1',
  '۲': '2',
  '۳': '3',
  '۴': '4',
  '۵': '5',
  '۶': '6',
  '۷': '7',
  '۸': '8',
  '۹': '9',
};

export function normalizeDigits(input: string): string {
  return input.replace(/[٠-٩۰-۹]/g, (ch) => ARABIC_DIGITS_MAP[ch] ?? ch);
}

/**
 * Parses a decimal string (Western or Arabic-Indic digits) into exact integer minor units.
 * Supports optional leading '-' when allowNegative is true.
 * Returns null if the input is invalid or has more than 2 decimal digits.
 */
export function parseAmountToMinor(
  rawInput: string,
  options?: { allowNegative?: boolean; allowZero?: boolean }
): number | null {
  const allowNegative = options?.allowNegative ?? false;
  const allowZero = options?.allowZero ?? false;

  const trimmed = normalizeDigits(rawInput)
    .trim()
    .replace(/٫/g, '.')
    .replace(/[,،\s]/g, '');

  if (!trimmed) {
    return null;
  }

  const pattern = allowNegative ? /^-?\d+(\.\d{1,2})?$/ : /^\d+(\.\d{1,2})?$/;
  if (!pattern.test(trimmed)) {
    return null;
  }

  const isNegative = trimmed.startsWith('-');
  const unsigned = isNegative ? trimmed.slice(1) : trimmed;
  const [intPartStr, fracPartRaw = ''] = unsigned.split('.');
  const fracPartStr = fracPartRaw.padEnd(2, '0');

  const intPart = Number(intPartStr);
  const fracPart = Number(fracPartStr);

  if (!Number.isSafeInteger(intPart) || !Number.isSafeInteger(fracPart)) {
    return null;
  }

  const minorUnsigned = intPart * MONEY_SCALE + fracPart;
  if (!Number.isSafeInteger(minorUnsigned)) {
    return null;
  }

  if (!allowZero && minorUnsigned === 0) {
    return null;
  }

  return isNegative && minorUnsigned > 0 ? -minorUnsigned : minorUnsigned;
}

export function majorToMinor(major: number): number {
  return Math.round(major * MONEY_SCALE);
}

export function minorToEditableString(minor: number): string {
  if (!Number.isFinite(minor) || minor === 0) {
    return '0';
  }
  const sign = minor < 0 ? '-' : '';
  const abs = Math.abs(Math.trunc(minor));
  const intPart = Math.floor(abs / MONEY_SCALE);
  const fracPart = abs % MONEY_SCALE;
  if (fracPart === 0) {
    return `${sign}${intPart}`;
  }
  const fracStr = String(fracPart).padStart(2, '0').replace(/0+$/, '');
  return `${sign}${intPart}.${fracStr}`;
}

export function formatNumberWithCommas(intValue: number): string {
  return String(intValue).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

export function formatMinorNumber(minor: number, forceDecimals = false): string {
  const safeMinor = Number.isFinite(minor) ? Math.trunc(minor) : 0;
  const isNegative = safeMinor < 0;
  const abs = Math.abs(safeMinor);
  const intPart = Math.floor(abs / MONEY_SCALE);
  const fracPart = abs % MONEY_SCALE;

  const formattedInt = formatNumberWithCommas(intPart);
  const sign = isNegative ? '-' : '';

  if (fracPart === 0 && !forceDecimals) {
    return `${sign}${formattedInt}`;
  }

  const fracStr = String(fracPart).padStart(2, '0');
  return `${sign}${formattedInt}.${fracStr}`;
}

export function formatMoney(
  minor: number,
  currency: CurrencyCode,
  options?: { forceDecimals?: boolean; showSign?: boolean }
): string {
  const info = getCurrencyInfo(currency);
  const safeMinor = Number.isFinite(minor) ? Math.trunc(minor) : 0;
  const prefix = options?.showSign && safeMinor > 0 ? '+' : '';
  const numStr = formatMinorNumber(safeMinor, options?.forceDecimals ?? false);
  return `${prefix}${numStr} ${info.symbol}`;
}
