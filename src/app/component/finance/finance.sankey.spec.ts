import { Transaction } from './finance.model';
import {
  SANKEY_BUDGET,
  SANKEY_DEFICIT,
  SANKEY_LEFT_OVER,
  SANKEY_UNCATEGORIZED,
  SANKEY_UNCATEGORIZED_INCOME,
  sankeyFlows,
} from './finance.sankey';
import { CATEGORIES, FIXTURE, GIRO, tx } from './finance.testing';

describe('sankeyFlows', () => {
  const flows = (transactions: Transaction[]) =>
    Object.fromEntries(
      sankeyFlows(transactions, CATEGORIES).map((f) => [f.from + ' > ' + f.to, f.flow]),
    );

  it('leads income through the budget to categories and subcategories', () => {
    expect(flows(FIXTURE)).toEqual({
      ['cat:10 > ' + SANKEY_BUDGET]: 2000,
      [SANKEY_BUDGET + ' > cat:2']: 900,
      ['cat:2 > cat:20']: 800,
      ['cat:2 > cat:21']: 100,
      [SANKEY_BUDGET + ' > ' + SANKEY_LEFT_OVER]: 1100,
    });
  });

  it('adds a deficit when spending exceeds income', () => {
    const result = flows([
      tx('2026-01-01', 300, null, GIRO, 10),
      tx('2026-01-02', 500, GIRO, null, 2),
    ]);

    expect(result[SANKEY_DEFICIT + ' > ' + SANKEY_BUDGET]).toBe(200);
    expect(result[SANKEY_BUDGET + ' > cat:2']).toBe(500);
    expect(result[SANKEY_BUDGET + ' > ' + SANKEY_LEFT_OVER]).toBeUndefined();
  });

  it('keeps uncategorized income and expenses apart', () => {
    const result = flows([tx('2026-01-01', 300, null, GIRO), tx('2026-01-02', 100, GIRO, null)]);

    expect(result[SANKEY_UNCATEGORIZED_INCOME + ' > ' + SANKEY_BUDGET]).toBe(300);
    expect(result[SANKEY_BUDGET + ' > ' + SANKEY_UNCATEGORIZED]).toBe(100);
  });
});
