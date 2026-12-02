import { Category, Transaction } from './finance.model';
import {
  accountBalances,
  categorySlices,
  classify,
  monthlyTotals,
  savingsRate,
  totalsByCategory,
} from './finance.stats';

const GIRO = 1;
const SAVINGS = 2;

function tx(
  date: string,
  amount: number,
  sourceAccountId: number | null,
  targetAccountId: number | null,
  categoryId: number | null = null,
): Transaction {
  return {
    id: 0,
    title: 'test',
    amount,
    sourceAccountId,
    targetAccountId,
    tags: [],
    date,
    recurring: false,
    categoryId,
  };
}

// Income > Salary, Housing > Rent / Electricity
const CATEGORIES: Category[] = [
  { id: 1, parentId: null, name: 'Income', kind: 'income' },
  { id: 10, parentId: 1, name: 'Salary', kind: 'income' },
  { id: 2, parentId: null, name: 'Housing', kind: 'expense' },
  { id: 20, parentId: 2, name: 'Rent', kind: 'expense' },
  { id: 21, parentId: 2, name: 'Electricity', kind: 'expense' },
];

// January: salary, rent, electricity and a transfer to savings; February: salary and rent.
const FIXTURE: Transaction[] = [
  tx('2026-01-01', 1000, null, GIRO, 10),
  tx('2026-01-02', 200, GIRO, SAVINGS),
  tx('2026-01-03', 400, GIRO, null, 20),
  tx('2026-01-05', 100, GIRO, null, 21),
  tx('2026-02-01', 1000, null, GIRO, 10),
  tx('2026-02-03', 400, GIRO, null, 20),
];

describe('classify', () => {
  it('treats money from outside as income', () => {
    expect(classify(tx('2026-01-01', 100, null, GIRO))).toBe('income');
  });

  it('treats money going outside as expense', () => {
    expect(classify(tx('2026-01-01', 100, GIRO, null))).toBe('expense');
  });

  it('treats money between own accounts as transfer', () => {
    expect(classify(tx('2026-01-01', 100, GIRO, SAVINGS))).toBe('transfer');
  });

  it('rejects a transaction without any account', () => {
    expect(() => classify(tx('2026-01-01', 100, null, null))).toThrow();
  });
});

describe('monthlyTotals', () => {
  it('sums income and expenses per month', () => {
    const totals = monthlyTotals([
      tx('2026-01-01', 1000, null, GIRO),
      tx('2026-01-03', 400, GIRO, null),
      tx('2026-01-05', 100, GIRO, null),
      tx('2026-02-01', 1000, null, GIRO),
      tx('2026-02-03', 400, GIRO, null),
    ]);

    expect(totals).toEqual([
      { month: '2026-01', income: 1000, expense: 500, balance: 500 },
      { month: '2026-02', income: 1000, expense: 400, balance: 600 },
    ]);
  });

  it('does not count transfers as income or expense', () => {
    const totals = monthlyTotals([
      tx('2026-01-01', 1000, null, GIRO),
      tx('2026-01-02', 200, GIRO, SAVINGS),
    ]);

    expect(totals).toEqual([{ month: '2026-01', income: 1000, expense: 0, balance: 1000 }]);
  });

  it('allows a negative balance', () => {
    const totals = monthlyTotals([
      tx('2026-01-01', 300, null, GIRO),
      tx('2026-01-02', 500, GIRO, null),
    ]);

    expect(totals[0].balance).toBe(-200);
  });

  it('sorts months even if the input is unsorted', () => {
    const totals = monthlyTotals([
      tx('2026-03-01', 100, null, GIRO),
      tx('2026-01-01', 100, null, GIRO),
      tx('2026-02-01', 100, null, GIRO),
    ]);

    expect(totals.map((total) => total.month)).toEqual(['2026-01', '2026-02', '2026-03']);
  });

  it('returns an empty list for no transactions', () => {
    expect(monthlyTotals([])).toEqual([]);
  });
});

