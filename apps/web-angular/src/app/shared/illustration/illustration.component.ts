import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * Ilustraciones botánicas de la casa, trazadas como SVG en línea para que
 * hereden el color del contexto (`currentColor`) y respondan al tema, al modo
 * calma y al alto contraste sin ficheros por variante.
 *
 * - `sprig`: una rama con hojas alternas; acompaña el hero de la portada y el
 *   portal de acceso.
 * - `seedling`: un brote con dos hojas y luz; los estados vacíos («todavía
 *   nada aquí») dichos con amabilidad.
 * - `calm`: una hoja entre anillos de respiración; los avisos de bienestar.
 *
 * Son decorativas: `aria-hidden` siempre; el texto de al lado dice lo que
 * importa. El tamaño lo decide quien las usa (`width`/`height` en CSS del
 * host; el SVG llena el host).
 */
@Component({
  selector: 'app-illustration',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @switch (name()) {
      @case ('sprig') {
        <svg viewBox="0 0 160 200" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M84.0 196.0 C70.0 140.0, 96.0 90.0, 78.0 14.0" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><g fill="currentColor" fill-opacity="0.12" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M79.8 166.2 C101.8 167.1, 113.2 148.6, 114.9 136.3 C102.5 136.0, 82.4 144.3, 79.8 166.2 Z"/><path d="M79.9 146.4 C59.9 147.2, 49.5 130.2, 48.0 119.1 C59.3 118.8, 77.7 126.4, 79.9 146.4 Z"/><path d="M81.4 124.5 C99.4 127.7, 110.6 113.7, 113.3 103.8 C103.2 102.2, 85.8 106.9, 81.4 124.5 Z"/><path d="M83.2 103.7 C67.0 103.9, 59.0 89.9, 58.1 80.8 C67.3 80.9, 81.9 87.5, 83.2 103.7 Z"/><path d="M84.4 83.8 C98.7 85.5, 107.0 74.0, 108.7 66.1 C100.7 65.3, 87.1 69.7, 84.4 83.8 Z"/><path d="M84.5 64.7 C72.1 66.1, 65.0 56.1, 63.6 49.2 C70.6 48.5, 82.3 52.4, 84.5 64.7 Z"/><path d="M83.4 46.6 C94.0 46.5, 98.9 37.3, 99.4 31.4 C93.4 31.6, 84.0 36.0, 83.4 46.6 Z"/><path d="M78.0 14.0 C83.9 3.4, 77.9 -7.3, 72.5 -11.4 C69.3 -5.4, 68.3 6.8, 78.0 14.0 Z"/></g><g fill="none" stroke="currentColor" stroke-width="1.1" stroke-opacity="0.7" stroke-linecap="round"><path d="M82.9 163.6 Q96.8 154.1 107.2 142.9"/><path d="M76.9 143.8 Q64.5 135.3 55.0 125.1"/><path d="M84.8 122.4 Q96.6 116.5 106.3 108.4"/><path d="M80.3 101.0 Q71.0 94.4 63.7 85.8"/><path d="M87.6 81.4 Q96.0 76.8 103.3 70.0"/><path d="M81.3 62.3 Q74.5 58.5 68.2 52.6"/><path d="M86.3 43.8 Q91.2 40.4 95.9 34.7"/><path d="M77.2 10.1 Q76.5 2.4 73.7 -5.8"/></g>
        </svg>
      }
      @case ('seedling') {
        <svg viewBox="0 0 160 180" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M22 150 Q80 128 138 150" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-opacity="0.55"/><path d="M40 160 Q80 146 120 160" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-opacity="0.3"/><path d="M80 140 C 82 118, 78 100, 80 72" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><g fill="currentColor" fill-opacity="0.12" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M80.0 112.0 C70.0 92.4, 48.2 91.7, 36.8 96.3 C42.6 107.2, 59.7 120.6, 80.0 112.0 Z"/><path d="M80.0 98.0 C89.7 79.6, 110.4 78.7, 121.3 83.0 C115.7 93.2, 99.3 105.9, 80.0 98.0 Z"/><path d="M80.0 72.0 C88.1 60.8, 82.8 47.7, 77.4 42.1 C73.0 48.5, 70.1 62.3, 80.0 72.0 Z"/></g><g fill="none" stroke="currentColor" stroke-width="1.1" stroke-opacity="0.7" stroke-linecap="round"><path d="M76.2 110.6 Q61.2 103.2 46.3 99.7"/><path d="M83.8 96.6 Q98.0 89.6 112.3 86.3"/><path d="M79.7 68.0 Q79.9 58.5 78.0 48.7"/></g><path d="M34 54 A 52 52 0 0 1 126 54" fill="none" stroke="currentColor" stroke-width="1.3" stroke-dasharray="1 7" stroke-linecap="round" stroke-opacity="0.6"/>
        </svg>
      }
      @case ('calm') {
        <svg viewBox="0 0 160 160" fill="none" xmlns="http://www.w3.org/2000/svg">
          <circle cx="80" cy="80" r="70" fill="none" stroke="currentColor" stroke-width="1.2" stroke-opacity="0.18"/><circle cx="80" cy="80" r="54" fill="none" stroke="currentColor" stroke-width="1.2" stroke-opacity="0.3"/><circle cx="80" cy="80" r="38" fill="none" stroke="currentColor" stroke-width="1.2" stroke-opacity="0.45"/><path d="M62.0 98.0 C86.1 95.2, 96.4 73.0, 96.8 59.4 C83.3 61.2, 62.3 73.8, 62.0 98.0 Z" fill="currentColor" fill-opacity="0.14" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M64.7 95.0 Q79.1 81.9 89.1 67.9" fill="none" stroke="currentColor" stroke-width="1.1" stroke-opacity="0.7" stroke-linecap="round"/>
        </svg>
      }
    }
  `,
  styles: `
    :host { display: inline-block; line-height: 0; color: var(--accent); }
    svg { width: 100%; height: 100%; display: block; }
  `,
  host: { 'aria-hidden': 'true' },
})
export class IllustrationComponent {
  readonly name = input.required<IllustrationName>();
}

export type IllustrationName = 'sprig' | 'seedling' | 'calm';
