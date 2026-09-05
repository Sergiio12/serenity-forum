import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';

import { AuthStore } from '../../core/auth-store';
import { ToastService } from '../../core/toast.service';

/**
 * Registration page with the same rules the API validates.
 */
@Component({
  selector: 'app-register',
  standalone: true,
  imports: [FormsModule, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './register.component.html',
  styleUrl: './auth.scss',
})
export class RegisterComponent {
  private readonly auth = inject(AuthStore);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);

  readonly username = signal('');
  readonly email = signal('');
  readonly password = signal('');
  readonly acceptsRules = signal(false);
  readonly sending = signal(false);
  readonly error = signal<string | null>(null);

  readonly usernameInvalid = signal(false);
  readonly passwordInvalid = signal(false);

  submit(): void {
    this.usernameInvalid.set(this.username().length < 3 || this.username().length > 20);
    this.passwordInvalid.set(this.password().length < 8);
    if (this.usernameInvalid() || this.passwordInvalid() || !this.acceptsRules() || this.sending()) {
      return;
    }
    this.sending.set(true);
    this.error.set(null);
    this.auth.register(this.username().trim(), this.email().trim(), this.password()).subscribe({
      next: () => {
        this.sending.set(false);
        this.toast.info('Cuenta creada. ¡Bienvenida a Serenity! 💚');
        void this.router.navigate(['/c/presentaciones']);
      },
      error: (err) => {
        this.sending.set(false);
        const detail = (err as { error?: { detail?: string } }).error?.detail;
        this.error.set(detail ?? 'No se pudo crear la cuenta.');
      },
    });
  }
}
