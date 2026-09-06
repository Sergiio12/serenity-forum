import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';

import { ForumApi } from '../../core/forum-api.service';
import { RouterLink } from '@angular/router';

/**
 * Help page: community rules and mental-health resources.
 */
@Component({
  selector: 'app-help',
  standalone: true,
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './help.component.html',
  styleUrl: './help.component.scss',
})
export class HelpComponent {
  private readonly api = inject(ForumApi);

  /** Rules written by the administration, once loaded. */
  readonly customRules = signal('');

  constructor() {
    this.api.site().subscribe({
      next: (config) => this.customRules.set(config.rulesText.trim()),
      error: () => undefined,
    });
  }

  readonly rules = [
    'Respeta siempre a las demás personas: sin juicios, burlas ni ataques.',
    'Comparte experiencias, no diagnósticos ni tratamientos: eso lo hace el personal sanitario.',
    'Cuida la privacidad: no publiques datos personales tuyos ni de terceros.',
    'Si alguien habla de hacerse daño, recomienda el 024 o el 112 y avisa a la moderación.',
    'Sin spam ni promociones: este es un espacio para cuidarnos, no para vender.',
  ];

  readonly resources = [
    { name: 'Línea de atención a la conducta suicida', detail: '024 — gratuita, 24 horas, toda España', urgent: true },
    { name: 'Emergencias sanitarias', detail: '112 — atención inmediata', urgent: true },
    { name: 'Teléfono de la Esperanza', detail: '717 003 717 — escucha anónima', urgent: false },
    { name: 'FundaciónARED Información y apoyo', detail: 'Asociaciones locales de salud mental', urgent: false },
  ];
}
