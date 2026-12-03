import { Component, computed, input, linkedSignal, output, signal } from '@angular/core';
import { EuroPipe } from '../euro.pipe';
import { categoryOptions } from '../finance.categories';
import { toCsv } from '../finance.csv';
import { today } from '../finance.dates';
import { formatDate, formatMonth } from '../finance.format';
import { Account, Category, Cents, Transaction } from '../finance.model';
import { TransactionKind, classify } from '../finance.stats';

interface Row {
  id: number;
  transaction: Transaction;
  date: string;
  title: string;
  notes: string | null;
  tags: string[];
  category: string;
  account: string;
  kind: TransactionKind;
  sign: string;
  amount: Cents;
}

const SIGN: Record<TransactionKind, string> = { income: '+', expense: '−', transfer: '⇄ ' };

/** Value of the category filter for income and expenses without a category. */
const UNCATEGORIZED = 'none';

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
  /** Shows an edit button on every row; off for read-only data. */
  readonly editable = input(false);
  readonly edit = output<Transaction>();

  /**
   * Selected category id; null shows all, 'none' the income and expenses without a category.
   * A parent category also matches its children.
   */
  protected readonly categoryFilter = signal<number | typeof UNCATEGORIZED | null>(null);
  protected readonly query = signal('');
  protected readonly tagFilter = signal<string | null>(null);
  protected readonly ownerFilter = signal<string | null>(null);

  /** Every tag in use, alphabetically. */
  protected readonly tagOptions = computed(() =>
    [...new Set(this.transactions().flatMap((t) => t.tags))].sort((a, b) => a.localeCompare(b)),
  );

  /** Account owners; the owner filter only appears when there is more than one. */
  protected readonly ownerOptions = computed(() =>
    [...new Set(this.accounts().map((account) => account.owner))].sort((a, b) =>
      a.localeCompare(b),
    ),
  );

  private readonly categoriesById = computed(
    () => new Map(this.categories().map((category) => [category.id, category])),
  );
  private readonly accountsById = computed(
    () => new Map(this.accounts().map((account) => [account.id, account])),
  );

  protected readonly categoryOptions = computed(() => categoryOptions(this.categories()));
  protected readonly uncategorized = UNCATEGORIZED;

  protected readonly rows = computed<Row[]>(() => {
    const inCategory = this.categoryMatcher();
    const query = this.query().trim().toLowerCase();
    const tag = this.tagFilter();
    const owner = this.ownerFilter();
    const ownerOf = (id: number | null) =>
      id === null ? null : (this.accountsById().get(id)?.owner ?? null);

    return this.transactions()
      .filter((t) => inCategory === null || inCategory(t))
      .filter((t) => tag === null || t.tags.includes(tag))
      .filter(
        (t) =>
          owner === null ||
          ownerOf(t.sourceAccountId) === owner ||
          ownerOf(t.targetAccountId) === owner,
      )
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
    source: () => [
      this.transactions(),
      this.categoryFilter(),
      this.query(),
      this.tagFilter(),
      this.ownerFilter(),
    ],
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
    this.categoryFilter.set(value === '' ? null : value === UNCATEGORIZED ? value : Number(value));
  }

  protected selectTag(value: string): void {
    this.tagFilter.set(value === '' ? null : value);
  }

  protected selectOwner(value: string): void {
    this.ownerFilter.set(value === '' ? null : value);
  }

  /** Downloads all rows that match the filters, not only the visible page. */
  protected exportCsv(): void {
    const header = ['Date', 'Title', 'Notes', 'Category', 'Account', 'Tags', 'Amount'];
    const lines = this.rows().map((row) => [
      row.date,
      row.title,
      row.notes ?? '',
      row.category,
      row.account,
      row.tags.join(', '),
      csvAmount(row),
    ]);
    // The byte order mark makes Excel read the file as UTF-8.
    const blob = new Blob(['\uFEFF' + toCsv([header, ...lines])], {
      type: 'text/csv;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `transactions-${today()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  protected readonly formatDate = formatDate;

  /**
   * Whether a transaction matches the category filter: the selected category or one of its
   * descendants. Null when no filter is set. Transfers never have a category, so
   * "Uncategorized" leaves them out.
   */
  private categoryMatcher(): ((transaction: Transaction) => boolean) | null {
    const selected = this.categoryFilter();
    if (selected === null) {
      return null;
    }
    if (selected === UNCATEGORIZED) {
      return (t) => t.categoryId === null && classify(t) !== 'transfer';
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
    return (t) => t.categoryId !== null && allowed.has(t.categoryId);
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
      transaction,
      date: transaction.date,
      title: transaction.title,
      notes: transaction.notes,
      tags: transaction.tags,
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

/** Signed amount with a decimal point, e.g. "-850.00"; transfers stay unsigned. */
export function csvAmount(row: { kind: TransactionKind; amount: Cents }): string {
  const value = (row.amount / 100).toFixed(2);
  return row.kind === 'expense' ? '-' + value : value;
}
