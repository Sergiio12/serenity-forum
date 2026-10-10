import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';

import { ForumApi } from '../../core/forum-api.service';
import { DigestRunReport } from '../../core/models/api.models';
import { problemMessage } from '../../core/problem-detail';
import { AppIconComponent } from '../../shared/icon/icon.component';

/**
 * «Resumen semanal por correo», inside the configuration tab of the
 * administration console (ADR 0024): one button that runs the weekly job now
 * and shows what happened. It respects the same six-day gap as the schedule,
 * so pressing it twice mails nobody twice; its use is to check the SMTP
 * circuit before leaving the schedule alone.
 */
@Component({
  selector: 'app-digest-run',
  standalone: true,
  imports: [AppIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="config-block digest-run">
      <h3><app-icon name="mail" [size]="14" /> Resumen semanal por correo</h3>
      <p class="panel-hint">
        Ejecuta ahora el envío programado de los lunes: solo a quien lo pidió y confirmó su dirección, solo si
        no recibió uno en los últimos seis días, y sin correo cuando no hay novedades. Sirve para comprobar el
        relé SMTP; con el correo apagado en el servidor no envía nada.
      </p>
      <div class="digest-run-actions">
        <button class="btn btn-ghost" type="button" [disabled]="running()" (click)="run()">
          <app-icon name="mail" [size]="13" /> {{ running() ? 'Enviando…' : 'Enviar el resumen ahora' }}
        </button>
        @if (report(); as result) {
          <span class="digest-run-report" role="status">
            {{ result.candidates }} pendientes · {{ result.sent }} enviados · {{ result.skipped }} sin novedades ·
            {{ result.failed }} fallidos
          </span>
        }
      </div>
      @if (error(); as message) {
        <p class="form-error" role="alert">{{ message }}</p>
      }
    </div>
  `,
  styles: [`
    .digest-run-actions { display: flex; align-items: center; gap: .8rem; flex-wrap: wrap; }
    .digest-run-report { font-size: .82rem; color: var(--text-muted); }
    .form-error { margin: .6rem 0 0; color: var(--danger, #b42318); font-size: .78rem; }
  `],
})
export class DigestRunComponent {
  private readonly api = inject(ForumApi);

  readonly running = signal(false);
  readonly report = signal<DigestRunReport | null>(null);
  readonly error = signal<string | null>(null);

  run(): void {
    if (this.running()) {
      return;
    }
    this.running.set(true);
    this.error.set(null);
    this.api.runDigest().subscribe({
      next: (report) => {
        this.running.set(false);
        this.report.set(report);
      },
      error: (err: unknown) => {
        this.running.set(false);
        this.error.set(problemMessage(err, 'No se pudo ejecutar el envío.'));
      },
    });
  }
}
