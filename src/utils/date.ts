import { ReportPeriod } from '../types';
import { normalizeDigits } from './money';

const ARABIC_MONTHS = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر',
];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function toLocalDateString(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function getTodayDateString(): string {
  return toLocalDateString(new Date());
}

export function getNowIsoString(): string {
  return new Date().toISOString();
}

export function isValidDateString(raw: string): boolean {
  const normalized = normalizeDigits(raw).trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(normalized);
  if (!match) {
    return false;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const date = new Date(year, month - 1, day);
  return (
    date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day
  );
}

export function extractDatePart(dateOrIso: string): string {
  const trimmed = dateOrIso.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return trimmed;
  }
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    return toLocalDateString(parsed);
  }
  return trimmed.slice(0, 10);
}

export function formatDateArabic(dateOrIso: string | null | undefined): string {
  if (!dateOrIso) {
    return '—';
  }
  const datePart = extractDatePart(dateOrIso);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(datePart);
  if (!match) {
    return dateOrIso;
  }
  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  const day = Number(match[3]);
  const monthName = ARABIC_MONTHS[monthIndex] ?? match[2];
  return `${day} ${monthName} ${year}`;
}

export function formatDateTimeArabic(iso: string | null | undefined): string {
  if (!iso) {
    return '—';
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return formatDateArabic(iso);
  }
  const dateStr = formatDateArabic(toLocalDateString(date));
  const hours24 = date.getHours();
  const minutes = pad2(date.getMinutes());
  const period = hours24 >= 12 ? 'م' : 'ص';
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return `${dateStr} • ${hours12}:${minutes} ${period}`;
}

export function formatFileTimestamp(date: Date = new Date()): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}_${pad2(
    date.getHours()
  )}-${pad2(date.getMinutes())}-${pad2(date.getSeconds())}`;
}

export function getPeriodDateRange(
  period: ReportPeriod,
  customStart?: string,
  customEnd?: string,
  referenceDate: Date = new Date()
): { startDate: string; endDate: string } {
  const today = toLocalDateString(referenceDate);

  if (period === 'today') {
    return { startDate: today, endDate: today };
  }

  if (period === 'week') {
    const start = new Date(
      referenceDate.getFullYear(),
      referenceDate.getMonth(),
      referenceDate.getDate() - 6
    );
    return { startDate: toLocalDateString(start), endDate: today };
  }

  if (period === 'month') {
    const start = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), 1);
    return { startDate: toLocalDateString(start), endDate: today };
  }

  const start = customStart && isValidDateString(customStart) ? normalizeDigits(customStart).trim() : today;
  const end = customEnd && isValidDateString(customEnd) ? normalizeDigits(customEnd).trim() : today;

  return start <= end ? { startDate: start, endDate: end } : { startDate: end, endDate: start };
}
