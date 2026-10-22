import { Location } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Observable } from 'rxjs';

import { AuthStore } from '../../core/auth-store';
import { I18nService } from '../../core/i18n/i18n.service';
import { TPipe } from '../../core/i18n/t.pipe';
import { passwordProblem } from '../../core/password-policy';
import { problemMessage } from '../../core/problem-detail';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { IllustrationComponent } from '../../shared/illustration/illustration.component';
import { BusyDirective } from '../../shared/busy/busy.directive';

/** Which half of the recovery this page serves: asking for the mail, or using its link. */
export type PasswordResetMode = 'request' | 'confirm';

/**
 * "I forgot my password" (ADR 0036). `/contrasena/olvidada` asks for the
 * username or the address and always says the same —"if that account exists,
 * we have written to it"—; `/correo/contrasena?token=` is the link in the
 * mail and asks for the new password. No session is opened: afterwards the
 * person signs in as always, second factor included. The token leaves the
 * address bar as soon as the page has it (S-19).
 */
@Component({
  selector: 'app-password-reset',
  standalone: true,
  imports: [BusyDirective, TPipe, FormsModule, RouterLink, AppIconComponent, IllustrationComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './auth.scss',
  template: `
    <div class="auth-shell">
      <app-illustration class="auth-art left" name="sprig" />
      <app-illustration class="auth-art right" name="sprig" />
      <div class="auth-brand">
        <div class="brand-row"><span class="brand-dot"></span><span class="brand-name">Serenity</span></div>
        <span class="brand-sub">{{ 'foro de salud mental' | t }}</span>
      </div>

      <section class="card auth-card" [attr.aria-live]="done() ? 'polite' : null">
        @if (mode() === 'request') {
          <h1 class="auth-title">{{ 'Recuperar la contraseña' | t }}</h1>
          @if (done()) {
            <p class="mark" aria-hidden="true"><app-icon name="check" [size]="28" /></p>
            <p>{{ 'Si esa cuenta existe, le hemos escrito. Abre el enlace del correo para elegir una contraseña nueva: caduca en una hora.' | t }}</p>
            <p class="muted">{{ 'Si no te llega en unos minutos, mira en la carpeta de correo no deseado y comprueba que escribiste bien tu usuario o tu dirección.' | t }}</p>
          } @else {
            <div class="auth-notice">{{ 'Dinos tu nombre de usuario o tu dirección de correo y te enviaremos un enlace para elegir una contraseña nueva.' | t }}</div>
            <form (ngSubmit)="submit()">
              <div class="form-field">
                <label for="identifier">{{ 'Usuario o correo electrónico' | t }}</label>
                <input id="identifier" type="text" name="identifier" autocomplete="username" spellcheck="false"
                       [ngModel]="identifier()" (ngModelChange)="identifier.set($event)" required />
              </div>
              @if (error()) { <p class="field-error" role="alert">{{ error() }}</p> }
              <button class="btn btn-primary btn-block" type="submit" [appBusy]="sending()" [disabled]="!identifier().trim()">
                {{ sending() ? ('Enviando…' | t) : ('Enviarme el enlace' | t) }}
              </button>
            </form>
          }
        } @else {
          <h1 class="auth-title">{{ 'Elige una contraseña nueva' | t }}</h1>
          @if (done()) {
            <p class="mark" aria-hidden="true"><app-icon name="check" [size]="28" /></p>
            <p>{{ 'Contraseña cambiada. Hemos cerrado la sesión en todos tus dispositivos: entra de nuevo con la nueva.' | t }}</p>
          } @else if (!token) {
            <p class="field-error" role="alert">{{ 'Al enlace le falta el código. Ábrelo tal y como venía en el correo.' | t }}</p>
          } @else {
            <form (ngSubmit)="submit()">
              <div class="form-field">
                <label for="password">{{ 'Contraseña nueva' | t }}</label>
                <input id="password" type="password" name="password" autocomplete="new-password" aria-describedby="password-hint"
                       [ngModel]="password()" (ngModelChange)="password.set($event)" required />
                <span class="field-hint" id="password-hint">{{ 'De 10 a 72 caracteres, con mayúscula, minúscula y número; sin tu nombre de usuario dentro.' | t }}</span>
              </div>
              @if (error()) { <p class="field-error" role="alert">{{ error() }}</p> }
              <button class="btn btn-primary btn-block" type="submit" [appBusy]="sending()" [disabled]="!password()">
                {{ sending() ? ('Guardando…' | t) : ('Guardar y entrar de nuevo' | t) }}
              </button>
            </form>
          }
        }
        <p class="auth-switch muted">
          <a routerLink="/login">{{ 'Ir a entrar' | t }}</a>
          @if (mode() === 'confirm' && !done()) { · <a routerLink="/contrasena/olvidada">{{ 'Pedir otro enlace' | t }}</a> }
        </p>
      </section>
    </div>
  `,
})
export class PasswordResetComponent implements OnInit {
  private readonly auth = inject(AuthStore);
  private readonly i18n = inject(I18nService);
  private readonly route = inject(ActivatedRoute);
  private readonly location = inject(Location);

  /** Set by the route data. */
  readonly mode = input.required<PasswordResetMode>();

  readonly identifier = signal('');
  readonly password = signal('');
  readonly sending = signal(false);
  readonly done = signal(false);
  readonly error = signal<string | null>(null);
  token = '';

  ngOnInit(): void {
    if (this.mode() !== 'confirm') {
      return;
    }
    this.token = this.route.snapshot.queryParamMap.get('token')?.trim() ?? '';
    if (this.token) {
      this.location.replaceState(this.location.path().split('?')[0]);
    }
  }

  submit(): void {
    if (this.sending()) {
      return;
    }
    this.error.set(null);
    if (this.mode() === 'request') {
      const identifier = this.identifier().trim();
      if (!identifier) {
        return;
      }
      this.send(this.auth.requestPasswordReset(identifier), 'No hemos podido enviar el enlace.');
      return;
    }
    const reason = passwordProblem(this.password());
    if (reason) {
      this.error.set(reason);
      return;
    }
    this.send(this.auth.confirmPasswordReset(this.token, this.password()),
      'El enlace no es válido, ha caducado o ya se usó.');
  }

  private send(call: Observable<void>, fallback: string): void {
    this.sending.set(true);
    call.subscribe({
      next: () => {
        this.sending.set(false);
        this.password.set('');
        this.done.set(true);
      },
      error: (err: unknown) => {
        this.sending.set(false);
        this.error.set(problemMessage(err, this.i18n.t(fallback)));
      },
    });
  }
}
