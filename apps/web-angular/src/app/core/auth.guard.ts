import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';

import { AuthStore } from './auth-store';
import { safeReturnUrl } from './return-url';

/**
 * Redirects anonymous visitors to the login page, remembering where they
 * were going so that signing in lands them there and not on the home page.
 */
export const authGuard: CanActivateFn = (_route, state) => {
  const auth = inject(AuthStore);
  const router = inject(Router);
  if (auth.isAuthenticated()) {
    return true;
  }
  const returnUrl = safeReturnUrl(state?.url);
  return router.createUrlTree(['/login'], returnUrl ? { queryParams: { returnUrl } } : {});
};

/**
 * Restricts a route to whoever may moderate: the team, and any member holding
 * a delegated `moderation.*` permission (S-27, B-72); guests sign in and
 * authenticated members without permission go home.
 */
export const staffGuard: CanActivateFn = (route, state) => {
  const auth = inject(AuthStore);
  const router = inject(Router);
  if (auth.canModerate()) {
    return true;
  }
  if (!auth.isAuthenticated()) {
    return authGuard(route, state);
  }
  return router.createUrlTree(['/']);
};

/**
 * Restricts a route to administrators; guests sign in, other members go home.
 */
export const adminGuard: CanActivateFn = (route, state) => {
  const auth = inject(AuthStore);
  const router = inject(Router);
  if (auth.isAdmin()) {
    return true;
  }
  if (!auth.isAuthenticated()) {
    return authGuard(route, state);
  }
  return router.createUrlTree(['/']);
};
