import { TestBed } from '@angular/core/testing';
import { Component } from '@angular/core';
import { Router, provideRouter } from '@angular/router';

import { RouteFocusService } from './route-focus.service';

@Component({ standalone: true, template: 'página' })
class PageComponent {}

describe('RouteFocusService — foco y anuncio al cambiar de página', () => {
  let router: Router;
  let service: RouteFocusService;

  beforeEach(() => {
    jest.useFakeTimers();
    document.body.innerHTML = '<a id="link" href="/b">b</a><main id="main-content" tabindex="-1">Contenido</main>';
    TestBed.configureTestingModule({
      providers: [provideRouter([
        { path: 'a', component: PageComponent, title: 'A — Serenity' },
        { path: 'b', component: PageComponent, title: 'B — Serenity' },
      ])],
    });
    router = TestBed.inject(Router);
    service = TestBed.inject(RouteFocusService);
    service.start();
  });

  afterEach(() => {
    jest.useRealTimers();
    document.body.innerHTML = '';
  });

  it('la primera carga no toca el foco; la siguiente ruta enfoca <main> y anuncia el título', async () => {
    document.getElementById('link')!.focus();
    await router.navigateByUrl('/a');
    expect(document.activeElement?.id).toBe('link');
    expect(service.announcement()).toBe('');

    await router.navigateByUrl('/b');
    expect(document.activeElement?.id).toBe('main-content');
    jest.advanceTimersByTime(500);
    expect(service.announcement()).toBe('B — Serenity');
  });

  it('cambiar solo la consulta o el ancla no mueve el foco (pestañas, páginas, anclas)', async () => {
    await router.navigateByUrl('/a');
    await router.navigateByUrl('/b');
    document.getElementById('link')!.focus();

    await router.navigateByUrl('/b?pestana=sanciones');
    await router.navigateByUrl('/b?pestana=sanciones#post-3');
    expect(document.activeElement?.id).toBe('link');
  });

  it('pathOf deja solo la ruta', () => {
    expect(RouteFocusService.pathOf('/t/4?page=2#post-9')).toBe('/t/4');
    expect(RouteFocusService.pathOf('/moderacion')).toBe('/moderacion');
  });
});
