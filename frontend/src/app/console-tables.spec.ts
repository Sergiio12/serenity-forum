import { readFileSync } from 'fs';
import { join } from 'path';

/**
 * Las tablas de las dos consolas se visten con `.console-table`, definida una
 * sola vez en `styles/_console.scss`. Una tabla que lleve otra clase —o una
 * clase que no exista en ningún SCSS— se dibuja sin bordes, sin relleno y sin
 * cabecera, y el build no avisa. Este test lo convierte en fallo.
 */
describe('Tablas de las consolas del equipo', () => {
  const templates = [
    'features/admin/admin.component.html',
    'features/moderation/moderation.component.html',
  ].map((relative) => ({ relative, html: readFileSync(join(__dirname, relative), 'utf8') }));

  const tablesOf = (html: string): string[] => html.match(/<table[^>]*>/g) ?? [];

  it.each(templates)('$relative viste todas sus tablas con console-table', ({ html }) => {
    const tables = tablesOf(html);
    expect(tables.length).toBeGreaterThan(0);
    for (const table of tables) {
      expect(table).toMatch(/class="[^"]*\bconsole-table\b[^"]*"/);
    }
  });

  it.each(templates)('$relative no arrastra clases de tabla sin definir', ({ html }) => {
    // `admin-table` se usó durante tiempo sin estar definida en ningún SCSS:
    // las tablas que solo la llevaban se renderizaban sin estilo alguno.
    for (const table of tablesOf(html)) {
      expect(table).not.toContain('admin-table');
    }
  });

  it('el parcial compartido define la clase que las tablas usan', () => {
    const partial = readFileSync(join(__dirname, '../styles/_console.scss'), 'utf8');
    expect(partial).toMatch(/^\.console-table\s*\{/m);
  });
});
