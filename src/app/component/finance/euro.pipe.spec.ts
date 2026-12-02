import { formatCents } from './euro.pipe';

// Intl separates the euro sign with a non-breaking space; normalize it for readable expectations.
const format = (cents: number) => formatCents(cents).replace(/\s/g, ' ');

describe('formatCents', () => {
  it('formats cents as euros with Austrian separators', () => {
    expect(format(123456)).toBe('€ 1.234,56');
  });

  it('keeps two decimals for whole euros', () => {
    expect(format(500)).toBe('€ 5,00');
  });

  it('formats negative amounts', () => {
    expect(format(-500)).toBe('-€ 5,00');
  });
});
