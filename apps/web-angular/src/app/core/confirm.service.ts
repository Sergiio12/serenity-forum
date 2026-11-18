import { Injectable, computed, signal } from '@angular/core';

/** Texts and tone of a confirmation dialog. */
export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

/** Optional lifetime of a question containing session-scoped information. */
export interface ConfirmScope {
  /** Also checked on render and on acceptance, before a scheduled cleanup can run. */
  isCurrent: () => boolean;
  /** Aborting any owner closes this question, not a subsequent unrelated one. */
  signals?: readonly AbortSignal[];
}

interface PendingConfirm extends ConfirmOptions {
  scope?: ConfirmScope;
  resolve: (confirmed: boolean) => void;
}

/** One promise-based confirmation at a time, rendered in the shell. */
@Injectable({ providedIn: 'root' })
export class ConfirmService {
  private readonly pending = signal<PendingConfirm | null>(null);

  /** Never render an old account's question while its owner awaits cleanup. */
  readonly current = computed(() => {
    const request = this.pending();
    return request && (request.scope?.isCurrent() ?? true) ? request : null;
  });

  confirm(options: ConfirmOptions, scope?: ConfirmScope): Promise<boolean> {
    if (this.pending() || (scope && (!scope.isCurrent() || scope.signals?.some((item) => item.aborted)))) {
      return Promise.resolve(false);
    }
    return new Promise((resolve) => {
      const abort = () => {
        if (this.pending() === request) { this.settle(false); }
      };
      const request: PendingConfirm = {
        ...options, scope,
        resolve: (confirmed) => {
          scope?.signals?.forEach((item) => item.removeEventListener('abort', abort));
          resolve(confirmed);
        },
      };
      this.pending.set(request);
      scope?.signals?.forEach((item) => item.addEventListener('abort', abort, { once: true }));
    });
  }

  /** Closes the current dialog; an invalidated question can never be accepted. */
  settle(confirmed: boolean): void {
    const request = this.pending();
    if (request) {
      this.pending.set(null);
      request.resolve(confirmed && (request.scope?.isCurrent() ?? true));
    }
  }
}
