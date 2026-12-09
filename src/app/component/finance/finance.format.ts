import { Cents, IsoDate } from './finance.model';

/** English texts with euro amounts, e.g. "€1,234.56" and "26 Dec 2026". */
const LOCALE = 'en-IE';

const EURO = new Intl.NumberFormat(LOCALE, { style: 'currency', currency: 'EUR' });
const EURO_ROUNDED = new Intl.NumberFormat(LOCALE, {
  style: 'currency',
  currency: 'EUR',
  maximumFractionDigits: 0,
});
const PERCENT = new Intl.NumberFormat(LOCALE, { style: 'percent', maximumFractionDigits: 1 });
const MONTH_LONG = new Intl.DateTimeFormat(LOCALE, { month: 'long', year: 'numeric' });
const MONTH_SHORT = new Intl.DateTimeFormat(LOCALE, { month: 'short', year: '2-digit' });
const DATE = new Intl.DateTimeFormat(LOCALE, { dateStyle: 'medium' });

/** 123456 -> "€1,234.56" */
export function formatCents(cents: Cents): string {
  return EURO.format(cents / 100);
}

/** 123456 -> "€1,235", for chart axes. */
export function formatCentsRounded(cents: Cents): string {
  return EURO_ROUNDED.format(cents / 100);
}

/** 0.378 -> "37.8%" */
export function formatPercent(ratio: number): string {
  return PERCENT.format(ratio);
}

/** '2026-03' -> "March 2026", or "Mar 26" with style 'short'. */
export function formatMonth(month: string, style: 'long' | 'short' = 'long'): string {
  const [year, monthNumber] = month.split('-').map(Number);
  // Built from local date parts; parsing the string would read it as UTC and could shift the month.
  const date = new Date(year, monthNumber - 1, 1);
  return (style === 'long' ? MONTH_LONG : MONTH_SHORT).format(date);
}

/** Short month names, January first. */
export const MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

/** '2026-12-26' -> "26 Dec 2026" */
export function formatDate(date: IsoDate): string {
  const [year, month, day] = date.split('-').map(Number);
  return DATE.format(new Date(year, month - 1, day));
}
