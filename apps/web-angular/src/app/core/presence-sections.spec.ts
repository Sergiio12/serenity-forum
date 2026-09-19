import { GENERIC_SECTION, sectionLabel } from './presence-sections';
import { routes } from '../app.routes';

/**
 * La tabla de secciones de presencia se cruza con la tabla real de rutas:
 * si una ruta se renombra y nadie la refleja aquí, este test falla en lugar
 * de producir un «viendo el foro» incorrecto en los perfiles.
 */
describe('sectionLabel', () => {
  /** Sample URL for a route path: params become a placeholder segment. */
  const sampleOf = (path: string): string =>
    '/' + path.split('/').map((segment) => (segment.startsWith(':') ? 'muestra' : segment)).join('/');

  it('labels the home page with or without query string', () => {
    expect(sectionLabel('/')).toBe('la portada del foro');
    expect(sectionLabel('/?orden=nuevos')).toBe('la portada del foro');
  });

  it('labels known sections', () => {
    expect(sectionLabel('/t/42')).toBe('un hilo');
    expect(sectionLabel('/c/desahogo')).toBe('un foro');
    expect(sectionLabel('/miembros/nube_tinta')).toBe('un perfil de miembro');
    expect(sectionLabel('/miembros')).toBe('la lista de miembros');
    expect(sectionLabel('/mensajes/7')).toBe('la mensajería privada');
    expect(sectionLabel('/busqueda')).toBe('el buscador');
    expect(sectionLabel('/clasificacion')).toBe('la clasificación');
    expect(sectionLabel('/trofeos')).toBe('los trofeos');
    expect(sectionLabel('/moderacion')).toBe('la cola de moderación');
  });

  it('ignores the query string when classifying', () => {
    expect(sectionLabel('/busqueda?q=ansiedad')).toBe('el buscador');
    expect(sectionLabel('/miembros/nube_tinta?tab=muro')).toBe('un perfil de miembro');
  });

  it('falls back to the generic section for unknown paths', () => {
    expect(sectionLabel('/esto/no/existe')).toBe(GENERIC_SECTION);
  });

  it('every real route maps to a label, directly or through the fallback', () => {
    for (const route of routes) {
      const label = sectionLabel(sampleOf(route.path ?? ''));
      expect(label.trim().length).toBeGreaterThan(0);
      if (route.path !== '**') {
        // Una ruta conocida nunca debería caer en la etiqueta genérica.
        expect([route.path, label]).not.toEqual([route.path, GENERIC_SECTION]);
      }
    }
  });
});
