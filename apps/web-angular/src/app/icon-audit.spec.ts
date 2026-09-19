import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { hasIcon } from './shared/icon/icon.component';

/**
 * Auditoría estática de iconos. Un nombre mal escrito no falla en el build:
 * `app-icon` dibuja un `<path>` vacío y la interfaz pierde el icono en
 * silencio (pasó con «template» y «user»). Este test recorre todas las
 * plantillas del proyecto —los `.html` y las plantillas en línea de los
 * `.ts`— y exige que todo nombre referenciado de forma estática exista en
 * el catálogo. Las expresiones calculadas (llamadas a funciones) no se
 * pueden resolver sin ejecutar, pero cualquier literal que llevan dentro
 * sí se comprueba, así un ternario como `'message' : 'user'` queda cubierto.
 */

/** Itera todos los archivos de plantilla y de componente bajo `src/app`. */
function* sources(root: string): Generator<{ path: string; text: string }> {
  for (const entry of readdirSync(root)) {
    const full = join(root, entry);
    if (statSync(full).isDirectory()) {
      yield* sources(full);
    } else if (full.endsWith('.html') || (full.endsWith('.ts') && !full.endsWith('.spec.ts'))) {
      yield { path: full, text: readFileSync(full, 'utf8') };
    }
  }
}

/** Extrae los nombres de icono referenciados de forma estática. */
function referencedIcons(text: string): string[] {
  const names: string[] = [];
  // Uso literal: <app-icon name="reply" />
  for (const match of text.matchAll(/<app-icon\s+[^>]*name="([a-z0-9-]+)"/g)) {
    names.push(match[1]);
  }
  // Uso enlazado: [name]="…" — se valida el icono resultante de cada
  // expresión. Un ternario como «cond ? 'message' : 'user'» devuelve
  // iconos en sus ramas, pero el literal comparado («kind === 'thread'»)
  // nunca es el icono: se descartan antes los operandos de comparación.
  for (const match of text.matchAll(/<app-icon\s+[^>]*\[name\]="([^"]*)"/g)) {
    const expression = match[1]
      .replace(/[A-Za-z0-9_.()[\]]+\s*(?:===|!==|==|!=)\s*'[^']*'/g, ' ')
      .replace(/'[^']*'\s*(?:===|!==|==|!=)\s*[A-Za-z0-9_.()[\]]+/g, ' ');
    for (const literal of expression.matchAll(/'([a-z0-9-]+)'/g)) {
      names.push(literal[1]);
    }
  }
  return names;
}

describe('Catálogo de iconos', () => {
  const found: Array<{ icon: string; path: string }> = [];
  for (const source of sources(__dirname)) {
    for (const icon of referencedIcons(source.text)) {
      found.push({ icon, path: source.path });
    }
  }

  it('todas las plantillas referencian iconos que existen', () => {
    const missing = found.filter(({ icon }) => !hasIcon(icon));
    expect(missing).toEqual([]);
  });

  it('la auditoría realmente encuentra usos (no pasa en vacío)', () => {
    expect(found.length).toBeGreaterThan(50);
  });
});
