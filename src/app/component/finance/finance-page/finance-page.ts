import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { EMPTY, catchError } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { EuroPipe } from '../euro.pipe';
import { FinanceRepository } from '../finance.repository';
import { monthlyTotals, savingsRate } from '../finance.stats';
import { FinanceTransactionsComponent } from '../finance-transactions/finance-transactions';

const MONTH_LABEL = new Intl.DateTimeFormat('de-AT', { month: 'long', year: 'numeric' });
const PERCENT = new Intl.NumberFormat('de-AT', { style: 'percent', maximumFractionDigits: 1 });

@Component({
  selector: 'app-finance-page',
  imports: [EuroPipe, FinanceTransactionsComponent],
  templateUrl: './finance-page.html',
  styles: `
    .finance-toolbar {
      margin-bottom: 1.25rem;
      max-width: 260px;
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

  protected readonly periodOptions = computed(() =>
    monthlyTotals(this.data()?.transactions ?? []).map(({ month }) => ({
      value: month,
      label: monthLabel(month),
    })),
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
      savingsRate: rate === null ? '–' : PERCENT.format(rate),
    };
  });

  protected selectPeriod(value: string): void {
    this.period.set(value || null);
  }
}

/** '2026-03' -> 'März 2026'. Built from local date parts, so no time zone shift. */
function monthLabel(month: string): string {
  const [year, monthIndex] = month.split('-').map(Number);
  return MONTH_LABEL.format(new Date(year, monthIndex - 1, 1));
}
