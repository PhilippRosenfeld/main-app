import { TestBed } from '@angular/core/testing';
import { Account, Category, CategoryRule, Transaction, TransactionDraft } from '../finance.model';
import { tx } from '../finance.testing';
import { FinanceImportComponent } from './finance-import';

const ACCOUNTS: Account[] = [
  { id: 1, name: 'Checking', owner: 'Test', openingBalance: 0 },
  { id: 2, name: 'Savings', owner: 'Test', openingBalance: 0 },
];

const CATEGORIES: Category[] = [
  { id: 3, parentId: null, name: 'Consumption', kind: 'expense' },
  { id: 30, parentId: 3, name: 'Groceries', kind: 'expense' },
  { id: 10, parentId: null, name: 'Salary', kind: 'income' },
];

const RULES: CategoryRule[] = [
  { id: 1, pattern: 'billa', categoryId: 30, accountId: null },
  { id: 2, pattern: 'Wertpapier', categoryId: null, accountId: 2 },
];

/** A George export: semicolons, decimal comma, German header. */
const GEORGE_CSV = [
  'Buchungsdatum;Partnername;Betrag;Buchungs-Info',
  '03.02.2026;BILLA AG;-23,40;Filiale 1100',
  '01.02.2026;Employer;2.500,00;Salary February',
  '05.02.2026;SPAR;-8,10;',
].join('\r\n');

async function render(existing: Transaction[] = []) {
  const fixture = TestBed.createComponent(FinanceImportComponent);
  fixture.componentRef.setInput('accounts', ACCOUNTS);
  fixture.componentRef.setInput('categories', CATEGORIES);
  fixture.componentRef.setInput('rules', RULES);
  fixture.componentRef.setInput('existing', existing);
  await fixture.whenStable();
  const element = fixture.nativeElement as HTMLElement;

  const imported: TransactionDraft[][] = [];
  fixture.componentInstance.import.subscribe((drafts) => imported.push(drafts));

  const upload = async (content: string, name = 'export.csv') => {
    const input = element.querySelector<HTMLInputElement>('#imp-file')!;
    Object.defineProperty(input, 'files', { value: [new File([content], name)] });
    input.dispatchEvent(new Event('change'));
    // FileReader works asynchronously.
    await vi.waitFor(() => expect(element.querySelector('.imp-table')).not.toBeNull());
    await fixture.whenStable();
  };
  const rows = () =>
    [...element.querySelectorAll('.imp-table tbody tr')].map((row) =>
      [...row.querySelectorAll('td')].slice(1, 4).map((cell) => cell.textContent!.trim()),
    );
  const importButton = () =>
    [...element.querySelectorAll<HTMLButtonElement>('.form-actions .btn')].find((button) =>
      button.textContent!.includes('Import'),
    )!;
  return { fixture, element, upload, rows, importButton, imported };
}

