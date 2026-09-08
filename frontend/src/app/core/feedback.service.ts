import { Injectable, computed, signal } from '@angular/core';

/**
 * Kinds of global feedback, ordered by severity. The duration of each card
 * grows with its gravity and critical problems never dismiss themselves.
 */
export type FeedbackKind = 'success' | 'info' | 'warning' | 'error' | 'critical';

/** A quick action attached to a card ("Iniciar sesión", "Reintentar"…). */
export interface FeedbackAction {
  readonly label: string;
  readonly run: () => void;
}

/** One card of the global message system. */
export interface FeedbackMessage {
  readonly id: number;
  readonly kind: FeedbackKind;
  readonly message: string;
  readonly actions: readonly FeedbackAction[];
  /** Milliseconds before auto-dismiss; 0 means persistent. */
  readonly duration: number;
}

interface FeedbackOptions {
  actions?: readonly FeedbackAction[];
  /** Overrides the kind's default duration (ms; 0 keeps it until closed). */
  duration?: number;
}

const DEFAULT_DURATION: Record<FeedbackKind, number> = {
  success: 3200,
  info: 4000,
  warning: 6000,
  error: 8000,
  critical: 0,
};

/** Maximum number of cards on screen; the oldest non-critical one leaves. */
const MAX_VISIBLE = 4;

/** Same kind + text inside this window collapses into one card. */
const DEDUPE_WINDOW_MS = 2000;

/**
 * The global message system of the board: one queue of cards rendered by the
 * feedback outlet under the navbar (top-center on desktop, full-width band on
 * mobile). Cards deduplicate, cap the queue, attach actions and never depend
 * on the page that raised them.
 */
@Injectable({ providedIn: 'root' })
export class FeedbackService {

  private readonly queue = signal<FeedbackMessage[]>([]);
  private nextId = 1;
  private readonly lastShown = new Map<string, number>();
  private readonly timers = new Map<number, ReturnType<typeof setTimeout>>();

  /** Cards currently on screen, oldest first. */
  readonly messages = computed(() => this.queue());

  success(message: string, options: FeedbackOptions = {}): void {
    this.push('success', message, options);
  }

  info(message: string, options: FeedbackOptions = {}): void {
    this.push('info', message, options);
  }

  warning(message: string, options: FeedbackOptions = {}): void {
    this.push('warning', message, options);
  }

  error(message: string, options: FeedbackOptions = {}): void {
    this.push('error', message, options);
  }

  /** A blocking problem: it stays until the member closes it. */
  critical(message: string, options: FeedbackOptions = {}): void {
    this.push('critical', message, options);
  }

  dismiss(id: number): void {
    const timer = this.timers.get(id);
    if (timer) {
      clearTimeout(timer);
      this.timers.delete(id);
    }
    this.queue.update((cards) => cards.filter((card) => card.id !== id));
  }

  /** Runs the action of a card and closes it. */
  act(id: number, action: FeedbackAction): void {
    this.dismiss(id);
    action.run();
  }

  /** Drops every card of a context switch (e.g. session change). */
  clear(): void {
    for (const timer of this.timers.values()) {
      clearTimeout(timer);
    }
    this.timers.clear();
    this.queue.set([]);
    this.lastShown.clear();
  }

  private push(kind: FeedbackKind, message: string, options: FeedbackOptions): void {
    const key = `${kind}:${message}`;
    const now = Date.now();
    const previous = this.lastShown.get(key) ?? 0;
    if (now - previous < DEDUPE_WINDOW_MS) {
      return;
    }
    this.lastShown.set(key, now);

    const card: FeedbackMessage = {
      id: this.nextId++,
      kind,
      message,
      actions: options.actions ?? [],
      duration: options.duration ?? DEFAULT_DURATION[kind],
    };
    this.queue.update((cards) => {
      const visible = [...cards, card];
      while (visible.length > MAX_VISIBLE) {
        const oldestDroppable = visible.findIndex((candidate) => candidate.kind !== 'critical');
        if (oldestDroppable === -1) {
          break;
        }
        visible.splice(oldestDroppable, 1);
      }
      return visible;
    });
    if (card.duration > 0) {
      this.timers.set(card.id, setTimeout(() => this.dismiss(card.id), card.duration));
    }
  }
}
