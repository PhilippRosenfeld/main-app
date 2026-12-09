import { TestBed } from '@angular/core/testing';
import { Account, Category, Transaction } from '../finance.model';
import { FinanceTransactionsComponent, PAGE_SIZE } from './finance-transactions';

const ACCOUNTS: Account[] = [
  { id: 1, name: 'Checking', owner: 'Test', openingBalance: 0 },
  { id: 2, name: 'Savings', owner: 'Test', openingBalance: 0 },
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
    notes: null,
    categoryId,
  };
}

const TRANSACTIONS: Transaction[] = [
  tx('2026-01-01', 'Salary', 250000, null, 1, null),
  tx('2026-01-02', 'Savings', 30000, 1, 2, null),
  tx('2026-01-03', 'Rent', 85000, 1, null, 20),
  tx('2026-01-07', 'Supermarket', 4250, 1, null, 3),
];

async function render(transactions = TRANSACTIONS) {
  const fixture = TestBed.createComponent(FinanceTransactionsComponent);
  fixture.componentRef.setInput('transactions', transactions);
  fixture.componentRef.setInput('categories', CATEGORIES);
  fixture.componentRef.setInput('accounts', ACCOUNTS);
  await fixture.whenStable();

  const element = fixture.nativeElement as HTMLElement;
  const rows = () =>
    [...element.querySelectorAll('tbody tr:not(.tx-month)')].map((row) =>
      [...row.querySelectorAll('td')].map((cell) => cell.textContent!.replace(/\s+/g, ' ').trim()),
    );
  const change = async (selector: string, value: string, event: string) => {
    const control = element.querySelector<HTMLInputElement | HTMLSelectElement>(selector)!;
    control.value = value;
    control.dispatchEvent(new Event(event));
    await fixture.whenStable();
  };
  const click = async (selector: string) => {
    element.querySelector<HTMLElement>(selector)!.click();
    await fixture.whenStable();
  };
  return { fixture, element, rows, change, click };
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
    expect(labels).toEqual(['All categories', 'Uncategorized', 'Housing', '— Rent', 'Consumption']);
  });

  it('includes child categories when filtering by a parent', async () => {
    const { rows, change } = await render();

    await change('#tx-category', '2', 'change');

    expect(rows().map((row) => row[1])).toEqual(['Rent']);
  });

  it('filters income and expenses without a category, but not transfers', async () => {
    const { rows, change } = await render();

    await change('#tx-category', 'none', 'change');

    expect(rows().map((row) => row[1])).toEqual(['Salary']);
  });

  it('searches titles case-insensitively', async () => {
    const { rows, change } = await render();

    await change('#tx-search', 'SUPER', 'input');

    expect(rows().map((row) => row[1])).toEqual(['Supermarket']);
  });

  it('shows notes below the title and searches them', async () => {
    const withNotes = TRANSACTIONS.map((t) =>
      t.title === 'Rent' ? { ...t, notes: 'Raised from January' } : t,
    );
    const { element, rows, change } = await render(withNotes);

    expect(element.querySelector('.tx-notes')!.textContent!.trim()).toBe('Raised from January');

    await change('#tx-search', 'raised', 'input');

    expect(rows().map((row) => row[1])).toEqual(['Rent Raised from January']);
  });

  it('says so when nothing matches', async () => {
    const { element, change } = await render();

    await change('#tx-search', 'nothing', 'input');

    expect(element.querySelector('table')).toBeNull();
    expect(element.querySelector('.tx-empty')).not.toBeNull();
  });

  it('starts every month with a heading', async () => {
    const { element } = await render([
      ...TRANSACTIONS,
      tx('2026-02-01', 'Salary', 250000, null, 1, null),
    ]);

    const headings = [...element.querySelectorAll('.tx-month')].map((row) =>
      row.textContent!.trim(),
    );
    expect(headings).toEqual(['February 2026', 'January 2026']);
  });

  describe('with more transactions than fit on one page', () => {
    const many = Array.from({ length: PAGE_SIZE * 2 + 10 }, (_, i) =>
      tx('2026-03-' + String((i % 28) + 1).padStart(2, '0'), 'Bakery ' + i, 300, 1, null, 3),
    );

    it('shows one page and how many are left', async () => {
      const { element, rows } = await render(many);

      expect(rows().length).toBe(PAGE_SIZE);
      expect(element.querySelector('.tx-more')!.textContent).toContain(String(PAGE_SIZE + 10));
      expect(element.querySelector('.tx-count')!.textContent!.replace(/\s+/g, ' ').trim()).toBe(
        PAGE_SIZE + ' of ' + many.length + ' transactions',
      );
    });

    it('shows the next page on "Show more" and hides the button at the end', async () => {
      const { element, rows, click } = await render(many);

      await click('.tx-more');
      expect(rows().length).toBe(PAGE_SIZE * 2);

      await click('.tx-more');
      expect(rows().length).toBe(many.length);
      expect(element.querySelector('.tx-more')).toBeNull();
    });

    it('starts over at one page when a filter changes', async () => {
      const { rows, click, change } = await render(many);

      await click('.tx-more');
      await change('#tx-search', 'bakery', 'input');

      expect(rows().length).toBe(PAGE_SIZE);
    });
  });
});

