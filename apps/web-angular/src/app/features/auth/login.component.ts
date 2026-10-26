import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import { AuthStore } from '../../core/auth-store';
import { ForumApi } from '../../core/forum-api.service';
import { FeedbackService } from '../../core/feedback.service';
import { afterLoginUrl, safeReturnUrl } from '../../core/return-url';
import { PROBLEM_TYPES, isProblemType, problemMessage } from '../../core/problem-detail';
import { CrisisLineComponent } from '../../shared/crisis-line/crisis-line.component';
import { FocusOnShowDirective } from '../../shared/focus-on-show/focus-on-show.directive';
import { I18nService } from '../../core/i18n/i18n.service';
import { TPipe } from '../../core/i18n/t.pipe';
import { IllustrationComponent } from '../../shared/illustration/illustration.component';
import { BusyDirective } from '../../shared/busy/busy.directive';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { WebAuthnError, WebAuthnService } from '../../core/webauthn.service';

/**
 * Login page in the style of a dedicated sign-in portal: brand hero,
 * centered card and a real "remember me" choice. It honours the `returnUrl`
 * the guard, an expired session or a guest action left in the address, so
 * signing in continues what the member was doing; a member who is already
 * signed in is sent there straight away instead of seeing the form.
 */
@Component({
  selector: 'app-login',
  standalone: true,
  imports: [BusyDirective, TPipe, CrisisLineComponent, FormsModule, RouterLink, FocusOnShowDirective, IllustrationComponent,
    AppIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './login.component.html',
  styleUrl: './auth.scss',
})
export class LoginComponent {
  private readonly auth = inject(AuthStore);
  private readonly api = inject(ForumApi);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly toast = inject(FeedbackService);
  private readonly i18n = inject(I18nService);

  /** While the board is private the login becomes the front door for everyone. */
  readonly privateBoard = signal(false);
  /** "I forgot my password" leads to the mail flow only when the forum can send mail (ADR 0036). */
  readonly passwordResetAvailable = signal(false);

  /** In-app path to continue at after signing in; null means the home page. */
  readonly returnUrl = signal<string | null>(null);

  readonly identifier = signal('');
  readonly password = signal('');
  readonly remember = signal(true);
  readonly challengeToken = signal<string | null>(null);
  readonly totpCode = signal('');
  readonly sending = signal(false);
  /** Which second factors the challenged account can answer with (ADR 0043). */
  readonly totpOffered = signal(true);
  readonly passkeyOffered = signal(false);
  readonly passkeySupported = signal(false);
  private readonly webauthn = inject(WebAuthnService);

  constructor() {
    this.returnUrl.set(safeReturnUrl(this.route.snapshot.queryParamMap.get('returnUrl')));
    if (this.auth.isAuthenticated()) {
      // Nothing to sign into: an already signed-in member following an old
      // link (or the back button) continues where the link pointed.
      void this.router.navigateByUrl(this.destination());
      return;
    }
    this.api.site().subscribe({ next: (config) => {
      this.privateBoard.set(config.accessMode === 'PRIVATE');
      this.passwordResetAvailable.set(config.passwordResetAvailable === true);
    } });
    // "Recuérdame" prefills the identifier of the next visit; it never signs
    // in and never restores the password (that secret never persists).
    const saved = this.auth.rememberedId();
    if (saved) {
      this.identifier.set(saved.identifier);
      this.remember.set(true);
    }
  }

  submit(): void {
    if (!this.identifier().trim() || !this.password() || this.sending()) {
      return;
    }
    this.sending.set(true);
    this.auth.login(this.identifier().trim(), this.password(), this.remember(), this.totpCode() || undefined)
      .subscribe({
        next: (response) => {
          this.sending.set(false);
          if (response.totpRequired) {
            // Second factor active: the backend only issued a short challenge.
            this.totpOffered.set(response.secondFactor?.totp ?? true);
            this.passkeyOffered.set(response.secondFactor?.passkey === true);
            this.passkeySupported.set(this.webauthn.supported());
            this.challengeToken.set(response.challengeToken ?? null);
            return;
          }
          void this.router.navigateByUrl(this.destination());
        },
        error: (error) => {
          this.sending.set(false);
          if (isProblemType(error, PROBLEM_TYPES.emailUnverified)) {
            // Right password, unopened link: the API re-sent it; this is a nudge, not a failure.
            this.toast.info(problemMessage(error, this.i18n.t('Confirma tu dirección de correo para entrar.')),
              { duration: 0 });
            return;
          }
          this.toast.error(problemMessage(error, this.i18n.t('No se pudo iniciar sesión.')));
        },
      });
  }

  /** Second step with the authenticator code. */
  verifyTotp(): void {
    const challenge = this.challengeToken();
    const code = this.totpCode().replace(/\s/g, '');
    if (!challenge || code.length !== 6 || this.sending()) {
      return;
    }
    this.sending.set(true);
    this.auth.verifyLogin(challenge, code).subscribe({
      next: () => {
        this.sending.set(false);
        void this.router.navigateByUrl(this.destination());
      },
      error: () => {
        this.sending.set(false);
        this.toast.error(this.i18n.t('Código incorrecto o caducado. Inténtalo de nuevo.'));
      },
    });
  }

  /**
   * Second step with a passkey (ADR 0043): options from the API, the
   * authenticator signs them, the API checks the signature and opens the
   * session. A cancelled prompt is not an error worth a toast.
   */
  verifyPasskey(): void {
    const challenge = this.challengeToken();
    if (!challenge || this.sending() || !this.passkeySupported()) {
      return;
    }
    this.sending.set(true);
    this.auth.passkeyOptions(challenge).subscribe({
      next: (options) => {
        this.webauthn.get(options).then(
          (credential) => this.auth.verifyPasskey(challenge, credential).subscribe({
            next: () => {
              this.sending.set(false);
              void this.router.navigateByUrl(this.destination());
            },
            error: (error) => {
              this.sending.set(false);
              // The challenge is single use: back to the password.
              this.challengeToken.set(null);
              this.toast.error(problemMessage(error,
                this.i18n.t('La llave de acceso no se pudo verificar. Vuelve a entrar.')));
            },
          }),
          (error: unknown) => {
            this.sending.set(false);
            if (error instanceof WebAuthnError && error.kind === 'cancelled') {
              return;
            }
            this.toast.error(this.i18n.t('No se pudo usar la llave de acceso en este dispositivo.'));
          });
      },
      error: (error) => {
        this.sending.set(false);
        this.challengeToken.set(null);
        this.toast.error(problemMessage(error, this.i18n.t('El desafío caducó. Vuelve a entrar.')));
      },
    });
  }

  /** Query parameters that carry the destination over to the register page. */
  registerParams(): { returnUrl: string } | null {
    const target = this.returnUrl();
    return target ? { returnUrl: target } : null;
  }

  private destination(): string {
    return afterLoginUrl(this.returnUrl());
  }
}
