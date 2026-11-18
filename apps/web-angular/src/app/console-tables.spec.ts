import { readFileSync } from 'fs';
import { join } from 'path';

/**
 * Las tablas de las dos consolas se visten con `.console-table`, definida una
 * sola vez en `styles/_console.scss`. Una tabla que lleve otra clase —o una
 * clase que no exista en ningún SCSS— se dibuja sin bordes, sin relleno y sin
 * cabecera, y el build no avisa. Este test lo convierte en fallo.
 */
describe('Tablas de las consolas del equipo', () => {
  // También los paneles hijos (plantilla aparte o en línea): sus estilos van
  // encapsulados, así que cada uno debe traer el parcial por su cuenta (U-57).
  const templates = [
    'features/admin/admin.component.html',
    'features/admin/admin-records.component.html',
    'features/admin/safety-terms.component.ts',
    'features/moderation/moderation.component.html',
    'features/moderation/moderation-log.component.html',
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

  it.each([
    'features/admin/admin.component.scss',
    'features/admin/admin-records.component.scss',
    'features/admin/managed-tags.component.scss',
    'features/admin/safety-terms.component.scss',
    'features/moderation/moderation-console.scss',
    'features/moderation/moderation-log.component.scss',
  ])('%s trae el parcial de la consola (estilos encapsulados)', (relative) => {
    expect(readFileSync(join(__dirname, relative), 'utf8')).toMatch(/@use '[./]*styles\/console'/);
  });

  it('el componente de moderación incluye la base antes de sus ajustes específicos', () => {
    const component = readFileSync(join(__dirname, 'features/moderation/moderation.component.ts'), 'utf8');
    expect(component).toMatch(/styleUrls:\s*\[\s*'\.\/moderation-console\.scss'\s*,\s*'\.\/moderation\.component\.scss'\s*\]/);
  });

  it('el parcial compartido define la clase que las tablas usan', () => {
    const partial = readFileSync(join(__dirname, '../styles/_console.scss'), 'utf8');
    expect(partial).toMatch(/^\.console-table\s*\{/m);
  });
});
