import { Cents } from './finance.model';
import { MonthTotal } from './finance.stats';

/** The period before: '2026-01' -> '2025-12', '2026' -> '2025'. */
export function previousPeriod(period: string): string {
  const [year, month] = period.split('-').map(Number);
  if (month === undefined) return String(year - 1);
  return month === 1 ? `${year - 1}-12` : `${year}-${String(month - 1).padStart(2, '0')}`;
}

/** The same month a year earlier: '2026-03' -> '2025-03'. */
export function sameMonthLastYear(month: string): string {
  return `${Number(month.slice(0, 4)) - 1}${month.slice(4)}`;
}

/**
 * Periods to compare the selected one with: a month with the month before and the same
 * month last year, a year with the year before. Periods without any data are left out.
 */
export function comparisonPeriods(period: string | null, months: MonthTotal[]): string[] {
  if (period === null) return [];
  const candidates =
    period.length === 7
      ? [previousPeriod(period), sameMonthLastYear(period)]
      : [previousPeriod(period)];
  return candidates.filter((candidate) => months.some(({ month }) => month.startsWith(candidate)));
}

export interface PeriodTotals {
  income: Cents;
  expense: Cents;
  balance: Cents;
}

/** Income, expenses and balance of all months within `period` ('YYYY' or 'YYYY-MM'). */
export function periodTotals(months: MonthTotal[], period: string | null): PeriodTotals {
  const totals: PeriodTotals = { income: 0, expense: 0, balance: 0 };
  for (const month of months) {
    if (period === null || month.month.startsWith(period)) {
      totals.income += month.income;
      totals.expense += month.expense;
    }
  }
  totals.balance = totals.income - totals.expense;
  return totals;
}

export interface Change {
  amount: Cents;
  /** Relative change, e.g. 0.12 for +12 %; null when the earlier value was zero. */
  ratio: number | null;
}

export function change(current: Cents, previous: Cents): Change {
  return {
    amount: current - previous,
    ratio: previous === 0 ? null : (current - previous) / Math.abs(previous),
  };
}
