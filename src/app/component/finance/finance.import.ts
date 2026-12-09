import { DateFormat, DecimalSeparator, parseAmount, parseDate } from './finance.csv';
import { CategoryRule, Cents, IsoDate, Transaction, TransactionDraft } from './finance.model';

/** Which column holds what; columns are counted from 0. */
export interface ColumnMapping {
  hasHeader: boolean;
  decimal: DecimalSeparator;
  dateFormat: DateFormat;
  date: number | null;
  amount: number | null;
  /** Joined with " · " to the title, e.g. the payee and the payment reference. */
  title: number[];
  notes: number | null;
  /**
   * For files that name both sides of a payment: the other side comes first in the title,
   * the payee for money going out and the payer for money coming in or taken by a direct
   * debit. The own name in the other column is left out.
   */
  payer: number | null;
  payee: number | null;
  /** Rows left out by default, e.g. PayPal's top-ups from the bank account. */
  skip?: SkipRule[];
}

/** Leaves a row out by default when the cell in `column` matches `pattern`. */
export interface SkipRule {
  column: number;
  pattern: RegExp;
  /** Shown next to the row. */
  reason: string;
}

/** A column by its fixed position or by the names its header may have (any case). */
type ColumnRef = number | string[];

export interface BankPreset {
  id: string;
  name: string;
  hasHeader: boolean;
  decimal: DecimalSeparator;
  dateFormat: DateFormat;
  date?: ColumnRef;
  amount?: ColumnRef;
  title: ColumnRef[];
  notes?: ColumnRef;
  payer?: ColumnRef;
  payee?: ColumnRef;
  skip?: (Omit<SkipRule, 'column'> & { column: ColumnRef })[];
}

/**
 * Export formats of common Austrian banks and PayPal. Header names differ between versions and
 * languages, so each column lists the names seen so far; whatever is not found stays
 * open in the column mapping, where it can be chosen by hand.
 */
export const BANK_PRESETS: BankPreset[] = [
  {
    id: 'george',
    name: 'George (Erste / Sparkasse)',
    hasHeader: true,
    decimal: ',',
    dateFormat: 'DMY',
    date: ['buchungsdatum', 'booking date', 'datum'],
    amount: ['betrag', 'amount'],
    title: [
      ['partnername', 'partner name', 'empfänger', 'auftraggeber'],
      ['buchungs-info', 'buchungsinfo', 'booking info', 'verwendungszweck', 'zahlungsreferenz'],
    ],
  },
  {
    // Mein ELBA writes no header: booking date, text, value date, amount, currency, timestamp.
    id: 'raiffeisen',
    name: 'Raiffeisen (Mein ELBA)',
    hasHeader: false,
    decimal: ',',
    dateFormat: 'DMY',
    date: 0,
    amount: 3,
    title: [1],
  },
  {
    // Columns of the online banking export: EZ, Buchungsdatum, Valutadatum, Buchungstext,
    // Interne Notiz, Währung, Betrag, Belegdaten, Belegnummer, Auftraggebername,
    // Auftraggeberkonto, Auftraggeber BIC, Empfängername, Empfängerkonto, Empfänger BIC,
    // Verwendungszweck.
    id: 'bank-austria',
    name: 'Bank Austria',
    hasHeader: true,
    decimal: ',',
    dateFormat: 'DMY',
    date: ['buchungsdatum', 'datum'],
    amount: ['betrag', 'betrag in eur'],
    payer: ['auftraggebername', 'auftraggeber'],
    payee: ['empfängername', 'empfänger'],
    title: [['buchungstext'], ['verwendungszweck', 'zahlungsreferenz']],
    notes: ['interne notiz'],
  },
  {
    id: 'n26',
    name: 'N26',
    hasHeader: true,
    decimal: '.',
    dateFormat: 'YMD',
    date: ['booking date', 'date', 'buchungsdatum', 'datum'],
    amount: ['amount (eur)', 'betrag (eur)'],
    title: [
      ['partner name', 'payee', 'empfänger'],
      ['payment reference', 'verwendungszweck'],
    ],
  },
  {
    // The activity download (all transactions, CSV). A payment funded from the bank account
    // comes with a second row that tops up the PayPal balance: the bank account's import
    // books that money already, as a transfer to PayPal, so the row is left out.
    id: 'paypal',
    name: 'PayPal',
    hasHeader: true,
    decimal: ',',
    dateFormat: 'DMY',
    date: ['datum', 'date'],
    amount: ['brutto', 'gross'],
    // The type names rows without a name, such as currency conversions.
    title: [['name'], ['artikelbezeichnung', 'item title'], ['typ', 'type']],
    notes: ['hinweis', 'note'],
    skip: [
      {
        column: ['auswirkung auf guthaben', 'balance impact'],
        pattern: /^memo$/i,
        reason: 'Does not change the balance',
      },
      {
        column: ['typ', 'type'],
        // ACH rows take back a top-up the bank account never paid.
        pattern: /bankgutschrift|bank deposit|abbuchung|withdrawal|\bach\b/i,
        reason: 'Money from or to the bank account, booked there',
      },
      {
        column: ['währung', 'currency'],
        pattern: /^(?!eur$)./i,
        reason: 'Not in euro; the currency conversion has the amount in euro',
      },
    ],
  },
];

export const MANUAL_MAPPING: ColumnMapping = {
  hasHeader: true,
  decimal: ',',
  dateFormat: 'DMY',
  date: null,
  amount: null,
  title: [],
  notes: null,
  payer: null,
  payee: null,
};