describe('FinanceImportComponent', () => {
  it('previews a bank export with categories from the rules', async () => {
    const { element, upload, rows, importButton } = await render();

    await upload(GEORGE_CSV);

    expect(rows()).toEqual([
      ['3 Feb 2026', 'BILLA AG · Filiale 1100', '−€23.40'],
      ['1 Feb 2026', 'Employer · Salary February', '+€2,500.00'],
      ['5 Feb 2026', 'SPAR', '−€8.10'],
    ]);
    const categories = [...element.querySelectorAll<HTMLSelectElement>('.imp-table select')].map(
      (select) => select.selectedOptions[0].textContent!.trim(),
    );
    expect(categories).toEqual(['— Groceries', 'No category', 'No category']);
    expect(importButton().textContent!.trim()).toContain('Import 3 transactions');
  });

  it('imports the checked rows into the chosen account', async () => {
    const { fixture, element, upload, importButton, imported } = await render();
    await upload(GEORGE_CSV);

    const checks = element.querySelectorAll<HTMLInputElement>('.imp-table input[type="checkbox"]');
    checks[2].checked = false;
    checks[2].dispatchEvent(new Event('change'));
    await fixture.whenStable();
    importButton().click();

    expect(imported).toHaveLength(1);
    expect(
      imported[0].map(({ title, amount, sourceAccountId, targetAccountId, categoryId }) => ({
        title,
        amount,
        sourceAccountId,
        targetAccountId,
        categoryId,
      })),
    ).toEqual([
      {
        title: 'BILLA AG · Filiale 1100',
        amount: 2340,
        sourceAccountId: 1,
        targetAccountId: null,
        categoryId: 30,
      },
      {
        title: 'Employer · Salary February',
        amount: 250000,
        sourceAccountId: null,
        targetAccountId: 1,
        categoryId: null,
      },
    ]);
  });

  it('leaves out rows that were imported before', async () => {
    const saved = { ...tx('2026-02-03', 2340, 1, null, 30), title: 'BILLA AG · Filiale 1100' };
    const { element, upload, importButton } = await render([saved]);

    await upload(GEORGE_CSV);

    expect(element.querySelector('.imp-status')!.textContent).toContain('Already imported?');
    expect(importButton().textContent).toContain('Import 2 transactions');
  });

  it('leaves out the top-ups of a PayPal download from the bank account', async () => {
    const { element, upload, importButton } = await render();
    const preset = element.querySelector<HTMLSelectElement>('#imp-preset')!;
    preset.value = 'paypal';
    preset.dispatchEvent(new Event('change'));

    await upload(
      [
        '"Datum","Name","Typ","Währung","Brutto","Auswirkung auf Guthaben"',
        '"05.05.2026","Shop","Express-Checkout-Zahlung","EUR","-21,36","Soll"',
        '"05.05.2026","","Bankgutschrift auf PayPal-Konto","EUR","21,36","Haben"',
      ].join('\r\n'),
    );

    const status = element.querySelector('.imp-status')!;
    expect(status.textContent).toContain('booked there');
    // An explanation, not a warning.
    expect(status.classList).toContain('is-note');
    expect(importButton().textContent).toContain('Import 1 transaction');
  });

  it('maps the columns by hand for other banks', async () => {
    const { fixture, element, upload, rows } = await render();
    const select = async (selector: string, value: string) => {
      const control = element.querySelector<HTMLSelectElement>(selector)!;
      control.value = value;
      control.dispatchEvent(new Event('change'));
      await fixture.whenStable();
    };

    await select('#imp-preset', 'manual');
    await upload('when,what,how much\n2026-02-03,Bakery,-3.20\n');
    await select('#imp-date', '0');
    await select('#imp-date-format', 'YMD');
    await select('#imp-amount', '2');
    await select('#imp-decimal', '.');
    const title = element.querySelectorAll<HTMLInputElement>('.imp-title-columns input')[1];
    title.checked = true;
    title.dispatchEvent(new Event('change'));
    await fixture.whenStable();

    expect(rows()).toEqual([['3 Feb 2026', 'Bakery', '−€3.20']]);
  });

  it('turns rows into transfers with a transfer rule, in both directions', async () => {
    const { element, upload, importButton, imported } = await render();

    await upload(
      [
        'Buchungsdatum;Partnername;Betrag;Buchungs-Info',
        '03.02.2026;;-500,00;Wertpapier-Kauf',
        '04.02.2026;;200,00;Wertpapier-Verkauf',
      ].join('\n'),
    );

    const choices = [...element.querySelectorAll<HTMLSelectElement>('.imp-table select')].map(
      (select) => select.selectedOptions[0].textContent!.trim(),
    );
    expect(choices).toEqual(['⇄ Savings', '⇄ Savings']);
    importButton().click();
    expect(
      imported[0].map(({ sourceAccountId, targetAccountId, categoryId }) => ({
        sourceAccountId,
        targetAccountId,
        categoryId,
      })),
    ).toEqual([
      { sourceAccountId: 1, targetAccountId: 2, categoryId: null },
      { sourceAccountId: 2, targetAccountId: 1, categoryId: null },
    ]);
  });
});
