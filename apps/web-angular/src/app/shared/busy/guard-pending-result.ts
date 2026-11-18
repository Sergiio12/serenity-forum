import { Observer } from 'rxjs';

import { PendingObserver } from './pending-actions';

/**
 * Drop callbacks that hold an old view or session without cancelling a write
 * which may already have reached the server. When it finishes, the caller can
 * invalidate a fresh view instead of applying the stale result to it.
 */
export function guardPendingResult<T>(signals: readonly AbortSignal[], valid: () => boolean, stale: () => void,
  observer: Partial<Observer<T>>): PendingObserver<T> {
  let handlers: Partial<Observer<T>> | null = observer;
  let isCurrent: (() => boolean) | null = valid;
  let finished = false;
  const forget = () => { handlers = null; isCurrent = null; };
  if (signals.some((item) => item.aborted) || !valid()) { forget(); }
  else { signals.forEach((item) => item.addEventListener('abort', forget, { once: true })); }
  const takeHandlers = () => {
    signals.forEach((item) => item.removeEventListener('abort', forget));
    const current = isCurrent?.() ? handlers : null;
    forget();
    return current;
  };
  return {
    next: (value) => {
      finished = true;
      const current = takeHandlers();
      if (current) { current.next?.(value); } else { stale(); }
    },
    error: (error) => {
      finished = true;
      const current = takeHandlers();
      if (current) { current.error?.(error); } else { stale(); }
    },
    complete: () => {
      if (finished) { return; }
      const current = takeHandlers();
      if (current) { current.complete?.(); } else { stale(); }
    },
    dispose: () => { takeHandlers(); },
  };
}
