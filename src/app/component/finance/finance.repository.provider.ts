import { Provider } from '@angular/core';
import { DemoFinanceRepository } from './demo-finance.repository';
import { FinanceRepository } from './finance.repository';

/**
 * Public build: made-up data. The lan build replaces this file with
 * finance.repository.provider.lan.ts (see angular.json), so each build contains only the
 * repository it uses.
 */
export const FINANCE_REPOSITORY: Provider = {
  provide: FinanceRepository,
  useClass: DemoFinanceRepository,
};
