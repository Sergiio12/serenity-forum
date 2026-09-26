import { DOCUMENT } from '@angular/common';
import { Injectable, inject, signal } from '@angular/core';

const STORAGE_KEY = 'serenity.calm';

/**
 * Calm mode (less motion and color for sensitive moments), as shared state:
 * the header switch and gentle features like the reading-time nudge both
 * talk to this service instead of second-guessing each other. Persisted in
 * this browser — it is a comfort preference, not an account setting.
 */
@Injectable({ providedIn: 'root' })
export class CalmService {
  private readonly document = inject(DOCUMENT);

  readonly calm = signal(false);

  constructor() {
    if (this.readSaved()) {
      this.apply(true);
    }
  }

  /** Flips calm mode and remembers the choice in this browser. */
  toggle(): void {
    this.setCalm(!this.calm());
  }

  /** Turns calm mode on; idempotent (a nudge pressing twice stays calm). */
  enable(): void {
    if (!this.calm()) {
      this.setCalm(true);
    }
  }

  /** Applies a concrete state and persists it. */
  setCalm(on: boolean): void {
    this.apply(on);
    try {
      this.document.defaultView?.localStorage.setItem(STORAGE_KEY, on ? '1' : '0');
    } catch {
      // Storage may be unavailable (private mode); the signal still drives the UI.
    }
  }

  private readSaved(): boolean {
    try {
      return this.document.defaultView?.localStorage.getItem(STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  }

  private apply(on: boolean): void {
    this.calm.set(on);
    this.document.documentElement.classList.toggle('calm-mode', on);
  }
}
