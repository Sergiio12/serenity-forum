import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { from, throwError } from 'rxjs';
import { catchError, switchMap } from 'rxjs/operators';

import { AuthStore } from './auth-store';
import { PROBLEM_TYPES, isProblemType } from './problem-detail';
import { StepUpService } from './step-up.service';

/**
 * Repeats a sensitive call once the credentials were re-proven (S-56): a
 * `step-up-required` answer opens the re-authentication dialog and, if the
 * person confirms, the same request goes out again with the renewed token.
 * Innermost interceptor on purpose: the retried request already carries the
 * language header, and only the bearer changes. The re-authentication calls
 * themselves are never retried, whatever they answer.
 */
export const stepUpInterceptor: HttpInterceptorFn = (request, next) => {
  if (request.url.startsWith('/api/auth/reauth')) {
    return next(request);
  }
  const stepUp = inject(StepUpService);
  const auth = inject(AuthStore);
  return next(request).pipe(
    catchError((error: unknown) => {
      if (!(error instanceof HttpErrorResponse) || error.status !== 403
          || !isProblemType(error, PROBLEM_TYPES.stepUpRequired)) {
        return throwError(() => error);
      }
      return from(stepUp.prove()).pipe(
        switchMap((proven) => {
          const token = auth.token();
          if (!proven || !token) {
            return throwError(() => error);
          }
          return next(request.clone({ setHeaders: { Authorization: `Bearer ${token}` } }));
        }),
      );
    }),
  );
};
