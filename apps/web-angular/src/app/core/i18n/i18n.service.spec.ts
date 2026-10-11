import { TestBed } from '@angular/core/testing';

import { I18nService, LANG_STORAGE_KEY, browserLang, untranslated } from './i18n.service';

describe('I18nService — idioma de la interfaz (ADR 0026)', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.setAttribute('lang', 'es');
  });

  afterEach(() => localStorage.clear());

  it('arranca en español salvo que el navegador recuerde otra elección', () => {
    const service = TestBed.inject(I18nService);
    expect(service.lang()).toBe('es');
    expect(service.translated()).toBe(false);
    expect(service.t('Iniciar sesión')).toBe('Iniciar sesión');
  });

  it('sin elección guardada manda el primer idioma del navegador que el foro hable', () => {
    expect(browserLang(['en-US', 'es'])).toBe('en');
    expect(browserLang(['fr-FR', 'en-GB'])).toBe('en');
    expect(browserLang(['fr-FR', 'de'])).toBe('es');
    expect(browserLang([])).toBe('es');
    expect(browserLang()).toBe('es'); // el navegador de pruebas habla español (setup-jest)
  });

  it('en inglés traduce lo que está en el diccionario y deja en español lo que no', () => {
    const service = TestBed.inject(I18nService);
    service.set('en');
    TestBed.tick();
    expect(service.t('Iniciar sesión')).toBe('Sign in');
    expect(service.t('Frase que nadie ha traducido todavía')).toBe('Frase que nadie ha traducido todavía');
    expect(localStorage.getItem(LANG_STORAGE_KEY)).toBe('en');
    expect(document.documentElement.getAttribute('lang')).toBe('en');
  });

  it('un contexto tras «||» distingue traducciones de una misma palabra y nunca se muestra', () => {
    const service = TestBed.inject(I18nService);
    expect(service.t('Registro||bitácora')).toBe('Registro');
    expect(service.t('Palabra sin diccionario||contexto')).toBe('Palabra sin diccionario');
    service.set('en');
    expect(service.t('Registro')).toBe('Sign up');
    expect(service.t('Registro||bitácora')).toBe('Log');
    expect(service.t('Palabra sin diccionario||contexto')).toBe('Palabra sin diccionario');
    expect(untranslated('Hola {name}||saludo', { name: 'Ana' })).toBe('Hola Ana');
  });

  it('rellena los marcadores en ambos idiomas y respeta los que no conoce', () => {
    const service = TestBed.inject(I18nService);
    expect(service.t('hace {n} min', { n: 5 })).toBe('hace 5 min');
    service.set('en');
    expect(service.t('hace {n} min', { n: 5 })).toBe('5 min ago');
    // Clave sin entrada en el diccionario: se interpola en español y deja el hueco desconocido.
    expect(service.t('{a} junto a {b}', { a: 'x' })).toBe('x junto a {b}');
  });

  it('recuerda la elección entre arranques e ignora códigos desconocidos', () => {
    localStorage.setItem(LANG_STORAGE_KEY, 'en');
    const service = TestBed.inject(I18nService);
    expect(service.lang()).toBe('en');
    service.set('fr' as never);
    expect(service.lang()).toBe('en');
  });
});
