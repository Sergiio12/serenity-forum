import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import { AuthStore } from '../../core/auth-store';
import { MINIMUM_AGE } from '../../core/age-policy';
import { passwordProblem } from '../../core/password-policy';
import { ForumApi } from '../../core/forum-api.service';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { safeReturnUrl } from '../../core/return-url';
import { problemMessage } from '../../core/problem-detail';
import { CrisisLineComponent } from '../../shared/crisis-line/crisis-line.component';
import { I18nService } from '../../core/i18n/i18n.service';
import { TPipe } from '../../core/i18n/t.pipe';
import { IllustrationComponent } from '../../shared/illustration/illustration.component';
import { BusyDirective } from '../../shared/busy/busy.directive';

/**
 * Registration page. The username is the member's one public identity: it is
 * mandatory, unique across the forum and shown everywhere (posts, likes,
 * sanctions...), so its availability is checked live while typing.
 */
@Component({
  selector: 'app-register',
  standalone: true,
  imports: [BusyDirective, TPipe, CrisisLineComponent, FormsModule, RouterLink, AppIconComponent, IllustrationComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './register.component.html',
  styleUrl: './auth.scss',
})
export class RegisterComponent {
  private readonly auth = inject(AuthStore);
  private readonly api = inject(ForumApi);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly i18n = inject(I18nService);
  private readonly document = inject(DOCUMENT);

  /**
   * Where the visitor was going when asked to sign in, if anywhere: a new
   * member who tried to reply comes back to that thread instead of the
   * introductions board.
   */
  readonly returnUrl = signal<string | null>(safeReturnUrl(this.route.snapshot.queryParamMap.get('returnUrl')));

  /** Query parameters that carry the destination back to the login page. */
  loginParams(): { returnUrl: string } | null {
    const target = this.returnUrl();
    return target ? { returnUrl: target } : null;
  }

  /** Same shape the API validates for new usernames. */
  private static readonly USERNAME_PATTERN = /^[A-Za-z0-9_]{3,20}$/;

  readonly username = signal('');
  readonly email = signal('');
  readonly password = signal('');
  readonly inviteCode = signal('');
  readonly accessMode = signal<'PUBLIC' | 'PRIVATE'>('PUBLIC');
  /** Minimum age the API enforces (ADR 0019); the form shows the same number it will validate. */
  readonly minimumAge = signal(MINIMUM_AGE);

  constructor() {
    this.api.site().subscribe({
      next: (config) => {
        this.accessMode.set(config.accessMode);
        if (config.minimumAge > 0) {
          this.minimumAge.set(config.minimumAge);
        }
      },
    });
  }
  readonly acceptsRules = signal(false);
  /** The person's own declaration of being at least `minimumAge`; a required checkbox, never preticked. */
  readonly confirmsAge = signal(false);
  /** Set when «Crear cuenta» was pressed without both consents: the error shows and the first box takes the focus. */
  readonly consentMissing = signal(false);
  readonly sending = signal(false);
  readonly error = signal<string | null>(null);
  /** The address we wrote to when the sign-up waits for the mailbox (ADR 0035). */
  readonly awaitingEmail = signal<string | null>(null);

  readonly usernameInvalid = signal(false);
  /** `aria-describedby` of the username field: hint, live status and error, whichever are rendered. */
  readonly usernameDescribedBy = computed(() => ['username-hint',
    this.usernameStatus() !== 'idle' ? 'username-status' : '',
    this.usernameInvalid() ? 'username-error' : ''].filter(Boolean).join(' '));
  readonly passwordInvalid = signal(false);
  /** Why the password was refused, in the same words the API would answer. */
  readonly passwordMessage = signal('');
  readonly usernameStatus = signal<'idle' | 'checking' | 'free' | 'taken' | 'invalid'>('idle');
  readonly usernameMessage = signal('');
  private availabilityTimer: ReturnType<typeof setTimeout> | null = null;

  onUsernameInput(value: string): void {
    this.username.set(value);
    this.usernameInvalid.set(false);
    const candidate = value.trim();
    if (this.availabilityTimer !== null) {
      clearTimeout(this.availabilityTimer);
      this.availabilityTimer = null;
    }
    if (candidate.length === 0) {
      this.usernameStatus.set('idle');
      this.usernameMessage.set('');
      return;
    }
    if (!RegisterComponent.USERNAME_PATTERN.test(candidate)) {
      this.usernameStatus.set('invalid');
      this.usernameMessage.set(candidate.length < 3 || candidate.length > 20
          ? this.i18n.t('Debe tener entre 3 y 20 caracteres.')
          : this.i18n.t('Solo letras, números y guion bajo, sin espacios ni acentos.'));
      return;
    }
    this.usernameStatus.set('checking');
    this.usernameMessage.set(this.i18n.t('Comprobando disponibilidad…'));
    this.availabilityTimer = setTimeout(() => this.checkAvailability(candidate), 350);
  }

  private checkAvailability(candidate: string): void {
    this.api.usernameAvailable(candidate).subscribe({
      next: (result) => {
        if (this.username().trim() !== candidate) {
          return;
        }
        this.usernameStatus.set(result.available ? 'free' : 'taken');
        this.usernameMessage.set(result.reason ?? '');
      },
      error: () => {
        if (this.username().trim() === candidate) {
          this.usernameStatus.set('idle');
          this.usernameMessage.set('');
        }
      },
    });
  }

  submit(): void {
    const candidate = this.username().trim();
    this.usernameInvalid.set(!RegisterComponent.USERNAME_PATTERN.test(candidate));
    const passwordReason = passwordProblem(this.password(),
      { username: candidate, email: this.email().trim() });
    this.passwordMessage.set(passwordReason ?? '');
    this.passwordInvalid.set(passwordReason !== null);
    if (this.usernameInvalid() || this.passwordInvalid() || this.usernameStatus() === 'taken' || this.sending()) {
      return;
    }
    // The button stays enabled so Tab and screen readers always find it; the consents are checked here.
    const missing = !this.acceptsRules() ? 'rules' : !this.confirmsAge() ? 'age' : null;
    this.consentMissing.set(missing !== null);
    if (missing !== null) {
      this.error.set(this.i18n.t('Para crear la cuenta marca las dos casillas: las normas y la edad.'));
      this.document.getElementById(missing)?.focus();
      return;
    }
    if (this.accessMode() === 'PRIVATE' && !this.inviteCode().trim()) {
      this.error.set(this.i18n.t('Este foro es privado: necesitas un código de invitación.'));
      return;
    }
    this.sending.set(true);
    this.error.set(null);
    this.auth.register(candidate, this.email().trim(), this.password(),
      this.inviteCode().trim() || undefined, this.confirmsAge()).subscribe({
      next: (response) => {
        this.sending.set(false);
        if (response.emailVerificationPending) {
          this.awaitingEmail.set(this.email().trim());
          return;
        }
        void this.router.navigateByUrl(this.returnUrl() ?? '/c/presentaciones');
      },
      error: (err) => {
        this.sending.set(false);
        this.error.set(problemMessage(err, this.i18n.t('No se pudo crear la cuenta.')));
      },
    });
  }
}
