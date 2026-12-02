import { TestBed } from '@angular/core/testing';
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
    categoryId: null,
  };
  return transaction;
}

const DATA: FinanceData = {
  accounts: [
    { id: 1, name: 'Checking', owner: 'Test' },
    { id: 2, name: 'Savings', owner: 'Test' },
  ],
  categories: [],
  transactions: [
    tx('2026-01-01', 100000, null, 1),
    tx('2026-01-02', 20000, 1, 2),
    tx('2026-01-03', 50000, 1, null),
    tx('2026-02-01', 100000, null, 1),
    tx('2026-02-03', 40000, 1, null),
  ],
};

async function render(load: () => Observable<FinanceData>) {
  TestBed.configureTestingModule({
    providers: [{ provide: FinanceRepository, useValue: { load } }],
  });
  const fixture = TestBed.createComponent(FinancePageComponent);
  await fixture.whenStable();
  const element = fixture.nativeElement as HTMLElement;
  const text = (selector: string) =>
    element.querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim();
  return { fixture, element, text };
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

  it('offers every month as a period', async () => {
    const { element } = await render(() => of(DATA));

    const options = [...element.querySelectorAll<HTMLOptionElement>('#finance-period option')].map(
      (option) => option.value,
    );
    expect(options).toEqual(['', '2026-01', '2026-02']);
  });

  it('limits the totals to the selected month', async () => {
    const { fixture, element, text } = await render(() => of(DATA));

    const select = element.querySelector<HTMLSelectElement>('#finance-period')!;
    select.value = '2026-02';
    select.dispatchEvent(new Event('change'));
    await fixture.whenStable();

    expect(text('[data-testid="income"]')).toBe('€1,000.00');
    expect(text('[data-testid="expense"]')).toBe('€400.00');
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
