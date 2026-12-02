import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { EMPTY, catchError } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { EuroPipe } from '../euro.pipe';
import { FinanceCategoryChartComponent } from '../finance-category-chart/finance-category-chart';
import { FinanceMonthlyChartComponent } from '../finance-monthly-chart/finance-monthly-chart';
import { FinanceTransactionsComponent } from '../finance-transactions/finance-transactions';
import { formatMonth, formatPercent } from '../finance.format';
import { FinanceRepository } from '../finance.repository';
import { monthlyTotals, savingsRate } from '../finance.stats';

@Component({
  selector: 'app-finance-page',
  imports: [
    EuroPipe,
    FinanceCategoryChartComponent,
    FinanceMonthlyChartComponent,
    FinanceTransactionsComponent,
  ],
  templateUrl: './finance-page.html',
  styles: `
    .finance-toolbar {
      margin-bottom: 1.25rem;
      max-width: 260px;
    }

    .finance-charts {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 420px), 1fr));
      gap: 1.25rem;
      margin-top: 2.5rem;
    }
  `,
})
export class FinancePageComponent {
  private readonly repository = inject(FinanceRepository);

  protected readonly isDemo = environment.financeMode === 'demo';
  protected readonly failed = signal(false);

  /** All finance data; undefined while loading or after an error. */
  protected readonly data = toSignal(
    this.repository.load().pipe(
      catchError(() => {
        this.failed.set(true);
        return EMPTY;
      }),
    ),
  );

  /** Selected month as 'YYYY-MM', or null for the whole period. */
  protected readonly period = signal<string | null>(null);

  /** Totals of every month, independent of the selected period. */
  protected readonly allMonths = computed(() => monthlyTotals(this.data()?.transactions ?? []));

  protected readonly periodOptions = computed(() =>
    this.allMonths().map(({ month }) => ({ value: month, label: formatMonth(month) })),
  );

  protected readonly transactions = computed(() => {
    const all = this.data()?.transactions ?? [];
    const period = this.period();
    return period ? all.filter((transaction) => transaction.date.startsWith(period)) : all;
  });

  protected readonly months = computed(() => monthlyTotals(this.transactions()));

  protected readonly summary = computed(() => {
    const income = this.months().reduce((sum, month) => sum + month.income, 0);
    const expense = this.months().reduce((sum, month) => sum + month.expense, 0);
    const rate = savingsRate(income, expense);
    return {
      income,
      expense,
      balance: income - expense,
      savingsRate: rate === null ? '–' : formatPercent(rate),
    };
  });

  protected selectPeriod(value: string | null): void {
    this.period.set(value || null);
  }
}
