import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';

import { ConfirmService } from '../../core/confirm.service';
import { TPipe } from '../../core/i18n/t.pipe';
import { hasEscapeLayer } from '../focus-on-show/escape-layer';
import { AppIconComponent } from '../icon/icon.component';

/**
 * The floating inline-moderation bar: appears at the bottom of the page as
 * soon as the team ticks a message or a thread, says how many are ticked
 * and offers the actions the host page projects into it. Escape or the
 * «Quitar selección» button empty the selection.
 */
@Component({
  selector: 'app-inline-mod-bar',
  imports: [TPipe, AppIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'onEscape($event)' },
  template: `
    @if (count() > 0) {
      <div class="inline-mod-bar" role="region" [attr.aria-label]="'Moderación en línea' | t" aria-live="polite">
        <span class="inline-mod-count">
          <app-icon name="shield" [size]="14" aria-hidden="true" />
          <strong>{{ count() }}</strong> {{ noun() }}
        </span>
        <span class="inline-mod-actions" [class.busy]="busy()">
          <ng-content />
        </span>
        <button type="button" class="inline-mod-clear" (click)="cleared.emit()" [disabled]="busy()">
          <app-icon name="close" [size]="13" aria-hidden="true" /> {{ 'Quitar selección' | t }}
        </button>
      </div>
    }
  `,
  styles: [`
    .inline-mod-bar {
      position: fixed;
      left: 1rem;
      right: 1rem;
      bottom: calc(1rem + var(--dock-h, 0px));
      width: fit-content;
      max-width: calc(100% - 1rem);
      max-height: calc(100dvh - var(--dock-h, 0px) - 2rem);
      overflow-y: auto;
      overscroll-behavior: contain;
      box-sizing: border-box;
      margin-inline: auto;
      z-index: var(--z-pop);
      display: flex;
      align-items: center;
      gap: 0.75rem;
      padding: 0.5rem 0.75rem 0.5rem 0.9rem;
      background: var(--nav-strip);
      color: #e8eee9;
      border-radius: var(--radius-lg);
      box-shadow: var(--shadow-pop);
      animation: pop-in 0.2s var(--ease-out);
      flex-wrap: wrap;
    }

    .inline-mod-count {
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
      min-width: 0;
      font-size: 0.84rem;
      overflow-wrap: anywhere;

      app-icon { color: var(--accent-bright); }
      strong { font-variant-numeric: tabular-nums; }
    }

    .inline-mod-actions {
      display: inline-flex;
      align-items: center;
      gap: 0.25rem;
      flex-wrap: wrap;
      padding-left: 0.75rem;
      border-left: 1px solid rgb(255 255 255 / 0.18);

      &.busy { opacity: 0.6; pointer-events: none; }
    }

    .inline-mod-actions ::ng-deep button, .inline-mod-clear {
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
      background: none;
      border: 1px solid transparent;
      border-radius: var(--radius-sm);
      color: #e8eee9;
      font: inherit;
      font-size: 0.82rem;
      font-weight: 600;
      padding: 0.35rem 0.6rem;
      cursor: pointer;
      white-space: nowrap;

      &:hover { background: rgb(255 255 255 / 0.1); }
      &:focus-visible { outline: none; box-shadow: var(--ring); }
      &:disabled { opacity: 0.5; cursor: default; }
    }

    .inline-mod-actions ::ng-deep button.danger { color: #ffb4a8; }
    .inline-mod-actions ::ng-deep button.danger:hover { background: rgb(255 120 100 / 0.18); }

    .inline-mod-clear { color: #b9c4bd; font-weight: 500; }

    @media (max-width: 37.5em) {
      .inline-mod-bar { left: 0.5rem; right: 0.5rem; }
    }
  `],
})
export class InlineModBarComponent {
  private readonly confirm = inject(ConfirmService);
  /** Items ticked; the bar hides at zero. */
  readonly count = input.required<number>();
  /** Already translated noun for the count («mensajes seleccionados»). */
  readonly noun = input('');
  /** True while a batch is in flight: actions go inert. */
  readonly busy = input(false);
  /** The team asked to drop the selection. */
  readonly cleared = output<void>();

  onEscape(event?: Event): void {
    // Close the active overlay or panel first; never discard a selection behind it.
    if (this.confirm.current?.() || hasEscapeLayer(event, '[data-escape-layer="panel"]')) { return; }
    if (this.count() > 0 && !this.busy()) { this.cleared.emit(); }
  }
}
