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
