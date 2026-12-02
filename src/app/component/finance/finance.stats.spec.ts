import { Category, Transaction } from './finance.model';
import {
  accountBalances,
  categorySlices,
  classify,
  dailyExpenses,
  monthlyTotals,
  recurringPayments,
  SANKEY_BUDGET,
  SANKEY_DEFICIT,
  SANKEY_LEFT_OVER,
  SANKEY_UNCATEGORIZED,
  SANKEY_UNCATEGORIZED_INCOME,
  sankeyFlows,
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
    notes: null,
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

describe('dailyExpenses', () => {
  it('sums expenses per day and ignores income and transfers', () => {
    const totals = dailyExpenses([...FIXTURE, tx('2026-01-03', 25, GIRO, null, 21)]);

    expect([...totals]).toEqual([
      ['2026-01-03', 425],
      ['2026-01-05', 100],
      ['2026-02-03', 400],
    ]);
  });
});

describe('recurringPayments', () => {
  function recurring(date: string, amount: number, title: string, categoryId: number | null = 20) {
    return { ...tx(date, amount, GIRO, null, categoryId), title, recurring: true };
  }

  it('detects monthly, quarterly and yearly payments', () => {
    const payments = recurringPayments([
      ...['01', '02', '03'].map((m) => recurring(`2026-${m}-03`, 800, 'Rent')),
      ...['01', '04', '07'].map((m) => recurring(`2026-${m}-05`, 60, 'Water', 21)),
      recurring('2025-03-01', 540, 'Car insurance', null),
      recurring('2026-03-01', 540, 'Car insurance', null),
    ]);

    expect(payments.map((p) => [p.title, p.intervalMonths, p.monthlyAmount, p.nextDate])).toEqual([
      ['Rent', 1, 800, '2026-04-03'],
      ['Water', 3, 20, '2026-10-05'],
      ['Car insurance', 12, 45, '2027-03-01'],
    ]);
  });

  it('tolerates a few days of variation between dates', () => {
    const [payment] = recurringPayments(
      ['2026-01-28', '2026-03-02', '2026-03-29'].map((d) => recurring(d, 100, 'Phone')),
    );

    expect(payment.intervalMonths).toBe(1);
  });

  it('caps the next date at the end of a shorter month', () => {
    const [payment] = recurringPayments(
      ['2026-11-30', '2026-12-31'].map((d) => recurring(d, 100, 'Gym')),
    );

    expect(payment.nextDate).toBe('2027-01-31');
    const [february] = recurringPayments(
      ['2026-12-31', '2027-01-31'].map((d) => recurring(d, 100, 'Gym')),
    );
    expect(february.nextDate).toBe('2027-02-28');
  });

  it('leaves the interval open for a single or irregular payment', () => {
    const payments = recurringPayments([
      recurring('2026-01-01', 1200, 'Once'),
      ...['2026-01-01', '2026-01-20', '2026-03-15'].map((d) => recurring(d, 100, 'Odd')),
    ]);

    expect(payments.map((p) => [p.intervalMonths, p.nextDate])).toEqual([
      [null, null],
      [null, null],
    ]);
    expect(payments[0].monthlyAmount).toBe(100);
  });

  it('uses the average amount and the latest title data', () => {
    const [payment] = recurringPayments([
      recurring('2026-01-05', 60, 'Electricity'),
      recurring('2026-02-05', 90, 'Electricity'),
    ]);

    expect([payment.lastAmount, payment.monthlyAmount, payment.dates]).toEqual([
      90,
      75,
      ['2026-01-05', '2026-02-05'],
    ]);
  });

  it('spreads only the last 12 months, so a price change counts in full', () => {
    const months = Array.from({ length: 24 }, (_, i) => i);
    const [payment] = recurringPayments(
      months.map((i) =>
        recurring(
          `${2025 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}-03`,
          i < 12 ? 820 : 850,
          'Rent',
        ),
      ),
    );

    expect(payment.monthlyAmount).toBe(850);
  });

  it('marks income and skips transfers and one-off transactions', () => {
    const payments = recurringPayments([
      { ...tx('2026-01-01', 1000, null, GIRO, 10), title: 'Salary', recurring: true },
      { ...tx('2026-01-02', 200, GIRO, SAVINGS), title: 'Savings', recurring: true },
      tx('2026-01-03', 50, GIRO, null, 20),
    ]);

    expect(payments.map((p) => [p.title, p.kind])).toEqual([['Salary', 'income']]);
  });
});

describe('sankeyFlows', () => {
  const flows = (transactions: Transaction[]) =>
    Object.fromEntries(
      sankeyFlows(transactions, CATEGORIES).map((f) => [f.from + ' > ' + f.to, f.flow]),
    );

  it('leads income through the budget to categories and subcategories', () => {
    expect(flows(FIXTURE)).toEqual({
      ['cat:10 > ' + SANKEY_BUDGET]: 2000,
      [SANKEY_BUDGET + ' > cat:2']: 900,
      ['cat:2 > cat:20']: 800,
      ['cat:2 > cat:21']: 100,
      [SANKEY_BUDGET + ' > ' + SANKEY_LEFT_OVER]: 1100,
    });
  });

  it('adds a deficit when spending exceeds income', () => {
    const result = flows([
      tx('2026-01-01', 300, null, GIRO, 10),
      tx('2026-01-02', 500, GIRO, null, 2),
    ]);

    expect(result[SANKEY_DEFICIT + ' > ' + SANKEY_BUDGET]).toBe(200);
    expect(result[SANKEY_BUDGET + ' > cat:2']).toBe(500);
    expect(result[SANKEY_BUDGET + ' > ' + SANKEY_LEFT_OVER]).toBeUndefined();
  });

  it('keeps uncategorized income and expenses apart', () => {
    const result = flows([tx('2026-01-01', 300, null, GIRO), tx('2026-01-02', 100, GIRO, null)]);

    expect(result[SANKEY_UNCATEGORIZED_INCOME + ' > ' + SANKEY_BUDGET]).toBe(300);
    expect(result[SANKEY_BUDGET + ' > ' + SANKEY_UNCATEGORIZED]).toBe(100);
  });
});
