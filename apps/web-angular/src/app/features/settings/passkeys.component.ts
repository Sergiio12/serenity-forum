import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { AuthStore } from '../../core/auth-store';
import { FeedbackService } from '../../core/feedback.service';
import { ForumApi } from '../../core/forum-api.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { TPipe } from '../../core/i18n/t.pipe';
import { Passkey } from '../../core/models/api.models';
import { problemMessage } from '../../core/problem-detail';
import { WebAuthnError, WebAuthnService } from '../../core/webauthn.service';
import { BusyDirective } from '../../shared/busy/busy.directive';
import { FocusOnShowDirective } from '../../shared/focus-on-show/focus-on-show.directive';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { LoadErrorComponent } from '../../shared/load-error/load-error.component';

/**
 * «Llaves de acceso» block of the security tab (B-82, ADR 0043): the keys
 * the member registered, a form to add one and the password prompt that
 * retires one. The ceremony happens in the browser; this component only
 * moves JSON between the API and `WebAuthnService` and tells the truth about
 * a browser that cannot do it.
 */
@Component({
  selector: 'app-passkeys',
  standalone: true,
  imports: [FormsModule, BusyDirective, TPipe, AppIconComponent, FocusOnShowDirective, LoadErrorComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="settings-block passkeys" id="passkeys-block" tabindex="-1">
      <h3><app-icon name="shield" [size]="13" /> {{ 'Llaves de acceso' | t }}</h3>
      <p class="muted">{{ 'Una llave de acceso (huella, cara, PIN del dispositivo o llave física) sustituye al código de la app como segundo paso. Solo funciona en esta web: una página que imite al foro no puede usarla.' | t }}</p>

      @if (loadError()) {
        <app-load-error [title]="'No pudimos cargar tus llaves de acceso' | t" [hint]="loadError()" (retry)="load()" />
      } @else if (keys(); as list) {
        @if (list.length > 0) {
          <ul class="passkey-list" [attr.aria-label]="'Llaves registradas' | t">
            @for (key of list; track key.id) {
              <li class="passkey-row" [attr.id]="'passkey-' + key.id">
                <div class="passkey-text">
                  <strong>{{ key.label }}</strong>
                  <span class="muted small">
                    {{ 'Añadida el {date}' | t: { date: day(key.createdAt) } }}
                    @if (key.lastUsedAt) { · {{ 'último uso {date}' | t: { date: day(key.lastUsedAt) } }} }
                    @else { · {{ 'sin usar todavía' | t }} }
                  </span>
                </div>
                @if (removing() === key.id) {
                  <form class="passkey-remove" (ngSubmit)="confirmRemove(key)" appFocusOnShow>
                    <label class="field">
                      <span>{{ 'Tu contraseña, para confirmar que eres tú' | t }}</span>
                      <input type="password" autocomplete="current-password" [ngModel]="password()"
                             (ngModelChange)="password.set($event)" name="password" required />
                    </label>
                    <div class="btn-row">
                      <button class="btn btn-danger btn-sm" type="submit" [appBusy]="busy()"><app-icon name="trash" [size]="14" /> {{ 'Retirar la llave' | t }}</button>
                      <button class="btn btn-ghost btn-sm" type="button" (click)="cancelRemove()"><app-icon name="close" [size]="14" /> {{ 'Cancelar' | t }}</button>
                    </div>
                  </form>
                } @else {
                  <button class="btn btn-ghost btn-sm" type="button" (click)="startRemove(key)"
                          [attr.aria-label]="('Retirar la llave {label}' | t: { label: key.label })">
                    <app-icon name="trash" [size]="12" /> {{ 'Retirar' | t }}
                  </button>
                }
              </li>
            }
          </ul>
        }

        @if (!supported) {
          <p class="muted small" role="note">{{ 'Este navegador no admite llaves de acceso; puedes añadirlas desde otro dispositivo o navegador.' | t }}</p>
        } @else if (adding()) {
          <form class="passkey-add" (ngSubmit)="add()" appFocusOnShow>
            <label class="field">
              <span>{{ 'Nombre para reconocerla (por ejemplo, «Móvil» o «Portátil»)' | t }}</span>
              <input type="text" maxlength="60" [ngModel]="label()" (ngModelChange)="label.set($event)"
                     name="label" required autocomplete="off" />
            </label>
            <div class="btn-row">
              <button class="btn btn-primary" type="submit" [appBusy]="busy()"><app-icon name="plus" [size]="14" /> {{ 'Crear la llave' | t }}</button>
              <button class="btn btn-ghost" type="button" (click)="adding.set(false)"><app-icon name="close" [size]="14" /> {{ 'Cancelar' | t }}</button>
            </div>
          </form>
        } @else if (list.length < 5) {
          <button class="btn btn-primary" id="passkey-add" type="button" (click)="adding.set(true)">
            <app-icon name="plus" [size]="14" /> {{ list.length === 0 ? ('Añadir una llave de acceso' | t) : ('Añadir otra llave' | t) }}
          </button>
        } @else {
          <p class="muted small">{{ 'Has llegado al máximo de cinco llaves; retira una para añadir otra.' | t }}</p>
        }
        @if (list.length > 0) {
          @if (auth.user()?.totpEnabled) {
            <p class="muted small" role="note">{{ 'Mientras el código de la app siga activo, una página que imite al foro aún podría pedírtelo. Si todos tus dispositivos tienen llave, puedes desactivarlo arriba: la llave seguirá pidiéndose.' | t }}</p>
          }
          <p class="muted small">{{ 'Si pierdes todas tus llaves y no tienes la app de autenticación, escribe al equipo desde la página de ayuda: comprobarán que eres tú y las retirarán.' | t }}</p>
        }
      } @else {
        <p class="muted small" aria-live="polite">{{ 'Cargando…' | t }}</p>
      }
      @if (error(); as message) {
        <p class="form-error" role="alert">{{ message }}</p>
      }
    </div>
  `,
  styles: [`
    .passkeys h3 { display: flex; align-items: center; gap: 6px; margin: 0 0 .6rem; font-size: .9rem; }
    .passkey-list { list-style: none; margin: 0 0 .9rem; padding: 0; display: grid; gap: .5rem; }
    .passkey-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .5rem .9rem;
      padding: .6rem .8rem; border: 1px solid var(--line); border-radius: 10px; min-width: 0; }
    .passkey-text { display: grid; gap: 2px; min-width: 0; }
    .passkey-text strong { overflow-wrap: anywhere; }
    .passkey-remove, .passkey-add { display: grid; gap: .6rem; flex-basis: 100%; }
    .btn-row { display: flex; gap: .5rem; flex-wrap: wrap; }
    .btn .app-icon { margin-right: 4px; }
    .form-error { margin: .7rem 0 0; color: var(--danger, #b42318); font-size: .78rem; }
  `],
})
export class PasskeysComponent implements OnInit {
  private readonly api = inject(ForumApi);
  readonly auth = inject(AuthStore);
  private readonly webauthn = inject(WebAuthnService);
  private readonly toast = inject(FeedbackService);
  private readonly i18n = inject(I18nService);

  readonly supported = this.webauthn.supported();
  readonly keys = signal<Passkey[] | null>(null);
  readonly loadError = signal<string | null>(null);
  readonly adding = signal(false);
  readonly label = signal('');
  readonly removing = signal<number | null>(null);
  readonly password = signal('');
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loadError.set(null);
    this.api.listPasskeys().subscribe({
      next: (list) => this.keys.set(list),
      error: (err) => this.loadError.set(problemMessage(err, this.i18n.t('Comprueba la conexión e inténtalo de nuevo.'))),
    });
  }

  /** Options from the API → the authenticator creates the key → the API stores its public half. */
  add(): void {
    const label = this.label().trim();
    if (!label || this.busy()) {
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    this.api.passkeyCreationOptions().subscribe({
      next: (options) => {
        this.webauthn.create(options).then(
          (credential) => this.api.registerPasskey(label, credential).subscribe({
            next: (key) => {
              this.busy.set(false);
              this.adding.set(false);
              this.label.set('');
              this.keys.update((list) => [...(list ?? []), key]);
              this.auth.verifySession(); // `passkeyCount` on the cached user feeds the staff bar.
              this.toast.success(this.i18n.t('Llave de acceso añadida. A partir de ahora entrar la pedirá como segundo paso.'));
            },
            error: (err) => this.fail(problemMessage(err, this.i18n.t('La llave de acceso no se pudo verificar. Prueba de nuevo.'))),
          }),
          (err: unknown) => {
            if (err instanceof WebAuthnError && err.kind === 'cancelled') {
              this.busy.set(false);
              return;
            }
            this.fail(err instanceof WebAuthnError && err.kind === 'duplicate'
              ? this.i18n.t('Este dispositivo ya tiene una llave para tu cuenta.')
              : this.i18n.t('No se pudo crear la llave en este dispositivo.'));
          });
      },
      error: (err) => this.fail(problemMessage(err, this.i18n.t('No se pudo empezar el registro de la llave.'))),
    });
  }

  startRemove(key: Passkey): void {
    this.removing.set(key.id);
    this.password.set('');
    this.error.set(null);
  }

  cancelRemove(): void {
    this.removing.set(null);
    this.password.set('');
  }

  confirmRemove(key: Passkey): void {
    if (!this.password() || this.busy()) {
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    this.api.removePasskey(key.id, this.password()).subscribe({
      next: () => {
        this.busy.set(false);
        this.removing.set(null);
        this.password.set('');
        this.keys.update((list) => (list ?? []).filter((item) => item.id !== key.id));
        this.auth.verifySession();
        this.toast.success(this.i18n.t('Llave de acceso retirada.'));
      },
      error: (err) => this.fail(problemMessage(err, this.i18n.t('No se pudo retirar la llave.'))),
    });
  }

  day(iso: string): string {
    return new Date(iso).toLocaleDateString(this.i18n.locale(), { day: 'numeric', month: 'short', year: 'numeric' });
  }

  private fail(message: string): void {
    this.busy.set(false);
    this.error.set(message);
  }
}
