import {
  computeOrderFinancials,
  computeOrderFinancialsFromPayments,
  groupCurrencyTotals,
  hasRemainingDebt,
} from '../src/services/financeService';
import {
  formatMoney,
  minorToEditableString,
  parseAmountToMinor,
} from '../src/utils/money';

describe('Financial Calculations & Precision', () => {
  test('parses Western and Arabic-Indic digits into exact integer minor units', () => {
    expect(parseAmountToMinor('15000')).toBe(1500000);
    expect(parseAmountToMinor('250.50')).toBe(25050);
    expect(parseAmountToMinor('250.5')).toBe(25050);
    expect(parseAmountToMinor('١٥٠٠٠')).toBe(1500000);
    expect(parseAmountToMinor('٢٥٠٫٧٥')).toBe(25075);
    expect(parseAmountToMinor('1,250.25')).toBe(125025);
    expect(parseAmountToMinor('0.10')).toBe(10);
    expect(parseAmountToMinor('0.20')).toBe(20);
    // Exact integer addition avoids 0.1 + 0.2 floating point drift
    expect((parseAmountToMinor('0.10') ?? 0) + (parseAmountToMinor('0.20') ?? 0)).toBe(30);
    expect(parseAmountToMinor('10.123')).toBeNull();
    expect(parseAmountToMinor('0')).toBeNull();
    expect(parseAmountToMinor('0', { allowZero: true })).toBe(0);
    expect(parseAmountToMinor('-50', { allowNegative: true })).toBe(-5000);
    expect(parseAmountToMinor('-50', { allowNegative: false })).toBeNull();
    expect(parseAmountToMinor('abc')).toBeNull();
  });

  test('formats YER and SAR cleanly', () => {
    expect(formatMoney(1500000, 'YER')).toBe('15,000 ر.ي');
    expect(formatMoney(25050, 'SAR')).toBe('250.50 ر.س');
    expect(formatMoney(10000, 'SAR')).toBe('100 ر.س');
    expect(minorToEditableString(25050)).toBe('250.5');
    expect(minorToEditableString(1500000)).toBe('15000');
  });

  test('derives all four financial statuses accurately', () => {
    const unpaid = computeOrderFinancials(10000, 0);
    expect(unpaid.paymentStatus).toBe('unpaid');
    expect(unpaid.remainingAmount).toBe(10000);
    expect(unpaid.creditAmount).toBe(0);
    expect(hasRemainingDebt(unpaid)).toBe(true);

    const partial = computeOrderFinancials(10000, 4000);
    expect(partial.paymentStatus).toBe('partially_paid');
    expect(partial.remainingAmount).toBe(6000);
    expect(partial.creditAmount).toBe(0);
    expect(hasRemainingDebt(partial)).toBe(true);

    const paid = computeOrderFinancials(10000, 10000);
    expect(paid.paymentStatus).toBe('paid');
    expect(paid.remainingAmount).toBe(0);
    expect(paid.creditAmount).toBe(0);
    expect(hasRemainingDebt(paid)).toBe(false);

    const overpaid = computeOrderFinancials(10000, 12500);
    expect(overpaid.paymentStatus).toBe('overpaid');
    expect(overpaid.remainingAmount).toBe(0);
    expect(overpaid.creditAmount).toBe(2500);
    expect(hasRemainingDebt(overpaid)).toBe(false);
  });

  test('ignores voided payments and supports refunds/adjustments', () => {
    const fin = computeOrderFinancialsFromPayments(10000, [
      { amount: 5000, isVoided: false },
      { amount: 5000, isVoided: true }, // voided, excluded
      { amount: 3000, isVoided: false },
      { amount: -1000, isVoided: false }, // refund
    ]);
    expect(fin.totalPaid).toBe(7000);
    expect(fin.remainingAmount).toBe(3000);
    expect(fin.paymentStatus).toBe('partially_paid');
  });

  test('groups totals strictly by currency without mixing YER and SAR', () => {
    const totals = groupCurrencyTotals([
      { currency: 'SAR', amount: 15000 },
      { currency: 'YER', amount: 5000000 },
      { currency: 'SAR', amount: 5000 },
      { currency: 'YER', amount: 2500000 },
    ]);

    expect(totals).toEqual([
      { currency: 'YER', amount: 7500000 },
      { currency: 'SAR', amount: 20000 },
    ]);
  });
});
