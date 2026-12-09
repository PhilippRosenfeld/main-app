import { Component, computed, input, signal } from '@angular/core';
import { EuroPipe } from '../euro.pipe';
import { formatCents, formatDate } from '../finance.format';
import { Category, IsoDate, Transaction } from '../finance.model';
import { addMonths } from '../finance.dates';
import { RecurringPayment, recurringPayments } from '../finance.recurring';

interface Arc {
  key: string;
  path: string;
  color: string;
  width: number;
  upcoming: boolean;
  /** Half the arc's width; larger arcs are drawn first, so smaller ones stay on top. */
  radius: number;
  /** Start and end on the time axis, and the arc's highest point, in SVG units. */
  start: number;
  end: number;
  apex: { x: number; y: number };
  tooltip: ArcTooltip;
}

interface ArcTooltip {
  title: string;
  /** Date and amount of the payment the arc leads to, or the expected next one. */
  summary: string;
  notes: string | null;
  detail: string;
}

/** Size of the arc diagram in SVG units; it scales with the panel width. */
const WIDTH = 1000;
const BASELINE = 170;
const MAX_ARC_HEIGHT = 150;
const PADDING = 12;
/** Room below the axis for the year labels. */
const HEIGHT = BASELINE + 26;

const INTERVAL_NAMES: Record<number, string> = {
  1: 'Monthly',
  2: 'Every 2 months',
  3: 'Quarterly',
  4: 'Every 4 months',
  6: 'Half-yearly',
  12: 'Yearly',
};

/** Color token per interval; other intervals use --muted. */
const INTERVAL_COLORS: Record<number, string> = {
  1: 'var(--gold)',
  3: 'var(--accent-ink)',
  12: 'var(--chart-3)',
};

export function intervalName(payment: RecurringPayment): string {
  if (payment.intervalMonths !== null) return INTERVAL_NAMES[payment.intervalMonths];
  return payment.dates.length === 1 ? 'Once so far' : 'Irregular';
}

/**
 * Recurring expenses as a list and as an arc diagram: every arc joins two consecutive
 * payments, so its width shows the interval and long arcs stand out as rare, large costs.
 */
@Component({
  selector: 'app-finance-recurring',
  imports: [EuroPipe],
  templateUrl: './finance-recurring.html',
  styleUrl: './finance-recurring.css',
})
export class FinanceRecurringComponent {
  readonly transactions = input.required<Transaction[]>();
  readonly categories = input.required<Category[]>();

  /** Payment whose arcs are highlighted, chosen in the list. */
  protected readonly highlighted = signal<string | null>(null);

  /** Time span shown in the diagram and the list: 'recent' (twelve months), a year, or 'all'. */
  protected readonly window = signal('recent');

  /** Arc under the pointer and where to show its tooltip, in pixels within the chart. */
  protected readonly hovered = signal<{ arc: Arc; x: number; y: number; flip: boolean } | null>(
    null,
  );

  private readonly all = computed(() => recurringPayments(this.transactions()));

  private readonly expenses = computed(() =>
    this.all()
      .filter((payment) => payment.kind === 'expense')
      .sort((a, b) => b.monthlyAmount - a.monthlyAmount),
  );

  protected readonly totals = computed(() => {
    const perMonth = (payments: RecurringPayment[]) =>
      payments
        // Ended payments no longer cost anything; irregular ones have no monthly amount.
        .filter((payment) => payment.intervalMonths !== null && !payment.ended)
        .reduce((sum, payment) => sum + payment.monthlyAmount, 0);
    return {
      expenses: perMonth(this.expenses()),
      income: perMonth(this.all().filter((payment) => payment.kind === 'income')),
    };
  });

  protected readonly categoryNames = computed(
    () => new Map(this.categories().map((category) => [category.id, category.name])),
  );

  protected readonly years = computed(() =>
    [...new Set(this.expenses().flatMap((p) => p.dates.map((date) => date.slice(0, 4))))].sort(),
  );

