import { TestBed } from '@angular/core/testing';
import { Category, Transaction } from '../finance.model';
import { FinanceRecurringComponent } from './finance-recurring';

const CATEGORIES: Category[] = [
  { parentId: null, id: 20, name: 'Rent', kind: 'expense' },
  { parentId: null, id: 60, name: 'Technology', kind: 'expense' },
];

let nextId = 1;
function payment(date: string, title: string, amount: number, categoryId: number): Transaction {
  return {
    id: nextId++,
    title,
    amount,
    sourceAccountId: 1,
    targetAccountId: null,
    tags: [],
    date,
    recurring: true,
    notes: null,
    categoryId,
  };
}

const MONTHS = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'));

/** Rent every month of 2025 and 2026; an old subscription that ended in early 2025. */
const TRANSACTIONS: Transaction[] = [
  ...[2025, 2026].flatMap((year) =>
    MONTHS.map((month) => payment(`${year}-${month}-03`, 'Rent', 85000, 20)),
  ),
  payment('2025-01-20', 'Old subscription', 999, 60),
  { ...payment('2025-02-20', 'Old subscription', 999, 60), notes: 'Cancelled after this one' },
];

async function render() {
  const fixture = TestBed.createComponent(FinanceRecurringComponent);
  fixture.componentRef.setInput('transactions', TRANSACTIONS);
  fixture.componentRef.setInput('categories', CATEGORIES);
  await fixture.whenStable();
  const element = fixture.nativeElement as HTMLElement;
  const names = () =>
    [...element.querySelectorAll('.rec-name')].map((name) => name.textContent!.trim());
  const choose = async (label: string) => {
    [...element.querySelectorAll<HTMLButtonElement>('.rec-window .chip')]
      .find((chip) => chip.textContent!.trim() === label)!
      .click();
    await fixture.whenStable();
  };
  return { fixture, element, names, choose };
}

describe('FinanceRecurringComponent', () => {
  it('shows the last twelve months by default', async () => {
    const { names } = await render();

    expect(names()).toEqual(['Rent']);
  });

  it('shows the payments of a chosen year', async () => {
    const { names, choose } = await render();

    await choose('2025');

    expect(names()).toEqual(['Rent', 'Old subscription']);
  });

  it('leaves an ended payment out of the fixed costs and marks it in the list', async () => {
    const { element, choose } = await render();
    await choose('2025');

    expect(element.querySelector('[data-testid="fixed-costs"]')!.textContent!.trim()).toBe(
      '€850.00',
    );
    const ended = [...element.querySelectorAll('.rec-table tbody tr.is-ended')];
    expect(ended.map((row) => row.querySelector('.rec-name')!.textContent!.trim())).toEqual([
      'Old subscription',
    ]);
    expect(ended[0].textContent!.replace(/\s+/g, ' ')).toContain('Monthly · ended');
  });

  it('steps through the arcs in time order with the arrow keys', async () => {
    const { fixture, element, choose } = await render();
    await choose('2025');
    const svg = element.querySelector('.rec-arcs')!;
    const press = async (key: string) => {
      svg.dispatchEvent(new KeyboardEvent('keydown', { key }));
      await fixture.whenStable();
    };
    const summary = () => element.querySelector('.rec-tooltip span')?.textContent?.trim();

    await press('Home');
    // The earliest arc ends at the second rent payment.
    expect(summary()).toBe('3 Feb 2025 · €850.00');

    await press('ArrowRight');
    expect(summary()).toBe('20 Feb 2025 · €9.99');
    expect(element.querySelector('[aria-live]')!.textContent).toContain('Cancelled after this one');

    await press('ArrowLeft');
    expect(summary()).toBe('3 Feb 2025 · €850.00');

    await press('Escape');
    expect(element.querySelector('.rec-tooltip')).toBeNull();
  });

  it('shows the transaction and its notes when pointing at an arc', async () => {
    const { fixture, element, choose } = await render();
    await choose('2025');

    // Point at each arc until the one from the subscription's January to its February payment.
    const title = () => element.querySelector('.rec-tooltip strong')?.textContent?.trim();
    let arc: Element | undefined;
    for (const hit of element.querySelectorAll('.rec-hit')) {
      hit.dispatchEvent(new MouseEvent('pointerenter'));
      await fixture.whenStable();
      const text = element.querySelector('.rec-tooltip')?.textContent ?? '';
      if (title() === 'Old subscription' && text.includes('20 Feb 2025')) {
        arc = hit;
        break;
      }
    }

    expect(arc).toBeDefined();
    const tooltip = element.querySelector('.rec-tooltip')!.textContent!.replace(/\s+/g, ' ');
    expect(tooltip).toContain('20 Feb 2025 · €9.99');
    expect(tooltip).toContain('Cancelled after this one');
    expect(tooltip).toContain('Technology · Monthly · after 20 Jan 2025');

    arc!.dispatchEvent(new MouseEvent('pointerleave'));
    await fixture.whenStable();
    expect(element.querySelector('.rec-tooltip')).toBeNull();
  });
});
