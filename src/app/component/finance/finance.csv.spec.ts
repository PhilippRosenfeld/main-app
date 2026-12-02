import { decodeText, guessDelimiter, parseAmount, parseCsv, parseDate, toCsv } from './finance.csv';

describe('parseCsv', () => {
  it('splits rows and cells and trims them', () => {
    expect(parseCsv('a; b ;c\r\n1;2;3\n', ';')).toEqual([
      ['a', 'b', 'c'],
      ['1', '2', '3'],
    ]);
  });

  it('keeps delimiters, line breaks and doubled quotes inside quoted cells', () => {
    expect(parseCsv('"BILLA; Wien","say ""hi""","two\nlines"', ',')).toEqual([
      ['BILLA; Wien', 'say "hi"', 'two\nlines'],
    ]);
  });

  it('skips empty lines and reads a last line without line break', () => {
    expect(parseCsv('a,b\n\n,\nc,d', ',')).toEqual([
      ['a', 'b'],
      ['c', 'd'],
    ]);
  });
});

describe('guessDelimiter', () => {
  it('picks the most frequent delimiter of the first line', () => {
    expect(guessDelimiter('Datum;Text;Betrag\n1,00')).toBe(';');
    expect(guessDelimiter('"Booking Date","Amount (EUR)"')).toBe(',');
    expect(guessDelimiter('a\tb\tc')).toBe('\t');
  });
});

describe('parseAmount', () => {
  it('reads amounts with a decimal comma', () => {
    expect(parseAmount('-1.234,56', ',')).toBe(-123456);
    expect(parseAmount('12,3', ',')).toBe(1230);
    expect(parseAmount('+45,00 €', ',')).toBe(4500);
    expect(parseAmount('12,30-', ',')).toBe(-1230);
  });

  it('reads amounts with a decimal point', () => {
    expect(parseAmount('-1,234.56', '.')).toBe(-123456);
    expect(parseAmount('7', '.')).toBe(700);
    expect(parseAmount('EUR 0.99', '.')).toBe(99);
  });

  it('rejects text that is not an amount', () => {
    expect(parseAmount('', ',')).toBeNull();
    expect(parseAmount('Betrag', ',')).toBeNull();
    expect(parseAmount('1,234', ',')).toBeNull();
  });
});

describe('parseDate', () => {
  it('reads the supported formats', () => {
    expect(parseDate('31.01.2026', 'DMY')).toBe('2026-01-31');
    expect(parseDate('2026-01-31', 'YMD')).toBe('2026-01-31');
    expect(parseDate('01/31/2026', 'MDY')).toBe('2026-01-31');
    expect(parseDate('5.3.26', 'DMY')).toBe('2026-03-05');
  });

  it('ignores a time after the date', () => {
    expect(parseDate('02.01.2026 10:11:12:123', 'DMY')).toBe('2026-01-02');
  });

  it('rejects impossible and unreadable dates', () => {
    expect(parseDate('30.02.2026', 'DMY')).toBeNull();
    expect(parseDate('2026-01-31', 'DMY')).toBeNull();
    expect(parseDate('yesterday', 'YMD')).toBeNull();
  });
});

describe('decodeText', () => {
  it('reads UTF-8 and falls back to Windows-1252 for older exports', () => {
    expect(decodeText(new TextEncoder().encode('Lebensmittel für Jänner'))).toBe(
      'Lebensmittel für Jänner',
    );
    // "für" in Windows-1252: ü is the single byte 0xfc, which is not valid UTF-8.
    expect(decodeText(new Uint8Array([0x66, 0xfc, 0x72]))).toBe('für');
  });

  it('reads UTF-16 with a byte order mark', () => {
    expect(decodeText(new Uint8Array([0xff, 0xfe, 0x61, 0x00, 0x3b, 0x00]))).toBe('a;');
  });
});

describe('toCsv', () => {
  it('quotes cells that need it', () => {
    expect(toCsv([['a;b', 'say "hi"', 3]])).toBe('"a;b";"say ""hi""";3\r\n');
  });
});
