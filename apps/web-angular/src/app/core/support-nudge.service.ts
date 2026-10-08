import { Injectable, signal } from '@angular/core';

/** Key of the last time the card was shown, so a long conversation sees it once. */
const SHOWN_AT_KEY = 'serenity.support-card.shown-at';

/** A member who just saw the card is not shown it again for this long. */
const QUIET_WINDOW_MS = 45 * 60 * 1000;

/**
 * The support card the board shows to a member right after they publish
 * something that may mean they are having a hard time. The API decides when
 * (`supportOffered` in the answer to the write); this service decides how
 * often —once per quiet window, so a member writing several messages in a
 * difficult hour is accompanied, not nagged— and the outlet in the shell
 * renders it. It never says why it appeared and it never blocks anything.
 */
@Injectable({ providedIn: 'root' })
export class SupportNudgeService {
  readonly visible = signal(false);

  /** Called by every write whose answer carries `supportOffered`. */
  offer(): void {
    const now = Date.now();
    const last = Number(this.storage()?.getItem(SHOWN_AT_KEY) ?? 0);
    if (last > 0 && now - last < QUIET_WINDOW_MS) {
      return;
    }
    this.storage()?.setItem(SHOWN_AT_KEY, String(now));
    this.visible.set(true);
  }

  dismiss(): void {
    this.visible.set(false);
  }

  private storage(): Storage | null {
    try {
      return typeof sessionStorage === 'undefined' ? null : sessionStorage;
    } catch {
      return null;
    }
  }
}
