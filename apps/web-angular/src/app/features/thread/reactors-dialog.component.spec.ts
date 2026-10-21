import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';

import { ReactorsDialogComponent } from './reactors-dialog.component';
import { MemberCard, Reactors } from '../../core/models/api.models';
import { I18nService } from '../../core/i18n/i18n.service';

const card = (username: string): MemberCard => ({
  username,
  role: 'MEMBER',
  title: 'Miembro',
  trophyPoints: 0,
  postCount: 3,
  likesReceived: 0,
  staff: false,
  online: false,
  createdAt: '2026-01-01T00:00:00Z',
  banned: false,
});

const reactors = (): Reactors => ({
  total: 3,
  groups: [
    { type: 'LIKE', label: 'Me gusta', count: 2, members: [
      { member: card('apuntes_y_cafe'), reactedAt: '2026-09-24T10:00:00Z' },
      { member: card('piano_y_lluvia'), reactedAt: '2026-09-24T08:00:00Z' },
    ] },
    { type: 'LOVE', label: 'Me encanta', count: 1, members: [
      { member: card('nube_tinta'), reactedAt: '2026-09-24T09:00:00Z' },
    ] },
  ],
});

describe('ReactorsDialogComponent — quién reaccionó', () => {
  let fixture: ComponentFixture<ReactorsDialogComponent>;
  let http: HttpTestingController;

  const create = (ref: number | string = 12) => {
    TestBed.configureTestingModule({
      imports: [ReactorsDialogComponent, HttpClientTestingModule],
      providers: [provideRouter([])],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ReactorsDialogComponent);
    fixture.componentRef.setInput('postRef', ref);
    fixture.detectChanges();
    return fixture.componentInstance;
  };

  const text = () => (fixture.nativeElement as HTMLElement).textContent ?? '';
  const names = () => Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('.reactor-name'))
    .map((a) => a.textContent?.trim());

  afterEach(() => http.verify());

  it('pide la lista del mensaje al abrirse y muestra un esqueleto mientras llega', () => {
    create('clave-mensaje');
    expect(fixture.nativeElement.querySelector('.reactors-skeleton')).not.toBeNull();
    http.expectOne('/api/posts/clave-mensaje/reactions').flush(reactors());
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.reactors-skeleton')).toBeNull();
  });

  it('la pestaña «Todas» mezcla los tipos y ordena del más reciente al más antiguo', () => {
    create();
    http.expectOne('/api/posts/12/reactions').flush(reactors());
    fixture.detectChanges();
    expect(text()).toContain('Todas');
    expect(text()).toContain('3');
    expect(names()).toEqual(['apuntes_y_cafe', 'nube_tinta', 'piano_y_lluvia']);
    const tabs = Array.from(fixture.nativeElement.querySelectorAll('.reactors-tab')) as HTMLElement[];
    expect(tabs.map((tab) => tab.querySelector('.reactors-tab-label')?.textContent?.trim() ?? 'Todas'))
      .toEqual(['Todas', 'Me gusta', 'Me encanta']);
    expect(tabs.map((tab) => tab.querySelector('.reactors-count')?.textContent?.trim()))
      .toEqual(['3', '2', '1']);
  });

  it('cada pestaña de tipo deja solo a quienes eligieron esa reacción', () => {
    const component = create();
    http.expectOne('/api/posts/12/reactions').flush(reactors());
    fixture.detectChanges();
    component.select('LIKE');
    fixture.detectChanges();
    expect(names()).toEqual(['apuntes_y_cafe', 'piano_y_lluvia']);
    component.select('LOVE');
    fixture.detectChanges();
    expect(names()).toEqual(['nube_tinta']);
    const active = fixture.nativeElement.querySelector('.reactors-tab.active') as HTMLElement;
    expect(active.getAttribute('aria-selected')).toBe('true');
    expect(active.textContent).toContain('Me encanta');
  });

  it('un mensaje sin reacciones lo dice en lugar de mostrar una lista vacía', () => {
    create();
    http.expectOne('/api/posts/12/reactions').flush({ total: 0, groups: [] });
    fixture.detectChanges();
    expect(text()).toContain('Nadie ha reaccionado todavía');
    expect(fixture.nativeElement.querySelector('.reactors-tabs')).toBeNull();
  });

  it('cuando la lista está recortada avisa de cuántos faltan', () => {
    const component = create();
    http.expectOne('/api/posts/12/reactions').flush({ ...reactors(), total: 250 });
    fixture.detectChanges();
    expect(component.unlisted()).toBe(247);
    expect(text()).toContain('Y 247 más.');
  });

  it('un error de carga se explica sin romper el diálogo', () => {
    create();
    http.expectOne('/api/posts/12/reactions').flush({ detail: 'no' }, { status: 404, statusText: 'Not Found' });
    fixture.detectChanges();
    expect(text()).toContain('No se ha podido cargar la lista');
  });

  it('cerrar avisa al padre: el fondo, la cruz y Escape', () => {
    const component = create();
    http.expectOne('/api/posts/12/reactions').flush(reactors());
    fixture.detectChanges();
    const closed = jest.fn();
    component.closed.subscribe(closed);
    (fixture.nativeElement.querySelector('.reactors-close') as HTMLButtonElement).click();
    (fixture.nativeElement.querySelector('.modal-backdrop') as HTMLElement).click();
    const dialog = fixture.nativeElement.querySelector('[role="dialog"]') as HTMLElement;
    dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(closed).toHaveBeenCalledTimes(3);
  });

  it('las pestañas traducen el nombre de la reacción que manda la API (clave en español)', async () => {
    create();
    const i18n = TestBed.inject(I18nService);
    await i18n.set('en');
    try {
      http.expectOne('/api/posts/12/reactions').flush(reactors());
      fixture.detectChanges();
      const tabs = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('.reactors-tab-label'))
        .map((el) => el.textContent?.trim());
      expect(tabs).toEqual(['Like', 'Love']);
      expect(text()).not.toContain('Me encanta');
    } finally {
      i18n.set('es');
    }
  });
});
