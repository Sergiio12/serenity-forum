import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { throwError } from 'rxjs';
import { catchError } from 'rxjs/operators';

import { AuthStore } from './auth-store';

/**
 * Endpoints whose own 401 is part of the flow (bad credentials), not an
 * expired session. `/api/auth/reauth` is the step-up dialog: a wrong password
 * there must keep the session alive so the person can try again.
 */
const AUTH_ENDPOINTS = ['/api/auth/login', '/api/auth/register', '/api/auth/reauth'];

/**
 * Global HTTP layer: surfaces a friendly critical notice when the session is
 * rejected mid-flight (401 outside the auth endpoints), resets the session
 * through the AuthStore (single source of truth: the backend) —or, when no
 * session existed at all, reconducts the anonymous action to the login page—
 * and annotates every error with a human message for the calling component.
 */
export const apiErrorInterceptor: HttpInterceptorFn = (request, next) => {
  const auth = inject(AuthStore);

  return next(request).pipe(
    catchError((error: unknown) => {
      if (error instanceof HttpErrorResponse && error.status === 401
          && !AUTH_ENDPOINTS.some((endpoint) => request.url.startsWith(endpoint))) {
        if (auth.isAuthenticated()) {
          // The backend revoked the session: one card + redirect live inside
          // the AuthStore so every concurrent request collapses into it.
          auth.sessionExpired();
        } else if (request.method !== 'GET') {
          // An anonymous visitor fired a real action: the security trail
          // already stores the attempt with their address; send them to the
          // login page with the return URL.
          auth.redirectGuestToLogin();
        }
      }
      return throwError(() => error);
    }),
  );
};
