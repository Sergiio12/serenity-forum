import { Injectable, inject, signal } from '@angular/core';

import { AuthStore } from './auth-store';
import { FeedbackService } from './feedback.service';
import { ForumApi } from './forum-api.service';
import { I18nService } from './i18n/i18n.service';
import { MemberCard, MemberProfile } from './models/api.models';
import { problemMessage } from './problem-detail';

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
  /** True when the card was opened by a click and stays until dismissed. */
  pinned: boolean;
  /** Edge offset used by the floating layer (exactly one is set). */
  top: number | null;
  bottom: number | null;
  left: number;
  placement: 'below' | 'above';
  /** Room left between the card's anchored edge and the viewport edge: the card scrolls inside it. */
  maxHeight: number;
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
  private readonly auth = inject(AuthStore);
  private readonly toast = inject(FeedbackService);
  private readonly i18n = inject(I18nService);
  /**
   * Profiles by username, stamped with the session they were read in: a profile
   * is relative to its viewer («Te sigue», the follow button, the sanction chips
   * the staff sees), so an entry read under another session —or none— is never
   * served again after a login or logout on the same tab (S-87).
   */
  private readonly cache = new Map<string, { profile: MemberProfile; at: number; epoch: number }>();
  private showTimer: ReturnType<typeof setTimeout> | null = null;
  private hideTimer: ReturnType<typeof setTimeout> | null = null;

  readonly popup = signal<MemberCardPopup | null>(null);

  /** Bumped when a pinned card was opened from the keyboard: the outlet moves the focus into it. */
  readonly focusRequest = signal(0);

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
   * Opens the card pinned to the screen (click on a username): it stays
   * until the member closes it, presses Escape or clicks somewhere else.
   */
  openPinned(member: MemberCard | string, anchor: HTMLElement, focusCard = false): void {
    this.cancelShow();
    this.cancelHide();
    const username = typeof member === 'string' ? member : member.username;
    this.show(username, member, anchor, true);
    if (focusCard) {
      this.focusRequest.update((n) => n + 1);
    }
  }

  /**
   * Opens the pinned card for the member, or closes it when the same
   * member's card is already pinned (second click on the same name).
   */
  togglePinned(member: MemberCard | string, anchor: HTMLElement, focusCard = false): void {
    const username = typeof member === 'string' ? member : member.username;
    const current = this.popup();
    if (current?.pinned && current.username === username) {
      this.hideNow();
      return;
    }
    this.openPinned(member, anchor, focusCard);
  }

  /**
   * Closes a pinned card when the member clicks anywhere outside it.
   */
  closeIfOutside(target: EventTarget | null): void {
    const current = this.popup();
    if (!current?.pinned) {
      return;
    }
    const node = target instanceof HTMLElement ? target : null;
    if (node && node.closest('.hover-layer')) {
      return;
    }
    this.hideNow();
  }

  /**
   * Follows or unfollows the member shown in the popup and keeps the
   * cache in sync.
   */
  toggleFollow(): void {
    const state = this.popup();
    const profile = state?.profile;
    if (!state || !profile) {
      return;
    }
    const request = profile.viewerFollows
      ? this.api.unfollowUser(state.username)
      : this.api.followUser(state.username);
    request.subscribe({
      next: () => {
        const updated: MemberProfile = {
          ...profile,
          viewerFollows: !profile.viewerFollows,
          followersCount: profile.followersCount + (profile.viewerFollows ? -1 : 1),
        };
        this.remember(state.username, updated);
        const current = this.popup();
        if (current?.username === state.username) {
          this.popup.set({ ...current, profile: updated });
        }
      },
      // A refusal used to vanish into the console: the button did not move and
      // nobody said why. The API's own reason shows, or the generic one.
      error: (error) => this.toast.error(problemMessage(error, this.i18n.t('No se pudo actualizar el seguimiento.'))),
    });
  }

  /**
   * Starts the short countdown that closes the popup, so moving the pointer
   * between the trigger and the card does not flicker it away. Pinned cards
   * ignore hover-out and stay open.
   */
  leave(): void {
    this.cancelShow();
    if (this.popup()?.pinned) {
      return;
    }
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

  /**
   * Escape on a pinned card: closes it and hands the focus back to the element that opened
   * it (or to the nearest link or button around it when the anchor itself — an avatar — is
   * not focusable), so the next Tab continues from there and not from the top of the page
   * (WCAG 2.4.3; U-51). A hover card has no keyboard origin and simply closes.
   */
  closeFromKeyboard(): void {
    const anchor = this.popup()?.pinned ? this.anchor : null;
    this.hideNow();
    const focusable = 'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])';
    const target = anchor === null
      ? null
      : anchor.matches(focusable)
        ? anchor
        : anchor.querySelector<HTMLElement>(focusable) ?? anchor.parentElement?.querySelector<HTMLElement>(focusable) ?? null;
    target?.focus({ preventScroll: true });
  }

  private remember(username: string, profile: MemberProfile): void {
    this.cache.set(username.toLowerCase(), { profile, at: Date.now(), epoch: this.auth.sessionEpoch() });
  }

  /** The cached profile, if it is recent and was read in the current session; otherwise null. */
  private fresh(username: string): MemberProfile | null {
    const cached = this.cache.get(username.toLowerCase());
    if (cached === undefined) {
      return null;
    }
    if (cached.epoch !== this.auth.sessionEpoch()) {
      this.cache.clear();
      return null;
    }
    return Date.now() - cached.at < CACHE_TTL_MS ? cached.profile : null;
  }

  private anchor: HTMLElement | null = null;

  private show(username: string, member: MemberCard | string, anchor: HTMLElement, pinned = false): void {
    this.anchor = anchor;
    const cachedProfile = this.fresh(username);
    this.popup.set({
      username,
      card: typeof member === 'string' ? null : member,
      profile: cachedProfile,
      loading: cachedProfile === null,
      pinned,
      ...this.positionOf(anchor),
    });
    if (cachedProfile !== null) {
      return;
    }
    this.api.member(username).subscribe({
      next: (profile) => {
        this.remember(username, profile);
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

  private positionOf(anchor: HTMLElement): Pick<MemberCardPopup, 'top' | 'bottom' | 'left' | 'placement' | 'maxHeight'> {
    const rect = anchor.getBoundingClientRect();
    const rawLeft = rect.left + rect.width / 2 - CARD_WIDTH / 2;
    const left = Math.min(Math.max(rawLeft, 10), Math.max(window.innerWidth - CARD_WIDTH - 10, 10));
    // Colocación por espacio real: abajo si cabe, si no arriba anclando el
    // borde inferior (la tarjeta puede ser más alta que la estimación).
    // La barra inferior del móvil (fija) resta hueco por abajo; cuando no se pinta mide 0.
    const dock = document.querySelector('.mobile-dock')?.getBoundingClientRect().height ?? 0;
    const spaceBelow = window.innerHeight - rect.bottom - dock;
    const spaceAbove = rect.top;
    const fitsBelow = spaceBelow >= Math.min(ESTIMATED_HEIGHT, window.innerHeight - 24);
    const placement = fitsBelow || spaceBelow >= spaceAbove ? 'below' : 'above';
    const top = placement === 'below' ? Math.min(rect.bottom + 10, window.innerHeight - 24) : null;
    const bottom = placement === 'above' ? Math.max(window.innerHeight - rect.top + 10, 12) : null;
    // La tarjeta nunca asoma por el borde opuesto: en un teléfono bajo (667 px) o apaisado
    // (390 px) los botones «Ver perfil / Seguir / Mensaje» quedaban fuera sin desplazamiento (U-51).
    const room = top !== null ? window.innerHeight - top - dock : window.innerHeight - (bottom ?? 0);
    const maxHeight = Math.max(room - 12, 120);
    return { top, bottom, left, placement, maxHeight };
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
