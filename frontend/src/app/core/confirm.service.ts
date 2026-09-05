import { Injectable, signal } from '@angular/core';

/** Texts and tone of a confirmation dialog. */
export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

/** Internal state of a pending confirmation. */
interface PendingConfirm extends ConfirmOptions {
  resolve: (confirmed: boolean) => void;
}

/**
 * Promise based confirmation dialogs: any component calls {@link confirm} and the
 * single `<app-confirm-outlet>` rendered in the shell displays the dialog.
 */
@Injectable({ providedIn: 'root' })
export class ConfirmService {
  private readonly pending = signal<PendingConfirm | null>(null);

  readonly current = this.pending.asReadonly();

  /** Opens the dialog and resolves with the user's choice. */
  confirm(options: ConfirmOptions): Promise<boolean> {
    return new Promise((resolve) => {
      this.pending.set({ ...options, resolve });
    });
  }

  /** Closes the dialog with the given answer. */
  settle(confirmed: boolean): void {
    const request = this.pending();
    if (request) {
      this.pending.set(null);
      request.resolve(confirmed);
    }
  }
}
