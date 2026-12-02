import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { EMPTY, catchError, map } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { EuroPipe } from '../euro.pipe';
import { FinanceCalendarComponent } from '../finance-calendar/finance-calendar';
import { FinanceCategoryChartComponent } from '../finance-category-chart/finance-category-chart';
import { FinanceMonthlyChartComponent } from '../finance-monthly-chart/finance-monthly-chart';
import { FinanceRecurringComponent } from '../finance-recurring/finance-recurring';
import { FinanceSankeyComponent } from '../finance-sankey/finance-sankey';
import { FinanceTransactionsComponent } from '../finance-transactions/finance-transactions';
import { MONTH_NAMES, formatMonth, formatPercent } from '../finance.format';
import { FinanceRepository } from '../finance.repository';
import { monthlyTotals, savingsRate } from '../finance.stats';

@Component({
  selector: 'app-finance-page',
  imports: [
    EuroPipe,
    FinanceCalendarComponent,
    FinanceCategoryChartComponent,
    FinanceMonthlyChartComponent,
    FinanceRecurringComponent,
    FinanceSankeyComponent,
    FinanceTransactionsComponent,
  ],
  templateUrl: './finance-page.html',
  styles: `
    .finance-toolbar {
      display: grid;
      gap: 0.6rem;
      margin-bottom: 1.25rem;
    }

    .period-row {
      display: flex;
      flex-wrap: wrap;
      gap: 0.4rem;
    }

    .period-months .chip {
      padding: 0 0.55rem;
    }

    .period-months .chip:disabled {
      opacity: 0.35;
      cursor: default;
    }

    .finance-charts {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 420px), 1fr));
      gap: 1.25rem;
      margin-top: 2.5rem;
    }

    .finance-wide {
      display: grid;
      /* minmax(0, …) lets wide content such as the calendar scroll instead of widening the page. */
      grid-template-columns: minmax(0, 1fr);
      gap: 1.25rem;
      margin-top: 1.25rem;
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

  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  /**
   * Selected year ('YYYY') or month ('YYYY-MM'), or null for the whole period. Kept in the
   * URL (?period=2026-03), so a reload keeps it and a link can point to one month.
   */
  protected readonly period = toSignal(
    this.route.queryParamMap.pipe(map((params) => parsePeriod(params.get('period')))),
    { requireSync: true },
  );

  /** Totals of every month, independent of the selected period. */
  protected readonly allMonths = computed(() => monthlyTotals(this.data()?.transactions ?? []));

  protected readonly years = computed(() => [
    ...new Set(this.allMonths().map(({ month }) => month.slice(0, 4))),
  ]);

  protected readonly selectedYear = computed(() => this.period()?.slice(0, 4) ?? null);

  /** The twelve months of the selected year; months without transactions cannot be chosen. */
  protected readonly monthOptions = computed(() => {
    const year = this.selectedYear();
    if (!year) return [];
    const withData = new Set(this.allMonths().map(({ month }) => month));
    return MONTH_NAMES.map((name, index) => {
      const value = `${year}-${String(index + 1).padStart(2, '0')}`;
      return { value, name, label: formatMonth(value), hasData: withData.has(value) };
    });
  });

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
    // replaceUrl: switching periods should not fill the browser history.
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { period: value || null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  /** Selects a month; choosing it again goes back to its whole year. */
  protected toggleMonth(month: string): void {
    this.selectPeriod(month === this.period() ? month.slice(0, 4) : month);
  }
}

/** A year ('2026') or month ('2026-03') from the URL; anything else means the whole period. */
export function parsePeriod(value: string | null): string | null {
  return value && /^\d{4}(-(0[1-9]|1[0-2]))?$/.test(value) ? value : null;
}
