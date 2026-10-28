import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';

import { AuthStore } from '../../core/auth-store';
import { FeedbackService } from '../../core/feedback.service';
import { ForumApi } from '../../core/forum-api.service';
import { problemMessage } from '../../core/problem-detail';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { I18nService } from '../../core/i18n/i18n.service';
import { TPipe } from '../../core/i18n/t.pipe';
import { BusyDirective } from '../../shared/busy/busy.directive';

/**
 * «Eliminar mi cuenta» (ADR 0018). Asking is not leaving: the account keeps
 * working for fourteen days, this block shows the date and the way back, and
 * the erasure happens only when that period ends. The password is asked here
 * so a session left open on a shared device cannot do it alone.
 */
@Component({
  selector: 'app-account-deletion',
  standalone: true,
  imports: [BusyDirective, TPipe, FormsModule, RouterLink, AppIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="settings-block account-deletion">
      <h3><app-icon name="trash" [size]="13" /> {{ 'Eliminar mi cuenta' | t }}</h3>
      @if (scheduledFor(); as day) {
        <p class="muted" role="status">
          {{ 'Pediste la baja. Tu cuenta se eliminará el' | t }} <strong>{{ dayLabel(day) }}</strong>{{ '; hasta entonces todo sigue igual y puedes cambiar de idea con un clic.' | t }}
        </p>
        <button class="btn btn-primary" type="button" [appBusy]="busy()" (click)="cancel()">
          <app-icon name="close" [size]="14" /> {{ busy() ? ('Un momento…' | t) : ('Cancelar la baja y quedarme' | t) }}
        </button>
      } @else if (!open()) {
        <p class="muted">
          {{ 'Si decides irte, la cuenta se elimina catorce días después de pedirlo, no hoy: un plazo para pensarlo con calma, y una forma de cancelarlo aquí mismo si cambias de idea.' | t }}
        </p>
        <button class="btn btn-ghost btn-sm" type="button" (click)="open.set(true)"><app-icon name="trash" [size]="14" /> {{ 'Quiero eliminar mi cuenta' | t }}</button>
      } @else {
        <p class="muted">{{ 'Qué pasa cuando se cumpla el plazo:' | t }}</p>
        <ul class="deletion-facts">
          <li><strong>{{ 'Se borran' | t }}</strong> {{ 'tu perfil, tu avatar, tu diario de ánimo, tus marcadores, a quién sigues y las notificaciones de este dispositivo.' | t }}</li>
          <li><strong>{{ 'Permanecen' | t }}</strong> {{ 'los mensajes que escribiste en hilos, muros y conversaciones, con tu nombre de usuario, porque forman parte de las conversaciones de otras personas; si quieres, bórralos tú antes.' | t }}</li>
          <li>{{ 'Tu nombre de usuario queda reservado y no se podrá volver a entrar con la cuenta.' | t }}</li>
          <li>{{ 'Puedes' | t }} <strong>{{ 'descargar tus datos' | t }}</strong> {{ 'antes desde «Mis datos», aquí arriba.' | t }}</li>
        </ul>
        <p class="muted">
          {{ 'Si te vas porque lo estás pasando mal, no tienes que hacerlo en soledad:' | t }}
          <a routerLink="/ayuda">{{ 'aquí hay personas disponibles para escucharte' | t }}</a>{{ '. La decisión sigue siendo tuya.' | t }}
        </p>
        <label class="field">
          <span>{{ 'Tu contraseña, para confirmar que eres tú' | t }}</span>
          <input type="password" autocomplete="current-password" [(ngModel)]="password" />
        </label>
        @if (auth.user()?.totpEnabled) {
          <label class="field">
            <span>{{ 'Código de tu aplicación de segundo factor' | t }}</span>
            <input type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="12" [(ngModel)]="totp" />
          </label>
        }
        <div class="deletion-actions">
          <button class="btn btn-danger" type="button" [appBusy]="busy()" [disabled]="!password()" (click)="request()">
            <app-icon name="trash" [size]="14" /> {{ busy() ? ('Enviando…' | t) : ('Pedir la baja (se aplica en 14 días)' | t) }}
          </button>
          <button class="btn btn-ghost" type="button" [disabled]="busy()" (click)="close()"><app-icon name="close" [size]="14" /> {{ 'Mejor no' | t }}</button>
        </div>
      }
    </div>
  `,
  styles: [`
    .deletion-facts { margin: 0 0 .75rem; padding-left: 1.1rem; display: grid; gap: .3rem; font-size: .92rem; }
    .deletion-actions { display: flex; gap: .5rem; flex-wrap: wrap; }
  `],
})
export class AccountDeletionComponent {
  readonly auth = inject(AuthStore);
  private readonly api = inject(ForumApi);
  private readonly toast = inject(FeedbackService);
  private readonly i18n = inject(I18nService);

  readonly open = signal(false);
  readonly busy = signal(false);
  readonly password = signal('');
  readonly totp = signal('');
  readonly scheduledFor = computed(() => this.auth.user()?.deletionScheduledFor ?? null);

  /** «jueves, 23 de octubre de 2026». */
  dayLabel(iso: string): string {
    return new Intl.DateTimeFormat(this.i18n.locale(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
      .format(new Date(iso));
  }

  close(): void {
    this.open.set(false);
    this.password.set('');
    this.totp.set('');
  }

  request(): void {
    if (this.busy() || !this.password()) {
      return;
    }
    this.busy.set(true);
    this.api.requestAccountDeletion(this.password(), this.totp()).subscribe({
      next: (user) => {
        this.busy.set(false);
        this.auth.updateUser(user);
        this.close();
        this.toast.info(this.i18n.t('Baja registrada. Se aplicará el {date}; puedes cancelarla desde aquí cuando quieras.',
          { date: this.dayLabel(user.deletionScheduledFor ?? '') }));
      },
      error: (error: unknown) => {
        this.busy.set(false);
        this.toast.error(problemMessage(error, this.i18n.t('No se pudo registrar la baja. Inténtalo de nuevo.')));
      },
    });
  }

  cancel(): void {
    if (this.busy()) {
      return;
    }
    this.busy.set(true);
    this.api.cancelAccountDeletion().subscribe({
      next: (user) => {
        this.busy.set(false);
        this.auth.updateUser(user);
        this.toast.info(this.i18n.t('Baja cancelada. Nos alegra que te quedes.'));
      },
      error: (error: unknown) => {
        this.busy.set(false);
        this.toast.error(problemMessage(error, this.i18n.t('No se pudo cancelar la baja. Inténtalo de nuevo.')));
      },
    });
  }
}
