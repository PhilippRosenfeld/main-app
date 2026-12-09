import { Component, computed, input, linkedSignal, output } from '@angular/core';
import { EuroPipe } from '../euro.pipe';
import { MONTH_NAMES, formatCents, formatDate, formatMonth } from '../finance.format';
import { Cents, IsoDate, Transaction } from '../finance.model';
import { dailyExpenses } from '../finance.stats';

interface Day {
  date: IsoDate;
  amount: Cents;
  /** 0 for no expenses, 1 to 4 from low to high. */
  level: number;
  label: string;
}

/**
 * Splits amounts into four levels at their quartiles, so a few very expensive days
 * do not turn every other day pale. Returns a function from amount to level 0-4.
 */
export function expenseLevels(amounts: Cents[]): (amount: Cents) => number {
  const sorted = amounts.filter((amount) => amount > 0).sort((a, b) => a - b);
  const quartile = (q: number) => sorted[Math.floor((sorted.length - 1) * q)] ?? 0;
  const limits = [quartile(0.25), quartile(0.5), quartile(0.75)];
  return (amount) => (amount <= 0 ? 0 : 1 + limits.filter((limit) => amount > limit).length);
}

/** Expenses per day of one year, like a contribution calendar. The month labels select a month. */
@Component({
  selector: 'app-finance-calendar',
  imports: [EuroPipe],
  templateUrl: './finance-calendar.html',
  styleUrl: './finance-calendar.css',
})
export class FinanceCalendarComponent {
  readonly transactions = input.required<Transaction[]>();
  /** Selected period ('YYYY' or 'YYYY-MM'); days outside it are dimmed. */
  readonly selected = input<string | null>(null);
  readonly selectedChange = output<string | null>();

  protected readonly years = computed(() =>
    [...new Set(this.transactions().map((t) => Number(t.date.slice(0, 4))))].sort(),
  );

  /** Follows the selected period's year, otherwise the latest year; can be changed by hand. */
  protected readonly year = linkedSignal(() => {
    const selected = this.selected();
    return selected ? Number(selected.slice(0, 4)) : (this.years().at(-1) ?? 0);
  });

  private readonly expenses = computed(() => dailyExpenses(this.transactions()));

  /** Empty cells before 1 January, so every column starts on a Monday. */
  protected readonly offset = computed(() => (new Date(this.year(), 0, 1).getDay() + 6) % 7);
  protected readonly blanks = computed(() => Array.from({ length: this.offset() }));

  protected readonly days = computed<Day[]>(() => {
    const year = this.year();
    const expenses = this.expenses();
    const days: Day[] = [];
    for (let date = new Date(year, 0, 1); date.getFullYear() === year;) {
      const iso = `${year}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
      const amount = expenses.get(iso) ?? 0;
      days.push({ date: iso, amount, level: 0, label: '' });
      date = new Date(year, date.getMonth(), date.getDate() + 1);
    }
    const level = expenseLevels(days.map((day) => day.amount));
    return days.map((day) => ({
      ...day,
      level: level(day.amount),
      label: `${formatDate(day.date)}: ${day.amount ? formatCents(day.amount) : 'no expenses'}`,
    }));
  });

  /** Grid column (1-based) of each month's first week, for the labels above the grid. */
  protected readonly monthColumns = computed(() =>
    MONTH_NAMES.map((name, month) => {
      const value = `${this.year()}-${pad(month + 1)}`;
      const dayOfYear = this.days().findIndex((day) => day.date.startsWith(value));
      return {
        name,
        value,
        label: formatMonth(value),
        column: Math.floor((this.offset() + dayOfYear) / 7) + 1,
      };
    }),
  );

  protected readonly summary = computed(() => {
    const days = this.days();
    const total = days.reduce((sum, day) => sum + day.amount, 0);
    const busiest = days.reduce((max, day) => (day.amount > max.amount ? day : max), days[0]);
    return { total, busiest: busiest?.amount ? busiest : null };
  });

  protected selectYear(year: number): void {
    this.year.set(year);
  }

  /** Selects a month; choosing it again goes back to its whole year. */
  protected toggleMonth(month: string): void {
    this.selectedChange.emit(month === this.selected() ? month.slice(0, 4) : month);
  }

  protected isDimmed(date: IsoDate): boolean {
    const selected = this.selected();
    return selected !== null && !date.startsWith(selected);
  }

  protected readonly formatDate = formatDate;
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}
