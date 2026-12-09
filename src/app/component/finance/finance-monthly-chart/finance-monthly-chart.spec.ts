import { TestBed } from '@angular/core/testing';
import { MonthTotal } from '../finance.stats';
import { FinanceMonthlyChartComponent, barColors } from './finance-monthly-chart';

const MONTHS: MonthTotal[] = [
  { month: '2025-12', income: 100000, expense: 60000, balance: 40000 },
  { month: '2026-01', income: 100000, expense: 70000, balance: 30000 },
  { month: '2026-02', income: 110000, expense: 50000, balance: 60000 },
];

describe('barColors', () => {
  const dimmed = '#c4442f4d';

  it('keeps every bar bright without a selection', () => {
    expect(barColors(MONTHS, null, '#c4442f')).toEqual(['#c4442f', '#c4442f', '#c4442f']);
  });

  it('dims the months outside the selected month or year', () => {
    expect(barColors(MONTHS, '2026-01', '#c4442f')).toEqual([dimmed, '#c4442f', dimmed]);
    expect(barColors(MONTHS, '2026', '#c4442f')).toEqual([dimmed, '#c4442f', '#c4442f']);
  });
});

describe('FinanceMonthlyChartComponent', () => {
  // jsdom has no canvas; without a context the chart skips drawing.
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  });

  afterEach(() => vi.restoreAllMocks());

  it('lists the figures as a table for screen readers', async () => {
    const fixture = TestBed.createComponent(FinanceMonthlyChartComponent);
    fixture.componentRef.setInput('months', MONTHS);
    await fixture.whenStable();

    const rows = [...(fixture.nativeElement as HTMLElement).querySelectorAll('tbody tr')].map(
      (row) => [...row.children].map((cell) => cell.textContent!.trim()),
    );
    expect(rows).toEqual([
      ['December 2025', '€1,000.00', '€600.00'],
      ['January 2026', '€1,000.00', '€700.00'],
      ['February 2026', '€1,100.00', '€500.00'],
    ]);
  });
});
