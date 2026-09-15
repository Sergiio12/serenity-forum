import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { ForumApi } from '../../core/forum-api.service';
import { FeedbackService } from '../../core/feedback.service';
import { SanctionAppeal, SanctionView } from '../../core/models/api.models';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { FocusOnShowDirective } from '../../shared/focus-on-show/focus-on-show.directive';

/**
 * Full-screen gate shown to sanctioned members while their ban is in force:
 * reason, remaining time with a live countdown, the state of their appeal
 * and the form to file one.
 */
@Component({
  selector: 'app-sanction-gate',
  standalone: true,
  imports: [FormsModule, AppIconComponent, FocusOnShowDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="gate-backdrop" role="dialog" aria-modal="true" aria-label="Cuenta suspendida">
      <div class="gate-card" appFocusOnShow focusSelf>
        <div class="gate-head">
          <span class="gate-glyph"><app-icon name="lock" [size]="22" /></span>
          <div>
            <h1>Cuenta suspendida</h1>
            <p class="muted">Tu participación está pausada mientras la moderación revisa tu situación.</p>
          </div>
        </div>

        <dl class="gate-facts">
          <div><dt>Motivo</dt><dd>{{ sanction().reason }}</dd></div>
          <div><dt>Emitida por</dt><dd>&#64;{{ sanction().issuedByUsername }}</dd></div>
          <div>
            <dt>Duración</dt>
            <dd>
              @if (sanction().remainingSeconds < 0) {
                Permanente
              } @else {
                Quedan <strong class="countdown">{{ remainingLabel() }}</strong>
              }
            </dd>
          </div>
        </dl>

        @if (sanction().isolatedFrom.length > 0) {
          <p class="isolated">
            <app-icon name="users" [size]="13" />
            Además, no puedes interactuar con: {{ sanction().isolatedFrom.join(', ') }}.
          </p>
        }

        @if (sanction().appeal; as appeal) {
          <div class="appeal-state" [class]="'appeal-' + appeal.status.toLowerCase()">
            <h3>
              <app-icon name="reply" [size]="14" />
              Tu apelación está {{ appealLabel(appeal.status) }}
            </h3>
            <p class="appeal-msg">«{{ appeal.message }}»</p>
            @if (appeal.resolutionNote) {
              <p class="muted">Respuesta del equipo: {{ appeal.resolutionNote }}</p>
            }
            @if (appeal.assignedToUsername) {
              <p class="muted">Asignada a &#64;{{ appeal.assignedToUsername }}</p>
            }
          </div>
        } @else {
          <form class="appeal-form" (ngSubmit)="fileAppeal()">
            <h3><app-icon name="reply" [size]="14" /> Apelar la sanción</h3>
            <textarea rows="4" maxlength="1000" [(ngModel)]="appealBox" name="appealBox"
                      placeholder="Explica con calma por qué deberíamos revisar la sanción (mínimo 10 caracteres)…"></textarea>
            <div class="appeal-actions">
              <span class="muted">La revisará el moderador que la emitió.</span>
              <button class="btn btn-primary" type="submit"
                      [disabled]="sending() || appealBox().trim().length < 10">
                {{ sending() ? 'Enviando…' : 'Enviar apelación' }}
              </button>
            </div>
          </form>
        }

        <p class="gate-crisis">Si necesitas ayuda urgente, llama al <strong><a href="tel:024">024</a></strong> (24 h, gratuito).</p>
      </div>
    </div>
  `,
  styles: `
    .gate-backdrop {
      position: fixed;
      inset: 0;
      z-index: var(--z-modal);
      background: var(--panel-raised);
      display: grid;
      place-items: center;
      padding: 1rem;
      overflow-y: auto;
    }

    .gate-card {
      width: min(34rem, 100%);
      background: var(--panel);
      border: 1px solid var(--line);
      border-radius: var(--radius);
      padding: 1.4rem 1.5rem;
    }

    .gate-head {
      display: flex;
      gap: 12px;
      align-items: flex-start;
      margin-bottom: 1rem;
    }

    .gate-glyph {
      display: grid;
      place-items: center;
      width: 44px;
      height: 44px;
      border-radius: var(--radius);
      background: var(--danger-soft);
      color: var(--danger-text);
      border: 1px solid rgba(194, 46, 50, 0.3);
      flex: none;
    }

    h1 { margin: 0 0 2px; font-size: 1.3rem; font-weight: 600; }
    .gate-head p { margin: 0; }

    .gate-facts {
      display: grid;
      gap: 8px;
      margin: 0 0 0.9rem;
      padding: 0.8rem 0.9rem;
      background: var(--panel-raised);
      border: 1px solid var(--line);
      border-radius: var(--radius);
    }

    .gate-facts div { display: grid; gap: 2px; }
    dt { font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-faint); }
    dd { margin: 0; color: var(--text); overflow-wrap: anywhere; }

    .countdown { color: var(--accent); font-variant-numeric: tabular-nums; }

    .isolated {
      display: flex;
      align-items: center;
      gap: 6px;
      color: var(--warn);
      font-size: 0.85rem;
      background: var(--warn-soft);
      border: 1px solid rgba(169, 138, 1, 0.3);
      border-radius: var(--radius);
      padding: 0.45rem 0.6rem;
    }

    .appeal-state {
      border: 1px solid var(--line);
      border-left: 3px solid var(--accent-bright);
      border-radius: var(--radius);
      padding: 0.7rem 0.85rem;
      margin-bottom: 0.8rem;
    }

    .appeal-state h3 { display: flex; align-items: center; gap: 6px; margin: 0 0 6px; font-size: 0.92rem; }
    .appeal-msg { margin: 0 0 6px; color: var(--text-soft); }
    .appeal-state p { margin: 0 0 4px; }
    .appeal-accepted { border-left-color: var(--brand); }
    .appeal-rejected { border-left-color: var(--danger-text); }

    .appeal-form h3 { display: flex; align-items: center; gap: 6px; margin: 0 0 6px; font-size: 0.92rem; }
    .appeal-form textarea { width: 100%; }

    .appeal-actions {
      display: flex;
      align-items: center;
      gap: 0.6rem;
      justify-content: space-between;
      flex-wrap: wrap;
      margin-top: 0.5rem;
    }

    .gate-crisis {
      margin: 1rem 0 0;
      color: var(--text-faint);
      font-size: 0.82rem;
      text-align: center;
    }

    .gate-crisis strong { color: var(--danger-text); }
  `,
})
export class SanctionGateComponent {

  readonly sanction = input.required<SanctionView>();
  readonly appealed = output<void>();

  private readonly api = inject(ForumApi);
  private readonly toast = inject(FeedbackService);
  private readonly destroyRef = inject(DestroyRef);

  readonly appealBox = signal('');
  readonly sending = signal(false);

  private readonly now = signal(Date.now());
  private readonly ticker = setInterval(() => this.now.set(Date.now()), 1000);

  readonly remainingLabel = computed(() => {
    const expires = this.sanction().expiresAt;
    if (!expires || this.sanction().remainingSeconds < 0) {
      return 'permanente';
    }
    let seconds = Math.max(0, Math.floor((new Date(expires).getTime() - this.now()) / 1000));
    const days = Math.floor(seconds / 86_400);
    seconds %= 86_400;
    const hours = Math.floor(seconds / 3_600);
    seconds %= 3_600;
    const minutes = Math.floor(seconds / 60);
    seconds %= 60;
    const pad = (value: number) => String(value).padStart(2, '0');
    return days > 0 ? `${days}d ${pad(hours)}:${pad(minutes)}:${pad(seconds)}`
        : `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  });

  constructor() {
    this.destroyRef.onDestroy(() => clearInterval(this.ticker));
  }

  appealLabel(status: SanctionAppeal['status']): string {
    return status === 'PENDING' ? 'en revisión' : status === 'ACCEPTED' ? 'aceptada' : 'rechazada';
  }

  fileAppeal(): void {
    const message = this.appealBox().trim();
    if (message.length < 10 || this.sending()) {
      return;
    }
    this.sending.set(true);
    this.api.createAppeal(message).subscribe({
      next: () => {
        this.sending.set(false);
        this.toast.info('Apelación enviada. El equipo que te sancionó la revisará.');
        this.appealed.emit();
      },
      error: (error) => {
        this.sending.set(false);
        this.toast.error(error?.error?.message ?? 'No se pudo enviar la apelación.');
      },
    });
  }
}
