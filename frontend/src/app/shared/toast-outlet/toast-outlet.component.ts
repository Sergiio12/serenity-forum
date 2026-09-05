import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import { ToastService } from '../../core/toast.service';

/**
 * Renders the global toast notifications.
 */
@Component({
  selector: 'app-toast-outlet',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="toast-outlet" role="status">
      @for (toast of toastService.toasts(); track toast.id) {
        <div class="toast" [class.toast--error]="toast.tone === 'error'" (click)="toastService.dismiss(toast.id)">
          {{ toast.message }}
        </div>
      }
    </div>
  `,
  styles: [`
    .toast-outlet {
      position: fixed;
      right: 1rem;
      bottom: 1rem;
      display: grid;
      gap: 0.5rem;
      z-index: 100;
    }
    .toast {
      background: var(--panel-raised);
      border: 1px solid var(--line-strong);
      border-left: 3px solid var(--accent);
      color: var(--text);
      padding: 0.65rem 1rem;
      border-radius: 6px;
      box-shadow: var(--shadow);
      cursor: pointer;
      max-width: 320px;
    }
    .toast--error { border-left-color: var(--danger); }
  `],
})
export class ToastOutletComponent {
  readonly toastService = inject(ToastService);
}
