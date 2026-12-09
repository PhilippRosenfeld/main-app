import { Component, computed, input, linkedSignal, output, signal } from '@angular/core';
import { EuroPipe } from '../euro.pipe';
import { categoryOptions } from '../finance.categories';
import { DateFormat, DecimalSeparator, decodeText, guessDelimiter, parseCsv } from '../finance.csv';
import { formatDate } from '../finance.format';
import {
  BANK_PRESETS,
  ColumnMapping,
  MANUAL_MAPPING,
  isDuplicate,
  matchRule,
  presetMapping,
  readRows,
  toDraft,
} from '../finance.import';
import {
  Account,
  Category,
  CategoryRule,
  CategoryRuleDraft,
  Transaction,
  TransactionDraft,
} from '../finance.model';

export const MANUAL = 'manual';

/** A category, or a transfer to or from another own account; at most one is set. */
interface Assignment {
  categoryId: number | null;
  accountId: number | null;
}

/** Select values: a category id, or "a:" and an account id for a transfer. */
const TRANSFER_PREFIX = 'a:';

function parseChoice(value: string): Assignment {
  if (value === '') return { categoryId: null, accountId: null };
  if (value.startsWith(TRANSFER_PREFIX)) {
    return { categoryId: null, accountId: Number(value.slice(TRANSFER_PREFIX.length)) };
  }
  return { categoryId: Number(value), accountId: null };
}

interface PreviewRow {
  line: number;
  date: string | null;
  title: string;
  /** Signed amount in cents, null when unreadable. */
  amount: number | null;
  categoryId: number | null;
  /** The other account when the row is a transfer. */
  transferAccountId: number | null;
  /** Why the row is left out by default: a problem, a preset's skip rule or a likely duplicate. */
  status: string | null;
  /** The status only explains a skip rule of the preset; it is no problem. */
  statusIsNote: boolean;
  canImport: boolean;
  included: boolean;
  draft: TransactionDraft | null;
}

/**
 * Imports a CSV export from online banking: choose the bank (or map the columns by
 * hand), check the preview, adjust categories and import. Rules fill in categories.
 */
@Component({
  selector: 'app-finance-import',
  imports: [EuroPipe],
  templateUrl: './finance-import.html',
  styleUrls: ['../finance-form.css', './finance-import.css'],
})
export class FinanceImportComponent {
  readonly accounts = input.required<Account[]>();
  readonly categories = input.required<Category[]>();
  readonly rules = input.required<CategoryRule[]>();
  /** Already saved transactions, to spot rows that were imported before. */
  readonly existing = input.required<Transaction[]>();
  readonly busy = input(false);

  readonly import = output<TransactionDraft[]>();
  readonly addRule = output<CategoryRuleDraft>();
  readonly deleteRule = output<number>();
  /** The user closed the form without saving. */
  readonly closed = output<void>();

  protected readonly presets = BANK_PRESETS;
  protected readonly MANUAL = MANUAL;
  protected readonly TRANSFER_PREFIX = TRANSFER_PREFIX;
  protected readonly formatDate = formatDate;
  protected readonly dateFormats: { value: DateFormat; label: string }[] = [
    { value: 'DMY', label: '31.01.2026' },
    { value: 'YMD', label: '2026-01-31' },
    { value: 'MDY', label: '01/31/2026' },
  ];

  protected readonly fileName = signal<string | null>(null);
  protected readonly cells = signal<string[][]>([]);
  protected readonly readError = signal<string | null>(null);
  protected readonly presetId = signal<string>(BANK_PRESETS[0].id);
  protected readonly accountId = linkedSignal<number | null>(() => this.accounts()[0]?.id ?? null);

  /** Starts from the chosen bank's format and can then be changed column by column. */
  protected readonly mapping = linkedSignal<ColumnMapping>(() => {
    const preset = this.presets.find(({ id }) => id === this.presetId());
    return preset ? presetMapping(preset, this.cells()[0] ?? []) : { ...MANUAL_MAPPING };
  });

  /** Category or transfer chosen by hand per line; wins over the rules. */
  private readonly categoryChoices = linkedSignal({
    source: this.cells,
    computation: () => new Map<number, Assignment>(),
  });

  /** Accounts a row can be a transfer to or from: all but the one imported into. */
  protected readonly transferAccounts = computed(() =>
    this.accounts().filter((account) => account.id !== this.accountId()),
  );
  /**
   * Lines switched on or off by hand; otherwise importable rows are on, unless they look
   * like duplicates or a skip rule of the preset leaves them out.
   */
  private readonly inclusionChoices = linkedSignal({
    source: this.cells,
    computation: () => new Map<number, boolean>(),
  });

  protected readonly categoryOptions = computed(() => categoryOptions(this.categories()));
  /** Per row only categories that fit: expenses for money going out, income for money coming in. */
  protected readonly optionsByKind = computed(() => ({
    expense: this.categoryOptions().filter((option) => option.kind === 'expense'),
    income: this.categoryOptions().filter((option) => option.kind === 'income'),
  }));

