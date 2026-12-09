import {
  Component,
  ElementRef,
  OnDestroy,
  afterNextRender,
  effect,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core';
import Chart from 'chart.js/auto';
import { ThemeService } from '../../../service/theme.service';
import { createChart, cssToken, tooltipStyle, withAlpha } from '../finance-chart';
import { EuroPipe } from '../euro.pipe';
import { formatCents, formatCentsRounded, formatMonth } from '../finance.format';
import { MonthTotal } from '../finance.stats';

/** Bar colors per month: months outside the selected year or month are dimmed. */
export function barColors(months: MonthTotal[], selected: string | null, color: string): string[] {
  return months.map(({ month }) =>
    selected === null || month.startsWith(selected) ? color : withAlpha(color, 0.3),
  );
}

/** Income and expenses per month as bars. Clicking a month selects it as the period. */
@Component({
  selector: 'app-finance-monthly-chart',
  imports: [EuroPipe],
  templateUrl: './finance-monthly-chart.html',
})
export class FinanceMonthlyChartComponent implements OnDestroy {
  readonly months = input.required<MonthTotal[]>();
  /** Selected period ('YYYY' or 'YYYY-MM'); months outside it are dimmed. */
  readonly selected = input<string | null>(null);
  readonly selectedChange = output<string | null>();

  protected readonly formatMonth = formatMonth;

  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly theme = inject(ThemeService);
  private chart?: Chart<'bar'>;

  constructor() {
    afterNextRender(() => {
      this.chart = createChart(this.canvas().nativeElement, {
        type: 'bar',
        data: { labels: [], datasets: [] },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          interaction: { mode: 'index', intersect: false },
          onClick: (_event, elements) => this.toggleMonth(elements[0]?.index),
          onHover: (event, elements) => {
            const target = event.native?.target as HTMLElement | undefined;
            if (target) target.style.cursor = elements.length ? 'pointer' : 'default';
          },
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

  private toggleMonth(index: number | undefined): void {
    if (index === undefined) return;
    const month = this.months()[index].month;
    // Choosing the selected month again goes back to its whole year.
    this.selectedChange.emit(month === this.selected() ? month.slice(0, 4) : month);
  }

  private render(): void {
    // Read every signal before the early return, so the effect re-runs when any of them changes.
    const months = this.months();
    const selected = this.selected();
    this.theme.resolved();
    this.theme.style();

    const chart = this.chart;
    if (!chart) return;

    const colors = (token: string) => barColors(months, selected, cssToken(token));
    const bar = { borderRadius: 1, maxBarThickness: 26 };

    chart.data.labels = months.map(({ month }) => formatMonth(month, 'short'));
    chart.data.datasets = [
      {
        ...bar,
        label: 'Income',
        data: months.map((m) => m.income),
        backgroundColor: colors('--gold'),
      },
      {
        ...bar,
        label: 'Expenses',
        data: months.map((m) => m.expense),
        backgroundColor: colors('--accent-ink'),
      },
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
