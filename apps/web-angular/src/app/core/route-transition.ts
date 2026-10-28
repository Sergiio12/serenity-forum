import { ActivatedRouteSnapshot } from '@angular/router';

/**
 * Do not crossfade a private-message screen over its next destination. The
 * browser's old-view snapshot can otherwise show a previous conversation (or
 * its draft) briefly under the new URL and block pointer input during the fade.
 */
export function skipMessageViewTransition(
  from: ActivatedRouteSnapshot,
  to: ActivatedRouteSnapshot,
  transition: Pick<ViewTransition, 'ready' | 'skipTransition'>,
): void {
  if (isMessageScreen(from) || isMessageScreen(to)) {
    // Waiting for the snapshot to be ready avoids rejecting `ready`, which
    // Angular otherwise reports as an error when skipTransition is immediate.
    void transition.ready.then(() => transition.skipTransition(), () => undefined);
  }
}

function isMessageScreen(root: ActivatedRouteSnapshot): boolean {
  return root.firstChild?.url[0]?.path === 'mensajes';
}
