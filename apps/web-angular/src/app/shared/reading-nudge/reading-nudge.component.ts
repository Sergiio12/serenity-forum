import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import { CalmService } from '../../core/calm.service';
import { ReadingNudgeService } from '../../core/reading-nudge.service';
import { AppIconComponent } from '../icon/icon.component';
import { TPipe } from '../../core/i18n/t.pipe';

/**
 * The gentle reading-time card: bottom-right, never modal, three soft ways
 * out — calm mode (unless already on), «in a while», or silence for today.
 */
@Component({
  selector: 'app-reading-nudge',
  imports: [TPipe, AppIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (nudge.nudgeVisible()) {
      <aside class="reading-nudge" role="status" [attr.aria-label]="'Recordatorio amable de pausa' | t">
        <app-icon class="nudge-icon" name="leaf" [size]="22" aria-hidden="true" />
        <div class="nudge-body">
          <h2 class="nudge-title">{{ 'Llevas un buen rato con nosotros' | t }}</h2>
          <p class="nudge-text">
            {{ '{n} minutos leyendo. Si te apetece, una pausa pequeña también es cuidarse: estirar, respirar, mirar lejos.' | t: { n: nudge.elapsedMinutes() } }}
          </p>
          <div class="nudge-actions">
            @if (!calm.calm()) {
              <button class="btn btn-primary btn-sm" type="button" (click)="enableCalm()">
                <app-icon name="leaf" [size]="14" /> {{ 'Entrar en modo calma' | t }}
              </button>
            }
            <button class="btn btn-ghost btn-sm" type="button" (click)="nudge.dismiss()">
              <app-icon name="close" [size]="14" /> {{ 'Vale, en un rato' | t }}
            </button>
          </div>
          <button class="nudge-not-today" type="button" (click)="nudge.dismissToday()">
            <app-icon name="close" [size]="14" /> {{ 'No mostrar más hoy' | t }}
          </button>
        </div>
      </aside>
    }
  `,
  styles: [`
    .reading-nudge {
      position: fixed;
      right: 1rem;
      bottom: calc(1rem + var(--dock-h, 0px));
      z-index: var(--z-pop);
      display: flex;
      gap: 0.7rem;
      max-width: 340px;
      padding: 0.85rem 0.95rem;
      background: var(--panel);
      border: 1px solid var(--line);
      border-radius: var(--radius-lg);
      box-shadow: var(--shadow-pop);
      animation: pop-in 0.25s var(--ease-out);
    }

    .nudge-icon { color: var(--accent-bright); flex-shrink: 0; margin-top: 0.15rem; }

    .nudge-title {
      margin: 0 0 0.25rem;
      font-size: 0.95rem;
      color: var(--text);
    }

    .nudge-text {
      margin: 0 0 0.6rem;
      font-size: 0.85rem;
      line-height: 1.45;
      color: var(--text-soft);
    }

    .nudge-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 0.45rem;
    }

    .nudge-not-today {
      display: block;
      margin-top: 0.55rem;
      padding: 0;
      background: none;
      border: none;
      color: var(--text-faint);
      font-size: 0.78rem;
      cursor: pointer;
      text-decoration: underline;
      text-underline-offset: 2px;

      &:hover { color: var(--text-soft); }
    }

    @media (max-width: 33.75em) {
      .reading-nudge { right: 0.6rem; left: 0.6rem; max-width: none; }
    }
  `],
})
export class ReadingNudgeComponent {
  readonly nudge = inject(ReadingNudgeService);
  readonly calm = inject(CalmService);

  /** Calm as one of the soft answers: switching it on honours the pause. */
  enableCalm(): void {
    this.calm.enable();
    this.nudge.dismiss();
  }
}
