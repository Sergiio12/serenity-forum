import { ADMIN_TABS } from './features/admin/admin.component';
import { MODERATION_TABS } from './features/moderation/moderation.component';
import { ICON_NAMES, hasIcon } from './shared/icon/icon.component';

/**
 * Las pestañas de las dos consolas declaran su icono como dato. Un nombre mal
 * escrito no falla en el build: `app-icon` dibuja un `<path>` vacío y la
 * pestaña se queda sin icono en silencio. Estos tests lo convierten en fallo.
 */
describe('Pestañas de las consolas del equipo', () => {
  const consoles: Array<{ name: string; tabs: ReadonlyArray<{ id: string; label: string; icon: string }> }> = [
    { name: 'moderación', tabs: MODERATION_TABS },
    { name: 'administración', tabs: ADMIN_TABS },
  ];

  it.each(consoles)('la consola de $name usa solo iconos existentes', ({ tabs }) => {
    for (const tab of tabs) {
      expect(hasIcon(tab.icon)).toBe(true);
    }
  });

  it.each(consoles)('la consola de $name tiene ids, etiquetas e iconos', ({ tabs }) => {
    expect(tabs.length).toBeGreaterThan(0);
    for (const tab of tabs) {
      expect(tab.id.trim()).not.toBe('');
      expect(tab.label.trim()).not.toBe('');
      expect(tab.icon.trim()).not.toBe('');
    }
  });

  it.each(consoles)('la consola de $name no repite identificador de pestaña', ({ tabs }) => {
    const ids = tabs.map((tab) => tab.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('el catálogo de iconos no está vacío y reconoce sus propios nombres', () => {
    expect(ICON_NAMES.length).toBeGreaterThan(10);
    expect(hasIcon('shield')).toBe(true);
    expect(hasIcon('icono_inventado')).toBe(false);
  });
});
