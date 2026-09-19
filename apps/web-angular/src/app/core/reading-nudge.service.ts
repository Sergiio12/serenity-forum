import { DOCUMENT } from '@angular/common';
import { Injectable, OnDestroy, inject, signal } from '@angular/core';

/**
 * Gentle reading-time reminder ("you've been reading for a while: pause?"),
 * the wellbeing promise of the roadmap. Counts ONLY visible minutes, opens
 * at most once per threshold and persists the «not today» choice locally —
 * comfort lives in the device, not in the account.
 */
@Injectable({ providedIn: 'root' })
export class ReadingNudgeService implements OnDestroy {
  /** How many visible minutes wake the reminder. */
  static readonly THRESHOLD_MINUTES = 40;
  /** How often the clock ticks, in milliseconds. */
  static readonly TICK_MS = 60_000;

  private static readonly STORAGE_KEY = 'serenity.reading-nudge';

  private readonly document = inject(DOCUMENT);
  private timer: ReturnType<typeof setInterval> | null = null;

  /** Visible minutes accumulated since the last pause acknowledgement. */
  readonly elapsedMinutes = signal(0);
  /** Whether the gentle card is on screen right now. */
  readonly nudgeVisible = signal(false);

  /** Starts the clock (idempotent). Called once from the root component. */
  start(): void {
    if (this.timer !== null) {
      return;
    }
    this.elapsedMinutes.set(0);
    this.nudgeVisible.set(false);
    this.timer = setInterval(() => this.tick(), ReadingNudgeService.TICK_MS);
  }

  ngOnDestroy(): void {
    this.stop();
  }

  stop(): void {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  /**
   * One minute passed: counts it only while the tab is visible and the
   * reader has not asked for silence today. Exposed so tests drive the
   * clock directly.
   */
  tick(): void {
    if (this.nudgeVisible() || this.isDismissedToday() || !this.isPageVisible()) {
      return;
    }
    const elapsed = this.elapsedMinutes() + 1;
    this.elapsedMinutes.set(elapsed);
    if (elapsed >= ReadingNudgeService.THRESHOLD_MINUTES) {
      this.nudgeVisible.set(true);
    }
  }

  /** «En un rato»: closes the card and starts counting from zero again. */
  dismiss(): void {
    this.nudgeVisible.set(false);
    this.elapsedMinutes.set(0);
  }

  /** «Hoy no»: silence until the calendar day changes, stored locally. */
  dismissToday(): void {
    this.nudgeVisible.set(false);
    this.elapsedMinutes.set(0);
    this.write({ dismissedOn: this.today() });
  }

  /** True when the user already asked for silence today. */
  isDismissedToday(): boolean {
    return this.read()?.dismissedOn === this.today();
  }

  private isPageVisible(): boolean {
    return this.document.visibilityState !== 'hidden';
  }

  private today(): string {
    const now = new Date();
    const month = `${now.getMonth() + 1}`.padStart(2, '0');
    const day = `${now.getDate()}`.padStart(2, '0');
    return `${now.getFullYear()}-${month}-${day}`;
  }

  private read(): { dismissedOn?: string } | null {
    try {
      const raw = this.document.defaultView?.localStorage
        .getItem(ReadingNudgeService.STORAGE_KEY);
      return raw ? JSON.parse(raw) as { dismissedOn?: string } : null;
    } catch {
      return null;
    }
  }

  private write(state: { dismissedOn?: string }): void {
    try {
      this.document.defaultView?.localStorage
        .setItem(ReadingNudgeService.STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Private mode: the reminder simply forgets at the next reload.
    }
  }
}
