import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';

import { AuthStore } from '../../core/auth-store';
import { ForumApi } from '../../core/forum-api.service';
import { ToastService } from '../../core/toast.service';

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
  private readonly toast = inject(ToastService);

  /** While the board is private the login becomes the front door for everyone. */
  readonly privateBoard = signal(false);

  constructor() {
    this.api.site().subscribe({ next: (config) => this.privateBoard.set(config.accessMode === 'PRIVATE') });
  }

  readonly identifier = signal('');
  readonly password = signal('');
  readonly remember = signal(true);
  readonly sending = signal(false);

  submit(): void {
    if (!this.identifier().trim() || !this.password() || this.sending()) {
      return;
    }
    this.sending.set(true);
    this.auth.login(this.identifier().trim(), this.password(), this.remember()).subscribe({
      next: () => {
        this.sending.set(false);
        this.toast.info('Bienvenido de nuevo.');
        void this.router.navigate(['/']);
      },
      error: (error) => {
        this.sending.set(false);
        const detail = (error as { error?: { detail?: string } }).error?.detail;
        this.toast.error(detail ?? 'No se pudo iniciar sesión.');
      },
    });
  }
}
