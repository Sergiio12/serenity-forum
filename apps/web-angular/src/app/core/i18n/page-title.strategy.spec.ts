import { TestBed } from '@angular/core/testing';
import { Component } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { Router, TitleStrategy, provideRouter } from '@angular/router';

import { I18nService } from './i18n.service';
import { PageTitleStrategy } from './page-title.strategy';

@Component({ standalone: true, template: 'página' })
class PageComponent {}

describe('PageTitleStrategy — título de ruta traducido', () => {
  let router: Router;
  let title: Title;
  let i18n: I18nService;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: TitleStrategy, useExisting: PageTitleStrategy },
        provideRouter([
          { path: 'miembros', component: PageComponent, title: 'Miembros' },
          { path: 'libre', component: PageComponent },
        ]),
      ],
    });
    router = TestBed.inject(Router);
    title = TestBed.inject(Title);
    i18n = TestBed.inject(I18nService);
    await i18n.set('es');
  });

  afterEach(async () => {
    await i18n.set('es');
  });

  it('en castellano añade el sufijo del sitio', async () => {
    await router.navigateByUrl('/miembros');
    expect(title.getTitle()).toBe('Miembros — Serenity');
  });

  it('en inglés traduce el nombre de la página', async () => {
    await i18n.set('en');
    await router.navigateByUrl('/miembros');
    expect(title.getTitle()).toBe('Members — Serenity');
  });

  it('al cambiar de idioma vuelve a escribir el título de ruta, salvo si la página puso el suyo', async () => {
    await router.navigateByUrl('/miembros');
    await i18n.set('en');
    TestBed.tick();
    expect(title.getTitle()).toBe('Members — Serenity');

    title.setTitle('nube_tinta — Serenity');
    await i18n.set('es');
    TestBed.tick();
    expect(title.getTitle()).toBe('nube_tinta — Serenity');
  });

  it('la sección abierta se antepone, sobrevive al cambio de consulta y muere con la página', async () => {
    const strategy = TestBed.inject(TitleStrategy) as PageTitleStrategy;
    await router.navigateByUrl('/miembros');
    strategy.setSection({ label: 'Sanciones' });
    TestBed.tick();
    expect(title.getTitle()).toBe('Sanciones · Miembros — Serenity');

    await router.navigateByUrl('/miembros?pestana=sanciones');
    expect(title.getTitle()).toBe('Sanciones · Miembros — Serenity');

    await i18n.set('en');
    TestBed.tick();
    expect(title.getTitle()).toBe('Sanctions · Members — Serenity');

    await router.navigateByUrl('/libre');
    await router.navigateByUrl('/miembros');
    expect(title.getTitle()).toBe('Members — Serenity');
  });

  it('una sección literal (la etiqueta) no pasa por el diccionario', async () => {
    const strategy = TestBed.inject(TitleStrategy) as PageTitleStrategy;
    await i18n.set('en');
    await router.navigateByUrl('/miembros');
    strategy.setSection({ label: 'Miembros', literal: true });
    TestBed.tick();
    expect(title.getTitle()).toBe('Miembros · Members — Serenity');
  });

  it('una ruta sin título no toca el actual', async () => {
    await router.navigateByUrl('/miembros');
    await router.navigateByUrl('/libre');
    expect(title.getTitle()).toBe('Miembros — Serenity');
  });
});
