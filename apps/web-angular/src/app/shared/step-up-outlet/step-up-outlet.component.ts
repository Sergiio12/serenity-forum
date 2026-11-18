import { ChangeDetectionStrategy, Component, effect, HostListener, inject, signal, untracked } from '@angular/core';

import { I18nService } from '../../core/i18n/i18n.service';
import { TPipe } from '../../core/i18n/t.pipe';
import { problemMessage } from '../../core/problem-detail';
import { StepUpService } from '../../core/step-up.service';
import { WebAuthnError } from '../../core/webauthn.service';
import { BusyDirective } from '../busy/busy.directive';
import { FocusOnShowDirective } from '../focus-on-show/focus-on-show.directive';
import { AppIconComponent } from '../icon/icon.component';

/**
 * The re-authentication dialog of {@link StepUpService} (S-56): one password
 * box —and the passkey button when the account has one— rendered once in
 * the shell. The page that triggered it does not know it exists: the
 * interceptor repeats its call when the proof succeeds.
 */
@Component({
  selector: 'app-step-up-outlet',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TPipe, BusyDirective, FocusOnShowDirective, AppIconComponent],
  template: `
    @if (stepUp.open()) {
      <div class="modal-backdrop" role="presentation" (click)="dismiss($event)">
        <form class="modal-card step-up-dialog" role="dialog" aria-modal="true" aria-labelledby="step-up-title"
              appFocusOnShow (submit)="submit($event)">
          <h3 id="step-up-title"><app-icon name="lock" [size]="15" /> {{ 'Confirma que eres tú' | t }}</h3>
          <p class="muted">{{ 'Esta acción es delicada y tu sesión lleva un rato abierta. Vuelve a escribir tu contraseña o usa tu llave de acceso; las demás sesiones no se tocan.' | t }}</p>
          <div class="form-field">
            <label for="step-up-password">{{ 'Contraseña' | t }}</label>
            <input id="step-up-password" type="password" autocomplete="current-password" [value]="password()"
                   [attr.aria-invalid]="error() !== null" (input)="password.set($any($event.target).value)" />
          </div>
          @if (error(); as message) {
            <p class="step-up-error" role="alert">{{ message }}</p>
          }
          <div class="step-up-actions">
            <button class="btn btn-ghost" type="button" (click)="cancel()"><app-icon name="close" [size]="14" /> {{ 'Cancelar' | t }}</button>
            @if (stepUp.passkeyAvailable()) {
              <button class="btn btn-ghost" type="button" [appBusy]="stepUp.busy()" (click)="usePasskey()">
                <app-icon name="shield" [size]="13" /> {{ 'Usar llave de acceso' | t }}
              </button>
            }
            <button class="btn btn-primary" type="submit" [appBusy]="stepUp.busy()"
                    [disabled]="password().length === 0"><app-icon name="check" [size]="14" /> {{ 'Confirmar' | t }}</button>
          </div>
        </form>
      </div>
    }
  `,
  styles: `
    .step-up-dialog { text-align: left; }

    .step-up-dialog h3 {
      display: flex;
      align-items: center;
      gap: 0.4rem;
      margin: 0 0 0.5rem;
    }

    .muted { margin: 0 0 0.9rem; color: var(--text-muted); line-height: 1.5; }

    /* Inputs have a large intrinsic width; let the grid shrink inside a
       narrow dialog instead of scrolling and clipping its focused border. */
    .step-up-dialog .form-field { min-width: 0; }
    .step-up-dialog input { width: 100%; min-width: 0; }

    .step-up-error { margin: 0.4rem 0 0; color: var(--danger-text); font-size: 0.9rem; overflow-wrap: anywhere; }

    .step-up-actions {
      display: flex;
      justify-content: flex-end;
      flex-wrap: wrap;
      gap: 0.5rem;
      margin-top: 1rem;
    }
  `,
})
export class StepUpOutletComponent {
  readonly stepUp = inject(StepUpService);
  private readonly i18n = inject(I18nService);

  readonly password = signal('');
  readonly error = signal<string | null>(null);
  private dialogGeneration = 0;

  constructor() {
    effect(() => {
      if (!this.stepUp.open()) {
        untracked(() => {
          this.dialogGeneration++;
          this.reset();
        });
      }
    });
  }

  cancel(): void {
    this.dialogGeneration++;
    this.stepUp.cancel();
    this.reset();
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.stepUp.open()) {
      this.cancel();
    }
  }

  dismiss(event: Event): void {
    if (event.target === event.currentTarget) {
      this.cancel();
    }
  }

  async submit(event: Event): Promise<void> {
    event.preventDefault();
    const password = this.password();
    if (!password || this.stepUp.busy()) {
      return;
    }
    const generation = this.dialogGeneration;
    try {
      await this.stepUp.withPassword(password);
      if (generation === this.dialogGeneration) { this.reset(); }
    } catch (error) {
      if (generation !== this.dialogGeneration) { return; }
      this.password.set('');
      this.error.set(problemMessage(error, this.i18n.t('Contraseña incorrecta.')));
    }
  }

  async usePasskey(): Promise<void> {
    if (this.stepUp.busy()) {
      return;
    }
    const generation = this.dialogGeneration;
    try {
      await this.stepUp.withPasskey();
      if (generation === this.dialogGeneration) { this.reset(); }
    } catch (error) {
      if (generation !== this.dialogGeneration) { return; }
      if (error instanceof WebAuthnError && error.kind === 'cancelled') {
        return;
      }
      this.error.set(error instanceof WebAuthnError
        ? this.i18n.t('No se pudo usar la llave de acceso en este dispositivo.')
        : problemMessage(error, this.i18n.t('La llave de acceso no se pudo verificar.')));
    }
  }

  private reset(): void {
    this.password.set('');
    this.error.set(null);
  }
}
