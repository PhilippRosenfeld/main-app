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

/**
 * The transactions without price changes of securities (categories of kind 'valuation'):
 * they belong into the balances, but not into income, expenses and the charts about them.
 */
export function withoutValuations(
  transactions: Transaction[],
  categories: Category[],
): Transaction[] {
  const valuations = new Set(
    categories.filter((category) => category.kind === 'valuation').map(({ id }) => id),
  );
  if (valuations.size === 0) return transactions;
  return transactions.filter(
    (transaction) => transaction.categoryId === null || !valuations.has(transaction.categoryId),
  );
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
