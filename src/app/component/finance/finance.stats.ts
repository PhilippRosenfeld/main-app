import { Category, Cents, IsoDate, Transaction } from './finance.model';

export type TransactionKind = 'income' | 'expense' | 'transfer';

export function classify(transaction: Transaction): TransactionKind {
  if (transaction.sourceAccountId != null && transaction.targetAccountId != null) {
    return 'transfer';
  } else if (transaction.sourceAccountId == null && transaction.targetAccountId != null) {
    return 'income';
  } else if (transaction.sourceAccountId != null && transaction.targetAccountId == null) {
    return 'expense';
  } else {
    throw new Error('Invalid transaction: sourceAccountId and targetAccountId cannot both be null');
  }
}

export interface MonthTotal {
  month: string; // 2026-01
  income: Cents;
  expense: Cents;
  balance: Cents; //income - expense
}

/**
 * Sums income and expenses per calendar month, oldest month first.
 * Transfers between own accounts are neither income nor expense and are skipped,
 * but a month that only has transfers still shows up with zero totals.
 */
export function monthlyTotals(transactions: Transaction[]): MonthTotal[] {
  const totals = new Map<string, MonthTotal>();

  for (const transaction of transactions) {
    const month = transaction.date.slice(0, 7);
    let total = totals.get(month);
    if (!total) {
      total = { month, income: 0, expense: 0, balance: 0 };
      totals.set(month, total);
    }

    switch (classify(transaction)) {
      case 'income':
        total.income += transaction.amount;
        break;
      case 'expense':
        total.expense += transaction.amount;
        break;
      case 'transfer':
        break;
    }
    total.balance = total.income - total.expense;
  }

  return [...totals.values()].sort((a, b) => a.month.localeCompare(b.month));
}

/**
 * Net change per own account (id -> cents): incoming minus outgoing money.
 * Transfers count here, since they move money between accounts.
 * The model has no opening balance yet, so this is the change over the given
 * transactions, not the real account balance. Accounts without transactions are missing.
 */
export function accountBalances(transactions: Transaction[]): Map<number, Cents> {
  const balances = new Map<number, Cents>();

  for (const transaction of transactions) {
    if (transaction.sourceAccountId !== null) {
      const current = balances.get(transaction.sourceAccountId) ?? 0;
      balances.set(transaction.sourceAccountId, current - transaction.amount);
    }
    if (transaction.targetAccountId !== null) {
      const current = balances.get(transaction.targetAccountId) ?? 0;
      balances.set(transaction.targetAccountId, current + transaction.amount);
    }
  }

  return balances;
}

/**
 * Total per category (id -> cents), where every parent category also includes the
 * amounts of all its descendants. Transfers and uncategorized transactions are skipped.
 */
export function totalsByCategory(
  transactions: Transaction[],
  categories: Category[],
): Map<number, Cents> {
  const byId = new Map(categories.map((category) => [category.id, category]));
  const totals = new Map<number, Cents>();

  for (const transaction of transactions) {
    if (transaction.categoryId === null || classify(transaction) === 'transfer') {
      continue;
    }

    // Walk up the tree: the category itself, its parent, its grandparent, ...
    // `visited` stops the loop should the data ever contain a cycle.
    const visited = new Set<number>();
    let id: number | null = transaction.categoryId;
    while (id !== null && !visited.has(id)) {
      visited.add(id);
      totals.set(id, (totals.get(id) ?? 0) + transaction.amount);
      id = byId.get(id)?.parentId ?? null;
    }
  }

  return totals;
}

/**
 * Share of income that was not spent, e.g. 0.2 for 20 %.
 * Returns null without income, since the rate is undefined then.
 */
export function savingsRate(income: Cents, expense: Cents): number | null {
  return income > 0 ? (income - expense) / income : null;
}

export interface CategorySlice {
  /** Unique within one list of slices; the "Other" slice uses the parent's id with a prefix. */
  key: string;
  /** Category to drill into, or null when the slice has no subcategories with spending. */
  drillId: number | null;
  name: string;
  total: Cents;
}

/**
 * Expense slices for one level of the category tree: the children of `parentId`
 * (top-level categories for null), largest first. Amounts booked directly on the
 * parent itself appear as an extra "Other" slice.
 */
export function categorySlices(
  totals: Map<number, Cents>,
  categories: Category[],
  parentId: number | null,
): CategorySlice[] {
  const hasSpending = (id: number) => (totals.get(id) ?? 0) > 0;
  const slices: CategorySlice[] = categories
    .filter((category) => category.parentId === parentId && category.kind === 'expense')
    .filter((category) => hasSpending(category.id))
    .map((category) => ({
      key: String(category.id),
      drillId: categories.some((child) => child.parentId === category.id && hasSpending(child.id))
        ? category.id
        : null,
      name: category.name,
      total: totals.get(category.id)!,
    }));

  if (parentId !== null) {
    const children = slices.reduce((sum, slice) => sum + slice.total, 0);
    const direct = (totals.get(parentId) ?? 0) - children;
    if (direct > 0) {
      slices.push({ key: `other-${parentId}`, drillId: null, name: 'Other', total: direct });
    }
  }

  return slices.sort((a, b) => b.total - a.total);
}