describe('accountBalances', () => {
  it('subtracts outgoing and adds incoming money per account', () => {
    const balances = accountBalances(FIXTURE);

    expect(balances.get(GIRO)).toBe(2000 - 900 - 200);
    expect(balances.get(SAVINGS)).toBe(200);
  });

  it('keeps the total unchanged for transfers between own accounts', () => {
    const balances = accountBalances([tx('2026-01-01', 300, GIRO, SAVINGS)]);

    expect(balances.get(GIRO)).toBe(-300);
    expect(balances.get(SAVINGS)).toBe(300);
  });

  it('leaves out accounts without transactions', () => {
    expect(accountBalances([]).size).toBe(0);
  });
});

describe('totalsByCategory', () => {
  it('sums each category', () => {
    const totals = totalsByCategory(FIXTURE, CATEGORIES);

    expect(totals.get(10)).toBe(2000);
    expect(totals.get(20)).toBe(800);
    expect(totals.get(21)).toBe(100);
  });

  it('includes the amounts of child categories in their parent', () => {
    const totals = totalsByCategory(FIXTURE, CATEGORIES);

    expect(totals.get(1)).toBe(2000);
    expect(totals.get(2)).toBe(800 + 100);
  });

  it('rolls up through more than one level', () => {
    const categories: Category[] = [
      ...CATEGORIES,
      { id: 210, parentId: 21, name: 'Green electricity', kind: 'expense' },
    ];
    const totals = totalsByCategory([tx('2026-01-01', 50, GIRO, null, 210)], categories);

    expect([totals.get(210), totals.get(21), totals.get(2)]).toEqual([50, 50, 50]);
  });

  it('skips transfers and uncategorized transactions', () => {
    const totals = totalsByCategory(
      [tx('2026-01-01', 200, GIRO, SAVINGS, 20), tx('2026-01-02', 50, GIRO, null)],
      CATEGORIES,
    );

    expect(totals.size).toBe(0);
  });

  it('does not loop forever on a cyclic category tree', () => {
    const cyclic: Category[] = [
      { id: 1, parentId: 2, name: 'A', kind: 'expense' },
      { id: 2, parentId: 1, name: 'B', kind: 'expense' },
    ];
    const totals = totalsByCategory([tx('2026-01-01', 10, GIRO, null, 1)], cyclic);

    expect([totals.get(1), totals.get(2)]).toEqual([10, 10]);
  });
});

describe('savingsRate', () => {
  it('returns the share of income that was not spent', () => {
    expect(savingsRate(1000, 750)).toBe(0.25);
  });

  it('is negative when spending more than earning', () => {
    expect(savingsRate(1000, 1500)).toBe(-0.5);
  });

  it('returns null without income', () => {
    expect(savingsRate(0, 100)).toBeNull();
  });
});

describe('categorySlices', () => {
  const categories: Category[] = [
    ...CATEGORIES,
    { id: 3, parentId: null, name: 'Leisure', kind: 'expense' },
    { id: 30, parentId: 3, name: 'Books', kind: 'expense' },
  ];

  it('lists top-level expense categories with spending, largest first', () => {
    const totals = totalsByCategory(
      [...FIXTURE, tx('2026-01-09', 1500, GIRO, null, 30)],
      categories,
    );

    const slices = categorySlices(totals, categories, null);

    expect(slices.map((slice) => [slice.name, slice.total])).toEqual([
      ['Leisure', 1500],
      ['Housing', 900],
    ]);
  });

  it('marks slices with subcategories as drillable', () => {
    const totals = totalsByCategory(FIXTURE, categories);

    expect(categorySlices(totals, categories, null)).toEqual([
      { key: '2', drillId: 2, name: 'Housing', total: 900 },
    ]);
    expect(categorySlices(totals, categories, 2).map((slice) => slice.drillId)).toEqual([
      null,
      null,
    ]);
  });

  it('lists the children of a parent category', () => {
    const totals = totalsByCategory(FIXTURE, categories);

    const slices = categorySlices(totals, categories, 2);

    expect(slices.map((slice) => [slice.name, slice.total])).toEqual([
      ['Rent', 800],
      ['Electricity', 100],
    ]);
  });

  it('adds amounts booked on the parent itself as "Other"', () => {
    const transactions = [...FIXTURE, tx('2026-01-09', 60, GIRO, null, 2)];
    const totals = totalsByCategory(transactions, categories);

    const slices = categorySlices(totals, categories, 2);

    expect(slices.at(-1)).toEqual({ key: 'other-2', drillId: null, name: 'Other', total: 60 });
  });
});
