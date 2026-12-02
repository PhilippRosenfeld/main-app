import { Category, Cents, Transaction } from './finance.model';
import { classify } from './finance.stats';

export interface SankeyFlow {
  from: string;
  to: string;
  flow: Cents;
}

/** Node keys used by {@link sankeyFlows}; categories use `cat:<id>`. */
export const SANKEY_BUDGET = 'budget';
export const SANKEY_LEFT_OVER = 'left-over';
export const SANKEY_DEFICIT = 'deficit';
export const SANKEY_UNCATEGORIZED = 'cat:none';
export const SANKEY_UNCATEGORIZED_INCOME = 'income:none';

/**
 * Money flows for a Sankey diagram: income categories -> budget -> top-level expense
 * categories -> their subcategories. What is not spent flows to "left over"; spending
 * beyond the income comes from "deficit". Transfers between own accounts are left out.
 */
export function sankeyFlows(transactions: Transaction[], categories: Category[]): SankeyFlow[] {
  const byId = new Map(categories.map((category) => [category.id, category]));
  const root = (id: number): number => {
    const seen = new Set<number>();
    let current = id;
    while (!seen.has(current) && byId.get(current)?.parentId != null) {
      seen.add(current);
      current = byId.get(current)!.parentId!;
    }
    return current;
  };

  const flows = new Map<string, Cents>();
  const add = (from: string, to: string, amount: Cents) => {
    const key = `${from}\u0000${to}`;
    flows.set(key, (flows.get(key) ?? 0) + amount);
  };

  let income = 0;
  let expense = 0;
  for (const transaction of transactions) {
    const kind = classify(transaction);
    const id = transaction.categoryId;
    if (kind === 'income') {
      income += transaction.amount;
      add(
        id === null ? SANKEY_UNCATEGORIZED_INCOME : `cat:${id}`,
        SANKEY_BUDGET,
        transaction.amount,
      );
    } else if (kind === 'expense') {
      expense += transaction.amount;
      if (id === null) {
        add(SANKEY_BUDGET, SANKEY_UNCATEGORIZED, transaction.amount);
        continue;
      }
      const top = root(id);
      add(SANKEY_BUDGET, `cat:${top}`, transaction.amount);
      if (top !== id) add(`cat:${top}`, `cat:${id}`, transaction.amount);
    }
  }

  if (income > expense) add(SANKEY_BUDGET, SANKEY_LEFT_OVER, income - expense);
  if (expense > income) add(SANKEY_DEFICIT, SANKEY_BUDGET, expense - income);

  return [...flows].map(([key, flow]) => {
    const [from, to] = key.split('\u0000');
    return { from, to, flow };
  });
}
