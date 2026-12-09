import { Account, Cents, Transaction } from './finance.model';
import { accountBalances } from './finance.stats';

export interface BalancePoint {
  /** 'YYYY-MM' */
  month: string;
  /** Balance per account id at the end of the month. */
  byAccount: Map<number, Cents>;
  /** Sum of all accounts: the net worth. */
  total: Cents;
}

/** '2026-12' -> '2027-01' */
export function nextMonth(month: string): string {
  const [year, monthNumber] = month.split('-').map(Number);
  return monthNumber === 12
    ? `${year + 1}-01`
    : `${year}-${String(monthNumber + 1).padStart(2, '0')}`;
}

/**
 * Balance of every account at the end of each month, from the month of the first
 * transaction to the month of the last. Each account starts at its opening balance;
 * months without transactions keep the previous balance.
 */
export function balanceHistory(accounts: Account[], transactions: Transaction[]): BalancePoint[] {
  if (transactions.length === 0) return [];

  const byMonth = new Map<string, Transaction[]>();
  for (const transaction of transactions) {
    const month = transaction.date.slice(0, 7);
    byMonth.set(month, [...(byMonth.get(month) ?? []), transaction]);
  }
  const months = [...byMonth.keys()].sort();
  const last = months.at(-1)!;

  const running = new Map(accounts.map((account) => [account.id, account.openingBalance]));
  const points: BalancePoint[] = [];
  for (let month = months[0]; month <= last; month = nextMonth(month)) {
    for (const [id, change] of accountBalances(byMonth.get(month) ?? [])) {
      running.set(id, (running.get(id) ?? 0) + change);
    }
    const byAccount = new Map(running);
    const total = [...byAccount.values()].reduce((sum, balance) => sum + balance, 0);
    points.push({ month, byAccount, total });
  }
  return points;
}
