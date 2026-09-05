import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import { ToastService } from '../../core/toast.service';

/**
 * Renders the global toast notifications: sliding cards with an icon, a tone
 * accent and a fading progress bar that mirrors the auto-dismiss timer.
 */
@Component({
  selector: 'app-toast-outlet',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="toast-outlet" role="status">
      @for (toast of toastService.toasts(); track toast.id) {
        <div class="toast" [class.toast--error]="toast.tone === 'error'"
             (click)="toastService.dismiss(toast.id)">
          <span class="toast-icon" aria-hidden="true">{{ toast.tone === 'error' ? '!' : '✓' }}</span>
          <span class="toast-message">{{ toast.message }}</span>
          <span class="toast-progress" aria-hidden="true"></span>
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
      gap: 0.55rem;
      z-index: 200;
      max-width: min(92vw, 360px);
    }

    .toast {
      position: relative;
      display: flex;
      align-items: flex-start;
      gap: 0.6rem;
      background: var(--panel-raised);
      border: 1px solid var(--line-strong);
      color: var(--text);
      padding: 0.7rem 1rem 0.8rem;
      border-radius: 10px;
      box-shadow: var(--shadow-pop);
      cursor: pointer;
      overflow: hidden;
      animation: toast-in 0.24s cubic-bezier(0.2, 0.9, 0.3, 1.2);
      border-left: 3px solid var(--brand);
    }

    .toast--error { border-left-color: var(--danger); }

    .toast-icon {
      flex: none;
      width: 20px;
      height: 20px;
      border-radius: 50%;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 0.72rem;
      font-weight: 800;
      color: #fff;
      background: var(--brand);
      margin-top: 1px;
    }

    .toast--error .toast-icon { background: var(--danger); }

    .toast-message { font-size: 0.88rem; line-height: 1.45; overflow-wrap: anywhere; }

    .toast-progress {
      position: absolute;
      left: 0;
      bottom: 0;
      height: 2px;
      width: 100%;
      transform-origin: left;
      background: linear-gradient(90deg, var(--brand), var(--accent));
      animation: toast-timer 3.5s linear forwards;
    }

    .toast--error .toast-progress {
      background: linear-gradient(90deg, var(--danger), var(--warn));
      animation-duration: 6s;
    }

    @keyframes toast-in {
      from { opacity: 0; transform: translateY(14px) scale(0.97); }
      to { opacity: 1; transform: translateY(0) scale(1); }
    }

    @keyframes toast-timer {
      from { transform: scaleX(1); }
      to { transform: scaleX(0); }
    }

    @media (prefers-reduced-motion: reduce) {
      .toast { animation: none; }
      .toast-progress { animation: none; opacity: 0.4; }
    }
  `],
})
export class ToastOutletComponent {
  readonly toastService = inject(ToastService);
}
