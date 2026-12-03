import { firstValueFrom } from 'rxjs';
import { DemoFinanceRepository, generateDemoData } from './demo-finance.repository';
import { balanceHistory } from './finance.balances';
import { FinanceRepository } from './finance.repository';

describe('generateDemoData', () => {
  const data = generateDemoData();
  const accountIds = new Set(data.accounts.map((account) => account.id));
  const categoryIds = new Set(data.categories.map((category) => category.id));

  it('returns the same data on every call', () => {
    expect(generateDemoData()).toEqual(data);
  });

  it('creates transactions', () => {
    expect(data.transactions.length).toBeGreaterThan(0);
  });

  it('uses unique ids', () => {
    const unique = (ids: number[]) => new Set(ids).size === ids.length;
    expect(unique(data.accounts.map((account) => account.id))).toBe(true);
    expect(unique(data.categories.map((category) => category.id))).toBe(true);
    expect(unique(data.transactions.map((transaction) => transaction.id))).toBe(true);
  });

  it('only references existing categories', () => {
    const unknown = data.transactions.filter(
      (transaction) => transaction.categoryId !== null && !categoryIds.has(transaction.categoryId),
    );
    expect(unknown).toEqual([]);
  });

  it('only references existing accounts', () => {
    const isKnown = (id: number | null) => id === null || accountIds.has(id);
    const unknown = data.transactions.filter(
      (transaction) =>
        !isKnown(transaction.sourceAccountId) || !isKnown(transaction.targetAccountId),
    );
    expect(unknown).toEqual([]);
  });

  it('builds a valid category tree', () => {
    const orphans = data.categories.filter(
      (category) => category.parentId !== null && !categoryIds.has(category.parentId),
    );
    expect(orphans).toEqual([]);
  });

  it('gives child categories the same kind as their parent', () => {
    const byId = new Map(data.categories.map((category) => [category.id, category]));
    const mismatched = data.categories.filter(
      (category) =>
        category.parentId !== null && byId.get(category.parentId)?.kind !== category.kind,
    );
    expect(mismatched).toEqual([]);
  });

  it('uses positive whole cent amounts', () => {
    const invalid = data.transactions.filter(
      (transaction) => !Number.isInteger(transaction.amount) || transaction.amount <= 0,
    );
    expect(invalid).toEqual([]);
  });

  it('uses valid ISO dates', () => {
    const invalid = data.transactions.filter(
      (transaction) =>
        !/^\d{4}-\d{2}-\d{2}$/.test(transaction.date) || Number.isNaN(Date.parse(transaction.date)),
    );
    expect(invalid).toEqual([]);
  });

  it('sorts transactions by date', () => {
    const dates = data.transactions.map((transaction) => transaction.date);
    expect(dates).toEqual([...dates].sort());
  });

  it('moves money from or to at least one own account', () => {
    const detached = data.transactions.filter(
      (transaction) => transaction.sourceAccountId === null && transaction.targetAccountId === null,
    );
    expect(detached).toEqual([]);
  });

  it('includes income, expenses and transfers', () => {
    const { transactions } = data;
    expect(transactions.some((t) => t.sourceAccountId === null)).toBe(true);
    expect(transactions.some((t) => t.targetAccountId === null)).toBe(true);
    expect(transactions.some((t) => t.sourceAccountId !== null && t.targetAccountId !== null)).toBe(
      true,
    );
  });
});

describe('DemoFinanceRepository', () => {
  it('loads the generated demo data', async () => {
    const repository = new DemoFinanceRepository();
    expect(await firstValueFrom(repository.load())).toEqual(generateDemoData());
  });
});

describe('demo budgets and balances', () => {
  const data = generateDemoData();

  it('books income on income categories and expenses on expense categories', () => {
    const kinds = new Map(data.categories.map((category) => [category.id, category.kind]));
    const mismatched = data.transactions.filter((transaction) => {
      if (transaction.categoryId === null) return false;
      const expected = transaction.sourceAccountId === null ? 'income' : 'expense';
      return transaction.targetAccountId !== null && transaction.sourceAccountId !== null
        ? true
        : kinds.get(transaction.categoryId) !== expected;
    });
    expect(mismatched).toEqual([]);
  });

  it('only sets budgets for existing expense categories', () => {
    const expenses = new Set(
      data.categories.filter((category) => category.kind === 'expense').map(({ id }) => id),
    );
    expect(data.budgets.filter((budget) => !expenses.has(budget.categoryId))).toEqual([]);
  });

  it('never lets an account fall below zero', () => {
    const negative = balanceHistory(data.accounts, data.transactions).filter((point) =>
      [...point.byAccount.values()].some((balance) => balance < 0),
    );
    expect(negative.map((point) => point.month)).toEqual([]);
  });
});

describe('DemoFinanceRepository writes', () => {
  it('is read-only and rejects every change', async () => {
    const repository: FinanceRepository = new DemoFinanceRepository();

    expect(repository.writable).toBe(false);
    await expect(firstValueFrom(repository.deleteTransaction(1))).rejects.toThrow('read-only');
  });
});
