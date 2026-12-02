import { Category, Transaction } from './finance.model';

/* Test data shared by the specs of the finance statistics. */

export const GIRO = 1;
export const SAVINGS = 2;

export function tx(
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
export const CATEGORIES: Category[] = [
  { id: 1, parentId: null, name: 'Income', kind: 'income' },
  { id: 10, parentId: 1, name: 'Salary', kind: 'income' },
  { id: 2, parentId: null, name: 'Housing', kind: 'expense' },
  { id: 20, parentId: 2, name: 'Rent', kind: 'expense' },
  { id: 21, parentId: 2, name: 'Electricity', kind: 'expense' },
];

// January: salary, rent, electricity and a transfer to savings; February: salary and rent.
export const FIXTURE: Transaction[] = [
  tx('2026-01-01', 1000, null, GIRO, 10),
  tx('2026-01-02', 200, GIRO, SAVINGS),
  tx('2026-01-03', 400, GIRO, null, 20),
  tx('2026-01-05', 100, GIRO, null, 21),
  tx('2026-02-01', 1000, null, GIRO, 10),
  tx('2026-02-03', 400, GIRO, null, 20),
];
