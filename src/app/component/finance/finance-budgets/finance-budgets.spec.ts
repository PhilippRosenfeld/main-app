import { TestBed } from '@angular/core/testing';
import { CATEGORIES, FIXTURE } from '../finance.testing';
import { BudgetSave, FinanceBudgetsComponent, budgetMonth } from './finance-budgets';

describe('budgetMonth', () => {
  it('uses the selected month, or the latest month with data', () => {
    expect(budgetMonth(FIXTURE, '2026-01')).toBe('2026-01');
    expect(budgetMonth(FIXTURE, '2026')).toBe('2026-02');
    expect(budgetMonth(FIXTURE, null)).toBe('2026-02');
    expect(budgetMonth(FIXTURE, '2025')).toBeNull();
  });
});

describe('FinanceBudgetsComponent', () => {
  async function render(editable: boolean) {
    const fixture = TestBed.createComponent(FinanceBudgetsComponent);
    fixture.componentRef.setInput('budgets', [
      { categoryId: 2, amount: 450 },
      { categoryId: 21, amount: 200 },
    ]);
    fixture.componentRef.setInput('categories', CATEGORIES);
    fixture.componentRef.setInput('transactions', FIXTURE);
    fixture.componentRef.setInput('period', '2026-01');
    fixture.componentRef.setInput('editable', editable);
    await fixture.whenStable();
    return { fixture, element: fixture.nativeElement as HTMLElement };
  }

  it('shows the spending against each limit and marks exceeded budgets', async () => {
    const { element } = await render(false);

    const budgets = [...element.querySelectorAll('.budget')].map((budget) => ({
      name: budget.querySelector('.budget-name')!.textContent!.trim(),
      summary: budget.querySelector('.budget-summary')!.textContent!.trim(),
      over: budget.classList.contains('is-over'),
    }));
    expect(budgets).toEqual([
      { name: 'Housing', summary: '€0.50 over', over: true },
      { name: 'Electricity', summary: '€1.00 left', over: false },
    ]);
    expect(element.querySelector('[role="meter"]')!.getAttribute('aria-valuetext')).toBe(
      '€5.00 of €4.50',
    );
  });

  it('has no edit controls when read-only', async () => {
    const { element } = await render(false);

    expect(element.querySelector('.budget-form')).toBeNull();
    expect(element.querySelector('.budget .icon-btn')).toBeNull();
  });

  it('sets a budget in cents', async () => {
    const { fixture, element } = await render(true);
    const saved: BudgetSave[] = [];
    fixture.componentInstance.save.subscribe((budget) => saved.push(budget));

    element.querySelector<HTMLSelectElement>('#budget-category')!.value = '20';
    element.querySelector<HTMLInputElement>('#budget-amount')!.value = '850.5';
    element.querySelector<HTMLFormElement>('.budget-form')!.requestSubmit();

    expect(saved).toEqual([{ categoryId: 20, amount: 85050 }]);
  });
});
