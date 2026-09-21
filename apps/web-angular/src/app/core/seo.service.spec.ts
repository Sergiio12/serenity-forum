import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { Router, provideRouter } from '@angular/router';

import { SeoService } from './seo.service';

@Component({ template: '' })
class StubRouteComponent {}

/**
 * Meta tags per page: route table, router-following defaults, dynamic
 * overrides (thread/article, member/profile) and preview-safe clipping.
 */
describe('SeoService — metadatos por página', () => {
  const cleanHead = () => {
    document.head
      .querySelectorAll('meta[name="description"], meta[property^="og:"], meta[name^="twitter:"]')
      .forEach((node) => node.remove());
  };

  const setup = () => {
    TestBed.configureTestingModule({
      providers: [provideRouter([{ path: '**', component: StubRouteComponent }])],
    });
    TestBed.inject(SeoService).start();
    return TestBed.inject(SeoService);
  };

  const description = () =>
    document.head.querySelector<HTMLMetaElement>('meta[name="description"]')!.content;
  const ogTag = (property: string) =>
    document.head.querySelector<HTMLMetaElement>(`meta[property="og:${property}"]`)?.content;
  const twitterTag = (name: string) =>
    document.head.querySelector<HTMLMetaElement>(`meta[name="twitter:${name}"]`)?.content;

  beforeEach(() => {
    cleanHead();
    setup();
  });

  afterEach(() => cleanHead());

  it('al arrancar deja la descripción del sitio y las etiquetas Open Graph base', () => {
    expect(description()).toContain('Foro comunitario de salud mental');
    expect(ogTag('site_name')).toBe('Serenity');
    expect(ogTag('type')).toBe('website');
    expect(ogTag('description')).toBe(description());
    expect(ogTag('title')).toBe(TestBed.inject(Title).getTitle());
    expect(twitterTag('card')).toBe('summary_large_image');
    expect(twitterTag('description')).toBe(description());
  });

  it('sirve la tarjeta Open Graph con la imagen de la casa y origen vivo', () => {
    const image = document.head
      .querySelector<HTMLMetaElement>('meta[property="og:image"]')?.content;
    expect(image).toBeTruthy();
    expect(image).toMatch(/^https?:\/\/.+\/assets\/og-default\.png$/);
  });

  it('sigue al router: cada ruta aterriza en su descripción de la tabla', async () => {
    await TestBed.inject(Router).navigateByUrl('/miembros');

    expect(description()).toContain('Miembros de la comunidad');
    expect(ogTag('url')).toBe('/miembros');

    await TestBed.inject(Router).navigateByUrl('/novedades');
    expect(description()).toContain('Todo lo nuevo desde tu última visita');
    expect(ogTag('url')).toBe('/novedades');

    await TestBed.inject(Router).navigateByUrl('/t/0f7ab577-ddab-4642-850e-4f4c950ec56e');
    expect(description()).toContain('Conversación de la comunidad');

    await TestBed.inject(Router).navigateByUrl('/una-ruta-sin-colección');
    expect(description()).toContain('Foro comunitario de salud mental');
  });

  it('las páginas dinámicas sobrescriben la descripción y el tipo', () => {
    TestBed.inject(Title).setTitle('No puedo dormir desde el martes — Serenity');
    TestBed.inject(SeoService).setDescription('  dos noches\nya sin dormir  ', 'article');

    expect(description()).toBe('dos noches ya sin dormir');
    expect(ogTag('type')).toBe('article');
    expect(ogTag('title')).toBe('No puedo dormir desde el martes — Serenity');
  });

  it('recorta a 160 caracteres con elipsis y no toca nada si viene vacío', () => {
    const longText = 'hola '.repeat(60).trim();
    TestBed.inject(SeoService).setDescription(longText, 'profile');
    expect(description().length).toBe(160);
    expect(description().endsWith('…')).toBe(true);
    expect(ogTag('type')).toBe('profile');

    TestBed.inject(SeoService).setDescription('   ', 'profile');
    expect(description().length).toBe(160);
  });
});
