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
      accounts: [{ id: 1, name: 'Girokonto', owner: 'Test' }],
      categories: [{ id: 1, parentId: null, name: 'income', kind: 'income' }],
      transactions: [],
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
});
