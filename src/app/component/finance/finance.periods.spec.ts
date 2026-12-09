import {
  change,
  comparisonPeriods,
  periodTotals,
  previousPeriod,
  sameMonthLastYear,
} from './finance.periods';
import { monthlyTotals } from './finance.stats';
import { FIXTURE, GIRO, tx } from './finance.testing';

describe('periods', () => {
  it('steps back a month or a year', () => {
    expect(previousPeriod('2026-03')).toBe('2026-02');
    expect(previousPeriod('2026-01')).toBe('2025-12');
    expect(previousPeriod('2026')).toBe('2025');
    expect(sameMonthLastYear('2026-03')).toBe('2025-03');
  });

  it('compares only with periods that have data', () => {
    const months = monthlyTotals([...FIXTURE, tx('2025-02-01', 100, null, GIRO)]);

    expect(comparisonPeriods('2026-02', months)).toEqual(['2026-01', '2025-02']);
    expect(comparisonPeriods('2026-01', months)).toEqual([]);
    expect(comparisonPeriods('2026', months)).toEqual(['2025']);
    expect(comparisonPeriods(null, months)).toEqual([]);
  });

  it('sums the months of a period', () => {
    const months = monthlyTotals(FIXTURE);

    expect(periodTotals(months, '2026-01')).toEqual({ income: 1000, expense: 500, balance: 500 });
    expect(periodTotals(months, '2026')).toEqual({ income: 2000, expense: 900, balance: 1100 });
  });

  it('describes a change in cents and relative to the earlier value', () => {
    expect(change(120, 100)).toEqual({ amount: 20, ratio: 0.2 });
    expect(change(-50, -100)).toEqual({ amount: 50, ratio: 0.5 });
    expect(change(100, 0)).toEqual({ amount: 100, ratio: null });
  });
});
