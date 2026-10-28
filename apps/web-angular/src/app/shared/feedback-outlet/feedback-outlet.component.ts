import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import { FeedbackMessage, FeedbackService } from '../../core/feedback.service';
import { AppIconComponent } from '../icon/icon.component';
import { TPipe } from '../../core/i18n/t.pipe';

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
  imports: [TPipe, AppIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="feedback-outlet" aria-live="polite">
      @for (card of feedback.messages(); track card.id) {
        <div class="card" [class]="'card--' + card.kind"
             [attr.role]="card.kind === 'error' || card.kind === 'critical' ? 'alert' : 'status'">
          <span class="card-icon" aria-hidden="true">
            <app-icon [name]="iconOf(card)" [size]="15" />
          </span>
          <div class="card-body">
            <p class="card-message">{{ card.message }}</p>
            @if (card.actions.length > 0) {
              <div class="card-actions">
                @for (action of card.actions; track action.label) {
                  <button type="button" (click)="feedback.act(card.id, action)"><app-icon name="chevron-right" [size]="14" /> {{ action.label }}</button>
                }
              </div>
            }
          </div>
          <button type="button" class="card-close" (click)="feedback.dismiss(card.id)"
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
      top: calc(var(--nav-height, 56px) + 0.6rem);
      left: 50%;
      transform: translateX(-50%);
      width: min(94vw, 560px);
      display: grid;
      gap: 0.55rem;
      z-index: 260;
      pointer-events: none;
    }

    .card {
      pointer-events: auto;
      position: relative;
      display: flex;
      align-items: flex-start;
      gap: 0.65rem;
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

    .card-body { flex: 1; min-width: 0; }

    .card-message {
      margin: 0;
      font-size: 0.9rem;
      font-weight: 500;
      line-height: 1.45;
      overflow-wrap: anywhere;
    }

    .card-actions {
      display: flex;
      gap: 0.5rem;
      margin-top: 0.5rem;
    }

    .card-actions button {
      border: 1px solid var(--line-strong);
      background: transparent;
      color: var(--text);
      font-weight: 600;
      font-size: 0.78rem;
      border-radius: 999px;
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
      flex: none;
      border: none;
      background: transparent;
      color: var(--text-faint);
      cursor: pointer;
      padding: 0.25rem;
      border-radius: 50%;
      display: inline-flex;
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
        top: calc(env(safe-area-inset-top) + 0.5rem);
        left: 0;
        right: 0;
        transform: none;
        width: 100%;
        padding: 0 0.6rem;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .card { animation: none; }
      .card-progress { animation: none; opacity: 0.4; }
    }
  `],
})
export class FeedbackOutletComponent {
  readonly feedback = inject(FeedbackService);

  iconOf(card: FeedbackMessage): string {
    return ICON_BY_KIND[card.kind];
  }
}
