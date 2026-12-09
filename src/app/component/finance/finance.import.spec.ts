import {
  BANK_PRESETS,
  ColumnMapping,
  isDuplicate,
  matchRule,
  presetMapping,
  readRows,
  toDraft,
} from './finance.import';
import { CategoryRule } from './finance.model';
import { tx } from './finance.testing';

const preset = (id: string) => BANK_PRESETS.find((candidate) => candidate.id === id)!;

describe('presetMapping', () => {
  it('finds the columns of a George export by their header names', () => {
    const header = ['Buchungsdatum', 'Valutadatum', 'Partnername', 'Betrag', 'Buchungs-Info'];

    expect(presetMapping(preset('george'), header)).toEqual({
      hasHeader: true,
      decimal: ',',
      dateFormat: 'DMY',
      date: 0,
      amount: 3,
      title: [2, 4],
      notes: null,
      payer: null,
      payee: null,
    });
  });

  it('finds every column of a Bank Austria export', () => {
    const header = [
      'EZ',
      'Buchungsdatum',
      'Valutadatum',
      'Buchungstext',
      'Interne Notiz',
      'Währung',
      'Betrag',
      'Belegdaten',
      'Belegnummer',
      'Auftraggebername',
      'Auftraggeberkonto',
      'Auftraggeber BIC',
      'Empfängername',
      'Empfängerkonto',
      'Empfänger BIC',
      'Verwendungszweck',
    ];

    expect(presetMapping(preset('bank-austria'), header)).toEqual({
      hasHeader: true,
      decimal: ',',
      dateFormat: 'DMY',
      date: 1,
      amount: 6,
      title: [3, 15],
      notes: 4,
      payer: 9,
      payee: 12,
    });
  });

  it('uses fixed positions for Mein ELBA, which writes no header', () => {
    const firstRow = ['02.01.2026', 'BILLA DANKT', '02.01.2026', '-12,30', 'EUR', '02.01.2026'];

    expect(presetMapping(preset('raiffeisen'), firstRow)).toMatchObject({
      hasHeader: false,
      date: 0,
      amount: 3,
      title: [1],
    });
  });

  it('finds the columns of a PayPal activity download and its skip rules', () => {
    const header = [
      'Datum',
      'Uhrzeit',
      'Name',
      'Typ',
      'Status',
      'Währung',
      'Brutto',
      'Artikelbezeichnung',
      'Hinweis',
      'Auswirkung auf Guthaben',
    ];

    const mapping = presetMapping(preset('paypal'), header);

    expect(mapping).toMatchObject({ date: 0, amount: 6, title: [2, 7, 3], notes: 8 });
    expect(mapping.skip!.map((rule) => rule.column)).toEqual([9, 3, 5]);
  });

  it('leaves columns open that the header does not have', () => {
    const mapping = presetMapping(preset('n26'), ['Something', 'Else']);

    expect(mapping.date).toBeNull();
    expect(mapping.amount).toBeNull();
    expect(mapping.title).toEqual([]);
  });
});

