import { Cents, IsoDate } from './finance.model';

/**
 * Splits CSV text into rows of cells. Handles quoted cells with delimiters, line breaks
 * and doubled quotes inside; empty lines are skipped.
 */
export function parseCsv(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (char === '"') {
        quoted = false;
      } else {
        cell += char;
      }
    } else if (char === '"' && cell.trim() === '') {
      quoted = true;
      cell = '';
    } else if (char === delimiter) {
      row.push(cell.trim());
      cell = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i++;
      row.push(cell.trim());
      if (row.some((value) => value !== '')) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += char;
    }
  }
  row.push(cell.trim());
  if (row.some((value) => value !== '')) rows.push(row);
  return rows;
}

/** The delimiter that occurs most often in the first line: ';', ',' or a tab. */
export function guessDelimiter(text: string): string {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? '';
  const count = (delimiter: string) => firstLine.split(delimiter).length - 1;
  return [';', ',', '\t'].reduce((best, delimiter) =>
    count(delimiter) > count(best) ? delimiter : best,
  );
}

export type DecimalSeparator = ',' | '.';

/**
 * Reads an amount in cents, keeping its sign: "-1.234,56" (decimal ',') or "1,234.56"
 * (decimal '.'). Also accepts a currency sign or code, spaces and a trailing minus
 * ("12,30-"). Returns null when the text is not a number.
 */
export function parseAmount(text: string, decimal: DecimalSeparator): Cents | null {
  let value = text.replace(/[€\s]|EUR/gi, '');
  let negative = false;
  if (/^[-−]/.test(value) || /[-−]$/.test(value)) {
    negative = true;
    value = value.replace(/^[-−]|[-−]$/g, '');
  }
  value = value.replace(/^\+/, '');
  const thousands = decimal === ',' ? '.' : ',';
  value = value.split(thousands).join('').replace(decimal, '.');
  if (!/^\d+(\.\d{1,2})?$/.test(value)) return null;
  const cents = Math.round(Number(value) * 100);
  return negative ? -cents : cents;
}

export type DateFormat = 'DMY' | 'YMD' | 'MDY';

/**
 * Reads a date such as "31.01.2026" (DMY), "2026-01-31" (YMD) or "01/31/2026" (MDY);
 * a time after the date is ignored. Returns null for anything else or impossible dates.
 */
export function parseDate(text: string, format: DateFormat): IsoDate | null {
  const parts = text
    .trim()
    .split(/[\s T]/, 1)[0]
    .split(/[./-]/);
  if (parts.length !== 3) return null;
  const [a, b, c] = parts.map(Number);
  const [year, month, day] =
    format === 'YMD' ? [a, b, c] : format === 'DMY' ? [c, b, a] : [c, a, b];
  const fullYear = year < 100 ? 2000 + year : year;
  const date = new Date(Date.UTC(fullYear, month - 1, day));
  if (
    !Number.isInteger(fullYear) ||
    date.getUTCFullYear() !== fullYear ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${fullYear}-${pad(month)}-${pad(day)}`;
}

/**
 * Decodes an exported file. Banks write UTF-8, UTF-16 (with byte order mark) or the
 * older Windows-1252; the latter is used when the bytes are not valid UTF-8.
 */
export function decodeText(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  try {
    // TextDecoder drops a UTF-8 byte order mark by itself.
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

/** Turns rows into CSV text; cells with the delimiter, quotes or line breaks are quoted. */
export function toCsv(rows: (string | number)[][], delimiter = ';'): string {
  const escape = (value: string | number) => {
    const text = String(value);
    return text.includes(delimiter) || /["\r\n]/.test(text)
      ? `"${text.replace(/"/g, '""')}"`
      : text;
  };
  return rows.map((row) => row.map(escape).join(delimiter)).join('\r\n') + '\r\n';
}
