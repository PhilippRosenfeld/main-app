import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpContext } from '@angular/common/http';
import { Observable } from 'rxjs';
import { API_BASE } from './api';
import { ANONYMOUS } from './auth.interceptor';

export interface AtmoReading {
  temp: number;
  humidity: number;
  pressure: number;
  timestamp: string;
}

@Injectable({
  providedIn: 'root',
})
export class AtmoService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${API_BASE}/atmo`;

  /** With `anonymous`, the request is sent without the token and a 401 does not sign out. */
  getLatest({ anonymous = false } = {}): Observable<AtmoReading> {
    return this.http.get<AtmoReading>(this.apiUrl, {
      context: new HttpContext().set(ANONYMOUS, anonymous),
    });
  }

  getAll(limit = 50): Observable<AtmoReading[]> {
    return this.http.get<AtmoReading[]>(`${this.apiUrl}/all?limit=${limit}`);
  }
}
