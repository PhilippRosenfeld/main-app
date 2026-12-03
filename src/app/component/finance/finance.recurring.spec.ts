import { paymentTitle, recurringPayments } from './finance.recurring';
import { GIRO, SAVINGS, tx } from './finance.testing';

describe('recurringPayments', () => {
  function recurring(date: string, amount: number, title: string, categoryId: number | null = 20) {
    return { ...tx(date, amount, GIRO, null, categoryId), title, recurring: true };
  }

  it('detects monthly, quarterly and yearly payments', () => {
    const payments = recurringPayments([
      ...['05', '06', '07'].map((m) => recurring(`2026-${m}-03`, 800, 'Rent')),
      ...['01', '04', '07'].map((m) => recurring(`2026-${m}-05`, 60, 'Water', 21)),
      recurring('2025-03-01', 540, 'Car insurance', null),
      recurring('2026-03-01', 540, 'Car insurance', null),
    ]);

    expect(payments.map((p) => [p.title, p.intervalMonths, p.monthlyAmount, p.nextDate])).toEqual([
      ['Rent', 1, 800, '2026-08-03'],
      ['Water', 3, 20, '2026-10-05'],
      ['Car insurance', 12, 45, '2027-03-01'],
    ]);
  });

  it('tolerates a few days of variation between dates', () => {
    const [payment] = recurringPayments(
      ['2026-01-28', '2026-03-02', '2026-03-29'].map((d) => recurring(d, 100, 'Phone')),
    );

    expect(payment.intervalMonths).toBe(1);
  });

  it('caps the next date at the end of a shorter month', () => {
    const [payment] = recurringPayments(
      ['2026-11-30', '2026-12-31'].map((d) => recurring(d, 100, 'Gym')),
    );

    expect(payment.nextDate).toBe('2027-01-31');
    const [february] = recurringPayments(
      ['2026-12-31', '2027-01-31'].map((d) => recurring(d, 100, 'Gym')),
    );
    expect(february.nextDate).toBe('2027-02-28');
  });

  it('leaves the interval open for a single or irregular payment', () => {
    const payments = recurringPayments([
      recurring('2026-01-01', 1200, 'Once'),
      ...['2026-01-01', '2026-01-20', '2026-03-15'].map((d) => recurring(d, 100, 'Odd')),
    ]);

    expect(payments.map((p) => [p.intervalMonths, p.nextDate])).toEqual([
      [null, null],
      [null, null],
    ]);
    expect(payments[0].monthlyAmount).toBe(100);
  });

  it('uses the average amount and the latest title data', () => {
    const [payment] = recurringPayments([
      recurring('2026-01-05', 60, 'Electricity'),
      recurring('2026-02-05', 90, 'Electricity'),
    ]);

    expect([payment.lastAmount, payment.monthlyAmount, payment.dates]).toEqual([
      90,
      75,
      ['2026-01-05', '2026-02-05'],
    ]);
  });

  it('spreads only the last 12 months, so a price change counts in full', () => {
    const months = Array.from({ length: 24 }, (_, i) => i);
    const [payment] = recurringPayments(
      months.map((i) =>
        recurring(
          `${2025 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}-03`,
          i < 12 ? 820 : 850,
          'Rent',
        ),
      ),
    );

    expect(payment.monthlyAmount).toBe(850);
  });

  it('marks income and skips transfers and one-off transactions', () => {
    const payments = recurringPayments([
      { ...tx('2026-01-01', 1000, null, GIRO, 10), title: 'Salary', recurring: true },
      { ...tx('2026-01-02', 200, GIRO, SAVINGS), title: 'Savings', recurring: true },
      tx('2026-01-03', 50, GIRO, null, 20),
    ]);

    expect(payments.map((p) => [p.title, p.kind])).toEqual([['Salary', 'income']]);
  });

  it('groups titles that differ only in numbers', () => {
    const payments = recurringPayments([
      recurring('2026-01-03', 800, 'Rent 01/26'),
      recurring('2026-02-03', 800, 'Rent 02/26'),
      recurring('2026-03-03', 800, 'RENT 03/26'),
    ]);

    expect(payments.map((p) => [p.title, p.dates.length, p.intervalMonths])).toEqual([
      ['RENT', 3, 1],
    ]);
  });

  it('marks a payment as ended when its next date is well overdue', () => {
    const payments = recurringPayments([
      ...['01', '02', '03', '04', '05', '06'].map((m) => recurring(`2026-${m}-03`, 800, 'Rent')),
      recurring('2026-01-20', 999, 'Streaming', 63),
      recurring('2026-02-20', 999, 'Streaming', 63),
    ]);

    expect(payments.map((p) => [p.title, p.ended, p.nextDate])).toEqual([
      ['Rent', false, '2026-07-03'],
      ['Streaming', true, null],
    ]);
  });

  it('allows a few days of delay before a payment counts as ended', () => {
    const water = (latest: string) =>
      recurringPayments([
        recurring('2026-04-05', 60, 'Water', 21),
        recurring('2026-07-05', 60, 'Water', 21),
        // Any later transaction marks how far the data goes.
        tx(latest, 50, GIRO, null, 30),
      ])[0];

    // Expected on 5 October; a quarterly payment gets ten days.
    expect(water('2026-10-15').ended).toBe(false);
    expect(water('2026-10-16').ended).toBe(true);
  });
});

