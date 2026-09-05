import { Injectable, signal } from '@angular/core';

interface Toast {
  id: number;
  message: string;
  tone: 'info' | 'error';
}

/**
 * Minimal global toast notifications.
 */
@Injectable({ providedIn: 'root' })
export class ToastService {
  private nextId = 0;
  readonly toasts = signal<Toast[]>([]);

  /** Shows a short-lived confirmation. */
  info(message: string): void {
    this.push({ message, tone: 'info' });
  }

  /** Shows an error message that stays a bit longer. */
  error(message: string): void {
    this.push({ message, tone: 'error', });
  }

  /** Removes a toast once its timeout elapses (called by the outlet). */
  dismiss(id: number): void {
    this.toasts.update((list) => list.filter((toast) => toast.id !== id));
  }

  private push(toast: Omit<Toast, 'id'>): void {
    const id = ++this.nextId;
    this.toasts.update((list) => [...list, { ...toast, id }]);
    setTimeout(() => this.dismiss(id), toast.tone === 'error' ? 6000 : 3500);
  }
}
