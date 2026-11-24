import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, ParamMap, Router, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject, Subject, of } from 'rxjs';

import { SearchComponent } from './search.component';
import { ForumApi } from '../../core/forum-api.service';
import { MemberCard, SearchFilters, SearchResults, ThreadListItem } from '../../core/models/api.models';

const member: MemberCard = {
  username: 'nube_tinta', role: 'MEMBER', title: 'Miembro', trophyPoints: 0, postCount: 0,
  likesReceived: 0, staff: false, online: false, createdAt: '2026-01-01T10:00:00Z', banned: false,
};
const page = <T>(items: T[], totalElements = items.length) => ({ items, page: 0, size: 10, totalElements, totalPages: totalElements ? 1 : 0 });
const results = (query: string): SearchResults => ({ query, threads: page([]), posts: page([]), members: page([]) });

describe('Búsqueda — resultados actuales y navegación', () => {
  let fixture: ComponentFixture<SearchComponent>;
  let component: SearchComponent;
  let params: BehaviorSubject<ParamMap>;
  let requests: Array<{ kind: string; query: string; author: string; filters: SearchFilters; response: Subject<SearchResults> }>;

  beforeEach(() => {
    params = new BehaviorSubject(convertToParamMap({}));
    requests = [];
    const request = (kind: string, query = '', author = '', filters: SearchFilters = {}) => {
      const response = new Subject<SearchResults>();
      requests.push({ kind, query, author, filters, response });
      return response;
    };
    TestBed.configureTestingModule({
      imports: [SearchComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { queryParamMap: params.asObservable() } },
        {
          provide: ForumApi,
          useValue: {
            tagCloud: () => of([]), categories: () => of([]),
            search: (query: string, filters: SearchFilters) => request('keyword', query, '', filters),
            searchByAuthor: (author: string) => request('author', '', author),
            searchInAuthor: (query: string, author: string) => request('scoped', query, author),
          },
        },
      ],
    });
    fixture = TestBed.createComponent(SearchComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => fixture.destroy());

  it('cancela la búsqueda anterior cuando llega otra y no deja que una respuesta tardía la sustituya', () => {
    params.next(convertToParamMap({ q: 'ansiedad' }));
    params.next(convertToParamMap({ q: 'descanso' }));
    expect(requests).toHaveLength(2);
    expect(requests[0].response.observed).toBe(false);
    requests[1].response.next(results('descanso'));
    requests[0].response.next(results('ansiedad'));
    requests[0].response.error({ status: 503 });
    expect(component.results()?.query).toBe('descanso');
    expect(component.loading()).toBe(false);
    expect(component.failed()).toBe(false);
  });

  it('al volver a una URL sin consulta cancela lo pendiente y limpia carga, error y resultados', () => {
    params.next(convertToParamMap({ q: 'sueño' }));
    expect(component.loading()).toBe(true);
    params.next(convertToParamMap({ q: 'a' }));
    expect(requests[0].response.observed).toBe(false);
    requests[0].response.next(results('sueño'));
    expect(component.loading()).toBe(false);
    expect(component.failed()).toBe(false);
    expect(component.searched()).toBe(false);
    expect(component.results()).toBeNull();
  });

  it('aplica solo el último filtro aunque las peticiones se resuelvan en orden inverso', () => {
    params.next(convertToParamMap({ q: 'sueño' }));
    component.setSince('week');
    component.setSince('month');
    expect(requests.map((r) => r.filters.since)).toEqual([undefined, 'week', 'month']);
    requests[2].response.next(results('mes'));
    requests[1].response.next(results('semana'));
    expect(component.results()?.query).toBe('mes');
    expect(component.filters().since).toBe('month');
  });

  it('reintenta exactamente la búsqueda fallida sin borrar el texto escrito después', () => {
    params.next(convertToParamMap({ q: 'descanso', category: 'habitos', since: 'week' }));
    requests[0].response.error({ status: 503 });
    component.query.set('un borrador distinto');
    component.retry();
    expect(requests[1]).toEqual(expect.objectContaining({
      kind: 'keyword', query: 'descanso', filters: { category: 'habitos', since: 'week' },
    }));
    expect(component.query()).toBe('un borrador distinto');
  });

  it('comparte la búsqueda dentro de un miembro en la URL sin repetir la petición al sincronizarla', () => {
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    params.next(convertToParamMap({ author: 'nube_tinta' }));
    component.query.set('  descanso  ');
    component.submit();
    expect(requests[1]).toEqual(expect.objectContaining({ kind: 'scoped', author: 'nube_tinta', query: 'descanso' }));
    expect(navigate).toHaveBeenCalledWith([], { queryParams: { author: 'nube_tinta', q: 'descanso' }, replaceUrl: true });
    params.next(convertToParamMap({ author: 'nube_tinta', q: 'descanso' }));
    expect(requests).toHaveLength(2);
    expect(component.scopedQuery()).toBe('descanso');
  });

  it('no cuenta la tarjeta contextual del autor como un resultado visible', () => {
    params.next(convertToParamMap({ author: 'nube_tinta', q: 'inexistente' }));
    requests[0].response.next({ ...results('inexistente'), members: page([member]) });
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(component.noVisibleResults()).toBe(true);
    expect(el.querySelector('.empty-state h2')?.textContent).toContain('Sin resultados');
    expect(el.textContent).toContain('No hay hilos ni mensajes de este miembro');
    expect(el.querySelectorAll('a').length).toBeGreaterThan(0);
    expect(Array.from(el.querySelectorAll('a')).filter((link) => link.textContent?.includes('Ver todo su contenido'))).toHaveLength(1);
  });

  it('avisa cuando la API entrega solo una parte de las coincidencias', () => {
    params.next(convertToParamMap({ q: 'descanso' }));
    const thread: ThreadListItem = {
      id: 9, title: 'Descanso', sticky: false, locked: false, replyCount: 0, viewCount: 0,
      createdAt: '2026-09-14T09:00:00Z', lastPostAt: '2026-09-14T09:00:00Z', solved: false,
      author: member, categorySlug: 'habitos', categoryName: 'Hábitos', prefix: null, tags: [],
    };
    requests[0].response.next({ ...results('descanso'), threads: page([thread], 25) });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.search-limit').textContent).toContain('primeras coincidencias');
  });

  it('cancela la petición al salir de la pantalla', () => {
    params.next(convertToParamMap({ q: 'ansiedad' }));
    fixture.destroy();
    expect(requests[0].response.observed).toBe(false);
  });
});
