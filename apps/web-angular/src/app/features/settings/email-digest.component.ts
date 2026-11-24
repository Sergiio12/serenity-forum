import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';

import { FeedbackService } from '../../core/feedback.service';
import { ForumApi } from '../../core/forum-api.service';
import { EmailDigestState } from '../../core/models/api.models';
import { problemMessage } from '../../core/problem-detail';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { I18nService } from '../../core/i18n/i18n.service';
import { TPipe } from '../../core/i18n/t.pipe';
import { BusyDirective } from '../../shared/busy/busy.directive';

/**
 * «Resumen semanal por correo» (ADR 0024). Asking here is only half of it: the
 * API mails a link and nothing is sent until that link is opened, so the block
 * shows the three states honestly —off, waiting for the link, active— and
 * renders nothing at all when the installation has no mail relay.
 */
@Component({
  selector: 'app-email-digest',
  standalone: true,
  imports: [BusyDirective, TPipe, AppIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (state(); as digest) {
      @if (digest.available) {
        <div class="settings-block email-digest">
          <h3><app-icon name="mail" [size]="13" /> {{ 'Resumen semanal por correo' | t }}</h3>
          @switch (digest.status) {
            @case ('active') {
              <p class="muted" role="status">
                {{ 'Activo: cada lunes recibes en' | t }} <strong>{{ digest.email }}</strong>
                {{ 'un resumen con la actividad de los hilos y etiquetas que sigues y lo más comentado. Solo conversaciones públicas, nunca mensajes privados; si una semana no hay nada nuevo, no se envía.' | t }}
                @if (digest.lastSentAt; as sent) { {{ 'Último envío: {date}.' | t: { date: dayLabel(sent) } }} }
              </p>
              <button class="btn btn-ghost" type="button" [appBusy]="busy()" (click)="cancel()">
                <app-icon name="mail" [size]="14" /> {{ busy() ? ('Un momento…' | t) : ('Dejar de recibirlo' | t) }}
              </button>
            }
            @case ('pending') {
              <p class="muted" role="status">
                {{ 'Te hemos enviado un enlace a' | t }} <strong>{{ digest.email }}</strong>{{ '. Ábrelo para confirmar que la dirección es tuya; hasta entonces no se envía ningún resumen. El enlace caduca en 48 horas.' | t }}
              </p>
              <div class="digest-actions">
                <button class="btn btn-ghost btn-sm" type="button" [appBusy]="busy()" (click)="request()">
                  <app-icon name="mail" [size]="14" /> {{ busy() ? ('Enviando…' | t) : ('Volver a enviar el enlace' | t) }}
                </button>
                <button class="btn btn-ghost btn-sm" type="button" [disabled]="busy()" (click)="cancel()"><app-icon name="close" [size]="14" /> {{ 'Cancelar' | t }}</button>
              </div>
            }
            @default {
              <p class="muted">
                {{ 'Un correo a la semana, en texto plano, con lo que pasó en los hilos y etiquetas que sigues y lo más comentado del foro. Solo contenido público; te pediremos confirmar tu dirección antes del primer envío y cada correo lleva un enlace de baja de un clic.' | t }}
              </p>
              <button class="btn btn-primary" type="button" [appBusy]="busy()" (click)="request()">
                <app-icon name="mail" [size]="14" /> {{ busy() ? ('Enviando…' | t) : ('Quiero recibirlo' | t) }}
              </button>
            }
          }
          @if (error(); as message) {
            <p class="form-error" role="alert">{{ message }}</p>
          }
        </div>
      }
    }
  `,
  styles: [`
    .email-digest { margin: 1.2rem 0; padding-top: 1rem; border-top: 1px solid var(--line); }
    .email-digest h3 { display: flex; align-items: center; gap: 6px; margin: 0 0 .6rem; font-size: .9rem; }
    .digest-actions { display: flex; gap: .5rem; flex-wrap: wrap; }
    .form-error { margin: .7rem 0 0; color: var(--danger, #b42318); font-size: .78rem; }
  `],
})
export class EmailDigestComponent implements OnInit {
  private readonly api = inject(ForumApi);
  private readonly toast = inject(FeedbackService);
  private readonly i18n = inject(I18nService);

  readonly state = signal<EmailDigestState | null>(null);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);

  ngOnInit(): void {
    this.api.digestState().subscribe({
      next: (state) => this.state.set(state),
      // Without an answer the block stays hidden: a preference that cannot be read cannot be offered.
      error: () => this.state.set(null),
    });
  }

  /** «lunes, 5 de octubre de 2026». */
  dayLabel(iso: string): string {
    return new Intl.DateTimeFormat(this.i18n.locale(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
      .format(new Date(iso));
  }

  request(): void {
    if (this.busy()) {
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    this.api.requestDigest().subscribe({
      next: (state) => {
        this.busy.set(false);
        this.state.set(state);
        this.toast.success(this.i18n.t('Te hemos enviado un enlace de confirmación. Revisa tu correo.'));
      },
      error: (err: unknown) => {
        this.busy.set(false);
        this.error.set(problemMessage(err, this.i18n.t('No hemos podido enviar el enlace. Inténtalo más tarde.')));
      },
    });
  }

  cancel(): void {
    if (this.busy()) {
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    this.api.cancelDigest().subscribe({
      next: () => {
        this.busy.set(false);
        const current = this.state();
        this.state.set(current ? { ...current, status: 'off', email: null, lastSentAt: null } : current);
        this.toast.info(this.i18n.t('No recibirás más resúmenes por correo.'));
      },
      error: (err: unknown) => {
        this.busy.set(false);
        this.error.set(problemMessage(err, this.i18n.t('No hemos podido guardar el cambio. Inténtalo de nuevo.')));
      },
    });
  }
}
