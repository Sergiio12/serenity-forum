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
 * Restricts a route to the moderation team (STAFF or ADMIN); others go home.
 */
export const staffGuard: CanActivateFn = () => {
  const auth = inject(AuthStore);
  const router = inject(Router);
  if (auth.isStaff()) {
    return true;
  }
  return router.createUrlTree(['/']);
};

/**
 * Restricts a route to administrators; everyone else goes home.
 */
export const adminGuard: CanActivateFn = () => {
  const auth = inject(AuthStore);
  const router = inject(Router);
  if (auth.isAdmin()) {
    return true;
  }
  return router.createUrlTree(['/']);
};
