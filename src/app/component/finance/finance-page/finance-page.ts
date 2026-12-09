import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { BehaviorSubject, EMPTY, Observable, catchError, map, switchMap } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { EuroPipe } from '../euro.pipe';
import { FinanceBalanceChartComponent } from '../finance-balance-chart/finance-balance-chart';
import { BudgetSave, FinanceBudgetsComponent } from '../finance-budgets/finance-budgets';
import { FinanceImportComponent } from '../finance-import/finance-import';
import {
  FinanceTransactionFormComponent,
  TransactionSave,
} from '../finance-transaction-form/finance-transaction-form';
import { FinanceCalendarComponent } from '../finance-calendar/finance-calendar';
import { FinanceCategoryChartComponent } from '../finance-category-chart/finance-category-chart';
import { FinanceMonthlyChartComponent } from '../finance-monthly-chart/finance-monthly-chart';
import { FinanceRecurringComponent } from '../finance-recurring/finance-recurring';
import { FinanceSankeyComponent } from '../finance-sankey/finance-sankey';
import { FinanceTransactionsComponent } from '../finance-transactions/finance-transactions';
import { MONTH_NAMES, formatCents, formatMonth, formatPercent } from '../finance.format';
import { CategoryRuleDraft, Transaction, TransactionDraft } from '../finance.model';
import { change, comparisonPeriods, periodTotals } from '../finance.periods';
import { FinanceRepository } from '../finance.repository';
import { monthlyTotals, savingsRate, withoutValuations } from '../finance.stats';

