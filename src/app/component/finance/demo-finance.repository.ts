import { Observable, of } from 'rxjs';
import { FinanceData, FinanceRepository } from './finance.repository';
import { Injectable } from '@angular/core';
import { Account, Transaction, Category } from './finance.model';

function mulberry32(seed: number): () => number {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const YEAR = 2026;
const GIRO = 1;
const SAVINGS = 2;
const CASH = 3;

/** Occasional purchases: title, category and price range in cents. */
const EXTRAS = [
  { title: 'Restaurant', categoryId: 63, min: 2500, max: 8000 },
  { title: 'Bookshop', categoryId: 62, min: 1200, max: 4500 },
  { title: 'Electronics store', categoryId: 60, min: 3000, max: 25000 },
  { title: 'Clothing store', categoryId: 32, min: 2000, max: 12000 },
  { title: 'Train ticket', categoryId: 42, min: 1500, max: 6000 },
];

/** Builds the date string by hand; toISOString() would shift dates via UTC. */
function isoDate(month: number, day: number): string {
  return `${YEAR}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

const ACCOUNTS: Account[] = [
  { id: 1, name: 'Checking account', owner: 'Demo' },
  { id: 2, name: 'Savings account', owner: 'Demo' },
  { id: 3, name: 'Cash', owner: 'Demo' },
];

const CATEGORIES: Category[] = [
  { parentId: null, id: 1, name: 'Income', kind: 'income' },
  { parentId: 1, id: 10, name: 'Salary', kind: 'income' },
  { parentId: 1, id: 11, name: 'Other income', kind: 'income' },
  { parentId: null, id: 2, name: 'Housing expenses', kind: 'expense' },
  { parentId: 2, id: 20, name: 'Rent', kind: 'expense' },
  { parentId: 2, id: 21, name: 'Electricity costs', kind: 'expense' },
  { parentId: 2, id: 22, name: 'Water costs', kind: 'expense' },
  { parentId: null, id: 3, name: 'Consumption', kind: 'expense' },
  { parentId: 3, id: 30, name: 'Groceries', kind: 'expense' },
  { parentId: 3, id: 31, name: 'Household appliances', kind: 'expense' },
  { parentId: 3, id: 32, name: 'Clothing', kind: 'expense' },
  { parentId: 3, id: 33, name: 'Other consumption', kind: 'expense' },
  { parentId: null, id: 4, name: 'Mobility', kind: 'expense' },
  { parentId: 4, id: 40, name: 'Car', kind: 'expense' },
  { parentId: 4, id: 41, name: 'Public transport', kind: 'expense' },
  { parentId: 4, id: 42, name: 'Other mobility', kind: 'expense' },
  { parentId: null, id: 5, name: 'Insurance', kind: 'expense' },
  { parentId: 5, id: 50, name: 'Household insurance', kind: 'expense' },
  { parentId: 5, id: 51, name: 'Car insurance', kind: 'expense' },
  { parentId: 5, id: 52, name: 'Legal insurance', kind: 'expense' },
  { parentId: 5, id: 53, name: 'Life insurance', kind: 'expense' },
  { parentId: 5, id: 54, name: 'Private pension', kind: 'expense' },
  { parentId: null, id: 6, name: 'Leisure', kind: 'expense' },
  { parentId: 6, id: 60, name: 'Technology', kind: 'expense' },
  { parentId: 6, id: 62, name: 'Books', kind: 'expense' },
  { parentId: 6, id: 63, name: 'Other leisure', kind: 'expense' },
  { parentId: null, id: 7, name: 'Financial', kind: 'expense' },
  { parentId: 7, id: 70, name: 'Financial restructuring', kind: 'expense' },
];

export function generateDemoData(): FinanceData {
  const rand = mulberry32(69);

  function randInt(min: number, max: number): number {
    return Math.floor(rand() * (max - min + 1)) + min;
  }

  function pick<T>(array: T[]): T {
    const index = randInt(0, array.length - 1);
    return array[index];
  }

  const transactions: Transaction[] = [];

  // Ids are assigned after sorting, so they follow the date order.
  function add(month: number, day: number, fields: Omit<Transaction, 'id' | 'date'>): void {
    transactions.push({ id: 0, date: isoDate(month, day), ...fields });
  }

  for (let month = 1; month <= 12; month++) {
    // Fixed monthly bookings
    add(month, 1, {
      title: 'Salary',
      amount: 250000,
      sourceAccountId: null,
      targetAccountId: GIRO,
      tags: [],
      recurring: true,
      categoryId: 10,
    });
    add(month, 2, {
      title: 'Savings',
      amount: 30000,
      sourceAccountId: GIRO,
      targetAccountId: SAVINGS,
      tags: [],
      recurring: true,
      categoryId: null,
    });
    add(month, 3, {
      title: 'Rent',
      amount: 85000,
      sourceAccountId: GIRO,
      targetAccountId: null,
      tags: [],
      recurring: true,
      categoryId: 20,
    });
    add(month, 5, {
      title: 'Electricity',
      amount: randInt(6000, 9000),
      sourceAccountId: GIRO,
      targetAccountId: null,
      tags: [],
      recurring: true,
      categoryId: 21,
    });
    add(month, 5, {
      title: 'Water',
      amount: randInt(2000, 3500),
      sourceAccountId: GIRO,
      targetAccountId: null,
      tags: [],
      recurring: true,
      categoryId: 22,
    });
    add(month, 10, {
      title: 'Household insurance',
      amount: 1800,
      sourceAccountId: GIRO,
      targetAccountId: null,
      tags: [],
      recurring: true,
      categoryId: 50,
    });
    add(month, 10, {
      title: 'Monthly transit pass',
      amount: 4500,
      sourceAccountId: GIRO,
      targetAccountId: null,
      tags: [],
      recurring: true,
      categoryId: 41,
    });

    // Cash withdrawal: a transfer between own accounts
    add(month, randInt(1, 28), {
      title: 'ATM withdrawal',
      amount: 10000,
      sourceAccountId: GIRO,
      targetAccountId: CASH,
      tags: [],
      recurring: false,
      categoryId: null,
    });

    // Variable bookings
    const groceryRuns = randInt(6, 10);
    for (let i = 0; i < groceryRuns; i++) {
      add(month, randInt(1, 28), {
        title: pick(['Supermarket', 'Farmers market', 'Bakery']),
        amount: randInt(1500, 9000),
        sourceAccountId: pick([GIRO, CASH]),
        targetAccountId: null,
        tags: [],
        recurring: false,
        categoryId: 30,
      });
    }

    const extras = randInt(0, 3);
    for (let i = 0; i < extras; i++) {
      const extra = pick(EXTRAS);
      add(month, randInt(1, 28), {
        title: extra.title,
        amount: randInt(extra.min, extra.max),
        sourceAccountId: pick([GIRO, CASH]),
        targetAccountId: null,
        tags: [],
        recurring: false,
        categoryId: extra.categoryId,
      });
    }
  }

  transactions.sort((a, b) => a.date.localeCompare(b.date));
  transactions.forEach((transaction, index) => (transaction.id = index + 1));

  return { accounts: ACCOUNTS, categories: CATEGORIES, transactions };
}

@Injectable()
export class DemoFinanceRepository extends FinanceRepository {
  private readonly data = generateDemoData();

  override load(): Observable<FinanceData> {
    return of(this.data);
  }
}
