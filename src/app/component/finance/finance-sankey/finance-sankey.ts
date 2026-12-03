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
import { Flow, SankeyController } from 'chartjs-chart-sankey';
import { ThemeService } from '../../../service/theme.service';
import { EuroPipe } from '../euro.pipe';
import { createChart, cssToken, tooltipStyle, withAlpha } from '../finance-chart';
import { formatCents } from '../finance.format';
import { Category, Transaction } from '../finance.model';
import {
  SANKEY_BUDGET,
  SANKEY_DEFICIT,
  SANKEY_LEFT_OVER,
  SANKEY_UNCATEGORIZED,
  SANKEY_UNCATEGORIZED_INCOME,
  SankeyFlow,
  sankeyFlows,
} from '../finance.sankey';

Chart.register(SankeyController, Flow);

/** Color token of a node: income gold, expenses red, the budget neutral, savings green. */
export function nodeColorToken(key: string, kinds: Map<string, Category['kind']>): string {
  if (key === SANKEY_BUDGET) return '--muted';
  if (key === SANKEY_LEFT_OVER) return '--chart-3';
  if (key === SANKEY_DEFICIT || key === SANKEY_UNCATEGORIZED_INCOME) return '--gold';
  if (key === SANKEY_UNCATEGORIZED) return '--accent-ink';
  return kinds.get(key) === 'income' ? '--gold' : '--accent-ink';
}

/**
 * Which nodes get a label: those carrying at least 2% of the income. Labels of smaller
 * nodes would overlap; their amounts stay in the tooltip.
 */
export function labelledNodes(flows: SankeyFlow[]): (node: { in: number; out: number }) => boolean {
  const volume = flows.filter((f) => f.to === SANKEY_BUDGET).reduce((sum, f) => sum + f.flow, 0);
  return (node) => Math.max(node.in, node.out) >= volume * 0.02;
}

/** Where the money of the selected period comes from and where it goes. */
@Component({
  selector: 'app-finance-sankey',
  imports: [EuroPipe],
  templateUrl: './finance-sankey.html',
  styles: `
    .sankey-wrap {
      height: 460px;
    }
  `,
})
export class FinanceSankeyComponent implements OnDestroy {
  readonly transactions = input.required<Transaction[]>();
  readonly categories = input.required<Category[]>();

  protected readonly flows = computed(() => sankeyFlows(this.transactions(), this.categories()));

  /** Display names for the node keys used by the flows. */
  protected readonly labels = computed(() => {
    const labels: Record<string, string> = {
      [SANKEY_BUDGET]: 'Budget',
      [SANKEY_LEFT_OVER]: 'Left over',
      [SANKEY_DEFICIT]: 'From reserves',
      [SANKEY_UNCATEGORIZED]: 'Uncategorized',
      // Not "Other income": that name is taken by a category, and two nodes would look alike.
      [SANKEY_UNCATEGORIZED_INCOME]: 'Uncategorized',
    };
    for (const category of this.categories()) {
      labels[`cat:${category.id}`] = category.name;
    }
    return labels;
  });

  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly theme = inject(ThemeService);
  private chart?: Chart<'sankey'>;

  constructor() {
    afterNextRender(() => {
      this.chart = createChart(this.canvas().nativeElement, {
        type: 'sankey',
        data: { datasets: [] },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { display: false },
            tooltip: {
              callbacks: {
                title: () => '',
                label: (item) => {
                  const { from, to, flow } = this.flows()[item.dataIndex];
                  const labels = this.labels();
                  return `${labels[from] ?? from} → ${labels[to] ?? to}: ${formatCents(flow)}`;
                },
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
    // Read every signal before the early return, so the effect re-runs when any of them changes.
    const flows = this.flows();
    const labels = this.labels();
    const kinds = new Map(
      this.categories().map((category) => [`cat:${category.id}`, category.kind]),
    );
    this.theme.resolved();
    this.theme.style();

    const chart = this.chart;
    if (!chart) return;

    const labelled = labelledNodes(flows);
    const colorOf = (key: string) => cssToken(nodeColorToken(key, kinds));

    chart.data.datasets = [
      {
        data: flows,
        parsing: { from: 'from', to: 'to', flow: 'flow' },
        labels,
        colorFrom: (context) => withAlpha(colorOf(context.raw.from), 0.75),
        colorTo: (context) => withAlpha(colorOf(context.raw.to), 0.75),
        colorMode: 'gradient',
        alpha: 0.55,
        color: cssToken('--text'),
        font: { family: cssToken('--font-ui'), size: 12 },
        nodeLabels: { display: labelled },
        borderWidth: 0,
        nodeWidth: 8,
        nodePadding: 14,
        size: 'max',
      },
    ];
    Object.assign(chart.options.plugins!.tooltip!, tooltipStyle());
    chart.update();
  }
}
