import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { API_BASE } from '../../service/api';
import { FinanceData } from './finance.repository';
import { HttpFinanceRepository } from './http-finance.repository';

describe('HttpFinanceRepository', () => {
  let repository: HttpFinanceRepository;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), HttpFinanceRepository],
    });
    repository = TestBed.inject(HttpFinanceRepository);
    http = TestBed.inject(HttpTestingController);
  });

  // Fails the test if a request was sent that no test expected.
  afterEach(() => http.verify());

  it('loads the finance data from the backend', () => {
    const body: FinanceData = {
      accounts: [{ id: 1, name: 'Girokonto', owner: 'Test', openingBalance: 0 }],
      categories: [{ id: 1, parentId: null, name: 'income', kind: 'income' }],
      transactions: [],
      budgets: [],
      rules: [],
    };
    let result: FinanceData | undefined;

    repository.load().subscribe((data) => (result = data));

    const request = http.expectOne(`${API_BASE}/finance`);
    expect(request.request.method).toBe('GET');
    request.flush(body);

    expect(result).toEqual(body);
  });

  it('passes backend errors on to the caller', () => {
    let error: HttpErrorResponse | undefined;

    repository.load().subscribe({ error: (e: HttpErrorResponse) => (error = e) });
    http
      .expectOne(`${API_BASE}/finance`)
      .flush(null, { status: 500, statusText: 'Internal Server Error' });

    expect(error?.status).toBe(500);
  });

  it('sends every change to its endpoint', () => {
    const draft = {
      title: 'BILLA',
      amount: 2340,
      sourceAccountId: 1,
      targetAccountId: null,
      tags: [],
      date: '2026-02-03',
      recurring: false,
      categoryId: 30,
      notes: null,
    };
    const calls: [string, string, unknown][] = [
      ['POST', `${API_BASE}/finance/transactions`, draft],
      ['PUT', `${API_BASE}/finance/transactions/7`, { ...draft, id: 7 }],
      ['DELETE', `${API_BASE}/finance/transactions/7`, null],
      ['POST', `${API_BASE}/finance/transactions/import`, [draft]],
      ['PUT', `${API_BASE}/finance/budgets/30`, { categoryId: 30, amount: 45000 }],
      ['DELETE', `${API_BASE}/finance/budgets/30`, null],
      ['POST', `${API_BASE}/finance/rules`, { pattern: 'BILLA', categoryId: 30, accountId: null }],
      ['DELETE', `${API_BASE}/finance/rules/3`, null],
    ];

    repository.createTransaction(draft).subscribe();
    repository.updateTransaction({ ...draft, id: 7 }).subscribe();
    repository.deleteTransaction(7).subscribe();
    repository.importTransactions([draft]).subscribe();
    repository.saveBudget(30, 45000).subscribe();
    repository.deleteBudget(30).subscribe();
    repository.createRule({ pattern: 'BILLA', categoryId: 30, accountId: null }).subscribe();
    repository.deleteRule(3).subscribe();

    for (const [method, url, body] of calls) {
      const request = http.expectOne({ method, url });
      expect(request.request.body).toEqual(body);
      request.flush(null);
    }
    expect(repository.writable).toBe(true);
  });
});
