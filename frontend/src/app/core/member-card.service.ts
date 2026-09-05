import { Injectable, inject, signal } from '@angular/core';

import { ForumApi } from './forum-api.service';
import { MemberCard, MemberProfile } from './models/api.models';

/**
 * Snapshot rendered by the member hover-card outlet: who is shown, the data
 * already available (member chip), the enriched profile when loaded and the
 * anchored position of the floating card.
 */
export interface MemberCardPopup {
  username: string;
  card: MemberCard | null;
  profile: MemberProfile | null;
  loading: boolean;
  top: number;
  left: number;
  placement: 'below' | 'above';
}

/** Width of the floating card, kept in sync with its stylesheet. */
const CARD_WIDTH = 340;
/** Rough height used to decide whether the card fits under the anchor. */
const ESTIMATED_HEIGHT = 340;
const SHOW_DELAY_MS = 180;
const HIDE_DELAY_MS = 220;
const CACHE_TTL_MS = 3 * 60 * 1000;

/**
 * Global controller of the XenForo style member hover-card: hovering any
 * username or avatar shows a quick profile popup anchored to the element.
 * One single popup exists at a time and profiles are cached for a few minutes.
 */
@Injectable({ providedIn: 'root' })
export class MemberCardService {
  private readonly api = inject(ForumApi);
  private readonly cache = new Map<string, { profile: MemberProfile; at: number }>();
  private showTimer: ReturnType<typeof setTimeout> | null = null;
  private hideTimer: ReturnType<typeof setTimeout> | null = null;

  readonly popup = signal<MemberCardPopup | null>(null);

  /**
   * Schedules the popup for the hovered member. Accepts the compact card when
   * the caller already has it (instant render) or just the username.
   */
  enter(member: MemberCard | string, anchor: HTMLElement): void {
    this.cancelShow();
    this.cancelHide();
    const username = typeof member === 'string' ? member : member.username;
    const open = () => this.show(username, member, anchor);
    if (this.popup()?.username === username) {
      open();
    } else {
      this.showTimer = setTimeout(open, SHOW_DELAY_MS);
    }
  }

  /**
   * Starts the short countdown that closes the popup, so moving the pointer
   * between the trigger and the card does not flicker it away.
   */
  leave(): void {
    this.cancelShow();
    if (this.popup() === null || this.hideTimer !== null) {
      return;
    }
    this.hideTimer = setTimeout(() => {
      this.hideTimer = null;
      this.popup.set(null);
    }, HIDE_DELAY_MS);
  }

  /**
   * Keeps the popup open while the pointer is over the card itself.
   */
  keep(): void {
    this.cancelHide();
  }

  /**
   * Closes the popup immediately (navigation, Escape, scroll…).
   */
  hideNow(): void {
    this.cancelShow();
    this.cancelHide();
    this.popup.set(null);
  }

  private show(username: string, member: MemberCard | string, anchor: HTMLElement): void {
    const cached = this.cache.get(username.toLowerCase());
    const cachedProfile = cached !== undefined && Date.now() - cached.at < CACHE_TTL_MS ? cached.profile : null;
    this.popup.set({
      username,
      card: typeof member === 'string' ? null : member,
      profile: cachedProfile,
      loading: cachedProfile === null,
      ...this.positionOf(anchor),
    });
    if (cachedProfile !== null) {
      return;
    }
    this.api.member(username).subscribe({
      next: (profile) => {
        this.cache.set(username.toLowerCase(), { profile, at: Date.now() });
        const current = this.popup();
        if (current?.username === username) {
          this.popup.set({ ...current, profile, loading: false });
        }
      },
      error: () => {
        const current = this.popup();
        if (current?.username === username) {
          this.popup.set({ ...current, loading: false });
        }
      },
    });
  }

  private positionOf(anchor: HTMLElement): { top: number; left: number; placement: 'below' | 'above' } {
    const rect = anchor.getBoundingClientRect();
    const rawLeft = rect.left + rect.width / 2 - CARD_WIDTH / 2;
    const left = Math.min(Math.max(rawLeft, 10), Math.max(window.innerWidth - CARD_WIDTH - 10, 10));
    const placement = rect.bottom + ESTIMATED_HEIGHT < window.innerHeight ? 'below' : 'above';
    const top = placement === 'below' ? rect.bottom + 10 : Math.max(rect.top - ESTIMATED_HEIGHT - 10, 10);
    return { top, left, placement };
  }

  private cancelShow(): void {
    if (this.showTimer !== null) {
      clearTimeout(this.showTimer);
      this.showTimer = null;
    }
  }

  private cancelHide(): void {
    if (this.hideTimer !== null) {
      clearTimeout(this.hideTimer);
      this.hideTimer = null;
    }
  }
}
