import { Budget, Category, Cents, Transaction } from './finance.model';
import { totalsByCategory } from './finance.stats';

export interface BudgetUsage {
  categoryId: number;
  name: string;
  limit: Cents;
  spent: Cents;
  /** spent / limit; above 1 when the budget is exceeded. */
  ratio: number;
}

/**
 * How much of each budget the given transactions use, usually those of one month.
 * A budget covers its category and all subcategories. Most used budget first.
 */
export function budgetUsage(
  budgets: Budget[],
  categories: Category[],
  transactions: Transaction[],
): BudgetUsage[] {
  const totals = totalsByCategory(transactions, categories);
  const names = new Map(categories.map((category) => [category.id, category.name]));

  return budgets
    .filter((budget) => budget.amount > 0 && names.has(budget.categoryId))
    .map((budget) => {
      const spent = totals.get(budget.categoryId) ?? 0;
      return {
        categoryId: budget.categoryId,
        name: names.get(budget.categoryId)!,
        limit: budget.amount,
        spent,
        ratio: spent / budget.amount,
      };
    })
    .sort((a, b) => b.ratio - a.ratio || a.name.localeCompare(b.name));
}
