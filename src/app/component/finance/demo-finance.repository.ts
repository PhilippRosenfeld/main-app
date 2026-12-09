import { Observable, of, throwError } from 'rxjs';
import { FinanceData, FinanceRepository } from './finance.repository';
import { Injectable } from '@angular/core';
import { Account, Budget, Transaction, Category } from './finance.model';

function mulberry32(seed: number): () => number {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Two years, so yearly payments occur more than once. */
const YEARS = [2025, 2026];
const GIRO = 1;
const SAVINGS = 2;
const CASH = 3;

/** Occasional purchases: title, category, price range in cents, possible notes and tags. */
const EXTRAS = [
  {
    title: 'Restaurant',
    categoryId: 63,
    min: 2500,
    max: 8000,
    notes: ['Birthday dinner', 'Lunch with colleagues'],
    tags: ['eating out'],
  },
  {
    title: 'Bookshop',
    categoryId: 62,
    min: 1200,
    max: 4500,
    notes: ['Gift for a friend'],
    tags: ['gift'],
  },
  {
    title: 'Electronics store',
    categoryId: 60,
    min: 3000,
    max: 25000,
    notes: ['New headphones, two-year warranty', 'Replacement phone charger'],
    tags: ['warranty'],
  },
  {
    title: 'Clothing store',
    categoryId: 32,
    min: 2000,
    max: 12000,
    notes: ['Winter jacket'],
    tags: [],
  },
  {
    title: 'Train ticket',
    categoryId: 42,
    min: 1500,
    max: 6000,
    notes: ['Weekend trip'],
    tags: ['travel'],
  },
];

/** Builds the date string by hand; toISOString() would shift dates via UTC. */
function isoDate(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** Payments that recur less often than monthly: due months, day, category and amount. */
const PERIODIC: {
  title: string;
  months: number[];
  day: number;
  categoryId: number;
  amount: [number, number];
  notes?: string;
}[] = [
  {
    title: 'Water',
    months: [1, 4, 7, 10],
    day: 5,
    categoryId: 22,
    amount: [6000, 9500],
    notes: 'Quarterly instalment, settled once a year',
  },
  { title: 'Vehicle tax', months: [2, 5, 8, 11], day: 15, categoryId: 40, amount: [3800, 3800] },
  {
    title: 'Car insurance',
    months: [3],
    day: 1,
    categoryId: 51,
    amount: [54000, 54000],
    notes: 'Annual premium, fully comprehensive',
  },
  {
    title: 'Cloud storage',
    months: [6],
    day: 20,
    categoryId: 61,
    amount: [9900, 9900],
    notes: '2 TB plan, renews automatically',
  },
  { title: 'Legal insurance', months: [9], day: 1, categoryId: 52, amount: [21000, 21000] },
];

/** Bookings with fixed amounts: day, months, account and category per year. */
const FIXED: {
  title: string;
  months: number[];
  day: number;
  amount: Record<number, number>;
  categoryId: number;
  /** 'in' arrives at the account, 'out' leaves it. */
  direction: 'in' | 'out';
  account: number;
  recurring: boolean;
  notes?: string;
  tags?: string[];
}[] = [
  {
    title: 'Holiday bonus',
    months: [6],
    day: 1,
    amount: { 2025: 240000, 2026: 250000 },
    categoryId: 12,
    direction: 'in',
    account: GIRO,
    recurring: true,
    notes: '14th salary',
  },
  {
    title: 'Christmas bonus',
    months: [11],
    day: 1,
    amount: { 2025: 240000, 2026: 250000 },
    categoryId: 12,
    direction: 'in',
    account: GIRO,
    recurring: true,
    notes: '13th salary',
  },
  {
    title: 'Savings interest',
    months: [12],
    day: 31,
    amount: { 2025: 9800, 2026: 14200 },
    categoryId: 13,
    direction: 'in',
    account: SAVINGS,
    recurring: true,
  },
  {
    title: 'Capital gains tax',
    months: [12],
    day: 31,
    amount: { 2025: 2695, 2026: 3905 },
    categoryId: 71,
    direction: 'out',
    account: SAVINGS,
    recurring: true,
    notes: '27.5 % on the savings interest',
  },
  {
    title: 'Tax refund',
    months: [5],
    day: 22,
    amount: { 2025: 41200, 2026: 38700 },
    categoryId: 14,
    direction: 'in',
    account: GIRO,
    recurring: false,
    notes: 'Employee tax assessment for the year before',
  },
  {
    title: 'Music streaming',
    months: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
    day: 18,
    amount: { 2025: 1099, 2026: 1199 },
    categoryId: 61,
    direction: 'out',
    account: GIRO,
    recurring: true,
  },
  {
    title: 'Accident insurance',
    months: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
    day: 10,
    amount: { 2025: 1450, 2026: 1450 },
    categoryId: 55,
    direction: 'out',
    account: GIRO,
    recurring: true,
  },
  {
    title: 'Account fee',
    months: [3, 6, 9, 12],
    day: 28,
    amount: { 2025: 1890, 2026: 1990 },
    categoryId: 72,
    direction: 'out',
    account: GIRO,
    recurring: true,
  },
  {
    title: 'Pharmacy',
    months: [2, 5, 9, 11],
    day: 12,
    amount: { 2025: 1890, 2026: 2340 },
    categoryId: 33,
    direction: 'out',
    account: GIRO,
    recurring: false,
  },
  {
    title: 'Dentist',
    months: [8],
    day: 20,
    amount: { 2025: 12000, 2026: 9500 },
    categoryId: 33,
    direction: 'out',
    account: GIRO,
    recurring: false,
    notes: 'Check-up and cleaning',
  },
  {
    title: 'Holiday flat',
    months: [7],
    day: 8,
    amount: { 2025: 68000, 2026: 74000 },
    categoryId: 64,
    direction: 'out',
    account: GIRO,
    recurring: false,
    notes: 'One week by the lake',
    tags: ['travel'],
  },
  {
    title: 'Art supplies',
    months: [3, 10],
    day: 14,
    amount: { 2025: 3400, 2026: 4100 },
    categoryId: 65,
    direction: 'out',
    account: CASH,
    recurring: false,
  },
];

const ACCOUNTS: Account[] = [
  { id: 1, name: 'Joint checking account', owner: 'Alex & Sam', openingBalance: 180000 },
  { id: 2, name: 'Savings account', owner: 'Alex', openingBalance: 950000 },
  { id: 3, name: 'Cash', owner: 'Sam', openingBalance: 30000 },
];

/**
 * Monthly limits: groceries usually fit, leisure and clothing now and then do not, and
 * subscriptions go over in June, when the yearly cloud storage renews.
 */
const BUDGETS: Budget[] = [
  { categoryId: 30, amount: 45000 },
  { categoryId: 32, amount: 6000 },
  { categoryId: 63, amount: 9000 },
  { categoryId: 21, amount: 8500 },
  { categoryId: 61, amount: 3000 },
];

const CATEGORIES: Category[] = [
  { parentId: null, id: 1, name: 'Income', kind: 'income' },
  { parentId: 1, id: 10, name: 'Salary', kind: 'income' },
  { parentId: 1, id: 12, name: 'Bonus', kind: 'income' },
  { parentId: 1, id: 13, name: 'Interest & dividends', kind: 'income' },
  { parentId: 1, id: 14, name: 'Refunds', kind: 'income' },
  { parentId: 1, id: 11, name: 'Other income', kind: 'income' },
  { parentId: null, id: 2, name: 'Housing expenses', kind: 'expense' },
  { parentId: 2, id: 20, name: 'Rent', kind: 'expense' },
  { parentId: 2, id: 21, name: 'Electricity costs', kind: 'expense' },
  { parentId: 2, id: 22, name: 'Water costs', kind: 'expense' },
  { parentId: null, id: 3, name: 'Consumption', kind: 'expense' },
  { parentId: 3, id: 30, name: 'Groceries', kind: 'expense' },
  { parentId: 3, id: 31, name: 'Household appliances', kind: 'expense' },
  { parentId: 3, id: 32, name: 'Clothing', kind: 'expense' },
  { parentId: 3, id: 33, name: 'Health', kind: 'expense' },
  { parentId: 3, id: 34, name: 'ATM', kind: 'expense' },
  { parentId: 3, id: 39, name: 'Other consumption', kind: 'expense' },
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
  { parentId: 5, id: 55, name: 'Accident insurance', kind: 'expense' },
  { parentId: null, id: 6, name: 'Leisure', kind: 'expense' },
  { parentId: 6, id: 60, name: 'Technology', kind: 'expense' },
  { parentId: 6, id: 61, name: 'Subscriptions', kind: 'expense' },
  { parentId: 6, id: 62, name: 'Books', kind: 'expense' },
  { parentId: 6, id: 64, name: 'Travel', kind: 'expense' },
  { parentId: 6, id: 65, name: 'Hobbies', kind: 'expense' },
  { parentId: 6, id: 66, name: 'Restaurants', kind: 'expense' },
  { parentId: 6, id: 63, name: 'Other leisure', kind: 'expense' },
  { parentId: null, id: 7, name: 'Financial', kind: 'expense' },
  { parentId: 7, id: 70, name: 'Financial restructuring', kind: 'expense' },
  { parentId: 7, id: 71, name: 'Taxes', kind: 'expense' },
  { parentId: 7, id: 72, name: 'Bank fees', kind: 'expense' },
  { parentId: null, id: 8, name: 'Education', kind: 'expense' },
  { parentId: null, id: 9, name: 'Private transfers', kind: 'expense' },
  { parentId: null, id: 90, name: 'Price changes', kind: 'valuation' },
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

  for (const year of YEARS) {
    // Ids are assigned after sorting, so they follow the date order.
    const add = (
      month: number,
      day: number,
      fields: Omit<Transaction, 'id' | 'date' | 'notes'> & { notes?: string },
    ) => transactions.push({ id: 0, date: isoDate(year, month, day), notes: null, ...fields });

    for (let month = 1; month <= 12; month++) {
      // Fixed monthly bookings
      add(month, 1, {
        title: 'Salary',
        amount: year === 2025 ? 240000 : 250000,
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
        amount: year === 2025 ? 82000 : 85000,
        sourceAccountId: GIRO,
        targetAccountId: null,
        tags: [],
        recurring: true,
        categoryId: 20,
        ...(year === 2026 && month === 1 ? { notes: 'Rent raised to €850 from this month' } : {}),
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
      add(month, 15, {
        title: 'Streaming subscription',
        amount: 1299,
        sourceAccountId: GIRO,
        targetAccountId: null,
        tags: [],
        recurring: true,
        categoryId: 61,
      });

      for (const payment of PERIODIC.filter((p) => p.months.includes(month))) {
        add(month, payment.day, {
          title: payment.title,
          amount: randInt(payment.amount[0], payment.amount[1]),
          sourceAccountId: GIRO,
          targetAccountId: null,
          tags: [],
          recurring: true,
          categoryId: payment.categoryId,
          ...(payment.notes ? { notes: payment.notes } : {}),
        });
      }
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
        amount: 30000,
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
          tags: extra.tags,
          recurring: false,
          categoryId: extra.categoryId,
          // Every other purchase gets a note, chosen without rand() so the amounts stay the same.
          ...(transactions.length % 2
            ? { notes: extra.notes[transactions.length % extra.notes.length] }
            : {}),
        });
      }
    }
  }

  for (const year of YEARS) {
    for (const booking of FIXED) {
      for (const month of booking.months) {
        transactions.push({
          id: 0,
          title: booking.title,
          amount: booking.amount[year],
          sourceAccountId: booking.direction === 'out' ? booking.account : null,
          targetAccountId: booking.direction === 'in' ? booking.account : null,
          tags: booking.tags ?? [],
          date: isoDate(year, month, booking.day),
          recurring: booking.recurring,
          categoryId: booking.categoryId,
          notes: booking.notes ?? null,
        });
      }
    }
  }

  transactions.sort((a, b) => a.date.localeCompare(b.date));
  transactions.forEach((transaction, index) => (transaction.id = index + 1));

  return { accounts: ACCOUNTS, categories: CATEGORIES, transactions, budgets: BUDGETS, rules: [] };
}

@Injectable()
export class DemoFinanceRepository extends FinanceRepository {
  private readonly data = generateDemoData();

  /** The public demo cannot be changed; the page hides its edit controls. */
  override readonly writable = false;

  override load(): Observable<FinanceData> {
    return of(this.data);
  }

  override createTransaction = readOnly;
  override updateTransaction = readOnly;
  override deleteTransaction = readOnly;
  override importTransactions = readOnly;
  override saveBudget = readOnly;
  override deleteBudget = readOnly;
  override createRule = readOnly;
  override deleteRule = readOnly;
}

function readOnly(): Observable<never> {
  return throwError(() => new Error('The demo data is read-only.'));
}
