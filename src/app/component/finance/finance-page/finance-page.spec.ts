import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Observable, of, throwError } from 'rxjs';
import { Transaction } from '../finance.model';
import { FinanceData, FinanceRepository } from '../finance.repository';
import { FinancePageComponent } from './finance-page';

function tx(date: string, amount: number, source: number | null, target: number | null) {
  const transaction: Transaction = {
    id: 0,
    title: 'test',
    amount,
    sourceAccountId: source,
    targetAccountId: target,
    tags: [],
    date,
    recurring: false,
    notes: null,
    categoryId: null,
  };
  return transaction;
}

const DATA: FinanceData = {
  accounts: [
    { id: 1, name: 'Checking', owner: 'Test', openingBalance: 0 },
    { id: 2, name: 'Savings', owner: 'Test', openingBalance: 0 },
  ],
  categories: [],
  transactions: [
    tx('2026-01-01', 100000, null, 1),
    tx('2026-01-02', 20000, 1, 2),
    tx('2026-01-03', 50000, 1, null),
    tx('2026-02-01', 100000, null, 1),
    tx('2026-02-03', 40000, 1, null),
  ],
  budgets: [],
  rules: [],
};

async function render(
  load: () => Observable<FinanceData>,
  url = '/finance',
  repository: Partial<FinanceRepository> = {},
) {
  TestBed.configureTestingModule({
    providers: [
      { provide: FinanceRepository, useValue: { writable: false, load, ...repository } },
      provideRouter([{ path: 'finance', component: FinancePageComponent }]),
    ],
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url, FinancePageComponent);
  const fixture = harness.fixture;
  const element = harness.routeNativeElement!;
  const text = (selector: string) =>
    element.querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim();
  const labels = (selector: string) =>
    [...element.querySelectorAll(selector)].map((node) => node.textContent!.trim());
  /** Clicks the element matching `selector` whose text is `label`. */
  const click = async (selector: string, label: string) => {
    const target = [...element.querySelectorAll<HTMLElement>(selector)].find(
      (node) => node.textContent!.trim() === label,
    );
    target!.click();
    await fixture.whenStable();
  };
  return { fixture, element, text, labels, click };
}

describe('FinancePageComponent', () => {
  // jsdom has no canvas; without a context the charts skip drawing instead of logging errors.
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  });

  afterEach(() => vi.restoreAllMocks());

  it('shows totals for the whole period, without transfers', async () => {
    const { text } = await render(() => of(DATA));

    expect(text('[data-testid="income"]')).toBe('€2,000.00');
    expect(text('[data-testid="expense"]')).toBe('€900.00');
    expect(text('[data-testid="balance"]')).toBe('€1,100.00');
    expect(text('[data-testid="savings-rate"]')).toBe('55%');
  });

  it('offers every year, and the months of a chosen year', async () => {
    const { element, click, labels } = await render(() => of(DATA));

    expect(labels('.period-years .chip')).toEqual(['All', '2026']);
    expect(element.querySelector('.period-months')).toBeNull();

    await click('.period-years .chip', '2026');

    const months = [...element.querySelectorAll<HTMLButtonElement>('.period-months .chip')];
    expect(months).toHaveLength(12);
    expect(
      months.filter((month) => !month.disabled).map((month) => month.textContent!.trim()),
    ).toEqual(['Jan', 'Feb']);
  });

  it('limits the totals to the selected month, and back to its year', async () => {
    const { click, text } = await render(() => of(DATA));

    await click('.period-years .chip', '2026');
    await click('.period-months .chip', 'Feb');

    expect(text('[data-testid="income"]')).toBe('€1,000.00');
    expect(text('[data-testid="expense"]')).toBe('€400.00');

    await click('.period-months .chip', 'Feb');

    expect(text('[data-testid="income"]')).toBe('€2,000.00');
  });

  it('keeps the chosen period in the URL', async () => {
    const { click } = await render(() => of(DATA));

    await click('.period-years .chip', '2026');
    await click('.period-months .chip', 'Feb');

    expect(TestBed.inject(Router).url).toBe('/finance?period=2026-02');

    await click('.period-years .chip', 'All');

    expect(TestBed.inject(Router).url).toBe('/finance');
  });

  it('starts with the period from the URL', async () => {
    const { text } = await render(() => of(DATA), '/finance?period=2026-02');

    expect(text('[data-testid="income"]')).toBe('€1,000.00');
  });

  it('ignores a period in the URL that is not a year or month', async () => {
    for (const period of ['2026-13', 'feb', '26-02']) {
      TestBed.resetTestingModule();
      const { text } = await render(() => of(DATA), `/finance?period=${period}`);
      expect(text('[data-testid="income"]')).toBe('€2,000.00');
    }
  });

  it('marks the public build as demo data', async () => {
    const { element } = await render(() => of(DATA));

    expect(element.querySelector('.demo-badge')).not.toBeNull();
  });

  it('shows an error when the data cannot be loaded', async () => {
    const { element } = await render(() => throwError(() => new Error('offline')));

    expect(element.querySelector('.status-error')).not.toBeNull();
    expect(element.querySelector('.stat-row')).toBeNull();
  });
});

