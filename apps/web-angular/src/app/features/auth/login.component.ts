import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';

import { AuthStore } from '../../core/auth-store';
import { ForumApi } from '../../core/forum-api.service';
import { FeedbackService } from '../../core/feedback.service';

/**
 * Login page in the style of a dedicated sign-in portal: brand hero,
 * centered card and a real "remember me" choice.
 */
@Component({
  selector: 'app-login',
  standalone: true,
  imports: [FormsModule, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './login.component.html',
  styleUrl: './auth.scss',
})
export class LoginComponent {
  private readonly auth = inject(AuthStore);
  private readonly api = inject(ForumApi);
  private readonly router = inject(Router);
  private readonly toast = inject(FeedbackService);

  /** While the board is private the login becomes the front door for everyone. */
  readonly privateBoard = signal(false);

  readonly identifier = signal('');
  readonly password = signal('');
  readonly remember = signal(true);
  readonly challengeToken = signal<string | null>(null);
  readonly totpCode = signal('');
  readonly sending = signal(false);

  constructor() {
    this.api.site().subscribe({ next: (config) => this.privateBoard.set(config.accessMode === 'PRIVATE') });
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
            this.challengeToken.set(response.challengeToken ?? null);
            return;
          }
          void this.router.navigate(['/']);
        },
        error: (error) => {
          this.sending.set(false);
          const detail = (error as { error?: { detail?: string } }).error?.detail;
          this.toast.error(detail ?? 'No se pudo iniciar sesión.');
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
        void this.router.navigate(['/']);
      },
      error: () => {
        this.sending.set(false);
        this.toast.error('Código incorrecto o caducado. Inténtalo de nuevo.');
      },
    });
  }
}
