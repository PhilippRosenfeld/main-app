import { Routes } from '@angular/router';
import { FinancePageComponent } from './finance-page/finance-page';
import { FINANCE_REPOSITORY } from './finance.repository.provider';

// Loaded lazily from app.routes.ts, so none of the finance code is part of the initial bundle.
export const FINANCE_ROUTES: Routes = [
  {
    path: '',
    component: FinancePageComponent,
    title: 'Finance · Mezzanine',
    providers: [FINANCE_REPOSITORY],
  },
];
