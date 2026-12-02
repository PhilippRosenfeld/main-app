import { TestBed } from '@angular/core/testing';
import { Category, Transaction } from '../finance.model';
import { FinanceCategoryChartComponent } from './finance-category-chart';

const CATEGORIES: Category[] = [
  { id: 1, parentId: null, name: 'Income', kind: 'income' },
  { id: 2, parentId: null, name: 'Housing', kind: 'expense' },
  { id: 20, parentId: 2, name: 'Rent', kind: 'expense' },
  { id: 21, parentId: 2, name: 'Electricity', kind: 'expense' },
  { id: 3, parentId: null, name: 'Books', kind: 'expense' },
];

function expense(amount: number, categoryId: number): Transaction {
  return {
    id: 0,
    title: 'test',
    amount,
    sourceAccountId: 1,
    targetAccountId: null,
    tags: [],
    date: '2026-01-01',
    recurring: false,
    notes: null,
    categoryId,
  };
}

async function render(transactions: Transaction[]) {
  const fixture = TestBed.createComponent(FinanceCategoryChartComponent);
  fixture.componentRef.setInput('transactions', transactions);
  fixture.componentRef.setInput('categories', CATEGORIES);
  await fixture.whenStable();

  const element = fixture.nativeElement as HTMLElement;
  const legend = () =>
    [...element.querySelectorAll('.cat-legend li')].map((item) =>
      [...item.querySelectorAll('.cat-name, .cat-amount, .cat-share')].map((cell) =>
        cell.textContent!.trim(),
      ),
    );
  const click = async (selector: string) => {
    element.querySelector<HTMLElement>(selector)!.click();
    await fixture.whenStable();
  };
  return { element, legend, click };
}

describe('FinanceCategoryChartComponent', () => {
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  });

  afterEach(() => vi.restoreAllMocks());

  it('lists top-level expense categories with amount and share', async () => {
    const { legend } = await render([expense(75000, 20), expense(5000, 21), expense(20000, 3)]);

    expect(legend()).toEqual([
      ['Housing', '€800.00', '80%'],
      ['Books', '€200.00', '20%'],
    ]);
  });

  it('drills into subcategories and back', async () => {
    const { element, legend, click } = await render([expense(75000, 20), expense(5000, 21)]);

    await click('.cat-link');
    expect(legend().map((item) => item[0])).toEqual(['Rent', 'Electricity']);
    expect(element.querySelector('.panel-title')!.textContent).toContain('Housing');

    await click('.cat-back');
    expect(legend().map((item) => item[0])).toEqual(['Housing']);
  });

  it('only links categories that have subcategories with spending', async () => {
    const { element } = await render([expense(75000, 20), expense(20000, 3)]);

    const links = [...element.querySelectorAll('.cat-link')].map((link) =>
      link.textContent!.trim(),
    );
    expect(links).toEqual(['Housing']);
  });

  it('says so when there are no expenses', async () => {
    const { element } = await render([]);

    expect(element.querySelector('.cat-empty')).not.toBeNull();
  });
});