describe('FinancePageComponent comparisons', () => {
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  });

  afterEach(() => vi.restoreAllMocks());

  it('compares a month with the month before', async () => {
    const { element } = await render(() => of(DATA), '/finance?period=2026-02');

    const deltas = (testid: string) =>
      [
        ...element
          .querySelector(`[data-testid="${testid}"]`)!
          .parentElement!.querySelectorAll('.stat-delta'),
      ].map((delta) => [delta.textContent!.trim(), (delta as HTMLElement).dataset['trend']]);

    // There is no February 2025, so only January 2026 is compared.
    expect(deltas('income')).toEqual([['±€0.00 vs January 2026', 'same']]);
    expect(deltas('expense')).toEqual([['−€100.00 (−20%) vs January 2026', 'good']]);
    expect(deltas('balance')).toEqual([['+€100.00 (+20%) vs January 2026', 'good']]);
  });

  it('shows no comparison for the whole period', async () => {
    const { element } = await render(() => of(DATA));

    expect(element.querySelector('.stat-delta')).toBeNull();
  });
});

describe('FinancePageComponent editing', () => {
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  });

  afterEach(() => vi.restoreAllMocks());

  it('offers no edit controls for read-only data', async () => {
    const { element } = await render(() => of(DATA));

    expect(element.textContent).not.toContain('Add transaction');
    expect(element.textContent).not.toContain('Import CSV');
    expect(element.querySelector('.tx-edit')).toBeNull();
    expect(element.querySelector('.budget-form')).toBeNull();
  });

  it('adds a transaction and loads the data again', async () => {
    const load = vi.fn(() => of(DATA));
    const createTransaction = vi.fn((draft: Transaction) => of({ ...draft, id: 99 }));
    const { fixture, element, click } = await render(load, '/finance', {
      writable: true,
      createTransaction,
    } as Partial<FinanceRepository>);

    await click('.finance-actions .btn', 'Add transaction');
    const type = (selector: string, value: string) => {
      const input = element.querySelector<HTMLInputElement>(selector)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
    };
    type('#txf-date', '2026-02-10');
    type('#txf-amount', '12.5');
    type('#txf-title', 'Bakery');
    type('#txf-tags', 'breakfast, weekend');
    element.querySelector<HTMLFormElement>('app-finance-transaction-form form')!.requestSubmit();
    await fixture.whenStable();

    expect(createTransaction).toHaveBeenCalledWith({
      title: 'Bakery',
      amount: 1250,
      date: '2026-02-10',
      sourceAccountId: 1,
      targetAccountId: null,
      categoryId: null,
      tags: ['breakfast', 'weekend'],
      notes: null,
      recurring: false,
    });
    expect(load).toHaveBeenCalledTimes(2);
    expect(element.querySelector('app-finance-transaction-form')).toBeNull();
    expect(element.querySelector('.finance-notice')!.textContent!.trim()).toBe(
      'Transaction added.',
    );
  });

  it('keeps the form open and says so when saving fails', async () => {
    const { fixture, element, click } = await render(() => of(DATA), '/finance', {
      writable: true,
      updateTransaction: () => throwError(() => new Error('offline')),
    } as Partial<FinanceRepository>);

    element.querySelector<HTMLButtonElement>('.tx-edit button')!.click();
    await fixture.whenStable();
    await click('app-finance-transaction-form button', 'Save');

    expect(element.querySelector('app-finance-transaction-form')).not.toBeNull();
    expect(element.querySelector('.finance-notice.status-error')).not.toBeNull();
  });
});