/** The column mapping of a preset, with header names looked up in the file's first row. */
export function presetMapping(preset: BankPreset, firstRow: string[]): ColumnMapping {
  const header = firstRow.map((cell) => cell.trim().toLowerCase());
  const find = (ref: ColumnRef | undefined): number | null => {
    if (ref === undefined) return null;
    if (typeof ref === 'number') return ref < firstRow.length ? ref : null;
    const index = header.findIndex((cell) => ref.includes(cell));
    return index === -1 ? null : index;
  };
  const skip = (preset.skip ?? []).flatMap((rule) => {
    const column = find(rule.column);
    return column === null ? [] : [{ ...rule, column }];
  });
  return {
    hasHeader: preset.hasHeader,
    decimal: preset.decimal,
    dateFormat: preset.dateFormat,
    date: find(preset.date),
    amount: find(preset.amount),
    title: preset.title.map(find).filter((index) => index !== null),
    notes: find(preset.notes),
    payer: find(preset.payer),
    payee: find(preset.payee),
    ...(skip.length && { skip }),
  };
}

export interface ImportRow {
  /** Line in the file, counted from 1, to point at problems. */
  line: number;
  date: IsoDate | null;
  /** Signed: negative for money going out. */
  amount: Cents | null;
  title: string;
  notes: string | null;
  /** Why the row cannot be imported; null when it can. */
  problem: string | null;
  /** Why the row is left out by default, see {@link SkipRule}; it can still be imported. */
  skipped?: string;
}

/** Booking texts of a direct debit, e.g. "SEPA Lastschrift a/Insurance AG". */
const DIRECT_DEBIT = /lastschrift|direct debit/i;

/** Reads the data rows of a file with the given mapping. */
export function readRows(rows: string[][], mapping: ColumnMapping): ImportRow[] {
  const clean = (text: string | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();
  const start = mapping.hasHeader ? 1 : 0;

  return rows.slice(start).map((cells, index) => {
    const date =
      mapping.date === null ? null : parseDate(cells[mapping.date] ?? '', mapping.dateFormat);
    const amount =
      mapping.amount === null ? null : parseAmount(cells[mapping.amount] ?? '', mapping.decimal);
    // A direct debit is started by the one who receives the money, so the bank lists them
    // as the payer and the own account holder as the payee.
    const debit = mapping.title.some((column) => DIRECT_DEBIT.test(cells[column] ?? ''));
    const otherSide = amount === null ? null : amount < 0 && !debit ? mapping.payee : mapping.payer;
    const parts = [otherSide, ...mapping.title]
      .filter((column) => column !== null)
      .map((column) => clean(cells[column]))
      .filter((part) => part !== '');
    // The name often repeats in the booking text; show it once.
    const title = [...new Set(parts)].join(' · ');
    const notes = mapping.notes === null ? '' : clean(cells[mapping.notes]);

    let problem: string | null = null;
    if (date === null) problem = 'No valid date';
    else if (amount === null) problem = 'No valid amount';
    else if (amount === 0) problem = 'Amount is zero';
    else if (title === '') problem = 'No title';

    const skipped = mapping.skip?.find((rule) => rule.pattern.test(clean(cells[rule.column])));

    return {
      line: start + index + 1,
      date,
      amount,
      title,
      notes: notes || null,
      problem,
      ...(skipped && { skipped: skipped.reason }),
    };
  });
}

/**
 * The rule whose pattern occurs in the title, ignoring case. Longer patterns are tried
 * first, so "BILLA Plus" wins over "BILLA". Rules that `fits` rejects are skipped, so the
 * same name can have an income rule and an expense rule.
 */
export function matchRule(
  title: string,
  rules: CategoryRule[],
  fits: (rule: CategoryRule) => boolean = () => true,
): CategoryRule | null {
  const lower = title.toLowerCase();
  return (
    [...rules]
      .filter((candidate) => candidate.pattern.trim() !== '' && fits(candidate))
      .sort((a, b) => b.pattern.trim().length - a.pattern.trim().length)
      .find((candidate) => lower.includes(candidate.pattern.trim().toLowerCase())) ?? null
  );
}

/**
 * A transaction on `accountId`: negative amounts leave the account (expense), positive
 * ones arrive (income). With `transferAccountId` it is a transfer to or from that account
 * instead, without a category.
 */
export function toDraft(
  row: ImportRow,
  accountId: number,
  categoryId: number | null,
  transferAccountId: number | null = null,
): TransactionDraft {
  const outgoing = row.amount! < 0;
  const other = transferAccountId;
  return {
    title: row.title,
    amount: Math.abs(row.amount!),
    sourceAccountId: outgoing ? accountId : other,
    targetAccountId: outgoing ? other : accountId,
    tags: [],
    date: row.date!,
    recurring: false,
    categoryId: other === null ? categoryId : null,
    notes: row.notes,
  };
}

/** True when a transaction with the same date, amount, account and title already exists. */
export function isDuplicate(draft: TransactionDraft, existing: Transaction[]): boolean {
  const title = draft.title.toLowerCase();
  return existing.some(
    (transaction) =>
      transaction.date === draft.date &&
      transaction.amount === draft.amount &&
      transaction.sourceAccountId === draft.sourceAccountId &&
      transaction.targetAccountId === draft.targetAccountId &&
      transaction.title.toLowerCase() === title,
  );
}
