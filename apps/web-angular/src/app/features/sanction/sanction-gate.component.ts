import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, output, signal } from '@angular/core';

import { ForumApi } from '../../core/forum-api.service';
import { FeedbackService } from '../../core/feedback.service';
import { AuthStore } from '../../core/auth-store';
import { SanctionAppeal, SanctionView } from '../../core/models/api.models';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { FocusOnShowDirective } from '../../shared/focus-on-show/focus-on-show.directive';
import { CrisisLineComponent } from '../../shared/crisis-line/crisis-line.component';
import { TPipe } from '../../core/i18n/t.pipe';
import { I18nService } from '../../core/i18n/i18n.service';
import { BusyDirective } from '../../shared/busy/busy.directive';

/**
 * Full-screen gate shown to sanctioned members while their ban is in force:
 * a status page with the live countdown, how much of the sanction has
 * already elapsed, the reason it was issued, the state of the appeal and the
 * form to file one — plus a way out (logging out) and the crisis line.
 */
@Component({
  selector: 'app-sanction-gate',
  standalone: true,
  imports: [BusyDirective, CrisisLineComponent, AppIconComponent, FocusOnShowDirective, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="gate-backdrop">
      <div class="gate" role="dialog" aria-modal="true" aria-labelledby="gate-title" appFocusOnShow focusSelf>

        <header class="gate-header">
          <p class="gate-eyebrow">{{ 'Serenity · Estado de la cuenta' | t }}</p>
          <h1 id="gate-title">{{ 'Cuenta suspendida' | t }}</h1>
          <p class="gate-lede">{{ 'El equipo de moderación ha pausado tu acceso a la comunidad. Aquí tienes el detalle completo y cómo pedir revisión.' | t }}</p>
        </header>

        @if (isPermanent()) {
          <p class="gate-permanent">
            <app-icon name="lock" [size]="14" />
            <span><strong>{{ 'Sanción permanente.' | t }}</strong>
              {{ 'No tiene fecha de restablecimiento; solo un cambio de decisión del equipo la levanta.' | t }}</span>
          </p>
        } @else {
          <section class="gate-countdown" [attr.aria-label]="'Tiempo restante de la sanción' | t">
            <div class="cd-head">
              <span class="cd-label"><app-icon name="clock" [size]="13" /> {{ 'Tiempo restante' | t }}</span>
              <span class="cd-value">{{ remainingLabel() }}</span>
            </div>
            <div class="cd-track" role="progressbar" [attr.aria-label]="'Parte de la sanción ya cumplida' | t"
                 [attr.aria-valuenow]="elapsedPercent()" aria-valuemin="0" aria-valuemax="100">
              <span class="cd-fill" [style.width.%]="elapsedPercent()"></span>
            </div>
            <p class="cd-ends">{{ 'El acceso se restablece el' | t }} <strong>{{ expiryLabel() }}</strong></p>
          </section>
        }

        <dl class="gate-facts">
          <div class="fact-wide">
            <dt>{{ 'Motivo' | t }}</dt>
            <dd>{{ sanction().reason ?? ('El equipo no dejó un motivo registrado.' | t) }}</dd>
          </div>
          <div>
            <dt>{{ 'Emitida por' | t }}</dt>
            <dd>{{ 'El equipo de moderación' | t }}</dd>
          </div>
          <div>
            <dt>{{ 'Emitida el' | t }}</dt>
            <dd>{{ issuedLabel() }}</dd>
          </div>
        </dl>

        @if (sanction().isolatedFrom.length > 0) {
          <p class="isolated">
            <app-icon name="users" [size]="13" />
            <span>{{ 'Además, no puedes interactuar con: {names}.' | t: { names: sanction().isolatedFrom.join(', ') } }}</span>
          </p>
        }

        @if (sanction().appeal; as appeal) {
          <section class="gate-appeal" [attr.aria-label]="'Estado de tu apelación' | t">
            <h2><app-icon name="reply" [size]="15" /> {{ 'Tu apelación' | t }}</h2>
            <ol class="appeal-steps">
              <li class="done">
                <span class="step-dot" aria-hidden="true"><app-icon name="check" [size]="10" /></span>
                <div class="step-body">
                  <strong>{{ 'Presentada' | t }}</strong>
                  <span class="step-meta">{{ appealDate(appeal.createdAt) }}</span>
                </div>
              </li>
              <li [class.done]="appeal.status !== 'PENDING'" [class.current]="appeal.status === 'PENDING'">
                <span class="step-dot" aria-hidden="true">
                  @if (appeal.status !== 'PENDING') { <app-icon name="check" [size]="10" /> }
                </span>
                <div class="step-body">
                  <strong>{{ appeal.status === 'PENDING' ? ('En revisión' | t) : ('Revisada por el equipo' | t) }}</strong>
                  @if (appeal.status === 'PENDING') {
                    <span class="step-meta">{{ 'El equipo la tiene en su cola; te avisaremos con la decisión.' | t }}</span>
                  }
                </div>
              </li>
              <li [class.decided]="appeal.status !== 'PENDING'"
                  [class.good]="appeal.status === 'ACCEPTED'" [class.bad]="appeal.status === 'REJECTED'">
                <span class="step-dot" aria-hidden="true">
                  @if (appeal.status !== 'PENDING') { <app-icon name="check" [size]="10" /> }
                </span>
                <div class="step-body">
                  <strong>{{ appeal.status === 'PENDING' ? ('Resolución pendiente' | t)
                        : appeal.status === 'ACCEPTED' ? ('Aceptada' | t) : ('Rechazada' | t) }}</strong>
                  @if (appeal.resolvedAt) {
                    <span class="step-meta">{{ appealDate(appeal.resolvedAt) }}</span>
                  }
                </div>
              </li>
            </ol>
            <p class="appeal-msg">«{{ appeal.message }}»</p>
            @if (appeal.resolutionNote) {
              <p class="appeal-answer">
                <strong>{{ 'Respuesta del equipo' | t }}</strong>
                {{ appeal.resolutionNote }}
              </p>
            }
            @if (appeal.status === 'REJECTED') {
              <p class="appeal-note">{{ 'Si necesitas aclarar algo más, el canal es escribir a moderación@serenity.local indicando tu nombre de cuenta.' | t }}</p>
            }
          </section>
        } @else {
          <section class="gate-appeal" [attr.aria-label]="'Apelar la sanción' | t">
            <h2><app-icon name="reply" [size]="15" /> {{ 'Apelar la sanción' | t }}</h2>
            <p class="appeal-hint">{{ 'Cuéntanos por qué deberíamos revisarla: qué ocurrió, qué entendiste mal o qué compromiso haces. La revisará el equipo que la emitió.' | t }}</p>
            <form class="appeal-form" (submit)="$event.preventDefault(); fileAppeal()">
              <label class="sr-only" for="appeal-box">{{ 'Tu apelación' | t }}</label>
              <!-- Sin FormsModule a propósito: la puerta vive en el cascarón y una
                   caja de texto no justifica 54 kB de @angular/forms en el arranque. -->
              <textarea id="appeal-box" rows="5" maxlength="1000" name="appealBox"
                        [value]="appealBox()" (input)="appealBox.set(appealInput($event))"
                        [attr.placeholder]="'Escribe tu apelación (mínimo 10 caracteres)…' | t"></textarea>
              <div class="appeal-foot">
                <span class="char-count" [class.warn]="appealBox().length > 900">
                  {{ appealBox().length }}/1000
                </span>
                <button class="btn btn-primary" type="submit"
                        [appBusy]="sending()" [disabled]="appealBox().trim().length < 10">
                  <app-icon name="send" [size]="14" /> {{ sending() ? ('Enviando…' | t) : ('Enviar apelación' | t) }}
                </button>
              </div>
            </form>
          </section>
        }

        <footer class="gate-footer">
          <p class="gate-crisis"><app-crisis-line lead="Si necesitas ayuda urgente:" /></p>
          <button type="button" class="btn btn-ghost btn-sm" (click)="logout()">
            <app-icon name="logout" [size]="14" /> {{ 'Cerrar sesión y volver a la entrada' | t }}
          </button>
        </footer>
      </div>
    </div>
  `,
  styles: `
    .gate-backdrop {
      position: fixed;
      inset: 0;
      z-index: var(--z-modal);
      background:
        radial-gradient(120% 90% at 50% 0%, var(--brand-soft) 0%, transparent 55%),
        var(--panel-raised);
      display: grid;
      place-items: center;
      padding: 1.2rem 1rem 2.5rem;
      overflow-y: auto;
    }

    .gate {
      width: min(37rem, 100%);
      background: var(--panel);
      border: 1px solid var(--line);
      border-top: 3px solid var(--danger-text);
      border-radius: var(--radius);
      padding: 1.6rem 1.7rem 1.2rem;
      box-shadow: 0 18px 50px rgba(10, 12, 16, 0.18);
    }

    /* ---------- Cabecera ---------- */

    .gate-header { margin-bottom: 1.1rem; }

    .gate-eyebrow {
      margin: 0 0 4px;
      color: var(--text-faint);
      font-size: 0.7rem;
      font-weight: 700;
      letter-spacing: 0.14em;
      text-transform: uppercase;
    }

    h1 {
      margin: 0 0 6px;
      font-size: 1.55rem;
      font-weight: 700;
      letter-spacing: -0.02em;
      color: var(--text-strong);
    }

    .gate-lede {
      margin: 0;
      color: var(--text-muted);
      font-size: 0.94rem;
      line-height: 1.45;
      max-width: 30rem;
    }

    /* ---------- Cuenta atrás ---------- */

    .gate-countdown {
      border: 1px solid var(--line);
      border-radius: var(--radius);
      background: var(--panel-raised);
      padding: 0.9rem 1rem 0.85rem;
      margin-bottom: 0.9rem;
    }

    .cd-head {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 1rem;
      flex-wrap: wrap;
    }

    .cd-label {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      color: var(--text-faint);
      font-size: 0.74rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.06em;
    }

    .cd-value {
      color: var(--text-strong);
      font-size: 1.9rem;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
      letter-spacing: 0.02em;
      line-height: 1;
    }

    .cd-track {
      margin: 0.65rem 0 0.55rem;
      height: 6px;
      border-radius: 3px;
      background: var(--line);
      overflow: hidden;
    }

    .cd-fill {
      display: block;
      height: 100%;
      background: var(--accent);
      border-radius: 3px;
      transition: width 1s linear;
    }

    .cd-ends {
      margin: 0;
      color: var(--text-muted);
      font-size: 0.84rem;
    }

    .gate-permanent {
      display: flex;
      align-items: flex-start;
      gap: 8px;
      margin: 0 0 0.9rem;
      padding: 0.7rem 0.85rem;
      border: 1px solid rgba(194, 46, 50, 0.3);
      border-radius: var(--radius);
      background: var(--danger-soft);
      color: var(--danger-text);
      font-size: 0.88rem;
      line-height: 1.4;

      app-icon { flex: none; margin-top: 2px; }
    }

    /* ---------- Datos de la sanción ---------- */

    .gate-facts {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 0.7rem 1.2rem;
      margin: 0 0 0.9rem;
      padding: 0.85rem 1rem;
      background: var(--panel-raised);
      border: 1px solid var(--line);
      border-radius: var(--radius);
    }

    .gate-facts .fact-wide { grid-column: 1 / -1; }
    .gate-facts div { display: grid; gap: 2px; min-width: 0; }

    dt {
      font-size: 0.72rem;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--text-faint);
    }

    dd { margin: 0; color: var(--text); overflow-wrap: anywhere; }

    .isolated {
      display: flex;
      align-items: center;
      gap: 6px;
      margin: 0 0 0.9rem;
      color: var(--warn);
      font-size: 0.85rem;
      background: var(--warn-soft);
      border: 1px solid rgba(169, 138, 1, 0.3);
      border-radius: var(--radius);
      padding: 0.45rem 0.6rem;
    }

    /* ---------- Apelación ---------- */

    .gate-appeal {
      border: 1px solid var(--line);
      border-radius: var(--radius);
      padding: 0.9rem 1rem;
      margin-bottom: 0.9rem;
    }

    .gate-appeal h2 {
      display: flex;
      align-items: center;
      gap: 6px;
      margin: 0 0 0.55rem;
      font-size: 0.98rem;
      font-weight: 700;
      color: var(--text-strong);
    }

    .appeal-hint {
      margin: 0 0 0.55rem;
      color: var(--text-muted);
      font-size: 0.85rem;
      line-height: 1.45;
    }

    .appeal-form textarea { width: 100%; }

    .appeal-foot {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.6rem;
      margin-top: 0.5rem;
    }

    .char-count {
      color: var(--text-faint);
      font-size: 0.78rem;
      font-variant-numeric: tabular-nums;

      &.warn { color: var(--warn); font-weight: 600; }
    }

    .appeal-steps {
      list-style: none;
      margin: 0 0 0.7rem;
      padding: 0;
      display: grid;
      gap: 0.55rem;
    }

    .appeal-steps li {
      display: flex;
      align-items: flex-start;
      gap: 10px;
      color: var(--text-faint);
    }

    .step-dot {
      flex: none;
      display: grid;
      place-items: center;
      width: 18px;
      height: 18px;
      margin-top: 1px;
      border-radius: 50%;
      border: 1.5px solid var(--line);
      background: var(--panel);
      color: var(--panel);
    }

    .appeal-steps li.done { color: var(--text); }

    .appeal-steps li.done .step-dot {
      background: var(--brand);
      border-color: var(--brand);
      color: #fff;
    }

    .appeal-steps li.current { color: var(--text); }

    .appeal-steps li.current .step-dot {
      border-color: var(--accent);
      box-shadow: 0 0 0 3px var(--accent-soft);
    }

    .appeal-steps li.decided.bad .step-dot {
      background: var(--danger-text);
      border-color: var(--danger-text);
      color: #fff;
    }

    .step-body { display: grid; gap: 1px; min-width: 0; }
    .step-body strong { font-size: 0.9rem; }
    .step-meta { font-size: 0.78rem; color: var(--text-faint); }

    .appeal-msg {
      margin: 0 0 0.5rem;
      padding: 0.55rem 0.7rem;
      background: var(--panel-raised);
      border-radius: var(--radius-sm);
      color: var(--text-soft);
      font-size: 0.9rem;
      overflow-wrap: anywhere;
    }

    .appeal-answer {
      margin: 0;
      padding: 0.6rem 0.7rem;
      border-left: 3px solid var(--accent-bright);
      background: var(--accent-soft);
      border-radius: 0 var(--radius-sm) var(--radius-sm) 0;
      color: var(--text);
      font-size: 0.88rem;
      display: grid;
      gap: 2px;
    }

    .appeal-note {
      margin: 0.5rem 0 0;
      color: var(--text-faint);
      font-size: 0.8rem;
    }

    /* ---------- Pie ---------- */

    .gate-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 1rem;
      flex-wrap: wrap;
      border-top: 1px solid var(--line);
      padding-top: 0.8rem;
    }

    .gate-crisis {
      margin: 0;
      color: var(--text-faint);
      font-size: 0.82rem;
    }

    .gate-crisis strong { color: var(--danger-text); }

    .sr-only {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip: rect(0 0 0 0);
      white-space: nowrap;
    }

    @media (max-width: 35em) {
      .gate { padding: 1.2rem 1.1rem 1rem; }
      .gate-facts { grid-template-columns: 1fr; }
      .cd-value { font-size: 1.55rem; }
    }
  `,
})
export class SanctionGateComponent {

  readonly sanction = input.required<SanctionView>();
  readonly appealed = output<void>();

  private readonly i18n = inject(I18nService);

  private readonly api = inject(ForumApi);
  private readonly toast = inject(FeedbackService);
  private readonly auth = inject(AuthStore);
  private readonly destroyRef = inject(DestroyRef);

  readonly appealBox = signal('');

  /** The text of the appeal box as typed (the form has no FormsModule, see the template). */
  appealInput(event: Event): string {
    return (event.target as HTMLTextAreaElement).value;
  }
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

  /** Share (0–100) of the sanction window already served, for the progress bar. */
  readonly elapsedPercent = computed(() => {
    const { createdAt, expiresAt, remainingSeconds } = this.sanction();
    if (!createdAt || !expiresAt || remainingSeconds < 0) {
      return 0;
    }
    const start = new Date(createdAt).getTime();
    const end = new Date(expiresAt).getTime();
    if (end <= start) {
      return 100;
    }
    const served = Math.min(Math.max(this.now() - start, 0), end - start);
    return Math.round((served / (end - start)) * 1000) / 10;
  });

  constructor() {
    this.destroyRef.onDestroy(() => clearInterval(this.ticker));
  }

  /** Whether the sanction never expires on its own. */
  isPermanent(): boolean {
    return this.sanction().remainingSeconds < 0 || !this.sanction().expiresAt;
  }

  /** Exact date and time when the access comes back. */
  expiryLabel(): string {
    return this.longDate(this.sanction().expiresAt);
  }

  /** Date when the sanction was issued, or an em-dash when unknown. */
  issuedLabel(): string {
    const created = this.sanction().createdAt;
    return created ? this.longDate(created) : '—';
  }

  /** Short date for appeal milestones. */
  appealDate(iso: string): string {
    return this.longDate(iso);
  }

  appealLabel(status: SanctionAppeal['status']): string {
    return status === 'PENDING' ? this.i18n.t('en revisión')
      : status === 'ACCEPTED' ? this.i18n.t('aceptada') : this.i18n.t('rechazada');
  }

  /** Ends the session so another account (or the login screen) takes over. */
  logout(): void {
    this.auth.logout();
    this.toast.info(this.i18n.t('Sesión cerrada.'));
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
        this.toast.info(this.i18n.t('Apelación enviada. El equipo que te sancionó la revisará.'));
        this.appealed.emit();
      },
      error: (error) => {
        this.sending.set(false);
        this.toast.error(error?.error?.message ?? this.i18n.t('No se pudo enviar la apelación.'));
      },
    });
  }

  /** es-ES rendering with date and time, e.g. «18 de septiembre de 2026, 20:41». */
  private longDate(value: string | null): string {
    if (!value) {
      return '—';
    }
    return new Intl.DateTimeFormat(this.i18n.locale(),
        { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })
        .format(new Date(value));
  }
}