describe('recurringPayments without the recurring flag', () => {
  function unmarked(date: string, amount: number, title: string, categoryId: number | null = 20) {
    return { ...tx(date, amount, GIRO, null, categoryId), title };
  }

  it('finds regular payments with similar amounts, as from an imported statement', () => {
    const payments = recurringPayments([
      ...['06-10', '07-10', '08-10', '09-10', '10-12'].map((d) =>
        unmarked(`2026-${d}`, 10800, 'SEPA Lastschrift a/City Power · 4711'),
      ),
      // A higher bill once does not stop the detection.
      ...[3081, 5781, 3081, 3081].map((amount, i) =>
        unmarked(`2026-0${i + 5}-04`, amount, 'SEPA Lastschrift a/Phone Co', 61),
      ),
      ...['01-13', '04-08', '07-07', '10-06'].map((d, i) =>
        unmarked(`2026-${d}`, [788, 1414, 1397, 788][i], `DepG ${i + 1}.Qu 2026`, 72),
      ),
    ]);

    expect(payments.map((p) => [p.title, p.intervalMonths, p.dates.length])).toEqual([
      ['SEPA Lastschrift a/City Power', 1, 5],
      ['SEPA Lastschrift a/Phone Co', 1, 4],
      ['DepG', 3, 4],
    ]);
  });

  it('ignores shopping now and then, payments seen only twice and varying amounts', () => {
    const payments = recurringPayments([
      ...['01-02', '07-03', '08-24', '09-28'].map((d) => unmarked(`2026-${d}`, 1500, 'Burger')),
      ...['01-05', '02-05'].map((d) => unmarked(`2026-${d}`, 995, 'Audiobooks')),
      ...[1200, 39284, 1690, 25].map((amount, i) =>
        unmarked(`2026-0${i + 1}-05`, amount, 'PayPal', null),
      ),
    ]);

    expect(payments).toEqual([]);
  });

  it('joins a shorter title into a longer one that contains all its words', () => {
    const payments = recurringPayments([
      ...['01', '02', '03'].map((m) => unmarked(`2026-${m}-05`, 30000, 'Gutschrift a/Alex', 11)),
      ...['04', '05', '06'].map((m) =>
        unmarked(`2026-${m}-05`, 30000, 'Alex · Gutschrift a/Alex', 11),
      ),
      // Same words, but another category: a different payment.
      ...['01', '02', '03'].map((m) => unmarked(`2026-${m}-07`, 2000, 'Gutschrift a/Alex', 14)),
    ]);

    expect(payments.map((p) => [p.title, p.dates.length, p.ended])).toEqual([
      ['Alex · Gutschrift a/Alex', 6, false],
      ['Gutschrift a/Alex', 3, true],
    ]);
  });

  it('adds unmarked transactions to a payment that has one marked as recurring', () => {
    const payments = recurringPayments([
      { ...tx('2026-05-03', 800, GIRO, null, 20), title: 'Rent', recurring: true },
      unmarked('2026-06-03', 800, 'Rent'),
    ]);

    expect(payments.map((p) => [p.dates, p.intervalMonths])).toEqual([
      [['2026-05-03', '2026-06-03'], 1],
    ]);
  });
});

describe('paymentTitle', () => {
  it('drops words with digits and separators left at the ends', () => {
    expect(paymentTitle('Rent 03/26')).toBe('Rent');
    expect(paymentTitle('Invoice 2026-03 - Cloud storage')).toBe('Invoice - Cloud storage');
    expect(paymentTitle('Electricity - 0815')).toBe('Electricity');
  });

  it('keeps the title when nothing but numbers would be left', () => {
    expect(paymentTitle('2026')).toBe('2026');
  });
});
