import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { API_BASE } from '../../service/api';
import {
  Budget,
  CategoryRule,
  CategoryRuleDraft,
  Cents,
  Transaction,
  TransactionDraft,
} from './finance.model';
import { FinanceData, FinanceRepository } from './finance.repository';

const BASE = `${API_BASE}/finance`;

/** Talks to the finance-service, which is only reachable in the home network. */
@Injectable()
export class HttpFinanceRepository extends FinanceRepository {
  private readonly http = inject(HttpClient);

  override readonly writable = true;

  override load(): Observable<FinanceData> {
    return this.http.get<FinanceData>(BASE);
  }

  override createTransaction(draft: TransactionDraft): Observable<Transaction> {
    return this.http.post<Transaction>(`${BASE}/transactions`, draft);
  }

  override updateTransaction(transaction: Transaction): Observable<Transaction> {
    return this.http.put<Transaction>(`${BASE}/transactions/${transaction.id}`, transaction);
  }

  override deleteTransaction(id: number): Observable<void> {
    return this.http.delete<void>(`${BASE}/transactions/${id}`);
  }

  override importTransactions(drafts: TransactionDraft[]): Observable<Transaction[]> {
    return this.http.post<Transaction[]>(`${BASE}/transactions/import`, drafts);
  }

  override saveBudget(categoryId: number, amount: Cents): Observable<Budget> {
    return this.http.put<Budget>(`${BASE}/budgets/${categoryId}`, { categoryId, amount });
  }

  override deleteBudget(categoryId: number): Observable<void> {
    return this.http.delete<void>(`${BASE}/budgets/${categoryId}`);
  }

  override createRule(draft: CategoryRuleDraft): Observable<CategoryRule> {
    return this.http.post<CategoryRule>(`${BASE}/rules`, draft);
  }

  override deleteRule(id: number): Observable<void> {
    return this.http.delete<void>(`${BASE}/rules/${id}`);
  }
}
