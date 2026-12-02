import { Account, Category, Transaction } from './finance.model';
import { Observable } from 'rxjs';

export interface FinanceData {
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
}

export abstract class FinanceRepository {
  abstract load(): Observable<FinanceData>;
}
