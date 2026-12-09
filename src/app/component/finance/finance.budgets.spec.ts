import { budgetUsage } from './finance.budgets';
import { CATEGORIES, FIXTURE } from './finance.testing';

describe('budgetUsage', () => {
  it('compares the spending of a category and its children with the limit', () => {
    const usage = budgetUsage(
      [
        { categoryId: 2, amount: 400 },
        { categoryId: 21, amount: 200 },
      ],
      CATEGORIES,
      FIXTURE.filter((transaction) => transaction.date.startsWith('2026-01')),
    );

    expect(usage).toEqual([
      // Housing covers rent and electricity: 500 of 400.
      { categoryId: 2, name: 'Housing', limit: 400, spent: 500, ratio: 1.25 },
      { categoryId: 21, name: 'Electricity', limit: 200, spent: 100, ratio: 0.5 },
    ]);
  });

  it('skips budgets of unknown categories', () => {
    expect(budgetUsage([{ categoryId: 999, amount: 100 }], CATEGORIES, FIXTURE)).toEqual([]);
  });
});
