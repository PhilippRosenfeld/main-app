import { TestBed } from '@angular/core/testing';
import { Account, Category, Transaction } from '../finance.model';
import { FinanceTransactionsComponent } from './finance-transactions';

const ACCOUNTS: Account[] = [
  { id: 1, name: 'Checking', owner: 'Test' },
  { id: 2, name: 'Savings', owner: 'Test' },
];

const CATEGORIES: Category[] = [
  { id: 2, parentId: null, name: 'Housing', kind: 'expense' },
  { id: 20, parentId: 2, name: 'Rent', kind: 'expense' },
  { id: 3, parentId: null, name: 'Consumption', kind: 'expense' },
];

let nextId = 1;
function tx(
  date: string,
  title: string,
  amount: number,
  source: number | null,
  target: number | null,
  categoryId: number | null,
): Transaction {
  return {
    id: nextId++,
    title,
    amount,
    sourceAccountId: source,
    targetAccountId: target,
    tags: [],
    date,
    recurring: false,
    categoryId,
  };
}

const TRANSACTIONS: Transaction[] = [
  tx('2026-01-01', 'Salary', 250000, null, 1, null),
  tx('2026-01-02', 'Savings', 30000, 1, 2, null),
  tx('2026-01-03', 'Rent', 85000, 1, null, 20),
  tx('2026-01-07', 'Supermarket', 4250, 1, null, 3),
];

async function render() {
  const fixture = TestBed.createComponent(FinanceTransactionsComponent);
  fixture.componentRef.setInput('transactions', TRANSACTIONS);
  fixture.componentRef.setInput('categories', CATEGORIES);
  fixture.componentRef.setInput('accounts', ACCOUNTS);
  await fixture.whenStable();

  const element = fixture.nativeElement as HTMLElement;
  const rows = () =>
    [...element.querySelectorAll('tbody tr')].map((row) =>
      [...row.querySelectorAll('td')].map((cell) => cell.textContent!.replace(/\s+/g, ' ').trim()),
    );
  const change = async (selector: string, value: string, event: string) => {
    const control = element.querySelector<HTMLInputElement | HTMLSelectElement>(selector)!;
    control.value = value;
    control.dispatchEvent(new Event(event));
    await fixture.whenStable();
  };
  return { element, rows, change };
}

describe('FinanceTransactionsComponent', () => {
  it('lists the newest transaction first', async () => {
    const { rows } = await render();

    expect(rows().map((row) => row[1])).toEqual(['Supermarket', 'Rent', 'Savings', 'Salary']);
  });

  it('shows date, category, account and a signed amount', async () => {
    const { rows } = await render();

    expect(rows()[1]).toEqual(['3 Jan 2026', 'Rent', 'Rent', 'Checking', '−€850.00']);
    expect(rows()[3]).toEqual(['1 Jan 2026', 'Salary', '–', 'Checking', '+€2,500.00']);
  });

  it('shows both accounts for a transfer', async () => {
    const { rows } = await render();

    expect(rows()[2][3]).toBe('Checking → Savings');
    expect(rows()[2][4]).toBe('⇄ €300.00');
  });

  it('lists child categories below their parent', async () => {
    const { element } = await render();

    const labels = [...element.querySelectorAll('#tx-category option')].map((option) =>
      option.textContent!.trim(),
    );
    expect(labels).toEqual(['All categories', 'Housing', '— Rent', 'Consumption']);
  });

  it('includes child categories when filtering by a parent', async () => {
    const { rows, change } = await render();

    await change('#tx-category', '2', 'change');

    expect(rows().map((row) => row[1])).toEqual(['Rent']);
  });

  it('searches titles case-insensitively', async () => {
    const { rows, change } = await render();

    await change('#tx-search', 'SUPER', 'input');

    expect(rows().map((row) => row[1])).toEqual(['Supermarket']);
  });

  it('says so when nothing matches', async () => {
    const { element, change } = await render();

    await change('#tx-search', 'nothing', 'input');

    expect(element.querySelector('table')).toBeNull();
    expect(element.querySelector('.tx-empty')).not.toBeNull();
  });
});