  /** One option per column: its header, or the first value for files without header. */
  protected readonly columns = computed(() => {
    const first = this.cells()[0] ?? [];
    const width = Math.max(0, ...this.cells().map((row) => row.length));
    return Array.from({ length: width }, (_, index) => ({
      index,
      label: `${index + 1} · ${first[index] || '(empty)'}`.slice(0, 60),
    }));
  });

  protected readonly preview = computed<PreviewRow[]>(() => {
    const accountId = this.accountId();
    const existing = this.existing();
    const rules = this.rules();
    const categoryChoices = this.categoryChoices();
    const inclusionChoices = this.inclusionChoices();

    const kinds = new Map(this.categories().map((category) => [category.id, category.kind]));
    // A rule for an expense category does not apply to money coming in, and vice versa.
    // Transfer rules apply both ways, but not to the account the file is imported into.
    const fits =
      (amount: number | null) =>
      ({ categoryId, accountId: other }: CategoryRule) =>
        other !== null
          ? other !== accountId
          : categoryId !== null &&
            kinds.get(categoryId) === ((amount ?? 0) < 0 ? 'expense' : 'income');

    return readRows(this.cells(), this.mapping()).map((row) => {
      const rule = matchRule(row.title, rules, fits(row.amount));
      const { categoryId, accountId: transferAccountId } = categoryChoices.get(row.line) ?? {
        categoryId: rule?.categoryId ?? null,
        accountId: rule?.accountId ?? null,
      };
      const draft =
        row.problem === null && accountId !== null
          ? toDraft(row, accountId, categoryId, transferAccountId)
          : null;
      // Only saved transactions count: a file may hold two equal payments on one day.
      const duplicate = draft !== null && isDuplicate(draft, existing);
      const status = row.problem ?? row.skipped ?? (duplicate ? 'Already imported?' : null);
      const canImport = draft !== null;
      return {
        line: row.line,
        date: row.date,
        title: row.title,
        amount: row.amount,
        categoryId,
        transferAccountId,
        status,
        statusIsNote: row.problem === null && row.skipped !== undefined,
        canImport,
        included: canImport && (inclusionChoices.get(row.line) ?? (!duplicate && !row.skipped)),
        draft,
      };
    });
  });

  protected readonly selected = computed(() =>
    this.preview().filter((row) => row.included && row.draft),
  );

  protected async chooseFile(input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0];
    if (!file) return;
    try {
      const text = decodeText(await readBytes(file));
      this.cells.set(parseCsv(text, guessDelimiter(text)));
      this.fileName.set(file.name);
      this.readError.set(this.cells().length ? null : 'The file is empty.');
    } catch {
      this.readError.set('The file could not be read.');
    }
  }

  protected updateMapping(change: Partial<ColumnMapping>): void {
    this.mapping.update((mapping) => ({ ...mapping, ...change }));
  }

  protected toggleTitleColumn(index: number, on: boolean): void {
    this.mapping.update((mapping) => ({
      ...mapping,
      title: on
        ? [...mapping.title, index].sort((a, b) => a - b)
        : mapping.title.filter((column) => column !== index),
    }));
  }

  protected setCategory(line: number, value: string): void {
    this.categoryChoices.update((choices) => new Map(choices).set(line, parseChoice(value)));
  }

  protected rowOptions(amount: number | null) {
    return (amount ?? 0) < 0 ? this.optionsByKind().expense : this.optionsByKind().income;
  }

  protected setIncluded(line: number, included: boolean): void {
    this.inclusionChoices.update((choices) => new Map(choices).set(line, included));
  }

  protected column(value: string): number | null {
    return value === '' ? null : Number(value);
  }

  protected asDecimal(value: string): DecimalSeparator {
    return value === '.' ? '.' : ',';
  }

  protected asDateFormat(value: string): DateFormat {
    return value as DateFormat;
  }

  /** What a rule does: its category, or "⇄" and the account it transfers to or from. */
  protected ruleTarget({ categoryId, accountId }: CategoryRule): string {
    if (accountId !== null) {
      const account = this.accounts().find(({ id }) => id === accountId);
      return `⇄ ${account?.name ?? `#${accountId}`}`;
    }
    return this.categories().find(({ id }) => id === categoryId)?.name ?? `#${categoryId}`;
  }

  protected submitRule(event: Event, pattern: HTMLInputElement, target: HTMLSelectElement): void {
    event.preventDefault();
    if (pattern.value.trim() === '' || target.value === '') return;
    this.addRule.emit({ pattern: pattern.value.trim(), ...parseChoice(target.value) });
    pattern.value = '';
  }

  protected submitImport(): void {
    this.import.emit(this.selected().map((row) => row.draft!));
  }
}

/** The bytes of a file; FileReader works in every browser and in the test environment. */
function readBytes(file: Blob): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(file);
  });
}
