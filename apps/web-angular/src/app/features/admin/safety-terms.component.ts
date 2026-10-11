import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { ConfirmService } from '../../core/confirm.service';
import { FeedbackService } from '../../core/feedback.service';
import { SafetySeverity, SafetyTerm } from '../../core/models/api.models';
import { problemMessage } from '../../core/problem-detail';
import { SafetyApi } from '../../core/safety-api.service';
import { AppIconComponent } from '../../shared/icon/icon.component';
import { TPipe } from '../../core/i18n/t.pipe';
import { I18nService } from '../../core/i18n/i18n.service';

/**
 * The lexicon of the safety signals, inside the automoderation tab of the
 * administration console: the phrases that open a signal for the team, with
 * their severity. Nothing here blocks a message; the word filters do that.
 */
@Component({
  selector: 'app-safety-terms',
  standalone: true,
  imports: [FormsModule, AppIconComponent, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="config-block safety-terms">
      <h3><app-icon name="heart" [size]="14" /> {{ 'Léxico de apoyo' | t }}</h3>
      <p class="panel-hint">
        {{ 'Cuando un mensaje contiene una de estas expresiones se publica igual, su autor ve una tarjeta con los recursos de ayuda y el equipo recibe una señal en Moderación › Señales. «Urgente» avisa al equipo al momento; «A valorar» solo entra en la cola. Las expresiones se guardan sin acentos ni mayúsculas.' | t }}
      </p>
      <div class="inline-form">
        <label class="field grow">
          <span>{{ 'Expresión' | t }}</span>
          <input type="text" maxlength="120" [ngModel]="pattern()" (ngModelChange)="pattern.set($event)"
                 [attr.placeholder]="'p. ej. no puedo más con esto' | t" />
        </label>
        <label class="field">
          <span>{{ 'Gravedad' | t }}</span>
          <select [value]="severity()" (change)="severity.set($any($event.target).value)">
            <option value="HIGH">{{ 'Urgente' | t }}</option>
            <option value="MEDIUM">{{ 'A valorar' | t }}</option>
          </select>
        </label>
        <button class="btn btn-primary" type="button" [disabled]="saving() || !pattern().trim()" (click)="create()">
          <app-icon name="plus" [size]="13" /> {{ saving() ? ('Añadiendo…' | t) : ('Añadir expresión' | t) }}
        </button>
      </div>

      @if (failed()) {
        <div class="console-failed" role="alert">
          <app-icon name="warn" [size]="22" aria-hidden="true" />
          <div>
            <strong>{{ 'No pudimos cargar el léxico' | t }}</strong>
            <p>{{ 'Sigue aplicándose en el servidor; solo falló mostrarlo aquí.' | t }}</p>
          </div>
          <button class="btn btn-ghost btn-sm" type="button" (click)="load()">{{ 'Reintentar' | t }}</button>
        </div>
      } @else if (loading()) {
        <p class="muted">{{ 'Cargando…' | t }}</p>
      } @else if (terms().length === 0) {
        <p class="muted">{{ 'El léxico está vacío: ninguna expresión abre señales.' | t }}</p>
      } @else {
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>{{ 'Expresión' | t }}</th><th>{{ 'Gravedad' | t }}</th><th>{{ 'Estado' | t }}</th><th>{{ 'Señales' | t }}</th><th>{{ 'Falsos positivos' | t }}</th><th></th></tr></thead>
            <tbody>
              @for (term of terms(); track term.id) {
                <tr [class.disabled-row]="!term.enabled">
                  <td><code>{{ term.pattern }}</code></td>
                  <td>{{ term.severity === 'HIGH' ? ('Urgente' | t) : ('A valorar' | t) }}</td>
                  <td>{{ term.enabled ? ('Activa' | t) : ('Pausada' | t) }}</td>
                  <td>{{ term.signals }}</td>
                  <td [class.noisy]="isNoisy(term)" [attr.title]="isNoisy(term) ? ('Más de la mitad de sus señales se cerraron como falso positivo: considera pausarla o afinarla.' | t) : null">
                    {{ falsePositiveLabel(term) }}
                  </td>
                  <td><span class="row-actions">
                    <button class="row-action" type="button" [disabled]="busyId() === term.id"
                            (click)="toggle(term)">
                      <app-icon [name]="term.enabled ? 'eye' : 'restore'" [size]="12" />
                      {{ term.enabled ? ('Pausar' | t) : ('Activar' | t) }}
                    </button>
                    <span class="row-sep" aria-hidden="true"></span>
                    <button class="row-action danger" type="button" [disabled]="busyId() === term.id"
                            (click)="remove(term)">
                      <app-icon name="trash" [size]="12" /> {{ 'Eliminar' | t }}
                    </button>
                  </span></td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }
    </div>
  `,
  styles: [`
    .inline-form { display: flex; flex-wrap: wrap; gap: .6rem; align-items: end; margin-bottom: .8rem; }
    .field { display: grid; gap: .25rem; font-size: .85rem; }
    .field.grow { flex: 1 1 16rem; }
    .field input, .field select { width: 100%; }
    .disabled-row { opacity: .6; }
    .noisy { color: var(--warning, #a15c00); font-weight: 600; }
  `],
})
export class SafetyTermsComponent {
  /** Share of false positives from which a term is flagged as noisy (needs enough signals to mean anything). */
  static readonly NOISY_SHARE = 0.5;
  static readonly NOISY_MIN_SIGNALS = 4;

  private readonly i18n = inject(I18nService);

  private readonly api = inject(SafetyApi);
  private readonly toast = inject(FeedbackService);
  private readonly confirm = inject(ConfirmService);

  readonly terms = signal<SafetyTerm[]>([]);
  readonly loading = signal(false);
  readonly failed = signal(false);
  readonly saving = signal(false);
  readonly busyId = signal<number | null>(null);
  readonly pattern = signal('');
  readonly severity = signal<SafetySeverity>('MEDIUM');

  constructor() {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.api.terms().subscribe({
      next: (list) => {
        this.terms.set(list);
        this.failed.set(false);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.failed.set(true);
      },
    });
  }

  create(): void {
    const pattern = this.pattern().trim();
    if (!pattern || this.saving()) {
      return;
    }
    this.saving.set(true);
    this.api.createTerm(pattern, this.severity()).subscribe({
      next: (created) => {
        this.saving.set(false);
        this.pattern.set('');
        this.terms.update((list) => [...list.filter((term) => term.id !== created.id), created]
          .sort((a, b) => a.severity.localeCompare(b.severity) || a.pattern.localeCompare(b.pattern)));
        this.toast.success(this.i18n.t('Expresión añadida al léxico.'));
      },
      error: (error) => {
        this.saving.set(false);
        this.toast.error(problemMessage(error, this.i18n.t('No se pudo añadir la expresión.')));
      },
    });
  }

  toggle(term: SafetyTerm): void {
    this.busyId.set(term.id);
    this.api.setTermEnabled(term.id, !term.enabled).subscribe({
      next: (updated) => {
        this.busyId.set(null);
        this.terms.update((list) => list.map((item) => (item.id === updated.id ? updated : item)));
      },
      error: (error) => {
        this.busyId.set(null);
        this.toast.error(problemMessage(error, this.i18n.t('No se pudo cambiar la expresión.')));
      },
    });
  }

  async remove(term: SafetyTerm): Promise<void> {
    const confirmed = await this.confirm.confirm({
      title: this.i18n.t('Eliminar expresión'),
      message: this.i18n.t('«{pattern}» dejará de abrir señales. Las señales ya abiertas no cambian.', { pattern: term.pattern }),
      confirmLabel: this.i18n.t('Eliminar'),
      danger: true,
    });
    if (!confirmed) {
      return;
    }
    this.busyId.set(term.id);
    this.api.deleteTerm(term.id).subscribe({
      next: () => {
        this.busyId.set(null);
        this.terms.update((list) => list.filter((item) => item.id !== term.id));
        this.toast.success(this.i18n.t('Expresión eliminada.'));
      },
      error: (error) => {
        this.busyId.set(null);
        this.toast.error(problemMessage(error, this.i18n.t('No se pudo eliminar la expresión.')));
      },
    });
  }

  /** «3 de 12 (25 %)», or a dash while nothing has been reviewed. */
  falsePositiveLabel(term: SafetyTerm): string {
    if (term.signals === 0) {
      return '—';
    }
    const share = Math.round((term.falsePositives / term.signals) * 100);
    return `${term.falsePositives} de ${term.signals} (${share} %)`;
  }

  /** True when a term has misfired often enough to deserve a look. */
  isNoisy(term: SafetyTerm): boolean {
    return term.signals >= SafetyTermsComponent.NOISY_MIN_SIGNALS
      && term.falsePositives / term.signals > SafetyTermsComponent.NOISY_SHARE;
  }
}
