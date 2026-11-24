import { Location } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, inject, input, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Observable } from 'rxjs';

import { AuthStore } from '../../core/auth-store';
import { ForumApi } from '../../core/forum-api.service';
import { problemMessage } from '../../core/problem-detail';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { I18nService } from '../../core/i18n/i18n.service';
import { TPipe } from '../../core/i18n/t.pipe';

/** Which of the mail links this page serves: the two of the digest, or the account activation. */
export type EmailLinkAction = 'confirm' | 'unsubscribe' | 'verify' | 'change';

/**
 * The landing page of the links inside the mails: the digest ones (ADR 0024,
 * `/correo/confirmar?token=` and `/correo/baja?token=`) and the account
 * activation (ADR 0035, `/correo/verificar?token=`) and the move to another
 * address (ADR 0046, `/correo/cambiar?token=`). No session is needed
 * —the token is the proof— and the page does one thing, says how it went and
 * offers the way back. Nothing is behind a button: the link itself is the one
 * click the mail promised. Activating also opens the first session.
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
          @switch (action()) {
            @case ('confirm') { <p>{{ 'Confirmando tu dirección de correo.' | t }}</p> }
            @case ('verify') { <p>{{ 'Activando tu cuenta.' | t }}</p> }
            @case ('change') { <p>{{ 'Confirmando tu nueva dirección de correo.' | t }}</p> }
            @default { <p>{{ 'Dándote de baja del resumen semanal.' | t }}</p> }
          }
        }
        @case ('done') {
          <p class="mark" aria-hidden="true"><app-icon name="check" [size]="28" /></p>
          @if (action() === 'verify') {
            <h1>{{ 'Cuenta activada' | t }}</h1>
            <p>{{ 'Tu dirección queda confirmada y ya has entrado. Bienvenida, bienvenido: cuando quieras, preséntate.' | t }}</p>
            <p><a class="btn btn-brand" routerLink="/c/presentaciones"><app-icon name="message" [size]="14" /> {{ 'Ir a presentaciones' | t }}</a></p>
          } @else if (action() === 'change') {
            <h1>{{ 'Dirección de correo actualizada' | t }}</h1>
            <p>{{ 'A partir de ahora los avisos de seguridad y la recuperación de la contraseña van a esta dirección. Si recibías el resumen semanal, vuelve a activarlo desde Ajustes: el permiso era de la dirección anterior.' | t }}</p>
            <p><a class="btn btn-brand" routerLink="/ajustes" [queryParams]="{ tab: 'cuenta' }"><app-icon name="gear" [size]="14" /> {{ 'Ir a Ajustes' | t }}</a></p>
          } @else if (action() === 'confirm') {
            <h1>{{ 'Dirección confirmada' | t }}</h1>
            <p>{{ 'A partir de ahora recibirás el resumen semanal los lunes. Si una semana no hay nada nuevo, no se envía; y cada correo lleva un enlace para dejar de recibirlo.' | t }}</p>
          } @else {
            <h1>{{ 'Ya no recibirás más resúmenes' | t }}</h1>
            <p>{{ 'Hecho: no hace falta nada más. Si algún día quieres volver a recibirlos, puedes pedirlo desde' | t }}
              <a routerLink="/ajustes" [queryParams]="{ tab: 'notificaciones' }">{{ 'Ajustes › Notificaciones' | t }}</a>.</p>
          }
        }
        @default {
          @switch (action()) {
            @case ('confirm') { <h1>{{ 'No hemos podido confirmar la dirección' | t }}</h1> }
            @case ('verify') { <h1>{{ 'No hemos podido activar la cuenta' | t }}</h1> }
            @case ('change') { <h1>{{ 'No hemos podido cambiar la dirección' | t }}</h1> }
            @default { <h1>{{ 'No hemos podido darte de baja' | t }}</h1> }
          }
          <p>{{ error() }}</p>
          @if (action() === 'verify') {
            <p>{{ 'Si el enlace ha caducado, inicia sesión con tu usuario y contraseña: te enviaremos uno nuevo. Si la cuenta ya no existe, puedes' | t }}
              <a routerLink="/register">{{ 'registrarte de nuevo' | t }}</a>.</p>
          } @else if (action() === 'change') {
            <p>{{ 'Tu cuenta sigue con su dirección anterior. Si el enlace ha caducado o cambiaste la contraseña después de pedirlo, vuelve a pedir el cambio desde' | t }}
              <a routerLink="/ajustes" [queryParams]="{ tab: 'cuenta' }">{{ 'Ajustes › Cuenta' | t }}</a>.</p>
          } @else {
            <p>{{ 'Puedes gestionar el resumen desde' | t }}
              <a routerLink="/ajustes" [queryParams]="{ tab: 'notificaciones' }">{{ 'Ajustes › Notificaciones' | t }}</a>
              @if (action() === 'unsubscribe') { {{ '(ahí la baja funciona siempre, sin enlace)' | t }} }.
            </p>
          }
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
  private readonly auth = inject(AuthStore);
  private readonly i18n = inject(I18nService);
  private readonly route = inject(ActivatedRoute);
  private readonly location = inject(Location);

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
    const call: Observable<unknown> = this.action() === 'verify' ? this.auth.verifyEmail(token)
      : this.action() === 'change' ? this.api.confirmEmailChange(token)
      : this.action() === 'confirm' ? this.api.confirmDigest(token) : this.api.unsubscribeDigest(token);
    // The token has done its work: take it out of the address bar and the
    // history so a shared screen or a synced browser does not keep it (S-19).
    this.location.replaceState(this.location.path().split('?')[0]);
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
