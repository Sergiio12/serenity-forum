import { ChangeDetectionStrategy, Component, DestroyRef, DOCUMENT, ElementRef, inject } from '@angular/core';
import { Router } from '@angular/router';

import { FeedbackAction, FeedbackMessage, FeedbackService } from '../../core/feedback.service';
import { AppIconComponent } from '../icon/icon.component';
import { TPipe } from '../../core/i18n/t.pipe';
import { FeedbackPositionDirective } from './feedback-position.directive';

const ICON_BY_KIND: Record<FeedbackMessage['kind'], string> = {
  success: 'check',
  info: 'bell',
  warning: 'warn',
  error: 'warn',
  critical: 'warn',
};

/**
 * Renders the global message system: a column of cards right under the
 * navbar (top-center on desktop; a full-width band on mobile, clear of the
 * notch thanks to the safe-area insets). Each card mirrors its timer with a
 * fading bar, closes on demand and can carry quick actions.
 */
@Component({
  selector: 'app-feedback-outlet',
  standalone: true,
  imports: [TPipe, AppIconComponent, FeedbackPositionDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="feedback-outlet" appFeedbackPosition role="region" aria-live="polite"
         [class.is-paused]="feedback.paused()" [attr.aria-label]="'Avisos del sistema' | t"
         [attr.tabindex]="feedback.messages().length ? 0 : null"
         (focusin)="onFocusIn($event)" (focusout)="onFocusOut($event)"
         (mouseenter)="feedback.pause('pointer')" (mouseleave)="feedback.resume('pointer')">
      @for (card of feedback.messages(); track card.id) {
        <div class="card" [class]="'card--' + card.kind" [attr.data-notice-id]="card.id"
             [attr.role]="card.kind === 'error' || card.kind === 'critical' ? 'alert' : 'status'">
          <span class="card-icon" aria-hidden="true">
            <app-icon [name]="iconOf(card)" [size]="15" />
          </span>
          <div class="card-body">
            <p class="card-message">{{ card.message }}</p>
            @if (card.actions.length > 0) {
              <div class="card-actions">
                @for (action of card.actions; track action.label) {
                  <button type="button" (click)="act(card.id, action)"><app-icon name="chevron-right" [size]="14" /> {{ action.label }}</button>
                }
              </div>
            }
          </div>
          <button type="button" class="card-close" (click)="dismiss(card.id, $event)"
                  [attr.aria-label]="'Cerrar aviso' | t">
            <app-icon name="close" [size]="14" />
          </button>
          @if (card.duration > 0) {
            <span class="card-progress" [style.animation-duration.ms]="card.duration" aria-hidden="true"></span>
          }
        </div>
      }
    </div>
  `,
  styles: [`
    .feedback-outlet {
      position: fixed;
      top: var(--feedback-top, calc(var(--feedback-header, var(--nav-height, 56px)) + 0.6rem));
      left: 50%;
      transform: translateX(-50%);
      width: min(94vw, 560px);
      display: grid;
      gap: 0.55rem;
      /* A burst must leave room for the page; long or multiple notices stay
         readable in the scroll area, which expands when it is being used. */
      max-height: var(--feedback-max-height, max(44px, min(40dvh, calc(100dvh - var(--feedback-header, var(--nav-height, 60px)) - var(--dock-h, 0px) - 3rem))));
      overflow-y: auto;
      overscroll-behavior: contain;
      z-index: 260;
      pointer-events: auto;
    }

    /* Expand while it is being read, but keep the header and mobile dock clear. */
    .feedback-outlet:focus-within, .feedback-outlet:hover {
      max-height: var(--feedback-max-height, max(44px, calc(100dvh - var(--feedback-header, var(--nav-height, 60px)) - var(--dock-h, 0px) - 1rem)));
    }
    .feedback-outlet:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }

    .card {
      pointer-events: auto;
      position: relative;
      display: grid;
      grid-template-columns: 30px minmax(0, 1fr) 40px;
      align-items: start;
      column-gap: 0.5rem;
      row-gap: 0.45rem;
      background: var(--panel-raised);
      border: 1px solid var(--line-strong);
      border-left: 3px solid var(--brand);
      color: var(--text);
      padding: 0.7rem 0.8rem 0.85rem;
      border-radius: 10px;
      box-shadow: var(--shadow-pop);
      overflow: hidden;
      animation: card-in 0.22s cubic-bezier(0.2, 0.9, 0.3, 1.1);
    }

    .card--success { border-left-color: var(--ok, #3d9970); }
    .card--info { border-left-color: var(--brand); }
    .card--warning { border-left-color: var(--warn); }
    .card--error, .card--critical { border-left-color: var(--danger-text); }

    .card--critical {
      border-width: 1px 1px 1px 3px;
      border-style: solid;
      border-color: var(--danger-text);
    }

    .card-icon {
      flex: none;
      width: 30px;
      height: 30px;
      border-radius: 50%;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      color: var(--brand);
      background: var(--brand-soft);
      margin-top: 1px;
    }

    .card--success .card-icon { color: var(--ok, #3d9970); background: var(--brand-soft); }
    .card--info .card-icon { color: var(--accent); background: var(--accent-soft); }
    .card--warning .card-icon { color: var(--warn); background: var(--warn-soft); }
    .card--error .card-icon, .card--critical .card-icon { color: var(--danger-text); background: var(--danger-soft); }

    /* The actions span the card instead of squeezing beside the icon and close button. */
    .card-body { display: contents; }

    .card-message {
      grid-column: 2;
      grid-row: 1;
      min-width: 0;
      margin: 0;
      font-size: 0.9rem;
      font-weight: 500;
      line-height: 1.45;
      overflow-wrap: anywhere;
    }

    .card-actions {
      grid-column: 1 / -1;
      grid-row: 2;
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
    }

    .card-actions button {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 0.35rem;
      min-width: 40px;
      min-height: 40px;
      max-width: 100%;
      border: 1px solid var(--field-border);
      background: var(--panel);
      color: var(--text);
      font-weight: 600;
      font-size: 0.78rem;
      line-height: 1.3;
      overflow-wrap: anywhere;
      border-radius: var(--radius-btn);
      padding: 0.32rem 0.85rem;
      cursor: pointer;
      transition: background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease;
    }

    .card-actions button:hover {
      background: var(--accent-soft);
      border-color: var(--accent);
      color: var(--accent);
    }

    .card-close {
      grid-column: 3;
      grid-row: 1;
      width: 40px;
      height: 40px;
      border: 1px solid var(--field-border);
      background: var(--panel);
      color: var(--text-soft);
      cursor: pointer;
      padding: 0.25rem;
      border-radius: var(--radius-btn);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      transition: background-color 0.15s ease, color 0.15s ease;
    }

    .card-close:hover { color: var(--text); background: var(--panel-raised); }

    .card-progress {
      position: absolute;
      left: 0;
      bottom: 0;
      height: 2px;
      width: 100%;
      transform-origin: left;
      background: linear-gradient(90deg, var(--brand), var(--accent));
      animation-name: card-timer;
      animation-timing-function: linear;
      animation-fill-mode: forwards;
    }

    .card--success .card-progress { background: var(--ok, #3d9970); }
    .card--warning .card-progress { background: var(--warn); }
    .card--error .card-progress, .card--critical .card-progress { background: var(--danger); }
    .feedback-outlet.is-paused .card-progress { animation-play-state: paused; }

    @keyframes card-in {
      from { opacity: 0; transform: translateY(-10px) scale(0.98); }
      to { opacity: 1; transform: translateY(0) scale(1); }
    }

    @keyframes card-timer {
      from { transform: scaleX(1); }
      to { transform: scaleX(0); }
    }

    @media (max-width: 47.9375em) {
      .feedback-outlet {
        top: var(--feedback-top, calc(var(--feedback-header, var(--nav-height, 60px)) + 0.25rem));
        left: 0;
        right: 0;
        transform: none;
        width: 100%;
        padding: 0 0.6rem;
      }
      .card { grid-template-columns: 30px minmax(0, 1fr) 44px; }
      .card-close { width: 44px; height: 44px; }
      .card-actions button { min-width: 44px; min-height: 44px; }
    }

    @media (max-height: 320px) {
      .feedback-outlet { top: var(--feedback-top, var(--feedback-header, var(--nav-height, 60px))); }
    }

    /* En una ventana muy baja, deja sitio al campo y su acción. La región
       sigue desplazándose y se expande al leerla con puntero o foco. */
    @media (max-width: 44.99375em) and (max-height: 10em) {
      .feedback-outlet:not(:hover):not(:focus-within) { max-height: 44px; }
    }

    @media (prefers-reduced-motion: reduce) {
      .card { animation: none; }
      .card-progress { animation: none; opacity: 0.4; }
    }
  `],
})
export class FeedbackOutletComponent {
  readonly feedback = inject(FeedbackService);
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
  private readonly document = inject(DOCUMENT);
  private readonly destroy = inject(DestroyRef);
  private readonly router = inject(Router, { optional: true });
  private returnTo: HTMLElement | null = null;
  private restoreTimer: ReturnType<typeof setTimeout> | null = null;
  private blurTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    this.destroy.onDestroy(() => {
      if (this.restoreTimer !== null) { clearTimeout(this.restoreTimer); }
      if (this.blurTimer !== null) { clearTimeout(this.blurTimer); }
      this.feedback.resume('focus');
      this.feedback.resume('pointer');
    });
  }

  iconOf(card: FeedbackMessage): string { return ICON_BY_KIND[card.kind]; }

  onFocusIn(event: FocusEvent): void {
    if (this.blurTimer !== null) { clearTimeout(this.blurTimer); this.blurTimer = null; }
    const outlet = event.currentTarget as HTMLElement;
    const previous = event.relatedTarget;
    if (previous instanceof HTMLElement && previous !== this.document.body && !outlet.contains(previous)) {
      this.returnTo = previous;
    }
    this.feedback.pause('focus');
  }

  onFocusOut(event: FocusEvent): void {
    const outlet = event.currentTarget as HTMLElement;
    if (event.relatedTarget instanceof Node && outlet.contains(event.relatedTarget)) { return; }
    if (this.blurTimer !== null) { clearTimeout(this.blurTimer); }
    // A removed card can briefly report focusout before focus reaches its neighbour.
    this.blurTimer = setTimeout(() => {
      this.blurTimer = null;
      if (!this.host.nativeElement.contains(this.document.activeElement)) { this.feedback.resume('focus'); }
    }, 0);
  }

  dismiss(id: number, event: MouseEvent): void {
    const trigger = event.currentTarget instanceof HTMLElement ? event.currentTarget : null;
    const focused = trigger !== null && this.document.activeElement === trigger;
    const neighbours = this.neighbours(id);
    this.feedback.dismiss(id);
    if (focused && trigger) { this.afterRemoval(trigger, neighbours); }
  }

  act(id: number, action: FeedbackAction): void {
    const trigger = this.document.activeElement;
    const neighbours = this.neighbours(id);
    const route = this.router?.url ?? this.document.location.href;
    this.feedback.act(id, action);
    // Give an action that navigates, opens a dialog or focuses a control priority.
    if (trigger instanceof HTMLElement) { this.afterRemoval(trigger, neighbours, route); }
  }

  private neighbours(id: number): number[] {
    const cards = this.feedback.messages();
    const index = cards.findIndex((card) => card.id === id);
    return index < 0 ? [] : [...cards.slice(index + 1), ...cards.slice(0, index).reverse()].map((card) => card.id);
  }

  private afterRemoval(trigger: HTMLElement, neighbours: readonly number[], route?: string): void {
    if (this.restoreTimer !== null) { clearTimeout(this.restoreTimer); }
    this.restoreTimer = setTimeout(() => {
      this.restoreTimer = null;
      if (this.destroy.destroyed) { return; }
      const active = this.document.activeElement;
      const lost = !active || active === this.document.body || active === trigger || !active.isConnected;
      const navigating = route !== undefined && (this.router?.currentNavigation?.() || (this.router?.url ?? this.document.location.href) !== route);
      if (lost && !navigating && !this.document.querySelector('[aria-modal="true"]')) {
        const next = neighbours.map((id) => this.host.nativeElement.querySelector<HTMLElement>(`[data-notice-id="${id}"] button`))
          .find((button) => button !== null);
        const previous = this.returnTo?.isConnected && !this.returnTo.matches(':disabled, [hidden]')
          && !this.returnTo.closest('[inert], [aria-hidden="true"]') ? this.returnTo : null;
        (next ?? previous ?? this.document.querySelector<HTMLElement>('#main-content'))?.focus();
      }
      // Removing a focused node does not reliably emit focusout in browsers.
      if (!this.host.nativeElement.contains(this.document.activeElement)) { this.feedback.resume('focus'); }
    }, 0);
  }
}
