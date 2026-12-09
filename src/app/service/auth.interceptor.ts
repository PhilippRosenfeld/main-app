import { HttpContextToken, HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { API_BASE } from './api';
import { AuthService } from './auth';

/**
 * Marks a request to a public endpoint made on behalf of any visitor: it is sent without the
 * token, and a 401 neither signs out nor redirects to the login page.
 */
export const ANONYMOUS = new HttpContextToken<boolean>(() => false);

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const router = inject(Router);

  // Only ever send the token to our own API, never to third-party URLs.
  const isApiRequest = req.url.startsWith(`${API_BASE}/`);
  const isLoginRequest = req.url === auth.loginUrl;
  const isAnonymous = req.context.get(ANONYMOUS);
  const token = isApiRequest && !isLoginRequest && !isAnonymous ? auth.getToken() : null;

  const request = token ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req;

  return next(request).pipe(
    catchError((error: unknown) => {
      if (
        isApiRequest &&
        !isLoginRequest &&
        !isAnonymous &&
        error instanceof HttpErrorResponse &&
        error.status === 401
      ) {
        auth.logout();
        router.navigate(['/login'], { queryParams: { returnUrl: router.url } });
      }
      return throwError(() => error);
    }),
  );
};
