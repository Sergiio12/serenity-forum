import type { AuthStore } from './auth-store';

/** A step-up keeps the session; signing in again (even as the same user) does not. */
export function sessionIdentity(auth: AuthStore): string {
  const user = auth.isAuthenticated() ? auth.user() : null;
  const boundary = auth.sessionBoundary?.() ?? auth.sessionEpoch?.() ?? 0;
  return JSON.stringify([boundary, auth.isAuthenticated(), user?.id ?? null, user?.username ?? null]);
}
