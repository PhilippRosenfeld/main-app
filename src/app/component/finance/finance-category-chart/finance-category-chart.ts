import {
  Component,
  ElementRef,
  OnDestroy,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import Chart from 'chart.js/auto';
import { ThemeService } from '../../../service/theme.service';
import { EuroPipe } from '../euro.pipe';
import { chartPalette, createChart, cssToken, tooltipStyle } from '../finance-chart';
import { formatCents, formatPercent } from '../finance.format';
import { Category, Transaction } from '../finance.model';
import { categorySlices, totalsByCategory } from '../finance.stats';

/**
 * Expenses per category as a doughnut. Clicking a category with subcategories
 * shows its subcategories; "Back" returns to the level above.
 */
@Component({
  selector: 'app-finance-category-chart',
  imports: [EuroPipe],
  templateUrl: './finance-category-chart.html',
  styleUrl: './finance-category-chart.css',
})
export class FinanceCategoryChartComponent implements OnDestroy {
  readonly transactions = input.required<Transaction[]>();
  readonly categories = input.required<Category[]>();

  /** Category whose subcategories are shown; null for the top level. */
  protected readonly parentId = signal<number | null>(null);

  protected readonly parent = computed(() =>
    this.categories().find((category) => category.id === this.parentId()),
  );

  protected readonly slices = computed(() => {
    const totals = totalsByCategory(this.transactions(), this.categories());
    const slices = categorySlices(totals, this.categories(), this.parentId());
    const total = slices.reduce((sum, slice) => sum + slice.total, 0);
    return slices.map((slice) => ({ ...slice, share: formatPercent(slice.total / total) }));
  });

  /** One color per slice, recomputed when the style or theme changes. */
  protected readonly colors = computed(() => {
    this.theme.resolved();
    this.theme.style();
    const palette = chartPalette();
    return this.slices().map((_, index) => palette[index % palette.length]);
  });

  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly theme = inject(ThemeService);
  private chart?: Chart<'doughnut'>;

  constructor() {
    afterNextRender(() => {
      this.chart = createChart(this.canvas().nativeElement, {
        type: 'doughnut',
        data: { labels: [], datasets: [] },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          cutout: '62%',
          onClick: (_event, elements) => {
            const slice = this.slices()[elements[0]?.index ?? -1];
            if (slice) this.drillInto(slice.drillId);
          },
          onHover: (event, elements) => {
            const target = event.native?.target as HTMLElement | undefined;
            const slice = this.slices()[elements[0]?.index ?? -1];
            if (target) target.style.cursor = slice?.drillId ? 'pointer' : 'default';
          },
          plugins: {
            legend: { display: false },
            tooltip: {
              callbacks: { label: (item) => ` ${formatCents(Number(item.raw))}` },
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

  protected drillInto(categoryId: number | null): void {
    if (categoryId !== null) this.parentId.set(categoryId);
  }

  protected back(): void {
    this.parentId.set(this.parent()?.parentId ?? null);
  }

  private render(): void {
    // Read every signal before the early return, so the effect re-runs when any of them changes.
    const slices = this.slices();
    const colors = this.colors();

    const chart = this.chart;
    if (!chart) return;

    chart.data.labels = slices.map((slice) => slice.name);
    chart.data.datasets = [
      {
        data: slices.map((slice) => slice.total),
        backgroundColor: colors,
        borderColor: cssToken('--surface'),
        borderWidth: 2,
        hoverOffset: 6,
      },
    ];
    Object.assign(chart.options.plugins!.tooltip!, tooltipStyle());
    chart.update();
  }
}