  /** Time axis of the chosen window. */
  private readonly range = computed(() => {
    const window = this.window();
    const paid = this.expenses()
      .flatMap((p) => p.dates)
      .sort();
    if (!paid.length) return null;
    if (window !== 'recent' && window !== 'all') {
      return { start: `${window}-01-01`, end: `${window}-12-31` };
    }
    // Two months after the latest payment leave room for the next expected monthly payments;
    // arcs to later ones are cut off, so they do not squeeze the past into a corner.
    const lastPaid = paid.at(-1)!;
    const end = addMonths(lastPaid, 2);
    return { start: window === 'all' ? paid[0] : addMonths(lastPaid, -12), end };
  });

  /** Arcs that reach into the window; the parts outside it are cut off at the edges. */
  protected readonly arcs = computed<Arc[]>(() => {
    const range = this.range();
    if (!range) return [];
    const x = scale(range.start, range.end);
    const maxAmount = Math.max(...this.expenses().map((p) => p.monthlyAmount), 1);

    const spans = this.expenses().flatMap((payment) => {
      const dates = payment.nextDate ? [...payment.dates, payment.nextDate] : payment.dates;
      return dates.slice(1).flatMap((date, index) => {
        const from = dates[index];
        if (date < range.start || from > range.end) return [];
        return [
          {
            payment,
            previous: payment.transactions[index],
            // Undefined for the dashed arc to the next expected payment.
            transaction: payment.transactions[index + 1] as Transaction | undefined,
            date,
            from: x(from),
            to: x(date),
          },
        ];
      });
    });
    const widest = Math.max(...spans.map((span) => span.to - span.from), 1);

    return spans
      .map(({ payment, previous, transaction, date, from, to }) => {
        const rx = (to - from) / 2;
        // Square root, so monthly arcs stay visible next to yearly ones.
        const ry = Math.max(2, Math.sqrt(rx / (widest / 2)) * MAX_ARC_HEIGHT);
        return {
          key: payment.key,
          path: `M ${from.toFixed(1)} ${BASELINE} A ${rx.toFixed(1)} ${ry.toFixed(1)} 0 0 1 ${to.toFixed(1)} ${BASELINE}`,
          color: INTERVAL_COLORS[payment.intervalMonths ?? 0] ?? 'var(--muted)',
          width: 1 + 3 * Math.sqrt(payment.monthlyAmount / maxAmount),
          upcoming: !transaction,
          radius: rx,
          start: from,
          end: to,
          apex: { x: from + rx, y: BASELINE - ry },
          tooltip: this.tooltip(payment, previous, transaction, date),
        };
      })
      .sort((a, b) => b.radius - a.radius);
  });

  /** Payments with at least one arc in the window. */
  protected readonly payments = computed(() => {
    const shown = new Set(this.arcs().map((arc) => arc.key));
    return this.expenses().filter((payment) => shown.has(payment.key));
  });

  /** Year boundaries on the time axis. */
  protected readonly yearMarks = computed(() => {
    const range = this.range();
    if (!range) return [];
    const x = scale(range.start, range.end);
    const years: { year: number; x: number }[] = [];
    for (
      let year = Number(range.start.slice(0, 4));
      year <= Number(range.end.slice(0, 4));
      year++
    ) {
      years.push({ year, x: Math.max(PADDING, x(`${year}-01-01`)) });
    }
    // Drop the label at the left edge when the next year starts right after it.
    return years.length > 1 && years[1].x - years[0].x < 60 ? years.slice(1) : years;
  });

  /** Short ticks at the start of every month. */
  protected readonly monthTicks = computed(() => {
    const range = this.range();
    if (!range) return [];
    const x = scale(range.start, range.end);
    const ticks: number[] = [];
    for (
      let month = `${range.start.slice(0, 7)}-01`;
      month <= range.end;
      month = addMonths(month, 1)
    ) {
      if (month >= range.start) ticks.push(x(month));
    }
    return ticks;
  });

  protected selectWindow(window: string): void {
    this.window.set(window);
    this.hovered.set(null);
  }

  protected toggleHighlight(key: string): void {
    this.highlighted.update((current) => (current === key ? null : key));
  }

  protected showTooltip(arc: Arc, event: PointerEvent): void {
    const chart = (event.target as Element).closest('.rec-chart');
    if (!chart) return;
    const bounds = chart.getBoundingClientRect();
    const x = event.clientX - bounds.left;
    this.hovered.set({ arc, x, y: event.clientY - bounds.top, flip: x > bounds.width / 2 });
  }

