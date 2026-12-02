import { Component, computed, input, linkedSignal, signal } from '@angular/core';
import { EuroPipe } from '../euro.pipe';
import { formatDate, formatMonth } from '../finance.format';
import { Account, Category, Cents, Transaction } from '../finance.model';
import { TransactionKind, classify } from '../finance.stats';

interface Row {
  id: number;
  date: string;
  title: string;
  notes: string | null;
  category: string;
  account: string;
  kind: TransactionKind;
  sign: string;
  amount: Cents;
}

const SIGN: Record<TransactionKind, string> = { income: '+', expense: '−', transfer: '⇄ ' };

/** Rows shown at first and added by every "Show more". */
export const PAGE_SIZE = 50;

@Component({
  selector: 'app-finance-transactions',
  imports: [EuroPipe],
  templateUrl: './finance-transactions.html',
  styleUrl: './finance-transactions.css',
})
export class FinanceTransactionsComponent {
  readonly transactions = input.required<Transaction[]>();
  readonly categories = input.required<Category[]>();
  readonly accounts = input.required<Account[]>();

  /** Selected category id; null shows all. A parent category also matches its children. */
  protected readonly categoryFilter = signal<number | null>(null);
  protected readonly query = signal('');

  private readonly categoriesById = computed(
    () => new Map(this.categories().map((category) => [category.id, category])),
  );
  private readonly accountsById = computed(
    () => new Map(this.accounts().map((account) => [account.id, account])),
  );

  /** Parents followed by their children, for the category select. */
  protected readonly categoryOptions = computed(() => {
    const all = this.categories();
    const options: { id: number; label: string }[] = [];
    const addWithChildren = (parentId: number | null, depth: number) => {
      for (const category of all.filter((c) => c.parentId === parentId)) {
        options.push({ id: category.id, label: '— '.repeat(depth) + category.name });
        addWithChildren(category.id, depth + 1);
      }
    };
    addWithChildren(null, 0);
    return options;
  });

  protected readonly rows = computed<Row[]>(() => {
    const allowed = this.allowedCategories();
    const query = this.query().trim().toLowerCase();

    return this.transactions()
      .filter((t) => allowed === null || (t.categoryId !== null && allowed.has(t.categoryId)))
      .filter(
        (t) =>
          query === '' ||
          t.title.toLowerCase().includes(query) ||
          (t.notes ?? '').toLowerCase().includes(query),
      )
      .map((t) => this.toRow(t))
      .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
  });

  /** How many rows are shown; starts over whenever the data or a filter changes. */
  protected readonly limit = linkedSignal({
    source: () => [this.transactions(), this.categoryFilter(), this.query()],
    computation: () => PAGE_SIZE,
  });

  /** The visible rows, grouped by month (newest first). */
  protected readonly groups = computed(() => {
    const groups: { month: string; label: string; rows: Row[] }[] = [];
    for (const row of this.rows().slice(0, this.limit())) {
      const month = row.date.slice(0, 7);
      if (groups.at(-1)?.month !== month) {
        groups.push({ month, label: formatMonth(month), rows: [] });
      }
      groups.at(-1)!.rows.push(row);
    }
    return groups;
  });

  protected readonly hidden = computed(() => Math.max(0, this.rows().length - this.limit()));

  protected showMore(): void {
    this.limit.update((limit) => limit + PAGE_SIZE);
  }

  protected selectCategory(value: string): void {
    this.categoryFilter.set(value === '' ? null : Number(value));
  }

  protected readonly formatDate = formatDate;

  /** The selected category and all its descendants, or null when no filter is set. */
  private allowedCategories(): Set<number> | null {
    const selected = this.categoryFilter();
    if (selected === null) {
      return null;
    }
    const allowed = new Set([selected]);
    // Categories may be listed in any order, so repeat until no new child is found.
    let added = true;
    while (added) {
      added = false;
      for (const category of this.categories()) {
        if (
          category.parentId !== null &&
          allowed.has(category.parentId) &&
          !allowed.has(category.id)
        ) {
          allowed.add(category.id);
          added = true;
        }
      }
    }
    return allowed;
  }

  private toRow(transaction: Transaction): Row {
    const kind = classify(transaction);
    const name = (id: number | null) =>
      id === null ? '' : (this.accountsById().get(id)?.name ?? `#${id}`);
    const account =
      kind === 'transfer'
        ? `${name(transaction.sourceAccountId)} → ${name(transaction.targetAccountId)}`
        : name(transaction.sourceAccountId ?? transaction.targetAccountId);

    return {
      id: transaction.id,
      date: transaction.date,
      title: transaction.title,
      notes: transaction.notes,
      category:
        transaction.categoryId === null
          ? '–'
          : (this.categoriesById().get(transaction.categoryId)?.name ?? '–'),
      account,
      kind,
      sign: SIGN[kind],
      amount: transaction.amount,
    };
  }
}
