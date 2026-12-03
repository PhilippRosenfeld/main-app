import { TestBed } from '@angular/core/testing';
import { Account, Category } from '../finance.model';
import { tx } from '../finance.testing';
import { FinanceTransactionFormComponent, TransactionSave } from './finance-transaction-form';

const ACCOUNTS: Account[] = [
  { id: 1, name: 'Checking', owner: 'Alex', openingBalance: 0 },
  { id: 2, name: 'Savings', owner: 'Sam', openingBalance: 0 },
];

const CATEGORIES: Category[] = [
  { id: 10, parentId: null, name: 'Salary', kind: 'income' },
  { id: 30, parentId: null, name: 'Groceries', kind: 'expense' },
  { id: 90, parentId: null, name: 'Price changes', kind: 'valuation' },
];

async function render(transaction: ReturnType<typeof tx> | null = null) {
  const fixture = TestBed.createComponent(FinanceTransactionFormComponent);
  fixture.componentRef.setInput('transaction', transaction);
  fixture.componentRef.setInput('accounts', ACCOUNTS);
  fixture.componentRef.setInput('categories', CATEGORIES);
  fixture.componentRef.setInput('rules', [
    { id: 1, pattern: 'billa', categoryId: 30, accountId: null },
  ]);
  await fixture.whenStable();
  const element = fixture.nativeElement as HTMLElement;

  const saved: TransactionSave[] = [];
  const removed: number[] = [];
  fixture.componentInstance.save.subscribe((save) => saved.push(save));
  fixture.componentInstance.remove.subscribe((id) => removed.push(id));

  const type = async (selector: string, value: string, event = 'input') => {
    const control = element.querySelector<HTMLInputElement | HTMLSelectElement>(selector)!;
    control.value = value;
    control.dispatchEvent(new Event(event));
    await fixture.whenStable();
  };
  const click = async (label: string) => {
    [...element.querySelectorAll<HTMLButtonElement>('button')]
      .find((button) => button.textContent!.trim() === label)!
      .click();
    await fixture.whenStable();
  };
  const submit = async () => {
    element.querySelector('form')!.requestSubmit();
    await fixture.whenStable();
  };
  return { fixture, element, type, click, submit, saved, removed };
}

describe('FinanceTransactionFormComponent', () => {
  it('fills in the category from a rule after typing the title', async () => {
    const { element, type, submit, saved } = await render();

    await type('#txf-title', 'BILLA Wien');
    element.querySelector('#txf-title')!.dispatchEvent(new Event('blur'));
    await type('#txf-amount', '23.4');
    await submit();

    expect(saved[0].draft).toMatchObject({ title: 'BILLA Wien', amount: 2340, categoryId: 30 });
  });

  it('offers only categories of the chosen kind, and price changes for both', async () => {
    const { element, click } = await render();
    const options = () =>
      [...element.querySelectorAll('#txf-category option')].map((o) => o.textContent!.trim());

    expect(options()).toEqual(['No category', 'Groceries', 'Price changes']);

    await click('Income');

    expect(options()).toEqual(['No category', 'Salary', 'Price changes']);
  });

  it('saves a transfer between two accounts', async () => {
    const { type, click, submit, saved } = await render();

    await click('Transfer');
    await type('#txf-title', 'To savings');
    await type('#txf-amount', '300');
    await submit();

    expect(saved[0].draft).toMatchObject({
      sourceAccountId: 1,
      targetAccountId: 2,
      categoryId: null,
    });
  });

  it('says what is missing instead of saving', async () => {
    const { element, submit, saved } = await render();

    await submit();

    expect(saved).toEqual([]);
    expect(element.querySelector('[role="alert"]')!.textContent!.trim()).toBe('Enter a title.');
  });

  it('edits an existing transaction and asks again before deleting it', async () => {
    const existing = { ...tx('2026-02-01', 250000, null, 2, 10), id: 7, title: 'Salary' };
    const { element, click, submit, saved, removed } = await render(existing);

    expect(element.querySelector<HTMLInputElement>('#txf-amount')!.value).toBe('2500.00');
    await submit();
    expect(saved[0]).toEqual({
      id: 7,
      draft: {
        title: 'Salary',
        amount: 250000,
        date: '2026-02-01',
        sourceAccountId: null,
        targetAccountId: 2,
        categoryId: 10,
        tags: [],
        notes: null,
        recurring: false,
      },
    });

    await click('Delete');
    expect(removed).toEqual([]);
    await click('Delete for good');
    expect(removed).toEqual([7]);
  });
});