/** Expenses per day (ISO date -> cents). Income and transfers are left out. */
export function dailyExpenses(transactions: Transaction[]): Map<IsoDate, Cents> {
  const totals = new Map<IsoDate, Cents>();
  for (const transaction of transactions) {
    if (classify(transaction) === 'expense') {
      totals.set(transaction.date, (totals.get(transaction.date) ?? 0) + transaction.amount);
    }
  }
  return totals;
}

export interface RecurringPayment {
  /** Title and category; the same payment keeps both from one occurrence to the next. */
  key: string;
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
  /** Expected next date, or null when the interval is unknown. */
  nextDate: IsoDate | null;
}

const DAYS_PER_MONTH = 365.25 / 12;
const REGULAR_INTERVALS = [1, 2, 3, 4, 6, 12];

/**
 * Groups transactions marked as recurring into payments and derives each payment's
 * interval from the gaps between its dates. Transfers are not payments and are skipped.
 */
export function recurringPayments(transactions: Transaction[]): RecurringPayment[] {
  const groups = new Map<string, Transaction[]>();
  for (const transaction of transactions) {
    if (!transaction.recurring || classify(transaction) === 'transfer') continue;
    const key = `${transaction.title}|${transaction.categoryId ?? ''}`;
    groups.set(key, [...(groups.get(key) ?? []), transaction]);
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

    return {
      key,
      title: last.title,
      categoryId: last.categoryId,
      kind: classify(last) === 'income' ? 'income' : 'expense',
      dates,
      transactions: sorted,
      lastAmount: last.amount,
      intervalMonths,
      monthlyAmount: Math.round(average / (intervalMonths ?? 12)),
      nextDate: intervalMonths ? addMonths(last.date, intervalMonths) : null,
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

/** Whole days from one ISO date to another; computed in UTC, so daylight saving cannot skew it. */
function daysBetween(from: IsoDate, to: IsoDate): number {
  const utc = (date: IsoDate) => {
    const [year, month, day] = date.split('-').map(Number);
    return Date.UTC(year, month - 1, day);
  };
  return Math.round((utc(to) - utc(from)) / 86_400_000);
}

/** Adds months to an ISO date; the day is capped at the end of a shorter month (31 Jan + 1 -> 28 Feb). */
export function addMonths(date: IsoDate, months: number): IsoDate {
  const [year, month, day] = date.split('-').map(Number);
  const target = new Date(Date.UTC(year, month - 1 + months, 1));
  const lastDay = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate();
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${target.getUTCFullYear()}-${pad(target.getUTCMonth() + 1)}-${pad(Math.min(day, lastDay))}`;
}

export interface SankeyFlow {
  from: string;
  to: string;
  flow: Cents;
}

/** Node keys used by {@link sankeyFlows}; categories use `cat:<id>`. */
export const SANKEY_BUDGET = 'budget';
export const SANKEY_LEFT_OVER = 'left-over';
export const SANKEY_DEFICIT = 'deficit';
export const SANKEY_UNCATEGORIZED = 'cat:none';
export const SANKEY_UNCATEGORIZED_INCOME = 'income:none';

/**
 * Money flows for a Sankey diagram: income categories -> budget -> top-level expense
 * categories -> their subcategories. What is not spent flows to "left over"; spending
 * beyond the income comes from "deficit". Transfers between own accounts are left out.
 */
export function sankeyFlows(transactions: Transaction[], categories: Category[]): SankeyFlow[] {
  const byId = new Map(categories.map((category) => [category.id, category]));
  const root = (id: number): number => {
    const seen = new Set<number>();
    let current = id;
    while (!seen.has(current) && byId.get(current)?.parentId != null) {
      seen.add(current);
      current = byId.get(current)!.parentId!;
    }
    return current;
  };

  const flows = new Map<string, Cents>();
  const add = (from: string, to: string, amount: Cents) => {
    const key = `${from}\u0000${to}`;
    flows.set(key, (flows.get(key) ?? 0) + amount);
  };

  let income = 0;
  let expense = 0;
  for (const transaction of transactions) {
    const kind = classify(transaction);
    const id = transaction.categoryId;
    if (kind === 'income') {
      income += transaction.amount;
      add(
        id === null ? SANKEY_UNCATEGORIZED_INCOME : `cat:${id}`,
        SANKEY_BUDGET,
        transaction.amount,
      );
    } else if (kind === 'expense') {
      expense += transaction.amount;
      if (id === null) {
        add(SANKEY_BUDGET, SANKEY_UNCATEGORIZED, transaction.amount);
        continue;
      }
      const top = root(id);
      add(SANKEY_BUDGET, `cat:${top}`, transaction.amount);
      if (top !== id) add(`cat:${top}`, `cat:${id}`, transaction.amount);
    }
  }

  if (income > expense) add(SANKEY_BUDGET, SANKEY_LEFT_OVER, income - expense);
  if (expense > income) add(SANKEY_DEFICIT, SANKEY_BUDGET, expense - income);

  return [...flows].map(([key, flow]) => {
    const [from, to] = key.split('\u0000');
    return { from, to, flow };
  });
}