  protected hideTooltip(event: PointerEvent): void {
    // On touch screens the pointer leaves right after the tap; keep the tooltip until the next one.
    if (event.pointerType !== 'touch') this.hovered.set(null);
  }

  /** A tap outside the arcs closes the tooltip. */
  protected tapChart(event: PointerEvent): void {
    if (!(event.target as Element).classList.contains('rec-hit')) this.hovered.set(null);
  }

  /** Arcs in time order, for stepping through them with the keyboard. */
  private readonly timeline = computed(() =>
    [...this.arcs()].sort((a, b) => a.end - b.end || a.start - b.start),
  );

  /** What the tooltip says, for screen readers. */
  protected readonly announcement = computed(() => {
    const tooltip = this.hovered()?.arc.tooltip;
    return tooltip
      ? [tooltip.title, tooltip.summary, tooltip.notes, tooltip.detail].filter(Boolean).join('. ')
      : '';
  });

  /** The arrow keys step from arc to arc in time order, Home and End jump, Escape hides. */
  protected stepArcs(event: KeyboardEvent): void {
    const arcs = this.timeline();
    if (!arcs.length) return;
    const hovered = this.hovered();
    const current = hovered ? arcs.indexOf(hovered.arc) : -1;
    let next: number;
    switch (event.key) {
      case 'ArrowRight':
      case 'ArrowDown':
        next = Math.min(current + 1, arcs.length - 1);
        break;
      case 'ArrowLeft':
      case 'ArrowUp':
        next = current < 0 ? arcs.length - 1 : Math.max(current - 1, 0);
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = arcs.length - 1;
        break;
      case 'Escape':
        this.hovered.set(null);
        return;
      default:
        return;
    }
    event.preventDefault();
    this.showTooltipAtApex(arcs[next], event.currentTarget as SVGSVGElement);
  }

  /** Shows the tooltip above an arc's highest point, for keyboard use. */
  private showTooltipAtApex(arc: Arc, svg: SVGSVGElement): void {
    const chart = svg.closest('.rec-chart');
    if (!chart) return;
    const box = svg.getBoundingClientRect();
    const bounds = chart.getBoundingClientRect();
    // An arc cut off at the edge may have its highest point outside the diagram.
    const apexX = Math.min(Math.max(arc.apex.x, 0), WIDTH);
    const x = box.left - bounds.left + (apexX / WIDTH) * box.width;
    const y = box.top - bounds.top + (arc.apex.y / HEIGHT) * box.height;
    this.hovered.set({ arc, x, y, flip: x > bounds.width / 2 });
  }

  private tooltip(
    payment: RecurringPayment,
    previous: Transaction,
    transaction: Transaction | undefined,
    date: IsoDate,
  ): ArcTooltip {
    const category =
      payment.categoryId === null ? null : this.categoryNames().get(payment.categoryId);
    const detail = [category, intervalName(payment), `after ${formatDate(previous.date)}`]
      .filter(Boolean)
      .join(' · ');
    return transaction
      ? {
          title: transaction.title,
          summary: `${formatDate(transaction.date)} · ${formatCents(transaction.amount)}`,
          notes: transaction.notes,
          detail,
        }
      : {
          title: payment.title,
          summary: `Expected ${formatDate(date)} · about ${formatCents(payment.lastAmount)}`,
          notes: null,
          detail,
        };
  }

  protected readonly intervalName = intervalName;
  protected readonly formatDate = formatDate;
  protected readonly viewBox = `0 0 ${WIDTH} ${HEIGHT}`;
  protected readonly baseline = BASELINE;
  protected readonly width = WIDTH;
}

/** Maps ISO dates to x positions; dates in [start, end] fall inside the diagram. */
function scale(start: IsoDate, end: IsoDate): (date: IsoDate) => number {
  const time = (date: IsoDate) => {
    const [year, month, day] = date.split('-').map(Number);
    return Date.UTC(year, month - 1, day);
  };
  const from = time(start);
  const span = Math.max(time(end) - from, 1);
  return (date) => PADDING + ((time(date) - from) / span) * (WIDTH - 2 * PADDING);
}
