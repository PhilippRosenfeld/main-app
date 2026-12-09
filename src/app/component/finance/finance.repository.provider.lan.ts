import { Provider } from '@angular/core';
import { FinanceRepository } from './finance.repository';
import { HttpFinanceRepository } from './http-finance.repository';

/** Lan build: the real data from the backend. Replaces finance.repository.provider.ts. */
export const FINANCE_REPOSITORY: Provider = {
  provide: FinanceRepository,
  useClass: HttpFinanceRepository,
};
