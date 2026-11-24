import { DOCUMENT } from '@angular/common';
import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';

import { AuthStore } from './auth-store';
import { sameOriginApiPath } from './api-url';

/**
 * Attaches the bearer token to every API request when a session exists.
 */
export const authInterceptor: HttpInterceptorFn = (request, next) => {
  const auth = inject(AuthStore);
  const token = auth.token();
  const origin = inject(DOCUMENT).location?.origin;
  if (!token || !sameOriginApiPath(request.url, origin)) {
    return next(request);
  }
  const authorized = request.clone({ setHeaders: { Authorization: `Bearer ${token}` } });
  return next(authorized);
};
