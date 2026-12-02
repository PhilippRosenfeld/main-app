import { Component, computed, input, output, signal } from '@angular/core';
import { EuroPipe } from '../euro.pipe';
import { budgetUsage } from '../finance.budgets';
import { categoryOptions } from '../finance.categories';
import { formatCents, formatMonth } from '../finance.format';
import { Budget, Category, Cents, Transaction } from '../finance.model';

export interface BudgetSave {
  categoryId: number;
  amount: Cents;
}

/**
 * The month budgets are checked against: the selected month, or else the latest month
 * with transactions within the selected year (or at all).
 */
export function budgetMonth(transactions: Transaction[], period: string | null): string | null {
  if (period?.length === 7) return period;
  const months = transactions
    .map((transaction) => transaction.date.slice(0, 7))
    .filter((month) => period === null || month.startsWith(period));
  return months.length ? months.reduce((latest, month) => (month > latest ? month : latest)) : null;
}

/** Monthly limits per category with a bar each; the bar turns red above the limit. */
@Component({
  selector: 'app-finance-budgets',
  imports: [EuroPipe],
  templateUrl: './finance-budgets.html',
  styleUrls: ['../finance-form.css', './finance-budgets.css'],
})
export class FinanceBudgetsComponent {
  readonly budgets = input.required<Budget[]>();
  readonly categories = input.required<Category[]>();
  /** All transactions; the component picks the month itself. */
  readonly transactions = input.required<Transaction[]>();
  readonly period = input<string | null>(null);
  readonly editable = input(false);
  readonly busy = input(false);

  readonly save = output<BudgetSave>();
  readonly remove = output<number>();

  protected readonly error = signal<string | null>(null);

  protected readonly month = computed(() => budgetMonth(this.transactions(), this.period()));
  protected readonly monthLabel = computed(() => {
    const month = this.month();
    return month ? formatMonth(month) : null;
  });

  protected readonly usage = computed(() => {
    const month = this.month();
    const transactions = month
      ? this.transactions().filter((transaction) => transaction.date.startsWith(month))
      : [];
    return budgetUsage(this.budgets(), this.categories(), transactions).map((usage) => ({
      ...usage,
      over: usage.spent > usage.limit,
      /** Bar width in percent, capped so an exceeded budget fills the bar. */
      width: Math.min(100, usage.ratio * 100),
      summary:
        usage.spent > usage.limit
          ? `${formatCents(usage.spent - usage.limit)} over`
          : `${formatCents(usage.limit - usage.spent)} left`,
    }));
  });

  protected readonly expenseCategories = computed(() =>
    categoryOptions(this.categories()).filter((option) => option.kind === 'expense'),
  );

  protected submit(event: Event, category: HTMLSelectElement, amount: HTMLInputElement): void {
    event.preventDefault();
    const cents = Math.round(Number(amount.value) * 100);
    if (category.value === '') {
      this.error.set('Choose a category.');
    } else if (!Number.isFinite(cents) || cents <= 0) {
      this.error.set('Enter a monthly limit above zero.');
    } else {
      this.error.set(null);
      this.save.emit({ categoryId: Number(category.value), amount: cents });
      amount.value = '';
    }
  }
}
