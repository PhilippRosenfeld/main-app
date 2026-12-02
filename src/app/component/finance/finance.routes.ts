import { Routes } from '@angular/router';
import { environment } from '../../../environments/environment';
import { DemoFinanceRepository } from './demo-finance.repository';
import { FinancePageComponent } from './finance-page/finance-page';
import { FinanceRepository } from './finance.repository';
import { HttpFinanceRepository } from './http-finance.repository';

// Loaded lazily from app.routes.ts, so none of the finance code is part of the initial bundle.
export const FINANCE_ROUTES: Routes = [
  {
    path: '',
    component: FinancePageComponent,
    title: 'Finanzen · Mezzanine',
    providers: [
      {
        provide: FinanceRepository,
        useClass:
          environment.financeMode === 'live' ? HttpFinanceRepository : DemoFinanceRepository,
      },
    ],
  },
];
