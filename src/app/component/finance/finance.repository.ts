import { Observable } from 'rxjs';
import {
  Account,
  Budget,
  Category,
  CategoryRule,
  CategoryRuleDraft,
  Cents,
  Transaction,
  TransactionDraft,
} from './finance.model';

export interface FinanceData {
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  budgets: Budget[];
  rules: CategoryRule[];
}

export abstract class FinanceRepository {
  /** False for read-only data such as the public demo; the page then hides every edit control. */
  abstract readonly writable: boolean;

  abstract load(): Observable<FinanceData>;

  abstract createTransaction(draft: TransactionDraft): Observable<Transaction>;
  abstract updateTransaction(transaction: Transaction): Observable<Transaction>;
  abstract deleteTransaction(id: number): Observable<void>;
  /** Saves many transactions at once, e.g. from a bank statement. */
  abstract importTransactions(drafts: TransactionDraft[]): Observable<Transaction[]>;

  /** Creates or replaces the budget of `categoryId`. */
  abstract saveBudget(categoryId: number, amount: Cents): Observable<Budget>;
  abstract deleteBudget(categoryId: number): Observable<void>;

  abstract createRule(draft: CategoryRuleDraft): Observable<CategoryRule>;
  abstract deleteRule(id: number): Observable<void>;
}