@Component({
  selector: 'app-finance-page',
  imports: [
    EuroPipe,
    FinanceBalanceChartComponent,
    FinanceBudgetsComponent,
    FinanceCalendarComponent,
    FinanceImportComponent,
    FinanceTransactionFormComponent,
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

    .finance-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 0.6rem;
      margin-bottom: 1.25rem;
    }

    .finance-editor {
      margin-bottom: 1.5rem;
    }

    .finance-notice {
      margin: 0 0 1.25rem;
    }

    .stat-delta {
      display: block;
      margin-top: 0.2rem;
      color: var(--muted);
      font-size: 0.8rem;
      font-variant-numeric: tabular-nums;
    }

    .stat-delta[data-trend='good'] {
      color: var(--gold);
    }

    .stat-delta[data-trend='bad'] {
      color: var(--accent-ink);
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
  /** Read-only data (the demo) shows no edit controls at all. */
  protected readonly writable = this.repository.writable;
  protected readonly failed = signal(false);

  private readonly reloads = new BehaviorSubject<void>(undefined);

  /** All finance data; undefined while loading or after an error. Kept while reloading. */
  protected readonly data = toSignal(
    this.reloads.pipe(
      switchMap(() =>
        this.repository.load().pipe(
          catchError(() => {
            this.failed.set(true);
            return EMPTY;
          }),
        ),
      ),
    ),
  );

  /** The transaction in the form: 'new' for an empty form, null when the form is closed. */
  protected readonly editing = signal<Transaction | 'new' | null>(null);
  protected readonly importing = signal(false);
  /** A save is running; the forms disable their buttons meanwhile. */
  protected readonly busy = signal(false);
  protected readonly notice = signal<string | null>(null);
  protected readonly actionError = signal<string | null>(null);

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

  /**
   * Transactions for income, expenses and the charts about them: without price changes of
   * securities, which only count in the balances.
   */
  protected readonly flows = computed(() => {
    const data = this.data();
    return data ? withoutValuations(data.transactions, data.categories) : [];
  });

  /** Totals of every month, independent of the selected period. */
  protected readonly allMonths = computed(() => monthlyTotals(this.flows()));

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

  /** The flows of the selected period. */
  protected readonly transactions = computed(() => inPeriod(this.flows(), this.period()));

  /** Every transaction of the selected period, price changes included, for the list. */
  protected readonly listed = computed(() =>
    inPeriod(this.data()?.transactions ?? [], this.period()),
  );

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

  /** Changes against earlier periods, shown below the key figures. */
  protected readonly comparisons = computed(() => {
    const current = periodTotals(this.months(), null);
    return comparisonPeriods(this.period(), this.allMonths()).map((period) => {
      const earlier = periodTotals(this.allMonths(), period);
      const label = period.length === 7 ? formatMonth(period) : period;
      return {
        period,
        income: describeChange(change(current.income, earlier.income), label, 'up'),
        expense: describeChange(change(current.expense, earlier.expense), label, 'down'),
        balance: describeChange(change(current.balance, earlier.balance), label, 'up'),
      };
    });
  });

  protected openForm(transaction: Transaction | 'new'): void {
    this.importing.set(false);
    this.actionError.set(null);
    this.editing.set(transaction);
  }

  protected closeForm(): void {
    this.editing.set(null);
  }

  protected openImport(): void {
    this.editing.set(null);
    this.actionError.set(null);
    this.importing.set(true);
  }

  protected saveTransaction({ id, draft }: TransactionSave): void {
    const request =
      id === null
        ? this.repository.createTransaction(draft)
        : this.repository.updateTransaction({ ...draft, id });
    this.run(request, id === null ? 'Transaction added.' : 'Transaction saved.', () =>
      this.editing.set(null),
    );
  }

  protected deleteTransaction(id: number): void {
    this.run(this.repository.deleteTransaction(id), 'Transaction deleted.', () =>
      this.editing.set(null),
    );
  }

  protected importTransactions(drafts: TransactionDraft[]): void {
    const count = `${drafts.length} ${drafts.length === 1 ? 'transaction' : 'transactions'}`;
    this.run(this.repository.importTransactions(drafts), `Imported ${count}.`, () =>
      this.importing.set(false),
    );
  }

  protected addRule(draft: CategoryRuleDraft): void {
    this.run(this.repository.createRule(draft), null);
  }

  protected deleteRule(id: number): void {
    this.run(this.repository.deleteRule(id), null);
  }

  protected saveBudget({ categoryId, amount }: BudgetSave): void {
    this.run(this.repository.saveBudget(categoryId, amount), null);
  }

  protected deleteBudget(categoryId: number): void {
    this.run(this.repository.deleteBudget(categoryId), null);
  }

  /** Sends a change, then loads all data again so every chart includes it. */
  private run(request: Observable<unknown>, notice: string | null, done?: () => void): void {
    this.busy.set(true);
    this.actionError.set(null);
    this.notice.set(null);
    request.subscribe({
      complete: () => {
        this.busy.set(false);
        this.notice.set(notice);
        done?.();
        this.reloads.next();
      },
      error: () => {
        this.busy.set(false);
        this.actionError.set('Saving failed. Please try again.');
      },
    });
  }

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

export interface ChangeText {
  text: string;
  /** Whether the change is welcome: more income, fewer expenses. */
  trend: 'good' | 'bad' | 'same';
}

/** E.g. "+€120.00 (+12%) vs February 2026"; `better` says which direction is good. */
export function describeChange(
  { amount, ratio }: { amount: number; ratio: number | null },
  label: string,
  better: 'up' | 'down',
): ChangeText {
  const sign = amount > 0 ? '+' : amount < 0 ? '−' : '±';
  const percent =
    ratio === null || amount === 0 ? '' : ` (${sign}${formatPercent(Math.abs(ratio))})`;
  const trend = amount === 0 ? 'same' : amount > 0 === (better === 'up') ? 'good' : 'bad';
  return { text: `${sign}${formatCents(Math.abs(amount))}${percent} vs ${label}`, trend };
}

/** The transactions of a year ('YYYY') or month ('YYYY-MM'); all for no period. */
function inPeriod(transactions: Transaction[], period: string | null): Transaction[] {
  return period
    ? transactions.filter((transaction) => transaction.date.startsWith(period))
    : transactions;
}

/** A year ('2026') or month ('2026-03') from the URL; anything else means the whole period. */
export function parsePeriod(value: string | null): string | null {
  return value && /^\d{4}(-(0[1-9]|1[0-2]))?$/.test(value) ? value : null;
}
