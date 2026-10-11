import { ChangeDetectionStrategy, Component, OnInit, inject, input, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';

import { ForumApi } from '../../core/forum-api.service';
import { problemMessage } from '../../core/problem-detail';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { I18nService } from '../../core/i18n/i18n.service';
import { TPipe } from '../../core/i18n/t.pipe';

/** Which of the two links in the digest mails this page serves. */
export type EmailLinkAction = 'confirm' | 'unsubscribe';

/**
 * The landing page of the links inside the digest mails (ADR 0024):
 * `/correo/confirmar?token=` and `/correo/baja?token=`. No session is needed
 * —the token is the proof— and the page does one thing, says how it went and
 * offers the way back. Unsubscribing is deliberately not behind a button: the
 * link itself is the one click the mail promised.
 */
@Component({
  selector: 'app-email-link',
  standalone: true,
  imports: [TPipe, RouterLink, AppIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="empty-state email-link" role="status" aria-live="polite">
      @switch (outcome()) {
        @case ('working') {
          <h1>{{ 'Un momento…' | t }}</h1>
          <p>{{ action() === 'confirm' ? ('Confirmando tu dirección de correo.' | t) : ('Dándote de baja del resumen semanal.' | t) }}</p>
        }
        @case ('done') {
          <p class="mark" aria-hidden="true"><app-icon name="check" [size]="28" /></p>
          @if (action() === 'confirm') {
            <h1>{{ 'Dirección confirmada' | t }}</h1>
            <p>{{ 'A partir de ahora recibirás el resumen semanal los lunes. Si una semana no hay nada nuevo, no se envía; y cada correo lleva un enlace para dejar de recibirlo.' | t }}</p>
          } @else {
            <h1>{{ 'Ya no recibirás más resúmenes' | t }}</h1>
            <p>{{ 'Hecho: no hace falta nada más. Si algún día quieres volver a recibirlos, puedes pedirlo desde' | t }}
              <a routerLink="/ajustes" [queryParams]="{ tab: 'notificaciones' }">{{ 'Ajustes › Notificaciones' | t }}</a>.</p>
          }
        }
        @default {
          <h1>{{ action() === 'confirm' ? ('No hemos podido confirmar la dirección' | t) : ('No hemos podido darte de baja' | t) }}</h1>
          <p>{{ error() }}</p>
          <p>{{ 'Puedes gestionar el resumen desde' | t }}
            <a routerLink="/ajustes" [queryParams]="{ tab: 'notificaciones' }">{{ 'Ajustes › Notificaciones' | t }}</a>
            @if (action() === 'unsubscribe') { {{ '(ahí la baja funciona siempre, sin enlace)' | t }} }.
          </p>
        }
      }
      <nav class="shortcuts" [attr.aria-label]="'Volver' | t">
        <a routerLink="/"><app-icon name="leaf" [size]="14" /> {{ 'Volver al foro' | t }}</a>
      </nav>
    </div>
  `,
  styles: [`
    .email-link {
      max-width: 34rem; margin: 2.5rem auto; padding: 2.25rem 2rem 2rem;
      background: var(--panel); border: 1px solid var(--line); border-radius: var(--radius-lg);
      box-shadow: var(--shadow-soft);
    }
    .mark { margin: 0 0 .4rem; color: var(--accent); }
    h1 { font-size: 1.35rem; color: var(--text-strong); margin: 0 0 .5rem; }
    .shortcuts { display: flex; justify-content: center; margin-top: 1.2rem; font-size: .86rem; }
    .shortcuts a { display: inline-flex; align-items: center; gap: .3rem; }
  `],
})
export class EmailLinkComponent implements OnInit {
  private readonly api = inject(ForumApi);
  private readonly i18n = inject(I18nService);
  private readonly route = inject(ActivatedRoute);

  /** Set by the route data; which link this page serves. */
  readonly action = input.required<EmailLinkAction>();

  readonly outcome = signal<'working' | 'done' | 'failed'>('working');
  readonly error = signal('');

  ngOnInit(): void {
    const token = this.route.snapshot.queryParamMap.get('token')?.trim() ?? '';
    if (!token) {
      this.fail(this.i18n.t('Al enlace le falta el código. Ábrelo tal y como venía en el correo.'));
      return;
    }
    const call = this.action() === 'confirm' ? this.api.confirmDigest(token) : this.api.unsubscribeDigest(token);
    call.subscribe({
      next: () => this.outcome.set('done'),
      error: (err: unknown) => this.fail(problemMessage(err, this.i18n.t('El enlace no es válido o ha caducado.'))),
    });
  }

  private fail(message: string): void {
    this.error.set(message);
    this.outcome.set('failed');
  }
}
