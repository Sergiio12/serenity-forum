import type { AuthStore } from '../../core/auth-store';

/** A verified step-up rotates the token without changing the moderator's session. */
export function moderationSession(auth: AuthStore): number {
  return auth.sessionBoundary?.() ?? auth.sessionEpoch?.() ?? 0;
}
