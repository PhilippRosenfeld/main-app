import { balanceHistory, nextMonth } from './finance.balances';
import { Account } from './finance.model';
import { FIXTURE, GIRO, SAVINGS, tx } from './finance.testing';

const ACCOUNTS: Account[] = [
  { id: GIRO, name: 'Checking', owner: 'A', openingBalance: 500 },
  { id: SAVINGS, name: 'Savings', owner: 'B', openingBalance: 1000 },
];

describe('balanceHistory', () => {
  it('starts at the opening balances and follows every month', () => {
    const history = balanceHistory(ACCOUNTS, FIXTURE);

    expect(history.map(({ month, total }) => [month, total])).toEqual([
      // January: +1000 salary, -400 rent, -100 electricity; the transfer stays within.
      ['2026-01', 2000],
      ['2026-02', 2600],
    ]);
    expect(history[0].byAccount).toEqual(
      new Map([
        [GIRO, 800],
        [SAVINGS, 1200],
      ]),
    );
  });

  it('fills months without transactions with the previous balance', () => {
    const history = balanceHistory(ACCOUNTS, [
      tx('2025-11-01', 100, null, GIRO),
      tx('2026-01-01', 100, GIRO, null),
    ]);

    expect(history.map(({ month, total }) => [month, total])).toEqual([
      ['2025-11', 1600],
      ['2025-12', 1600],
      ['2026-01', 1500],
    ]);
  });

  it('is empty without transactions', () => {
    expect(balanceHistory(ACCOUNTS, [])).toEqual([]);
  });
});

describe('nextMonth', () => {
  it('rolls over into the next year', () => {
    expect(nextMonth('2026-11')).toBe('2026-12');
    expect(nextMonth('2026-12')).toBe('2027-01');
  });
});
