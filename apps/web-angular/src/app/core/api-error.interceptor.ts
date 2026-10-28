import { HttpErrorResponse, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { EMPTY, throwError } from 'rxjs';
import { catchError } from 'rxjs/operators';

import { AuthStore } from './auth-store';

/**
 * Anonymous API endpoints, mirrored from PublicRoutes.PUBLIC_ANY. These have
 * their own credentials (login, mail token, or rate limit) and must still work
 * without a session. All other API writes require a member.
 */
const PUBLIC_ENDPOINTS = new Set([
  '/api/auth/register', '/api/auth/login', '/api/auth/login/verify',
  '/api/auth/login/passkey/options', '/api/auth/login/passkey', '/api/auth/username-available',
  '/api/auth/verify-email', '/api/auth/password-reset', '/api/auth/password-reset/confirm',
  '/api/auth/change-email/confirm', '/api/notifications/stream', '/api/search/quick',
  '/api/digest/confirm', '/api/digest/unsubscribe', '/api/csp-report',
]);

/** Only same-origin API calls are subject to this client-side convenience gate. */
function apiPath(request: HttpRequest<unknown>): string | null {
  try {
    const url = new URL(request.url, window.location.origin);
    return url.origin === window.location.origin && url.pathname.startsWith('/api/') ? url.pathname : null;
  } catch {
    return null;
  }
}

/**
 * Prevent guest writes before they reach the network. Completion is silent so
 * component error handlers do not show a failure for an action never sent.
 * The backend remains responsible for authorization of every actual request.
 * A rejected authenticated session is handled separately, as before.
 */
export const apiErrorInterceptor: HttpInterceptorFn = (request, next) => {
  const auth = inject(AuthStore);
  const path = apiPath(request);
  const isPublic = path !== null && PUBLIC_ENDPOINTS.has(path);
  const isWrite = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method);
  if (path && isWrite && !isPublic && !auth.isAuthenticated()) {
    auth.redirectGuestToLogin();
    return EMPTY;
  }

  return next(request).pipe(
    catchError((error: unknown) => {
      if (error instanceof HttpErrorResponse && error.status === 401 && path && !isPublic
          && path !== '/api/auth/reauth' && !path.startsWith('/api/auth/reauth/')
          && auth.isAuthenticated()) {
        auth.sessionExpired();
      }
      return throwError(() => error);
    }),
  );
};
