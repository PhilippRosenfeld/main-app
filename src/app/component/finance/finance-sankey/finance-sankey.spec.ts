import { TestBed } from '@angular/core/testing';
import { Category } from '../finance.model';
import {
  SANKEY_BUDGET,
  SANKEY_DEFICIT,
  SANKEY_LEFT_OVER,
  SANKEY_UNCATEGORIZED,
  SANKEY_UNCATEGORIZED_INCOME,
} from '../finance.sankey';
import { CATEGORIES, FIXTURE, GIRO, tx } from '../finance.testing';
import { FinanceSankeyComponent, labelledNodes, nodeColorToken } from './finance-sankey';

describe('nodeColorToken', () => {
  const kinds = new Map<string, Category['kind']>([
    ['cat:10', 'income'],
    ['cat:20', 'expense'],
  ]);

  it('colors income gold, expenses red, the budget neutral and savings green', () => {
    expect(
      [
        'cat:10',
        SANKEY_UNCATEGORIZED_INCOME,
        SANKEY_DEFICIT,
        'cat:20',
        SANKEY_UNCATEGORIZED,
        SANKEY_BUDGET,
        SANKEY_LEFT_OVER,
      ].map((key) => nodeColorToken(key, kinds)),
    ).toEqual([
      '--gold',
      '--gold',
      '--gold',
      '--accent-ink',
      '--accent-ink',
      '--muted',
      '--chart-3',
    ]);
  });
});

describe('labelledNodes', () => {
  it('labels only nodes with at least 2% of the income', () => {
    const labelled = labelledNodes([
      { from: 'cat:10', to: SANKEY_BUDGET, flow: 10000 },
      { from: SANKEY_BUDGET, to: 'cat:20', flow: 9900 },
      { from: SANKEY_BUDGET, to: 'cat:21', flow: 100 },
    ]);

    expect(labelled({ in: 9900, out: 9900 })).toBe(true);
    expect(labelled({ in: 200, out: 0 })).toBe(true);
    expect(labelled({ in: 100, out: 0 })).toBe(false);
  });
});

describe('FinanceSankeyComponent', () => {
  // jsdom has no canvas; without a context the chart skips drawing.
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  });

  afterEach(() => vi.restoreAllMocks());

  it('lists the flows with category names as a table for screen readers', async () => {
    const fixture = TestBed.createComponent(FinanceSankeyComponent);
    fixture.componentRef.setInput('transactions', FIXTURE);
    fixture.componentRef.setInput('categories', CATEGORIES);
    await fixture.whenStable();

    const rows = [...(fixture.nativeElement as HTMLElement).querySelectorAll('tbody tr')].map(
      (row) => [...row.children].map((cell) => cell.textContent!.trim()),
    );
    expect(rows).toContainEqual(['Salary', 'Budget', '€20.00']);
    expect(rows).toContainEqual(['Housing', 'Rent', '€8.00']);
    expect(rows).toContainEqual(['Budget', 'Left over', '€11.00']);
  });

  it('labels income without a category as uncategorized, apart from "Other income"', async () => {
    const fixture = TestBed.createComponent(FinanceSankeyComponent);
    fixture.componentRef.setInput('transactions', [tx('2026-01-01', 1000, null, GIRO)]);
    fixture.componentRef.setInput('categories', [
      ...CATEGORIES,
      { id: 11, parentId: null, name: 'Other income', kind: 'income' },
    ]);
    await fixture.whenStable();

    const sources = [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll('tbody tr td:first-child'),
    ].map((cell) => cell.textContent!.trim());
    expect(sources).toContain('Uncategorized');
    expect(sources).not.toContain('Other income');
  });
});
