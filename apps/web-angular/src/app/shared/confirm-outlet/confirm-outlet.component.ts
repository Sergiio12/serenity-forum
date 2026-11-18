import { ChangeDetectionStrategy, Component, HostListener, inject } from '@angular/core';

import { ConfirmService } from '../../core/confirm.service';
import { TPipe } from '../../core/i18n/t.pipe';
import { FocusOnShowDirective } from '../focus-on-show/focus-on-show.directive';
import { AppIconComponent } from '../icon/icon.component';

/**
 * Renders the pending confirmation dialog of {@link ConfirmService}:
 * a centered card with a tone icon and a gentle entrance over the backdrop.
 */
@Component({
  selector: 'app-confirm-outlet',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FocusOnShowDirective, AppIconComponent, TPipe],
  template: `
    <!-- eslint-disable @angular-eslint/template/click-events-have-key-events -- el teclado cierra con Escape (HostListener document:keydown.escape más abajo); el click del backdrop es sólo el gesto de puntero/táctil. -->
    @if (confirm.current(); as request) {
      <div class="confirm-backdrop" role="presentation" (click)="confirm.settle(false)">
        <div class="confirm-dialog" role="alertdialog" aria-modal="true" [attr.aria-label]="request.title"
             appFocusOnShow (click)="$event.stopPropagation()">
          <span class="confirm-glyph" [class.danger]="request.danger" aria-hidden="true">
            {{ request.danger ? '!' : '?' }}
          </span>
          <h3>{{ request.title }}</h3>
          <p>{{ request.message }}</p>
          <div class="confirm-actions">
            <button class="btn btn-ghost" type="button" (click)="confirm.settle(false)">
              <app-icon name="close" [size]="14" /> {{ request.cancelLabel ?? ('Cancelar' | t) }}
            </button>
            <button class="btn" [class.btn-danger]="request.danger" [class.btn-primary]="!request.danger"
                    type="button" (click)="confirm.settle(true)">
              <app-icon [name]="request.danger ? 'warn' : 'check'" [size]="14" /> {{ request.confirmLabel ?? ('Confirmar' | t) }}
            </button>
          </div>
        </div>
      </div>
    }
    <!-- eslint-enable @angular-eslint/template/click-events-have-key-events -->
  `,
  styles: `
    .confirm-backdrop {
      position: fixed;
      inset: 0;
      z-index: 300;
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      place-items: center;
      background: rgb(12 16 20 / 0.45);
      padding: 1rem;
      animation: confirm-fade 0.18s ease-out;
    }

    .confirm-dialog {
      width: min(26rem, 100%);
      min-width: 0;
      max-height: calc(100dvh - 2rem);
      overflow-y: auto;
      background: var(--panel);
      border: 1px solid var(--line);
      border-radius: var(--radius);
      padding: 1.1rem 1.2rem;
      box-shadow: var(--shadow-pop);
      text-align: center;
      animation: confirm-pop 0.22s cubic-bezier(0.16, 1, 0.3, 1);
    }

    .confirm-glyph {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 46px;
      height: 46px;
      border-radius: 50%;
      font-size: 1.3rem;
      font-weight: 800;
      margin-bottom: 0.6rem;
      background: var(--accent-soft);
      color: var(--accent);
      border: 1px solid rgba(75, 163, 227, 0.4);

      &.danger {
        background: var(--danger-soft);
        color: var(--danger-text);
        border-color: rgba(224, 82, 82, 0.4);
      }
    }

    h3 {
      margin: 0 0 0.5rem;
      font-size: 1.08rem;
      color: var(--text-strong);
    }

    p {
      margin: 0 0 1.3rem;
      color: var(--text-muted);
      line-height: 1.55;
      overflow-wrap: anywhere;
    }

    .confirm-actions {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: 0.6rem;

      button { min-width: 0; max-width: 100%; white-space: normal; }
    }

    @keyframes confirm-fade {
      from { opacity: 0; }
      to { opacity: 1; }
    }

    @keyframes confirm-pop {
      from { opacity: 0; transform: scale(0.92) translateY(8px); }
      to { opacity: 1; transform: scale(1) translateY(0); }
    }

    @media (prefers-reduced-motion: reduce) {
      .confirm-backdrop, .confirm-dialog { animation: none; }
    }
  `,
})
export class ConfirmOutletComponent {

  /** Escape cancela el diálogo, como cualquier modal de escritorio. */
  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.confirm.current()) {
      this.confirm.settle(false);
    }
  }

  readonly confirm = inject(ConfirmService);
}
