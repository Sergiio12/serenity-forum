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

type FeedbackHold = 'focus' | 'pointer';
interface FeedbackTimer {
  remaining: number;
  startedAt: number;
  handle: ReturnType<typeof setTimeout> | null;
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
  private readonly timers = new Map<number, FeedbackTimer>();
  private readonly holds = new Set<FeedbackHold>();
  private readonly pausedState = signal(false);

  /** Cards currently on screen, oldest first. */
  readonly messages = computed(() => this.queue());
  /** The progress bars pause together with the actual dismiss timers. */
  readonly paused = this.pausedState.asReadonly();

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
    this.forgetTimer(id);
    this.queue.update((cards) => cards.filter((card) => card.id !== id));
    // An empty, zero-height tray may not receive mouseleave after it vanishes.
    if (this.queue().length === 0) {
      this.holds.clear();
      this.pausedState.set(false);
    }
  }

  /** Runs the action of a card and closes it. */
  act(id: number, action: FeedbackAction): void {
    this.dismiss(id);
    action.run();
  }

  /** Keep all notices still while someone reads or operates the tray. */
  pause(reason: FeedbackHold): void {
    if (this.holds.has(reason)) { return; }
    this.holds.add(reason);
    if (this.holds.size > 1) { return; }
    const now = Date.now();
    for (const timer of this.timers.values()) {
      if (timer.handle === null) { continue; }
      clearTimeout(timer.handle);
      timer.handle = null;
      timer.remaining = Math.max(0, timer.remaining - (now - timer.startedAt));
    }
    this.pausedState.set(true);
  }

  /** Resume only after both focus and pointer have left; preserve the time already spent. */
  resume(reason: FeedbackHold): void {
    if (!this.holds.delete(reason) || this.holds.size > 0) { return; }
    this.pausedState.set(false);
    this.trim();
    for (const [id, timer] of this.timers) { this.startTimer(id, timer); }
  }

  /** Drops every card of a context switch (e.g. session change). */
  clear(): void {
    for (const id of this.timers.keys()) { this.forgetTimer(id); }
    this.holds.clear();
    this.pausedState.set(false);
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

    const actions = options.actions ?? [];
    const card: FeedbackMessage = {
      id: this.nextId++, kind, message, actions,
      // A keyboard user needs enough time to find and activate the action.
      duration: options.duration ?? (actions.length ? 0 : DEFAULT_DURATION[kind]),
    };
    this.queue.update((cards) => [...cards, card]);
    if (card.duration > 0) {
      const timer: FeedbackTimer = { remaining: card.duration, startedAt: now, handle: null };
      this.timers.set(card.id, timer);
      this.startTimer(card.id, timer);
    }
    // Never remove the card under someone's focus or pointer during a burst.
    if (this.holds.size === 0) { this.trim(); }
  }

  private startTimer(id: number, timer: FeedbackTimer): void {
    if (this.holds.size > 0 || timer.handle !== null) { return; }
    timer.startedAt = Date.now();
    timer.handle = setTimeout(() => this.dismiss(id), timer.remaining);
  }

  private forgetTimer(id: number): void {
    const timer = this.timers.get(id);
    if (timer?.handle !== null && timer?.handle !== undefined) { clearTimeout(timer.handle); }
    this.timers.delete(id);
  }

  private trim(): void {
    const visible = [...this.queue()];
    while (visible.length > MAX_VISIBLE) {
      const oldestDroppable = visible.findIndex((candidate) => candidate.kind !== 'critical');
      if (oldestDroppable === -1) { break; }
      const [removed] = visible.splice(oldestDroppable, 1);
      this.forgetTimer(removed.id);
    }
    if (visible.length !== this.queue().length) { this.queue.set(visible); }
  }
}
