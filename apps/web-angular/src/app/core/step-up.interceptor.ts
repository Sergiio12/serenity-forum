import { DOCUMENT } from '@angular/common';
import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, from, switchMap, throwError } from 'rxjs';

import { AuthStore } from './auth-store';
import { sameOriginApiPath } from './api-url';
import { isProblemType, PROBLEM_TYPES } from './problem-detail';
import { StepUpService } from './step-up.service';

/** Retry a sensitive action only with the renewal of the session that sent it. */
export const stepUpInterceptor: HttpInterceptorFn = (request, next) => {
  const auth = inject(AuthStore);
  const path = sameOriginApiPath(request.url, inject(DOCUMENT).location?.origin);
  const epoch = auth.sessionEpoch();
  const token = auth.token();
  if (!path || path.startsWith('/api/auth/reauth') || !token) {
    return next(request);
  }
  const stepUp = inject(StepUpService);
  return next(request).pipe(
    catchError((error: unknown) => {
      if (!(error instanceof HttpErrorResponse) || error.status !== 403
        || !isProblemType(error, PROBLEM_TYPES.stepUpRequired)
        || auth.sessionEpoch() !== epoch || auth.token() !== token) {
        return throwError(() => error);
      }
      return from(stepUp.prove()).pipe(
        switchMap((proof) => {
          if (!proof || proof.fromEpoch !== epoch || proof.fromToken !== token
            || proof.toEpoch !== auth.sessionEpoch() || proof.toToken !== auth.token()) {
            return throwError(() => error);
          }
          return next(request.clone({ setHeaders: { Authorization: `Bearer ${proof.toToken}` } }));
        }),
      );
    }),
  );
};
