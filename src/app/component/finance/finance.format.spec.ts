import {
  formatCents,
  formatCentsRounded,
  formatDate,
  formatMonth,
  formatPercent,
} from './finance.format';

describe('finance formatting', () => {
  it('formats cents as euros', () => {
    expect(formatCents(123456)).toBe('€1,234.56');
    expect(formatCents(500)).toBe('€5.00');
    expect(formatCents(-500)).toBe('-€5.00');
  });

  it('rounds euros for chart axes', () => {
    expect(formatCentsRounded(250049)).toBe('€2,500');
  });

  it('formats ratios as percent', () => {
    expect(formatPercent(0.378)).toBe('37.8%');
  });

  it('formats months without shifting them', () => {
    expect(formatMonth('2026-01')).toBe('January 2026');
    expect(formatMonth('2026-12', 'short')).toBe('Dec 26');
  });

  it('formats ISO dates without shifting them', () => {
    expect(formatDate('2026-01-01')).toBe('1 Jan 2026');
    expect(formatDate('2026-12-26')).toBe('26 Dec 2026');
  });
});
