import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { MembersComponent } from './members.component';
import { ForumApi } from '../../core/forum-api.service';
import { MemberCard, Page } from '../../core/models/api.models';
import { I18nService } from '../../core/i18n/i18n.service';

type MembersCall = { page: number; size: number; sort: string; query: string | undefined; rank?: string };

const buildCard = (over: Partial<MemberCard> = {}): MemberCard => ({
  username: 'nube_tinta',
  role: 'MEMBER',
  title: 'Veterana',
  trophyPoints: 40,
  postCount: 21,
  likesReceived: 12,
  staff: false,
  online: false,
  createdAt: '2024-02-01T10:00:00Z',
  banned: false,
  mutedUntil: null,
  lastSeenAt: null,
  ...over,
});

const buildPage = (items: MemberCard[]): Page<MemberCard> => ({
  items,
  page: 0,
  size: 20,
  totalElements: items.length,
  totalPages: 1,
});

describe('MembersComponent — directorio de miembros', () => {
  let fixture: ComponentFixture<MembersComponent>;
  let calls: MembersCall[];
  let response: Page<MemberCard> | { fail: true };

  const setup = () => {
    TestBed.configureTestingModule({
      imports: [MembersComponent],
      providers: [
        provideRouter([]),
        {
          provide: ForumApi,
          useValue: {
            members: (page: number, size: number, sort: string, query?: string, rank?: string) => {
              calls.push(rank === undefined ? { page, size, sort, query } : { page, size, sort, query, rank });
              return 'fail' in response ? throwError(() => new Error('500')) : of(response);
            },
          },
        },
      ],
    });
    fixture = TestBed.createComponent(MembersComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  };

  const element = (): HTMLElement => fixture.nativeElement;
  const url = () => TestBed.inject(Router).url;

  beforeEach(() => {
    // jsdom no implementa el desplazamiento; el componente lo pide al paginar.
    window.scrollTo = jest.fn();
    calls = [];
    response = buildPage([buildCard(), buildCard({ username: 'Eva', role: 'STAFF', staff: true })]);
  });

  it('arranca ordenado por puntos de trofeo y pinta el listado numerado', () => {
    setup();

    expect(calls).toEqual([{ page: 0, size: 20, sort: 'points', query: undefined }]);
    const rows = element().querySelectorAll('.member-row');
    expect(rows.length).toBe(2);
    expect(rows[0].querySelector('.position')!.textContent!.trim()).toBe('1');
    expect(rows[0].querySelector('.lead')!.textContent).toContain('40');
    expect(element().textContent).toContain('nube_tinta');
    expect(element().textContent).toContain('Eva');
    expect(element().querySelector('.subtitle')!.textContent).toContain('2 personas forman');
  });

  it('cambiar de pestaña reordena vía URL y vuelve a la primera página', fakeAsync(() => {
    const component = setup();
    component.sortBy('likes');
    tick();
    component.sortBy('newest');
    tick();
    fixture.detectChanges();

    expect(url()).toBe('/?orden=newest');
    expect(calls.at(-1)).toEqual({ page: 0, size: 20, sort: 'newest', query: undefined });
    const buttons = Array.from(element().querySelectorAll<HTMLButtonElement>('.sort-tabs button'));
    const active = buttons.find((b) => b.classList.contains('active'));
    expect(active!.textContent!.trim()).toBe('Más nuevos');
    expect(active!.getAttribute('aria-pressed')).toBe('true');
    // Con «Más nuevos» la cifra principal es la antigüedad, no una cuenta.
    expect(element().querySelector('.lead')!.textContent).toContain('se unió');
  }));

  it('la paginación conserva el orden activo y el filtro', fakeAsync(() => {
    const component = setup();
    component.sortBy('posts');
    tick();
    component.onQueryInput('nube');
    tick(300);
    component.goToPage(2);
    tick();

    expect(url()).toBe('/?orden=posts&q=nube&pagina=2');
    expect(calls.at(-1)).toEqual({ page: 2, size: 20, sort: 'posts', query: 'nube' });
    expect(component.position(0)).toBe(41);
  }));

  it('el filtro por nombre espera a que se deje de teclear y vuelve a la primera página', fakeAsync(() => {
    const component = setup();
    component.goToPage(1);
    tick();
    expect(calls.at(-1)!.page).toBe(1);

    component.onQueryInput('n');
    component.onQueryInput('nu');
    component.onQueryInput('nube ');
    tick(299);
    expect(calls.length).toBe(2);
    tick(1);

    expect(calls.at(-1)).toEqual({ page: 0, size: 20, sort: 'points', query: 'nube' });
    expect(url()).toBe('/?q=nube');

    response = buildPage([]);
    component.onQueryInput('zzz');
    tick(300);
    fixture.detectChanges();
    expect(element().querySelector('.empty-state')!.textContent).toContain('Nadie se llama así');

    response = buildPage([buildCard()]);
    element().querySelector<HTMLButtonElement>('.empty-state button')!.click();
    tick(300);
    fixture.detectChanges();
    expect(url()).toBe('/');
    expect(calls.at(-1)!.query).toBeUndefined();
    expect(element().textContent).toContain('nube_tinta');
  }));

  it('los chips de rango acotan vía URL (?rango=), se desactivan al repulsar y vuelven a la primera página', fakeAsync(() => {
    const component = setup();
    const chips = Array.from(element().querySelectorAll<HTMLButtonElement>('.rank-chip'));
    // «Todos», el equipo y los seis peldaños de la escalera, en ese orden y con su tinte.
    expect(chips.map((chip) => chip.textContent!.trim())).toEqual([
      'Todos los rangos', 'Equipo', 'Nuevo miembro', 'Miembro activo', 'Miembro conocido',
      'Veterano del foro', 'Experto del foro', 'Leyenda del foro',
    ]);
    expect(chips[1].classList).toContain('tint-team');
    expect(chips[7].classList).toContain('tint-rank--legend');
    expect(chips[0].getAttribute('aria-pressed')).toBe('true');

    component.goToPage(2);
    tick();
    chips[4].click();
    tick();
    fixture.detectChanges();
    expect(url()).toBe('/?rango=known');
    expect(calls.at(-1)).toEqual({ page: 0, size: 20, sort: 'points', query: undefined, rank: 'known' });
    expect(element().querySelector('.rank-chip.active')!.textContent!.trim()).toBe('Miembro conocido');
    expect(element().querySelector('.subtitle')!.textContent).toContain('2 miembros tienen el rango «Miembro conocido»');
    // Con un rango acotado la posición ya no es la del ranking general: sin podio.
    expect(element().querySelector('.member-row.top-three')).toBeNull();

    element().querySelector<HTMLButtonElement>('.rank-chip.active')!.click();
    tick();
    expect(url()).toBe('/');
    expect(calls.at(-1)!.rank).toBeUndefined();

    // Un rango desconocido en la URL se ignora en vez de pedir algo que la API rechazaría.
    void TestBed.inject(Router).navigate([], { queryParams: { rango: 'jefes' } });
    tick();
    expect(calls.at(-1)!.rank).toBeUndefined();
    expect(component.activeRank()).toBeNull();
  }));

  it('un rango sin nadie explica cómo se ganan los puntos y permite quitar el filtro', fakeAsync(() => {
    response = buildPage([]);
    setup();
    void TestBed.inject(Router).navigate([], { queryParams: { rango: 'legend' } });
    tick();
    fixture.detectChanges();

    const empty = element().querySelector('.empty-state')!;
    expect(empty.textContent).toContain('Nadie tiene ese rango todavía');
    expect(empty.textContent).toContain('Leyenda del foro');
    expect(empty.querySelector('a')!.getAttribute('href')).toBe('/trofeos');
    empty.querySelector<HTMLButtonElement>('button')!.click();
    tick();
    expect(url()).toBe('/');
  }));

  it('un orden desconocido en la URL cae al de puntos', fakeAsync(() => {
    setup();
    void TestBed.inject(Router).navigate([], { queryParams: { orden: 'basura', pagina: '-3' } });
    tick();

    expect(calls.at(-1)).toEqual({ page: 0, size: 20, sort: 'points', query: undefined });
  }));

  it('la presencia oculta no se confunde con «visto» vacío ni con «nunca conectado»', () => {
    response = buildPage([
      buildCard({ username: 'reservada', online: false, lastSeenAt: null }),
      buildCard({ username: 'reciente', online: false, lastSeenAt: new Date(Date.now() - 3_600_000).toISOString() }),
      buildCard({ username: 'presente', online: true }),
    ]);
    setup();
    const rows = Array.from(element().querySelectorAll('.member-row')).map((row) => row.textContent!);

    expect(rows[0]).toContain('presencia oculta');
    expect(rows[0]).not.toMatch(/visto\s*$/m);
    expect(rows[1]).toMatch(/visto hace/);
    expect(rows[2]).toContain('en línea ahora');
  });

  it('el fallo entra en estado de error y Reintentar repite la consulta', () => {
    response = { fail: true };
    const component = setup();
    fixture.detectChanges();

    expect(component.failed()).toBe(true);
    expect(element().querySelector('.empty-state')!.textContent)
      .toContain('No pudimos cargar el directorio de miembros');

    response = buildPage([buildCard()]);
    element().querySelector<HTMLButtonElement>('.empty-state button')!.click();
    fixture.detectChanges();

    expect(calls.length).toBe(2);
    expect(component.failed()).toBe(false);
    expect(element().textContent).toContain('nube_tinta');
  });

  it('en inglés el subtítulo con recuento, las pestañas de orden y la unidad salen traducidos (B-44)', async () => {
    setup();
    const i18n = TestBed.inject(I18nService);
    await i18n.set('en');
    try {
      fixture.detectChanges();
      expect(element().querySelector('.subtitle')!.textContent).toContain('2 people make up the community.');
      expect(element().textContent).toContain('Trophy points');
      expect(element().querySelector('.lead')!.textContent).toContain('points');
      expect(element().textContent).not.toContain('personas forman');
    } finally {
      i18n.set('es');
    }
  });

  it('el directorio vacío muestra el estado de comunidad nueva', () => {
    response = buildPage([]);
    setup();
    fixture.detectChanges();

    expect(element().querySelector('.empty-state')!.textContent)
      .toContain('Aún no hay miembros por estos lares');
  });
});