describe('FinanceTransactionsComponent tags, owners and export', () => {
  const tagged = TRANSACTIONS.map((t) =>
    t.title === 'Supermarket' ? { ...t, tags: ['weekend', 'party'] } : t,
  );
  const owners: Account[] = [
    { id: 1, name: 'Checking', owner: 'Alex', openingBalance: 0 },
    { id: 2, name: 'Savings', owner: 'Sam', openingBalance: 0 },
  ];

  async function renderWith(accounts: Account[], editable = false) {
    const fixture = TestBed.createComponent(FinanceTransactionsComponent);
    fixture.componentRef.setInput('transactions', tagged);
    fixture.componentRef.setInput('categories', CATEGORIES);
    fixture.componentRef.setInput('accounts', accounts);
    fixture.componentRef.setInput('editable', editable);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const titles = () =>
      [...element.querySelectorAll('tbody tr:not(.tx-month)')].map((row) =>
        row.querySelector('td:nth-child(2)')!.firstChild!.textContent!.trim(),
      );
    const select = async (selector: string, value: string) => {
      const control = element.querySelector<HTMLSelectElement>(selector)!;
      control.value = value;
      control.dispatchEvent(new Event('change'));
      await fixture.whenStable();
    };
    return { fixture, element, titles, select };
  }

  it('shows tags and filters by one', async () => {
    const { element, titles, select } = await renderWith(ACCOUNTS);

    expect([...element.querySelectorAll('.tx-tag')].map((tag) => tag.textContent)).toEqual([
      'weekend',
      'party',
    ]);

    await select('#tx-tag', 'party');

    expect(titles()).toEqual(['Supermarket']);
  });

  it('filters by owner only when the accounts have more than one', async () => {
    const single = await renderWith(ACCOUNTS);
    expect(single.element.querySelector('#tx-owner')).toBeNull();

    TestBed.resetTestingModule();
    const { titles, select } = await renderWith(owners);
    await select('#tx-owner', 'Sam');

    // Only the transfer touches Sam's savings account.
    expect(titles()).toEqual(['Savings']);
  });

  it('exports the filtered rows as CSV', async () => {
    const { element, select } = await renderWith(ACCOUNTS);
    let blob: Blob | undefined;
    vi.spyOn(URL, 'createObjectURL').mockImplementation((value) => {
      blob = value as Blob;
      return 'blob:test';
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);

    await select('#tx-category', '2');
    element.querySelector<HTMLButtonElement>('.tx-export')!.click();

    expect(click).toHaveBeenCalled();
    const text = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.readAsText(blob!);
    });
    expect(text).toBe(
      'Date;Title;Notes;Category;Account;Tags;Amount\r\n' +
        '2026-01-03;Rent;;Rent;Checking;;-850.00\r\n',
    );
    vi.restoreAllMocks();
  });

  it('offers an edit button per row only when editable', async () => {
    const readOnly = await renderWith(ACCOUNTS);
    expect(readOnly.element.querySelector('.tx-edit')).toBeNull();

    TestBed.resetTestingModule();
    const { fixture, element } = await renderWith(ACCOUNTS, true);
    const edited: Transaction[] = [];
    fixture.componentInstance.edit.subscribe((transaction) => edited.push(transaction));

    element.querySelector<HTMLButtonElement>('.tx-edit button')!.click();

    expect(edited.map((transaction) => transaction.title)).toEqual(['Supermarket']);
  });
});
