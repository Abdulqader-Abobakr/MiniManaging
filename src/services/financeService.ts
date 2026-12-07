import {
  CurrencyCode,
  CurrencyTotal,
  OrderFinancials,
  Payment,
  PaymentStatus,
} from '../types';
import { getCurrencyOrderIndex } from '../utils';

/**
 * Pure financial calculation engine.
 * Operates strictly on integer minor units (scale = 100) to avoid floating-point errors.
 * Financial status is ALWAYS derived from totalAmount and active (non-voided) payments,
 * completely independent of delivery status.
 */
export function computeOrderFinancials(
  totalAmount: number,
  totalPaid: number
): OrderFinancials {
  const safeTotal = Math.max(0, Math.trunc(totalAmount));
  const safePaid = Math.trunc(totalPaid);

  const netBalance = safeTotal - safePaid;
  const remainingAmount = netBalance > 0 ? netBalance : 0;
  const creditAmount = netBalance < 0 ? Math.abs(netBalance) : 0;

  let paymentStatus: PaymentStatus;
  if (safePaid <= 0) {
    paymentStatus = 'unpaid';
  } else if (safePaid < safeTotal) {
    paymentStatus = 'partially_paid';
  } else if (safePaid === safeTotal) {
    paymentStatus = 'paid';
  } else {
    paymentStatus = 'overpaid';
  }

  return {
    totalAmount: safeTotal,
    totalPaid: safePaid,
    remainingAmount,
    creditAmount,
    netBalance,
    paymentStatus,
  };
}

export function sumEffectivePayments(
  payments: Pick<Payment, 'amount' | 'isVoided'>[]
): number {
  let sum = 0;
  for (const p of payments) {
    if (!p.isVoided) {
      sum += Math.trunc(p.amount);
    }
  }
  return sum;
}

export function computeOrderFinancialsFromPayments(
  totalAmount: number,
  payments: Pick<Payment, 'amount' | 'isVoided'>[]
): OrderFinancials {
  return computeOrderFinancials(totalAmount, sumEffectivePayments(payments));
}

/**
 * Aggregates monetary amounts strictly grouped by currency.
 * Never sums amounts of different currencies together without an explicit exchange rate.
 */
export function groupCurrencyTotals(
  entries: { currency: CurrencyCode; amount: number }[],
  options?: { includeZero?: boolean }
): CurrencyTotal[] {
  const includeZero = options?.includeZero ?? false;
  const map = new Map<CurrencyCode, number>();

  for (const entry of entries) {
    const prev = map.get(entry.currency) ?? 0;
    map.set(entry.currency, prev + Math.trunc(entry.amount));
  }

  const results: CurrencyTotal[] = [];
  for (const [currency, amount] of map.entries()) {
    if (includeZero || amount !== 0) {
      results.push({ currency, amount });
    }
  }

  results.sort(
    (a, b) => getCurrencyOrderIndex(a.currency) - getCurrencyOrderIndex(b.currency)
  );
  return results;
}

export function hasRemainingDebt(financials: Pick<OrderFinancials, 'remainingAmount'>): boolean {
  return financials.remainingAmount > 0;
}
