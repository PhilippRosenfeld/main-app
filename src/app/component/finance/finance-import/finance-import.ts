import { Component, computed, input, linkedSignal, output, signal } from '@angular/core';
import { EuroPipe } from '../euro.pipe';
import { categoryOptions } from '../finance.categories';
import { DateFormat, DecimalSeparator, decodeText, guessDelimiter, parseCsv } from '../finance.csv';
import { formatDate } from '../finance.format';
import {
  BANK_PRESETS,
  ColumnMapping,
  MANUAL_MAPPING,
  categorize,
  isDuplicate,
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

interface PreviewRow {
  line: number;
  date: string | null;
  title: string;
  /** Signed amount in cents, null when unreadable. */
  amount: number | null;
  categoryId: number | null;
  /** Why the row is left out by default: a problem or a likely duplicate. */
  status: string | null;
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

  /** Category chosen by hand per line; wins over the rules. */
  private readonly categoryChoices = linkedSignal({
    source: this.cells,
    computation: () => new Map<number, number | null>(),
  });
  /** Lines switched on or off by hand; otherwise importable rows without duplicates are on. */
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
    const fitting = (id: number | null, amount: number | null) =>
      id !== null && kinds.get(id) === ((amount ?? 0) < 0 ? 'expense' : 'income') ? id : null;

    return readRows(this.cells(), this.mapping()).map((row) => {
      const categoryId = categoryChoices.has(row.line)
        ? categoryChoices.get(row.line)!
        : fitting(categorize(row.title, rules), row.amount);
      const draft =
        row.problem === null && accountId !== null ? toDraft(row, accountId, categoryId) : null;
      // Only saved transactions count: a file may hold two equal payments on one day.
      const duplicate = draft !== null && isDuplicate(draft, existing);
      const status = row.problem ?? (duplicate ? 'Already imported?' : null);
      const canImport = draft !== null;
      return {
        line: row.line,
        date: row.date,
        title: row.title,
        amount: row.amount,
        categoryId,
        status,
        canImport,
        included: canImport && (inclusionChoices.get(row.line) ?? !duplicate),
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
    this.categoryChoices.update((choices) =>
      new Map(choices).set(line, value === '' ? null : Number(value)),
    );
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

  protected categoryName(id: number): string {
    return this.categories().find((category) => category.id === id)?.name ?? `#${id}`;
  }

  protected submitRule(event: Event, pattern: HTMLInputElement, category: HTMLSelectElement): void {
    event.preventDefault();
    if (pattern.value.trim() === '' || category.value === '') return;
    this.addRule.emit({ pattern: pattern.value.trim(), categoryId: Number(category.value) });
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
