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
 * Groups transactions into recurring payments and derives each payment's interval from the
 * gaps between its dates. Transfers are not payments and are skipped.
 *
 * Transactions with the same title and category form a payment when one of them is marked
 * as recurring, or when they look regular, see {@link looksRegular}: imported bank
 * statements carry no recurring flag, so their standing orders and direct debits are found
 * this way.
 *
 * Whether a payment has ended is judged against the latest transaction of any kind, not
 * against today, so data that was last imported a while ago does not look ended.
 */
export function recurringPayments(transactions: Transaction[]): RecurringPayment[] {
  const byKey = new Map<string, Group>();
  let latest = '';
  for (const transaction of transactions) {
    if (transaction.date > latest) latest = transaction.date;
    if (classify(transaction) === 'transfer') continue;
    const title = paymentTitle(transaction.title).toLowerCase();
    const key = `${title}|${transaction.categoryId ?? ''}`;
    let group = byKey.get(key);
    if (!group) {
      group = {
        key,
        words: new Set(title.split(' ')),
        categoryId: transaction.categoryId,
        transactions: [],
        marked: false,
      };
      byKey.set(key, group);
    }
    group.transactions.push(transaction);
    group.marked ||= transaction.recurring;
  }

  const groups = joinShortTitles([...byKey.values()])
    .map(({ key, transactions, marked }) => ({
      key,
      marked,
      sorted: [...transactions].sort((a, b) => a.date.localeCompare(b.date)),
    }))
    .filter(({ marked, sorted }) => marked || looksRegular(sorted));

  return groups.map(({ key, sorted }) => {
    const dates = sorted.map((transaction) => transaction.date);
    const last = sorted.at(-1)!;
    const intervalMonths = paymentInterval(dates);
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

interface Group {
  key: string;
  /** Words of the title without numbers, in lower case. */
  words: Set<string>;
  categoryId: number | null;
  transactions: Transaction[];
  /** One of the transactions is marked as recurring. */
  marked: boolean;
}

/**
 * Moves the transactions of each group into a group of the same category whose title
 * contains all its words; changes the groups it is given.
 * Banks shorten titles now and then, and older imports may lack the name of the other
 * side, e.g. "Gutschrift a/Alex" next to "Alex · Gutschrift a/Alex".
 */
function joinShortTitles(groups: Group[]): Group[] {
  const kept: Group[] = [];
  // Longest titles first, so every group meets the longer ones before it is kept.
  for (const group of [...groups].sort((a, b) => b.words.size - a.words.size)) {
    const target =
      group.words.size > 1
        ? kept.find(
            (other) =>
              other.categoryId === group.categoryId &&
              [...group.words].every((word) => other.words.has(word)),
          )
        : undefined;
    if (target) {
      target.transactions.push(...group.transactions);
      target.marked ||= group.marked;
    } else {
      kept.push(group);
    }
  }
  // Back in the original order.
  return groups.filter((group) => kept.includes(group));
}

/**
 * Whether transactions with the same title look like a recurring payment: at
 * least three of them, most gaps between them fit one usual interval, and most amounts are
 * close to each other. Shopping at the same store now and then fails on the gaps, card
 * payments that only share a title like "POS" fail on the amounts.
 */
export function looksRegular(sorted: Transaction[]): boolean {
  if (sorted.length < 3) return false;
  const dates = sorted.map((transaction) => transaction.date);
  const interval = paymentInterval(dates);
  if (interval === null) return false;
  const gaps = dates.slice(1).map((date, index) => daysBetween(dates[index], date));
  const amounts = sorted.map((transaction) => transaction.amount);
  const typical = median(amounts);
  return (
    mostly(gaps, (gap) => regularInterval(gap) === interval) &&
    mostly(amounts, (amount) => amount >= typical / 2 && amount <= typical * 2)
  );
}

/** The usual interval in months between the dates (oldest first), or null if none fits. */
function paymentInterval(dates: IsoDate[]): number | null {
  const gaps = dates.slice(1).map((date, index) => daysBetween(dates[index], date));
  return gaps.length ? regularInterval(median(gaps)) : null;
}

/** At least three quarters of the values pass; one late booking or price change is fine. */
function mostly<T>(values: T[], test: (value: T) => boolean): boolean {
  return values.filter(test).length >= values.length * 0.75;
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
