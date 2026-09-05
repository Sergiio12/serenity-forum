import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import { ConfirmService } from '../../core/confirm.service';

/**
 * Renders the pending confirmation dialog of {@link ConfirmService}.
 */
@Component({
  selector: 'app-confirm-outlet',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (confirm.current(); as request) {
      <div class="confirm-backdrop" role="presentation" (click)="confirm.settle(false)">
        <div class="confirm-dialog" role="alertdialog" aria-modal="true" [attr.aria-label]="request.title"
             (click)="$event.stopPropagation()">
          <h3>{{ request.title }}</h3>
          <p>{{ request.message }}</p>
          <div class="confirm-actions">
            <button class="btn btn-ghost" type="button" (click)="confirm.settle(false)">
              {{ request.cancelLabel ?? 'Cancelar' }}
            </button>
            <button class="btn" [class.btn-danger]="request.danger" [class.btn-primary]="!request.danger"
                    type="button" (click)="confirm.settle(true)">
              {{ request.confirmLabel ?? 'Confirmar' }}
            </button>
          </div>
        </div>
      </div>
    }
  `,
  styles: `
    .confirm-backdrop {
      position: fixed;
      inset: 0;
      z-index: 90;
      display: grid;
      place-items: center;
      background: rgb(4 8 15 / 0.66);
      backdrop-filter: blur(3px);
      padding: 1rem;
    }

    .confirm-dialog {
      width: min(26rem, 100%);
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 1.4rem 1.5rem;
      box-shadow: 0 24px 60px rgb(0 0 0 / 0.45);
    }

    h3 {
      margin: 0 0 0.5rem;
      font-size: 1.05rem;
      color: var(--text-strong);
    }

    p {
      margin: 0 0 1.2rem;
      color: var(--text-muted);
      line-height: 1.55;
      overflow-wrap: anywhere;
    }

    .confirm-actions {
      display: flex;
      justify-content: flex-end;
      gap: 0.6rem;
    }
  `,
})
export class ConfirmOutletComponent {
  readonly confirm = inject(ConfirmService);
}
