import {
  Component,
  ElementRef,
  afterNextRender,
  computed,
  input,
  linkedSignal,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { categoryOptions } from '../finance.categories';
import { today } from '../finance.dates';
import { parseDate } from '../finance.csv';
import { matchRule } from '../finance.import';
import { Account, Category, CategoryRule, Transaction, TransactionDraft } from '../finance.model';
import { TransactionKind, classify } from '../finance.stats';

export interface TransactionSave {
  /** null for a new transaction. */
  id: number | null;
  draft: TransactionDraft;
}

const KINDS: { value: TransactionKind; label: string }[] = [
  { value: 'expense', label: 'Expense' },
  { value: 'income', label: 'Income' },
  { value: 'transfer', label: 'Transfer' },
];

/** Adds a transaction or edits one; null as `transaction` starts an empty form. */
@Component({
  selector: 'app-finance-transaction-form',
  templateUrl: './finance-transaction-form.html',
  styleUrl: '../finance-form.css',
})
export class FinanceTransactionFormComponent {
  readonly transaction = input<Transaction | null>(null);
  readonly accounts = input.required<Account[]>();
  readonly categories = input.required<Category[]>();
  /** Suggest a category from the title, as the import does. */
  readonly rules = input<CategoryRule[]>([]);
  /** Disables the buttons while a request is running. */
  readonly busy = input(false);

  readonly save = output<TransactionSave>();
  readonly remove = output<number>();
  /** The user closed the form without saving. */
  readonly closed = output<void>();

  protected readonly kinds = KINDS;

  protected readonly kind = linkedSignal<TransactionKind>(() => {
    const transaction = this.transaction();
    return transaction ? classify(transaction) : 'expense';
  });
  protected readonly date = linkedSignal(() => this.transaction()?.date ?? today());
  protected readonly title = linkedSignal(() => this.transaction()?.title ?? '');
  protected readonly amount = linkedSignal(() => {
    const transaction = this.transaction();
    return transaction ? (transaction.amount / 100).toFixed(2) : '';
  });
  /** The account money leaves (expense, transfer) or arrives at (income). */
  protected readonly accountId = linkedSignal<number | null>(() => {
    const transaction = this.transaction();
    return transaction
      ? (transaction.sourceAccountId ?? transaction.targetAccountId)
      : (this.accounts()[0]?.id ?? null);
  });
  /** The receiving account of a transfer. */
  protected readonly toAccountId = linkedSignal<number | null>(() => {
    const transaction = this.transaction();
    if (transaction?.sourceAccountId != null && transaction.targetAccountId != null) {
      return transaction.targetAccountId;
    }
    return this.accounts()[1]?.id ?? null;
  });
  protected readonly categoryId = linkedSignal<number | null>(
    () => this.transaction()?.categoryId ?? null,
  );
  protected readonly tags = linkedSignal(() => this.transaction()?.tags.join(', ') ?? '');
  protected readonly notes = linkedSignal(() => this.transaction()?.notes ?? '');
  protected readonly recurring = linkedSignal(() => this.transaction()?.recurring ?? false);

  protected readonly error = signal<string | null>(null);
  /** Deleting takes a second click, so a slip does not lose a transaction. */
  protected readonly confirmingDelete = linkedSignal({
    source: this.transaction,
    computation: () => false,
  });

  /**
   * Only categories that fit the kind; transfers have none. Price changes fit both income
   * (a gain) and expense (a loss).
   */
  protected readonly categoryChoices = computed(() => {
    const kind = this.kind();
    if (kind === 'transfer') return [];
    return categoryOptions(this.categories()).filter(
      (option) => option.kind === kind || option.kind === 'valuation',
    );
  });

  private readonly titleInput = viewChild.required<ElementRef<HTMLInputElement>>('titleInput');

  constructor() {
    afterNextRender(() => this.titleInput().nativeElement.focus());
  }

  protected setKind(kind: TransactionKind): void {
    this.kind.set(kind);
    const category = this.categories().find(({ id }) => id === this.categoryId());
    if (
      kind === 'transfer' ||
      (category && category.kind !== kind && category.kind !== 'valuation')
    ) {
      this.categoryId.set(null);
    }
  }

  /** After typing a title, a matching rule fills in a category that is still empty. */
  protected suggestCategory(): void {
    if (this.categoryId() !== null || this.kind() === 'transfer') return;
    const choices = new Set(this.categoryChoices().map(({ id }) => id));
    const rule = matchRule(
      this.title(),
      this.rules(),
      ({ categoryId }) => categoryId !== null && choices.has(categoryId),
    );
    if (rule) {
      this.categoryId.set(rule.categoryId);
    }
  }

  protected toNumber(value: string): number | null {
    return value === '' ? null : Number(value);
  }

  protected submit(event: Event): void {
    event.preventDefault();
    const draft = this.toDraft();
    if (typeof draft === 'string') {
      this.error.set(draft);
      return;
    }
    this.error.set(null);
    this.save.emit({ id: this.transaction()?.id ?? null, draft });
  }

  /** The draft, or a message saying what is missing. */
  private toDraft(): TransactionDraft | string {
    const title = this.title().trim();
    const amount = Math.round(Number(this.amount()) * 100);
    const kind = this.kind();
    const accountId = this.accountId();
    const toAccountId = this.toAccountId();

    if (parseDate(this.date(), 'YMD') === null) return 'Enter a date.';
    if (title === '') return 'Enter a title.';
    if (!Number.isFinite(amount) || amount <= 0) return 'Enter an amount above zero.';
    if (accountId === null) return 'Choose an account.';
    if (kind === 'transfer' && (toAccountId === null || toAccountId === accountId)) {
      return 'Choose two different accounts for a transfer.';
    }

    return {
      title,
      amount,
      date: this.date(),
      sourceAccountId: kind === 'income' ? null : accountId,
      targetAccountId: kind === 'expense' ? null : kind === 'income' ? accountId : toAccountId,
      categoryId: kind === 'transfer' ? null : this.categoryId(),
      tags: [
        ...new Set(
          this.tags()
            .split(',')
            .map((tag) => tag.trim())
            .filter((tag) => tag !== ''),
        ),
      ],
      notes: this.notes().trim() || null,
      recurring: this.recurring(),
    };
  }
}