describe('readRows', () => {
  const mapping: ColumnMapping = {
    hasHeader: true,
    decimal: ',',
    dateFormat: 'DMY',
    date: 0,
    amount: 2,
    title: [1, 3],
    notes: null,
    payer: null,
    payee: null,
  };

  it('reads date, signed amount and a joined title', () => {
    const rows = readRows(
      [
        ['Datum', 'Partner', 'Betrag', 'Text'],
        ['03.02.2026', 'BILLA  AG', '-23,40', 'Filiale  1100'],
        ['01.02.2026', 'Employer', '2.500,00', ''],
      ],
      mapping,
    );

    expect(rows).toEqual([
      {
        line: 2,
        date: '2026-02-03',
        amount: -2340,
        title: 'BILLA AG · Filiale 1100',
        notes: null,
        problem: null,
      },
      {
        line: 3,
        date: '2026-02-01',
        amount: 250000,
        title: 'Employer',
        notes: null,
        problem: null,
      },
    ]);
  });

  it("marks rows that a preset's skip rules leave out", () => {
    const paypal = presetMapping(preset('paypal'), [
      'Datum',
      'Name',
      'Typ',
      'Währung',
      'Brutto',
      'Auswirkung auf Guthaben',
    ]);

    const rows = readRows(
      [
        ['Datum', 'Name', 'Typ', 'Währung', 'Brutto', 'Auswirkung auf Guthaben'],
        ['05.05.2026', 'Shop', 'Express-Checkout-Zahlung', 'EUR', '-21,36', 'Soll'],
        ['05.05.2026', '', 'Bankgutschrift auf PayPal-Konto', 'EUR', '21,36', 'Haben'],
        ['06.05.2026', 'Store', 'Allgemeine Zahlung', 'USD', '-20,00', 'Soll'],
        ['06.05.2026', 'Hotel', 'Vorautorisierung', 'EUR', '-50,00', 'Memo'],
        ['08.05.2026', '', 'Rückbuchung von ACH-Gutschrift', 'EUR', '-17,24', 'Soll'],
      ],
      paypal,
    );

    expect(rows.map((row) => [row.title, row.skipped])).toEqual([
      ['Shop · Express-Checkout-Zahlung', undefined],
      ['Bankgutschrift auf PayPal-Konto', 'Money from or to the bank account, booked there'],
      ['Store · Allgemeine Zahlung', 'Not in euro; the currency conversion has the amount in euro'],
      ['Hotel · Vorautorisierung', 'Does not change the balance'],
      ['Rückbuchung von ACH-Gutschrift', 'Money from or to the bank account, booked there'],
    ]);
  });

  it('names the problem of a row it cannot import', () => {
    const problems = readRows(
      [
        ['header'],
        ['31.02.2026', 'A', '-1,00'],
        ['01.02.2026', 'B', 'x'],
        ['01.02.2026', '', '-1,00'],
      ],
      mapping,
    ).map((row) => row.problem);

    expect(problems).toEqual(['No valid date', 'No valid amount', 'No title']);
  });

  it('starts the title with the other side: the payee for money out, the payer for money in', () => {
    const titles = readRows(
      [
        ['Datum', 'Betrag', 'Auftraggeber', 'Empfänger', 'Text'],
        ['03.02.2026', '-23,40', 'Me', 'BILLA AG', 'BILLA AG'],
        ['01.02.2026', '2.500,00', 'Employer', 'Me', 'Salary February'],
        ['05.02.2026', '-9,90', 'Me', '', 'Card payment'],
      ],
      { ...mapping, amount: 1, title: [4], payer: 2, payee: 3 },
    ).map((row) => row.title);

    expect(titles).toEqual(['BILLA AG', 'Employer · Salary February', 'Card payment']);
  });

  it('takes the payer for a direct debit, which names the account holder as the payee', () => {
    const titles = readRows(
      [
        ['Datum', 'Betrag', 'Auftraggeber', 'Empfänger', 'Text'],
        ['01.12.2026', '-22,65', 'Insurance AG', 'Me Street 1', 'SEPA Lastschrift a/Insurance AG'],
      ],
      { ...mapping, amount: 1, title: [4], payer: 2, payee: 3 },
    ).map((row) => row.title);

    expect(titles).toEqual(['Insurance AG · SEPA Lastschrift a/Insurance AG']);
  });
});

describe('matchRule', () => {
  const rules: CategoryRule[] = [
    { id: 1, pattern: 'billa', categoryId: 30, accountId: null },
    { id: 2, pattern: 'BILLA Plus', categoryId: 31, accountId: null },
    { id: 3, pattern: 'Alex Doe', categoryId: 11, accountId: null },
    { id: 4, pattern: 'zG/', categoryId: 90, accountId: null },
  ];
  const categoryOf = (title: string, fits?: (rule: CategoryRule) => boolean) =>
    matchRule(title, rules, fits)?.categoryId ?? null;

  it('matches regardless of case and prefers the longer pattern', () => {
    expect(categoryOf('Bezahlung BILLA DANKT')).toBe(30);
    expect(categoryOf('billa plus 1100 Wien')).toBe(31);
    expect(categoryOf('SPAR')).toBeNull();
  });

  it('skips rules that do not fit, so a shorter one can match', () => {
    const expenses = ({ categoryId }: CategoryRule) => categoryId !== 11;

    expect(categoryOf('Gutschrift a/Alex Doe')).toBe(11);
    expect(categoryOf('Überweisung zG/ Alex Doe', expenses)).toBe(90);
  });
});

describe('toDraft', () => {
  it('turns negative amounts into expenses and positive ones into income', () => {
    const row = { line: 2, date: '2026-02-03', title: 'BILLA', notes: null, problem: null };

    expect(toDraft({ ...row, amount: -2340 }, 1, 30)).toMatchObject({
      amount: 2340,
      sourceAccountId: 1,
      targetAccountId: null,
      categoryId: 30,
    });
    expect(toDraft({ ...row, amount: 5000 }, 1, null)).toMatchObject({
      amount: 5000,
      sourceAccountId: null,
      targetAccountId: 1,
    });
  });

  it('makes a transfer without category when another account is given', () => {
    const row = { line: 2, date: '2026-02-03', title: 'Wertpapier', notes: null, problem: null };

    expect(toDraft({ ...row, amount: -50000 }, 1, 30, 2)).toMatchObject({
      sourceAccountId: 1,
      targetAccountId: 2,
      categoryId: null,
    });
    expect(toDraft({ ...row, amount: 20000 }, 1, null, 2)).toMatchObject({
      sourceAccountId: 2,
      targetAccountId: 1,
    });
  });
});

describe('isDuplicate', () => {
  it('finds a saved transaction with the same date, amount, account and title', () => {
    const saved = [{ ...tx('2026-02-03', 2340, 1, null), title: 'BILLA' }];
    const draft = { ...saved[0], title: 'billa' };

    expect(isDuplicate(draft, saved)).toBe(true);
    expect(isDuplicate({ ...draft, amount: 2341 }, saved)).toBe(false);
    expect(isDuplicate({ ...draft, sourceAccountId: 2 }, saved)).toBe(false);
  });
});
