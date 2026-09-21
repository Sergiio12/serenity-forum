import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { hasIcon } from '../shared/icon/icon.component';
import { NOTIFICATION_KINDS, notificationKind } from './notification-kinds';

/**
 * La tabla de presentación de notificaciones se contrasta con el enum de la
 * API. `PROFILE_REPLY` y `SOLUTION` existían en Java y llegaban a la campana
 * como una campana genérica etiquetada «Aviso»; esta prueba impide que vuelva
 * a ocurrir con el siguiente tipo.
 */
const NOTIFICATION_TYPE_JAVA = join(__dirname, '..', '..', '..', '..', 'api-java', 'src', 'main', 'java',
  'com', 'serenity', 'forum', 'notification', 'NotificationType.java');

function enumConstants(source: string): string[] {
  const body = source.slice(source.indexOf('{') + 1);
  const names: string[] = [];
  for (const match of body.matchAll(/^\s*([A-Z][A-Z_]+)\s*[,;}]/gm)) {
    names.push(match[1]);
  }
  return names;
}

describe('notificationKind', () => {
  it('cada tipo de NotificationType de la API tiene icono, etiqueta y tono; ninguno sobra', () => {
    const constants = enumConstants(readFileSync(NOTIFICATION_TYPE_JAVA, 'utf8'));
    expect(constants.length).toBeGreaterThan(10);
    expect(constants.filter((name) => !NOTIFICATION_KINDS[name])).toEqual([]);
    expect(Object.keys(NOTIFICATION_KINDS).filter((name) => !constants.includes(name))).toEqual([]);
  });

  it('todos los iconos de la tabla existen en el juego de iconos', () => {
    const missing = Object.values(NOTIFICATION_KINDS).map((kind) => kind.icon).filter((icon) => !hasIcon(icon));
    expect(missing).toEqual([]);
  });

  it('un tipo desconocido degrada a campana neutra en vez de romper', () => {
    expect(notificationKind('LO_QUE_SEA')).toEqual({ icon: 'bell', label: 'Aviso', tone: 'tone-neutral' });
    expect(notificationKind('SOLUTION').label).toBe('Solución');
    expect(notificationKind('PROFILE_REPLY').tone).toBe('tone-reply');
  });
});
