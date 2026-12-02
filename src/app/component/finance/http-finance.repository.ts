import { inject, Injectable } from '@angular/core';
import { FinanceData, FinanceRepository } from './finance.repository';
import { Observable } from 'rxjs';
import { HttpClient } from '@angular/common/http';
import { API_BASE } from '../../service/api';

@Injectable()
export class HttpFinanceRepository extends FinanceRepository {
  private readonly http = inject(HttpClient);

  override load(): Observable<FinanceData> {
    return this.http.get<FinanceData>(`${API_BASE}/finance`);
  }
}
