import { addMonths, daysBetween } from './finance.dates';
import { Cents, IsoDate, Transaction } from './finance.model';
import { classify } from './finance.stats';

export interface RecurringPayment {
  /** Title without numbers, and category; see {@link paymentTitle}. */
  key: string;
  /** The latest occurrence's title without numbers, e.g. "Rent" for "Rent 03/26". */
  title: string;
  categoryId: number | null;
  kind: 'income' | 'expense';
  /** Dates of all occurrences, oldest first. */
  dates: IsoDate[];
  /** The transactions behind `dates`, in the same order. */
  transactions: Transaction[];
  lastAmount: Cents;
  /** 1, 3, 6 or 12 for regular payments; null when irregular or seen only once. */
  intervalMonths: number | null;
  /** Amount spread over one month, e.g. a yearly 120 € become 10 €; averages the last 12 months. */
  monthlyAmount: Cents;
  /** Expected next date, or null when the interval is unknown or the payment has ended. */
  nextDate: IsoDate | null;
  /** The next payment is overdue by more than a few days, so the payment has probably ended. */
  ended: boolean;
}

const DAYS_PER_MONTH = 365.25 / 12;
const REGULAR_INTERVALS = [1, 2, 3, 4, 6, 12];

/**
 * Title of a payment without the parts that change every time, such as dates or invoice
 * numbers: "Rent 03/26" and "Rent 04/26" both become "Rent". Words containing digits are dropped.
 */
export function paymentTitle(title: string): string {
  const words = title.split(/\s+/).filter((word) => word && !/\d/.test(word));
  // Separators left at either end once a number is gone, e.g. "Invoice - 0815".
  const cleaned = words
    .join(' ')
    .replace(/^[\s\-–·:,/]+|[\s\-–·:,/]+$/g, '')
    .trim();
  return cleaned || title.trim();
}

/**
 * Groups transactions marked as recurring into payments and derives each payment's
 * interval from the gaps between its dates. Transfers are not payments and are skipped.
 *
 * Whether a payment has ended is judged against the latest transaction of any kind, not
 * against today, so data that was last imported a while ago does not look ended.
 */
export function recurringPayments(transactions: Transaction[]): RecurringPayment[] {
  const groups = new Map<string, Transaction[]>();
  let latest = '';
  for (const transaction of transactions) {
    if (transaction.date > latest) latest = transaction.date;
    if (!transaction.recurring || classify(transaction) === 'transfer') continue;
    const key = `${paymentTitle(transaction.title).toLowerCase()}|${transaction.categoryId ?? ''}`;
    const group = groups.get(key);
    if (group) group.push(transaction);
    else groups.set(key, [transaction]);
  }

  return [...groups].map(([key, group]) => {
    const sorted = [...group].sort((a, b) => a.date.localeCompare(b.date));
    const dates = sorted.map((transaction) => transaction.date);
    const last = sorted.at(-1)!;
    const gaps = dates.slice(1).map((date, index) => daysBetween(dates[index], date));
    const intervalMonths = gaps.length ? regularInterval(median(gaps)) : null;
    // Average over the last year only, so a raise in rent shows up in the fixed costs.
    const recent = intervalMonths ? sorted.slice(-Math.max(1, 12 / intervalMonths)) : sorted;
    const average = recent.reduce((sum, t) => sum + t.amount, 0) / recent.length;
    const expected = intervalMonths ? addMonths(last.date, intervalMonths) : null;
    // Late bookings happen; a yearly payment may come a few weeks after its usual date.
    const grace = Math.max(10, (intervalMonths ?? 0) * 3);
    const ended = expected !== null && daysBetween(expected, latest) > grace;

    return {
      key,
      title: paymentTitle(last.title),
      categoryId: last.categoryId,
      kind: classify(last) === 'income' ? 'income' : 'expense',
      dates,
      transactions: sorted,
      lastAmount: last.amount,
      intervalMonths,
      monthlyAmount: Math.round(average / (intervalMonths ?? 12)),
      nextDate: ended ? null : expected,
      ended,
    };
  });
}

/** Rounds a gap in days to a usual payment interval in months, or null if none fits. */
function regularInterval(days: number): number | null {
  const months = Math.round(days / DAYS_PER_MONTH);
  const fits = Math.abs(days - months * DAYS_PER_MONTH) <= Math.max(4, months * 3);
  return REGULAR_INTERVALS.includes(months) && fits ? months : null;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}
