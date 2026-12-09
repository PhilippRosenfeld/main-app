import {
  Component,
  ElementRef,
  OnDestroy,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  viewChild,
} from '@angular/core';
import Chart from 'chart.js/auto';
import { ThemeService } from '../../../service/theme.service';
import { EuroPipe } from '../euro.pipe';
import { createChart, cssToken, slicePalette, tooltipStyle } from '../finance-chart';
import { balanceHistory } from '../finance.balances';
import { formatCents, formatCentsRounded, formatMonth } from '../finance.format';
import { Account, Transaction } from '../finance.model';

/**
 * Slice colors for the account lines (1-based, see --slice-1 …): red, lilac, pink, purple,
 * mauve and wine. Left out are the light first color, which is close to the net worth line,
 * and the two greys, which are hard to tell apart.
 */
const ACCOUNT_SLICES = [2, 3, 5, 6, 7, 9];

/**
 * Straight lines from month to month: a curve would overshoot between two points and show
 * balances that were never reached.
 */
export const LINE_STYLE = { pointRadius: 0, pointHoverRadius: 3, tension: 0, borderWidth: 1.5 };

/** One distinct color per account line, repeating only beyond six accounts. */
export function accountColors(count: number, palette: string[]): string[] {
  return Array.from(
    { length: count },
    (_, index) => palette[ACCOUNT_SLICES[index % ACCOUNT_SLICES.length] - 1],
  );
}

/** Net worth and the balance of each account at the end of every month. */
@Component({
  selector: 'app-finance-balance-chart',
  imports: [EuroPipe],
  templateUrl: './finance-balance-chart.html',
})
export class FinanceBalanceChartComponent implements OnDestroy {
  readonly accounts = input.required<Account[]>();
  readonly transactions = input.required<Transaction[]>();
  /** Selected period; the figure in the heading is the balance at its end. */
  readonly period = input<string | null>(null);

  protected readonly formatMonth = formatMonth;
  protected readonly history = computed(() => balanceHistory(this.accounts(), this.transactions()));

  /** The last month of the selected period, or of all data. */
  protected readonly current = computed(() => {
    const period = this.period();
    const history = this.history();
    return (
      [...history].reverse().find((point) => period === null || point.month.startsWith(period)) ??
      history.at(-1) ??
      null
    );
  });

  /** Accounts with their line color. */
  protected readonly series = computed(() => {
    this.theme.resolved();
    this.theme.style();
    const colors = accountColors(this.accounts().length, slicePalette());
    return this.accounts().map((account, index) => ({ account, color: colors[index] }));
  });

  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly theme = inject(ThemeService);
  private chart?: Chart<'line'>;

  constructor() {
    afterNextRender(() => {
      this.chart = createChart(this.canvas().nativeElement, {
        type: 'line',
        data: { labels: [], datasets: [] },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          interaction: { mode: 'index', intersect: false },
          scales: {
            x: {
              grid: { display: false },
              border: { display: false },
              ticks: { maxRotation: 0, autoSkipPadding: 8 },
            },
            y: {
              border: { display: false },
              ticks: { maxTicksLimit: 6, callback: (value) => formatCentsRounded(Number(value)) },
            },
          },
          plugins: {
            legend: { display: false },
            tooltip: {
              callbacks: {
                label: (item) => `${item.dataset.label}: ${formatCents(item.parsed.y ?? 0)}`,
              },
            },
          },
        },
      });
      this.render();
    });

    effect(() => this.render());
  }

  ngOnDestroy(): void {
    this.chart?.destroy();
  }

  private render(): void {
    const history = this.history();
    const series = this.series();

    const chart = this.chart;
    if (!chart) return;

    chart.data.labels = history.map(({ month }) => formatMonth(month, 'short'));
    chart.data.datasets = [
      {
        ...LINE_STYLE,
        label: 'Net worth',
        data: history.map((point) => point.total),
        borderColor: cssToken('--gold'),
        backgroundColor: cssToken('--gold'),
        borderWidth: 2.5,
      },
      ...series.map(({ account, color }) => ({
        ...LINE_STYLE,
        label: account.name,
        data: history.map((point) => point.byAccount.get(account.id) ?? 0),
        borderColor: color,
        backgroundColor: color,
        borderDash: [4, 3],
      })),
    ];

    const ticks = { color: cssToken('--muted'), font: { family: cssToken('--font-num') } };
    const scales = chart.options.scales!;
    scales['x']!.ticks = { ...scales['x']!.ticks, ...ticks };
    scales['y']!.ticks = { ...scales['y']!.ticks, ...ticks };
    scales['y']!.grid = { color: cssToken('--rule') };
    Object.assign(chart.options.plugins!.tooltip!, tooltipStyle());

    chart.update('none');
  }
}
