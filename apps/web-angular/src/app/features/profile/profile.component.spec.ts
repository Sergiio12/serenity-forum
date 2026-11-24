import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { ActivatedRoute, ParamMap, Router, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject } from 'rxjs';

import { AuthStore } from '../../core/auth-store';
import { NotificationStreamService } from '../../core/notification-stream.service';
import { ConfirmService } from '../../core/confirm.service';
import { FeedbackService } from '../../core/feedback.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { MemberCard, MemberProfile, ProfilePost, SelfUser } from '../../core/models/api.models';
import { ProfileComponent } from './profile.component';
import { ProfileWallComponent } from './profile-wall.component';
import { ActionLayoutService } from '../../shared/responsive-actions/action-layout.service';

function card(username: string, extra: Partial<MemberCard> = {}): MemberCard {
  return {
    username,
    role: 'MEMBER',
    title: '',
    trophyPoints: 0,
    postCount: 0,
    likesReceived: 0,
    staff: false,
    online: false,
    createdAt: '2026-01-01T00:00:00Z',
    banned: false,
    mutedUntil: null,
    lastSeenAt: null,
    ...extra,
  };
}

const SELF = card('nube_tinta', {
  title: 'Voz amable',
  postCount: 34,
  createdAt: '2020-06-08T00:00:00Z',
});

function profile(over: Partial<MemberProfile> = {}): MemberProfile {
  return {
    member: SELF,
    bio: 'Escribo para ordenarme.',
    location: null,
    trophies: [],
    recentThreads: [],
    recentPosts: [],
    followersCount: 2,
    followingCount: 1,
    viewerFollows: false,
    viewerIgnores: false,
    birthdayToday: false,
    birthDate: null,
    birthday: null,
    coverStyle: 'AURORA',
    viewerCanIgnore: false,
    viewerCanReport: true,
    gender: null,
    age: null,
    status: null,
    followsYou: false,
    lastSection: null,
    warningPoints: null,
    signature: null,
    threadCount: 0,
    ...over,
  };
}

function wallPost(id: number, body: string): ProfilePost {
  return {
    id,
    author: card('apuntes_y_cafe'),
    body,
    likeCount: 0,
    likedByMe: false,
    likesUsernames: [],
    comments: [],
    createdAt: '2026-09-10T10:00:00Z',
  };
}

describe('ProfileComponent', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<ProfileComponent>;
  let confirmPrompts: { title: string; message?: string }[];
  let queryParams: BehaviorSubject<ParamMap>;
  let memberParams: BehaviorSubject<ParamMap>;
  const expanded = signal(false);

  beforeEach(async () => {
    sessionStorage.removeItem('serenity.session');
    expanded.set(false);
    confirmPrompts = [];
    queryParams = new BehaviorSubject(convertToParamMap({}));
    memberParams = new BehaviorSubject(convertToParamMap({ username: 'nube_tinta' }));
    await TestBed.configureTestingModule({
      imports: [ProfileComponent, HttpClientTestingModule],
      providers: [
        provideRouter([]),
        { provide: NotificationStreamService, useValue: { sync: () => undefined, close: () => undefined } },
        { provide: ActionLayoutService, useValue: { expanded, onBeforeChange: () => () => undefined } },
        { provide: ActivatedRoute, useValue: {
          paramMap: memberParams.asObservable(),
          queryParamMap: queryParams.asObservable(),
          snapshot: { get queryParamMap() { return queryParams.value; } },
        } },
        {
          provide: ConfirmService,
          useValue: {
            current: () => null,
            settle: () => undefined,
            confirm: (request: { title: string; message?: string }) => {
              confirmPrompts.push(request);
              return Promise.resolve(true);
            },
          },
        },
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => { http.verify(); sessionStorage.removeItem('serenity.session'); });

  // A test identity must be a real signed-in session, not an unauthenticated user update.
  const setUser = (user: SelfUser): void => {
    TestBed.inject(AuthStore).applyResponse({ token: 'profile-test-session', user: { ...user, id: 1 } });
  };

  const pageOf = (cards: MemberCard[], totalElements = cards.length) =>
    ({ items: cards, page: 0, size: cards.length || 9, totalElements, totalPages: totalElements ? 1 : 0 });
  const followersRequest = () => http.expectOne((r) => r.url === '/api/members/nube_tinta/followers');

  const create = (payload: MemberProfile = profile()): ProfileComponent => {
    fixture = TestBed.createComponent(ProfileComponent);
    fixture.detectChanges();
    http.expectOne('/api/members/nube_tinta').flush(payload);
    followersRequest().flush(pageOf([card('apuntes_y_cafe'), card('admin', { role: 'ADMIN', staff: true })]));
    fixture.detectChanges();
    // The wall is a child of the profile: it asks for its posts once the member is on screen.
    http.expectOne('/api/members/nube_tinta/wall?page=0&size=10').flush({
      items: [wallPost(1, '¡Qué bonito escribes!')],
      page: 0, size: 10, totalElements: 1, totalPages: 1,
    });
    fixture.detectChanges();
    return fixture.componentInstance;
  };

  /** The wall the page renders inside the «muro» tab; its state lives in the child. */
  const wall = (): ProfileWallComponent =>
    fixture.debugElement.query(By.directive(ProfileWallComponent)).componentInstance;

  it('las acciones de muro de un invitado van al login sin enviar nada ni mostrar errores', () => {
    create();
    const auth = TestBed.inject(AuthStore);
    jest.spyOn(auth, 'isAuthenticated').mockReturnValue(false);
    const redirect = jest.spyOn(auth, 'redirectGuestToLogin').mockImplementation(() => undefined);
    const feedback = TestBed.inject(FeedbackService);
    const error = jest.spyOn(feedback, 'error');
    const post = wall().posts()[0];
    const comment = { id: 23, author: card('otra'), body: 'Hola', likeCount: 0, likedByMe: false,
      likesUsernames: [], createdAt: '2026-09-10T10:00:00Z' };

    wall().like(post);
    wall().likeComment(post, comment);
    wall().openComment(post);

    expect(redirect).toHaveBeenCalledTimes(3);
    expect(wall().commentingOn()).toBeNull();
    http.expectNone((request) => request.method !== 'GET');
    expect(error).not.toHaveBeenCalled();
  });

  it('el enlace para escribir en el muro conserva el perfil, la consulta y el ancla al iniciar sesión', () => {
    jest.spyOn(TestBed.inject(AuthStore), 'isAuthenticated').mockReturnValue(false);
    jest.spyOn(TestBed.inject(Router), 'url', 'get').mockReturnValue('/miembros/nube_tinta?tab=muro#profile-wall');
    create();
    const link = fixture.nativeElement.querySelector('.wall-card .card-body.muted a') as HTMLAnchorElement;
    const href = new URL(link.href, 'http://localhost');
    expect(href.pathname).toBe('/login');
    expect(href.searchParams.get('returnUrl')).toBe('/miembros/nube_tinta?tab=muro#profile-wall');
    http.expectNone((request) => request.method !== 'GET');
  });

  it('abre el muro al llegar un aviso en el mismo perfil, aunque estuviera otra pestaña abierta', () => {
    const component = create();
    queryParams.next(convertToParamMap({ tab: 'info' }));
    expect(component.tab()).toBe('info');
    queryParams.next(convertToParamMap({}));
    expect(component.tab()).toBe('muro');
    queryParams.next(convertToParamMap({ tab: 'actividad' }));
    expect(component.tab()).toBe('actividad');
    fixture.destroy();
    queryParams.next(convertToParamMap({ tab: 'muro' }));
    expect(component.tab()).toBe('actividad');
  });

  it('renders the member headline and the wall posts', () => {
    create();
    const page = fixture.nativeElement as HTMLElement;
    expect(page.textContent).toContain('nube_tinta');
    expect(page.textContent).toContain('Voz amable');
    expect(page.textContent).toContain('¡Qué bonito escribes!');
  });

  it('el cumpleaños se escribe con el día-mes y la edad que manda la API, sin derivar el año', () => {
    const component = create({ ...profile(), birthday: '--02-29', age: 32, birthDate: null });
    expect(component.hasBirthday()).toBe(true);
    expect(component.birthdayLabel()).toBe('29 de febrero · 32 años');
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('29 de febrero · 32 años');

    // Sin edad (oculta por el miembro) queda solo el día; sin día-mes, nada.
    component.retry();
    http.expectOne('/api/members/nube_tinta').flush(profile({ birthday: '--10-17', age: null }));
    followersRequest().flush(pageOf([]));
    expect(component.birthdayLabel()).toBe('17 de octubre');
    component.retry();
    http.expectOne('/api/members/nube_tinta').flush(profile({ birthday: null, age: null }));
    followersRequest().flush(pageOf([]));
    expect(component.hasBirthday()).toBe(false);
    expect(component.birthdayLabel()).toBe('');
  });

  it('un fallo del servidor no es «no encontrado»: aviso con «Reintentar» que repite la carga (U-72)', () => {
    const errors: string[] = [];
    jest.spyOn(TestBed.inject(FeedbackService), 'error').mockImplementation((message: string) => { errors.push(message); });
    fixture = TestBed.createComponent(ProfileComponent);
    fixture.detectChanges();
    http.expectOne('/api/members/nube_tinta').flush('caído', { status: 503, statusText: 'Service Unavailable' });
    followersRequest().flush(pageOf([]));
    fixture.detectChanges();

    const component = fixture.componentInstance;
    expect(component.notFound()).toBe(false);
    expect(component.failed()).toBe(true);
    expect(errors).toEqual(['No pudimos cargar el perfil.']);
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('app-load-error h1')?.textContent).toContain('No pudimos cargar el perfil');
    expect(el.textContent).not.toContain('Miembro no encontrado');

    (el.querySelector('app-load-error button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(component.failed()).toBe(false);
    http.expectOne('/api/members/nube_tinta').flush('caído', { status: 503, statusText: 'Service Unavailable' });
    followersRequest().flush(pageOf([]));
  });

  it('shows the not-found state when the member does not exist', () => {
    fixture = TestBed.createComponent(ProfileComponent);
    fixture.detectChanges();
    http.expectOne('/api/members/nube_tinta').flush('no existe', { status: 404, statusText: 'Not Found' });
    followersRequest().flush(pageOf([]));
    fixture.detectChanges();

    const component = fixture.componentInstance;
    expect(component.notFound()).toBe(true);
    http.expectNone('/api/members/nube_tinta/wall?page=0&size=10'); // sin miembro no hay muro que pedir
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Miembro no encontrado');
  });

  it('keeps the followers preview to a maximum of nine avatars', () => {
    fixture = TestBed.createComponent(ProfileComponent);
    fixture.detectChanges();
    const many = Array.from({ length: 12 }, (_, i) => card('miembro_' + i));
    http.expectOne('/api/members/nube_tinta').flush(profile());
    const preview = followersRequest();
    expect(preview.request.params.get('size')).toBe('9'); // asks for nine, not for everybody (S-104)
    preview.flush(pageOf(many.slice(0, 9), 12));
    fixture.detectChanges();
    http.expectOne('/api/members/nube_tinta/wall?page=0&size=10')
      .flush({ items: [], page: 0, size: 10, totalElements: 0, totalPages: 0 });

    expect(fixture.componentInstance.followersPreview().length).toBe(9);
  });

  it('"load more" appends the next wall page and marks the wall complete', () => {
    create();
    wall().load(false);
    http.expectOne('/api/members/nube_tinta/wall?page=1&size=10').flush({
      items: [wallPost(2, '¡Y esta firma nueva!')],
      page: 1, size: 10, totalElements: 2, totalPages: 2,
    });

    expect(wall().posts().map((entry) => entry.id)).toEqual([1, 2]);
    expect(wall().complete()).toBe(true);
  });

  it('al eliminar un mensaje del muro se anuncia y el foco va al siguiente o al propio muro (U-66)', async () => {
    jest.useFakeTimers();
    setUser({ username: 'apuntes_y_cafe', role: 'MEMBER' } as SelfUser);
    create();
    wall().load(false);
    http.expectOne('/api/members/nube_tinta/wall?page=1&size=10').flush({
      items: [wallPost(2, 'Segundo mensaje')],
      page: 1, size: 10, totalElements: 2, totalPages: 2,
    });
    fixture.detectChanges();
    document.body.appendChild(fixture.nativeElement);
    const successes: string[] = [];
    jest.spyOn(TestBed.inject(FeedbackService), 'success').mockImplementation((message: string) => { successes.push(message); });

    const first = wall().posts()[0];
    const removal = wall().remove(first);
    await Promise.resolve();
    http.expectOne(`/api/profile-posts/${first.publicKey || first.id}`).flush(null);
    await removal;
    fixture.detectChanges();
    jest.advanceTimersByTime(100);
    expect(successes).toEqual(['Publicación eliminada.']);
    expect(wall().posts().map((entry) => entry.id)).toEqual([2]);
    expect(document.activeElement?.id).toBe('wall-post-2');

    const last = wall().posts()[0];
    const secondRemoval = wall().remove(last);
    await Promise.resolve();
    http.expectOne(`/api/profile-posts/${last.publicKey || last.id}`).flush(null);
    await secondRemoval;
    fixture.detectChanges();
    jest.advanceTimersByTime(100);
    expect(document.activeElement?.id).toBe('profile-wall');
    fixture.nativeElement.remove();
    jest.useRealTimers();
  });

  it('la presencia oculta se dice, no se deja un «visto» vacío', () => {
    create(profile({ member: card('nube_tinta', { online: false, lastSeenAt: null }) }));
    const text = (fixture.nativeElement as HTMLElement).textContent!;

    expect(text).toContain('Prefiere no mostrar cuándo se conecta');
    expect(text).not.toMatch(/Fue visto por última vez:\s*$/m);
    expect(text).toContain('Oculta');
  });

  it('la sección «viendo …» se traduce al mostrarla: el servidor guarda la clave en español', async () => {
    const i18n = TestBed.inject(I18nService);
    await i18n.set('en');
    create(profile({ member: card('nube_tinta', { online: true }), lastSection: 'un perfil de miembro' }));
    const text = (fixture.nativeElement as HTMLElement).textContent!;

    expect(text).toContain('viewing a member profile');
    expect(text).not.toContain('un perfil de miembro');
    await i18n.set('es');
  });

  it('el avatar va en la portada, junto al nombre, y no hay una segunda copia grande en la lateral', () => {
    create(profile({ member: card('nube_tinta') }));
    const page = fixture.nativeElement as HTMLElement;

    expect(page.querySelector('.cover-main .cover-avatar app-avatar')).not.toBeNull();
    expect(page.querySelector('.member-side .avatar-block')).toBeNull();
  });

  it('los puntos de advertencia solo se pintan cuando la API los entrega', () => {
    create(profile({ warningPoints: null }));
    expect((fixture.nativeElement as HTMLElement).textContent).not.toContain('Puntos de advertencia');

    // Al miembro y al staff la API sí se los entrega, aunque sean cero.
    fixture.destroy();
    fixture = TestBed.createComponent(ProfileComponent);
    fixture.detectChanges();
    http.expectOne('/api/members/nube_tinta').flush(profile({ warningPoints: 0 }));
    followersRequest().flush(pageOf([]));
    fixture.detectChanges();
    http.expectOne('/api/members/nube_tinta/wall?page=0&size=10')
      .flush({ items: [], page: 0, size: 10, totalElements: 0, totalPages: 0 });
    fixture.detectChanges();
    const row = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('.side-stats div'))
      .find((entry) => entry.textContent!.includes('Puntos de advertencia'));
    expect(row!.querySelector('dd')!.textContent!.trim()).toBe('0');
    expect(row!.querySelector('dd')!.classList.contains('warn-points')).toBe(false);
  });

  it('el bloque de rango enlaza al directorio acotado al peldaño del miembro, o al equipo', () => {
    create(profile({ member: { ...SELF, title: 'Miembro conocido', trophyPoints: 60 } }));
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.rank-block')!.classList).toContain('tint-rank--known');
    expect(root.querySelector<HTMLAnchorElement>('.rank-peers')!.getAttribute('href')).toBe('/miembros?rango=known');

    create(profile({ member: { ...SELF, staff: true, role: 'STAFF' } }));
    expect((fixture.nativeElement as HTMLElement).querySelector<HTMLAnchorElement>('.rank-peers')!.getAttribute('href'))
      .toBe('/miembros?rango=team');
  });

  it('«Actividad reciente» es una línea de tiempo agrupada por día, con verbo, hora y extracto (B-98)', () => {
    const today = new Date();
    const yesterday = new Date(today.getTime() - 86400000);
    const component = create(profile({
      recentThreads: [{ id: 7, publicKey: 'k7', title: 'Respirar antes de dormir', categorySlug: 'sueno',
        categoryName: 'Sueño', replyCount: 2, createdAt: yesterday.toISOString() }],
      recentPosts: [{ id: 11, threadId: 9, threadKey: 'k9', threadTitle: 'Primer día sin café',
        excerpt: 'Yo también lo intenté…', createdAt: today.toISOString() }],
    }));
    component.openTab('actividad');
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;

    const days = root.querySelectorAll('.timeline-day');
    expect(days).toHaveLength(2);
    expect(days[0].querySelector('.timeline-date')!.textContent).toBe('Hoy');
    expect(days[1].querySelector('.timeline-date')!.textContent).toBe('Ayer');

    const post = days[0].querySelector('.timeline-item')!;
    expect(post.classList).toContain('is-post');
    expect(post.querySelector('.timeline-verb')!.textContent).toContain('Respondió en');
    expect(post.querySelector('.timeline-time')!.textContent).toMatch(/^\d{2}:\d{2}$/);
    expect(post.querySelector<HTMLAnchorElement>('.timeline-title')!.getAttribute('href')).toBe('/t/k9');
    expect(post.querySelector('.timeline-excerpt')!.textContent).toContain('Yo también');

    const thread = days[1].querySelector('.timeline-item')!;
    expect(thread.classList).toContain('is-thread');
    expect(thread.querySelector('.timeline-verb')!.textContent).toContain('Abrió un hilo en Sueño');
    expect(thread.querySelector('.timeline-excerpt')).toBeNull();

    // «Publicaciones» reuses the items without day headings, and finally shows when each post was written.
    component.openTab('mensajes');
    fixture.detectChanges();
    const threads = root.querySelectorAll('.timeline--flat .timeline-item');
    expect(threads).toHaveLength(1);
    expect(threads[0].querySelector('.timeline-meta')!.textContent).toContain('2 respuestas');
    component.activityFilter.set('mensajes');
    fixture.detectChanges();
    const posts = root.querySelectorAll('.timeline--flat .timeline-item.is-post');
    expect(posts).toHaveLength(1);
    expect(posts[0].querySelector('.timeline-time')!.textContent).toMatch(/^Hoy a las \d{2}:\d{2}$/);
    expect(root.querySelector('.timeline-date')).toBeNull();
  });

  it('«Mensajes» pagina el historial completo: la vista previa cede a las páginas reales (B-111)', () => {
    const thread = (id: number) => ({ id, publicKey: 'k' + id, title: 'Hilo ' + id, categorySlug: 'sueno',
      categoryName: 'Sueño', replyCount: 0, createdAt: '2026-10-0' + (id % 9 + 1) + 'T10:00:00Z' });
    const component = create(profile({ recentThreads: [thread(1), thread(2)], threadCount: 23 }));
    component.openTab('mensajes');
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;

    // Two on screen out of 23: the counter and the button say so before any request.
    expect(root.querySelector('.filter-chip.active')!.textContent).toContain('Hilos (23)');
    expect(root.querySelectorAll('.timeline--flat .timeline-item')).toHaveLength(2);
    expect(root.querySelector('.history-count')!.textContent).toContain('Mostrando 2 de 23');
    const more = root.querySelector<HTMLButtonElement>('.history-more')!;
    expect(more.textContent).toContain('Cargar más');

    more.click();
    fixture.detectChanges();
    http.expectOne('/api/members/nube_tinta/threads?page=0&size=20').flush({
      items: Array.from({ length: 20 }, (_, i) => thread(i + 1)), page: 0, size: 20, totalElements: 23, totalPages: 2,
    });
    fixture.detectChanges();
    expect(root.querySelectorAll('.timeline--flat .timeline-item')).toHaveLength(20);
    expect(root.querySelector('.history-count')!.textContent).toContain('Mostrando 20 de 23');

    root.querySelector<HTMLButtonElement>('.history-more')!.click();
    http.expectOne('/api/members/nube_tinta/threads?page=1&size=20').flush({
      items: [thread(21), thread(22), thread(23)], page: 1, size: 20, totalElements: 23, totalPages: 2,
    });
    fixture.detectChanges();
    expect(root.querySelectorAll('.timeline--flat .timeline-item')).toHaveLength(23);
    // Everything is on screen: the button goes, the search shortcut stays.
    expect(root.querySelector('.history-more')).toBeNull();
    expect(root.querySelector('.history-footer .btn-ghost')!.textContent).toContain('Ver todo su contenido');
  });

  it('«Actividad reciente» crece con las mismas páginas: un «Cargar más» pide hilos y mensajes a la vez (B-111)', () => {
    const component = create(profile({
      recentThreads: [{ id: 7, publicKey: 'k7', title: 'Respirar antes de dormir', categorySlug: 'sueno',
        categoryName: 'Sueño', replyCount: 2, createdAt: '2026-10-20T10:00:00Z' }],
      recentPosts: [{ id: 11, threadId: 9, threadKey: 'k9', threadTitle: 'Primer día sin café',
        excerpt: 'Yo también lo intenté…', createdAt: '2026-10-21T10:00:00Z' }],
      threadCount: 2, member: { ...profile().member, postCount: 1 },
    }));
    component.openTab('actividad');
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelectorAll('.timeline-item')).toHaveLength(2);

    // Only the threads have more: one request, not two.
    root.querySelector<HTMLButtonElement>('.history-more')!.click();
    http.expectOne('/api/members/nube_tinta/threads?page=0&size=20').flush({
      items: [
        { id: 7, publicKey: 'k7', title: 'Respirar antes de dormir', categorySlug: 'sueno', categoryName: 'Sueño', replyCount: 2, createdAt: '2026-10-20T10:00:00Z' },
        { id: 3, publicKey: 'k3', title: 'Mi primer hilo', categorySlug: 'sueno', categoryName: 'Sueño', replyCount: 0, createdAt: '2026-09-01T10:00:00Z' },
      ], page: 0, size: 20, totalElements: 2, totalPages: 1,
    });
    http.expectNone('/api/members/nube_tinta/posts?page=0&size=20');
    fixture.detectChanges();
    const items = root.querySelectorAll('.timeline-item');
    expect(items).toHaveLength(3);
    expect(items[2].querySelector('.timeline-title')!.textContent).toContain('Mi primer hilo');
    expect(root.querySelector('.history-more')).toBeNull();
  });

  it('los trofeos del miembro se ven en la barra lateral', () => {
    create(profile({ trophies: [
      { code: 'FIRST_POST', title: 'Primer mensaje', points: 1, awardedAt: '2026-01-02T00:00:00Z' },
      { code: 'HUNDRED_LIKES', title: 'Cien gracias', points: 20, awardedAt: '2026-05-02T00:00:00Z' },
    ] }));
    const block = (fixture.nativeElement as HTMLElement).querySelector('.trophy-block')!;

    expect(block.querySelectorAll('.trophy-list li').length).toBe(2);
    expect(block.textContent).toContain('Cien gracias');
    expect(block.querySelector('.show-all')!.textContent!.trim()).toBe('2');
  });

  it('el dueño del muro puede eliminar lo que otros le escriben pero no editarlo; «Me gusta» va a la derecha junto a «Comentar» (S-95, U-82)', async () => {
    // nube_tinta looks at their own wall; the post was written by apuntes_y_cafe.
    setUser({ username: 'nube_tinta', role: 'MEMBER' } as SelfUser);
    create();
    const root = fixture.nativeElement as HTMLElement;
    const post = wallPost(1, '¡Qué bonito escribes!');
    expect(wall().canDelete(post)).toBe(true);
    expect(wall().canEdit(post)).toBe(false);
    expect(wall().canReport(post)).toBe(true);

    const foot = root.querySelector('.wall-post .wall-foot') as HTMLElement;
    const left = foot.querySelector('.foot-left') as HTMLElement;
    const right = foot.querySelector('.foot-right') as HTMLElement;
    const labels = (zone: HTMLElement) => Array.from(zone.querySelectorAll('button')).map((b) => b.textContent!.trim());
    expect(labels(left)).toEqual(['Eliminar', 'Denunciar']);
    expect(labels(right)).toEqual(['Me gusta', 'Comentar']);

    // Taking down somebody else's words names their author in the confirmation.
    await wall().remove(post);
    expect(confirmPrompts.at(-1)!.message).toContain('La escribió apuntes_y_cafe en tu muro');
    http.expectOne('/api/profile-posts/1').flush(null, { status: 204, statusText: 'No Content' });

    // Somebody else's wall: only your own words can be removed.
    setUser({ username: 'paso_a_paso', role: 'MEMBER' } as SelfUser);
    expect(wall().canDelete(post)).toBe(false);
    expect(wall().canDelete({ ...wallPost(2, 'mío'), author: card('paso_a_paso') })).toBe(true);
  });

  it('el menú de moderación devuelve el foco a su botón al cerrarse y el diálogo de aviso lo hereda como origen', () => {
    setUser({ username: 'EquipoSerenidad', role: 'STAFF' } as SelfUser);
    const component = create();
    http.expectOne('/api/moderation/users/nube_tinta/notes').flush([]);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const strip = root.querySelector('.mod-strip-btn') as HTMLButtonElement;

    // Abrir, bajar al primer elemento y Escape: el foco vuelve al botón, no a <body>.
    strip.click();
    http.expectNone('/api/moderation/users/nube_tinta/history');
    fixture.detectChanges();
    const first = root.querySelector('.mod-menu button') as HTMLButtonElement;
    first.focus();
    component.onEscape();
    fixture.detectChanges();
    expect(root.querySelector('.mod-menu')).toBeNull();
    expect(document.activeElement).toBe(strip);

    // «Avisar» destruye el elemento pulsado: el diálogo registra al botón del menú como origen
    // y, al cerrarse, el foco vuelve ahí.
    strip.click();
    http.expectNone('/api/moderation/users/nube_tinta/history');
    fixture.detectChanges();
    const avisar = Array.from(root.querySelectorAll<HTMLButtonElement>('.mod-menu button'))
      .find((b) => b.textContent!.trim() === 'Avisar')!;
    avisar.focus();
    avisar.click();
    fixture.detectChanges();
    expect(component.warnDialogOpen()).toBe(true);
    expect(root.querySelector('.warn-dialog')).not.toBeNull();
    (root.querySelector('.warn-dialog textarea, .warn-dialog input, .warn-dialog button') as HTMLElement).focus();
    component.onEscape();
    fixture.detectChanges();
    expect(root.querySelector('.warn-dialog')).toBeNull();
    expect(document.activeElement).toBe(strip);
  });

  it('muestra solo las herramientas que corresponden a un delegado, sin consultas prohibidas', () => {
    setUser({ username: 'delegado', role: 'MEMBER', permissions: ['moderation.bans'] } as SelfUser);
    const component = create();
    expect(component.canManage()).toBe(true);
    (fixture.nativeElement.querySelector('.mod-strip-btn') as HTMLButtonElement).click();
    fixture.detectChanges();
    const menu = fixture.nativeElement.querySelector('.mod-menu') as HTMLElement;
    expect(menu.textContent).toContain('Suspender cuenta');
    expect(menu.textContent).toContain('Silenciar');
    expect(menu.querySelector('.mute-chip')?.getAttribute('aria-label')).toBe('Silenciar 1 hora');
    expect(menu.textContent).not.toContain('Avisar');
    expect(menu.textContent).not.toContain('Aislar');
    expect(menu.textContent).not.toContain('Historial de moderación');
    expect(fixture.nativeElement.querySelector('app-staff-notes')).toBeNull();
    http.expectNone('/api/moderation/users/nube_tinta/history');
    http.expectNone('/api/moderation/users/nube_tinta/notes');
  });

  it('en ancho enseña solo herramientas autorizadas y no carga historiales sin pedirlos', () => {
    expanded.set(true);
    setUser({ username: 'delegado', role: 'MEMBER', permissions: ['moderation.warnings'] } as SelfUser);
    create();
    // Las notas ya tenían su propio panel autorizado y se cargan por separado.
    http.expectOne('/api/moderation/users/nube_tinta/notes').flush([]);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.mod-strip-btn')).toBeNull();
    const tools = root.querySelector('.mod-menu.actions-direct')!;
    expect(tools.textContent).toContain('Avisar');
    expect(tools.textContent).toContain('Historial de avisos');
    expect(tools.textContent).not.toContain('Suspender');
    expect(tools.textContent).not.toContain('Aislar');
    expect(root.querySelectorAll('.content-actions.actions-direct [data-action]')).toHaveLength(3);
    expect(root.querySelector('.content-menu-btn')).toBeNull();
    http.expectNone('/api/moderation/users/nube_tinta/warnings');
    http.expectNone('/api/moderation/users/nube_tinta/history');
  });

  it('evita ofrecer sanciones sobre miembros del equipo a quien no es administrador', () => {
    setUser({ username: 'delegado', role: 'MEMBER', permissions: ['moderation.bans'] } as SelfUser);
    const component = create(profile({ member: card('nube_tinta', { role: 'STAFF', staff: true }) }));
    expect(component.canSanctionTarget()).toBe(false);
    expect(component.canManage()).toBe(false);
    expect(fixture.nativeElement.querySelector('.mod-strip')).toBeNull();
  });

  it('el historial se pide al abrir el panel, informa del fallo y se puede reintentar', () => {
    setUser({ username: 'delegado', role: 'MEMBER', permissions: ['moderation.audit'] } as SelfUser);
    const component = create();
    component.toggleModMenu(); fixture.detectChanges();
    http.expectNone('/api/moderation/users/nube_tinta/history');
    component.toggleStaffPanel(); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.staff-panel')?.textContent).toContain('Cargando');
    http.expectOne('/api/moderation/users/nube_tinta/history').flush('error', { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    const panel: HTMLElement = fixture.nativeElement.querySelector('.staff-panel');
    expect(panel.textContent).toContain('No se pudo cargar el historial');
    expect(panel.textContent).not.toContain('Sin actuaciones registradas');
    expect(panel.querySelector('select')).toBeNull();
    (Array.from(panel.querySelectorAll('button')).find((b) => b.textContent?.includes('Reintentar')) as HTMLButtonElement).click();
    http.expectOne('/api/moderation/users/nube_tinta/history').flush([]);
    fixture.detectChanges();
    expect(panel.textContent).toContain('Sin actuaciones registradas');
  });

  it('cuentas relacionadas muestra errores y describe correctamente los accesos compartidos', () => {
    setUser({ username: 'admin', role: 'ADMIN' } as SelfUser);
    const component = create();
    http.expectOne('/api/moderation/users/nube_tinta/notes').flush([]);
    component.toggleStaffPanel();
    http.expectOne('/api/moderation/users/nube_tinta/history').flush([]);
    component.loadRelated();
    http.expectOne('/api/moderation/related/nube_tinta').flush('error', { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    let panel = fixture.nativeElement.querySelector('.staff-panel') as HTMLElement;
    expect(panel.textContent).toContain('No se pudieron comprobar las cuentas relacionadas');
    expect(panel.textContent).not.toContain('Sin coincidencias de acceso compartido');
    component.loadRelated();
    http.expectOne('/api/moderation/related/nube_tinta').flush([
      { member: card('otra_cuenta'), sharesLastAddress: false, sharedAccesses: 2 },
    ]);
    fixture.detectChanges();
    panel = fixture.nativeElement.querySelector('.staff-panel');
    expect(panel.textContent).toContain('2 accesos compartidos');
    expect(panel.textContent).not.toContain('mismo último acceso');
  });

  it('al cambiar de perfil oculta el anterior e ignora respuestas tardías de cuentas relacionadas', () => {
    setUser({ username: 'admin', role: 'ADMIN' } as SelfUser);
    const component = create();
    http.expectOne('/api/moderation/users/nube_tinta/notes').flush([]);
    component.loadRelated();
    const old = http.expectOne('/api/moderation/related/nube_tinta');
    memberParams.next(convertToParamMap({ username: 'piano_y_lluvia' }));
    fixture.detectChanges();
    expect(component.profile()).toBeNull();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Cargando perfil');
    expect(old.cancelled).toBe(true);
    expect(component.related()).toBeNull();
    http.expectOne('/api/members/piano_y_lluvia').flush(profile({ member: card('piano_y_lluvia') }));
    http.expectOne((r) => r.url === '/api/members/piano_y_lluvia/followers').flush(pageOf([]));
    fixture.detectChanges();
    http.expectOne('/api/members/piano_y_lluvia/wall?page=0&size=10').flush(pageOf([]));
    http.expectOne('/api/moderation/users/piano_y_lluvia/notes').flush([]);
    fixture.detectChanges();
    expect(component.profile()?.member.username).toBe('piano_y_lluvia');
    expect((fixture.nativeElement as HTMLElement).textContent).not.toContain('cuenta_anterior');
  });

  it('no pinta un perfil anterior que responde después de navegar a otro miembro', () => {
    fixture = TestBed.createComponent(ProfileComponent);
    fixture.detectChanges();
    const old = http.expectOne('/api/members/nube_tinta');
    const oldFollowers = followersRequest();
    memberParams.next(convertToParamMap({ username: 'piano_y_lluvia' }));
    fixture.detectChanges();
    expect(old.cancelled).toBe(true);
    expect(oldFollowers.cancelled).toBe(true);
    expect(fixture.componentInstance.profile()).toBeNull();
    expect(fixture.componentInstance.followersPreview()).toEqual([]);
    http.expectOne('/api/members/piano_y_lluvia').flush(profile({ member: card('piano_y_lluvia') }));
    http.expectOne((r) => r.url === '/api/members/piano_y_lluvia/followers').flush(pageOf([]));
    fixture.detectChanges();
    http.expectOne('/api/members/piano_y_lluvia/wall?page=0&size=10').flush(pageOf([]));
    fixture.detectChanges();
    expect(fixture.componentInstance.profile()?.member.username).toBe('piano_y_lluvia');
  });

  it.each([
    ['aislar', (component: ProfileComponent) => component.isolate()],
    ['retirar aislamiento', (component: ProfileComponent) => component.liftIsolation('tercero')],
    ['avisar', (component: ProfileComponent) => component.sendWarn({ reason: 'Motivo válido', points: 1 })],
    ['silenciar', (component: ProfileComponent) => component.mute()],
    ['levantar silencio', (component: ProfileComponent) => component.unmute()],
    ['suspender', (component: ProfileComponent) => component.ban()],
    ['cambiar rol', (component: ProfileComponent) => component.changeRole()],
  ])('cancela «%s» si el perfil cambia mientras se confirma', async (_label, action) => {
    setUser({ username: 'admin', role: 'ADMIN' } as SelfUser);
    const component = create();
    http.expectOne('/api/moderation/users/nube_tinta/notes').flush([]);
    let finish!: (value: boolean) => void;
    const confirm = jest.spyOn(TestBed.inject(ConfirmService), 'confirm')
      .mockReturnValue(new Promise<boolean>((resolve) => { finish = resolve; }));
    component.isolateTarget.set('tercero');
    component.staffReason.set('Motivo de la persona anterior');
    component.warnDialogOpen.set(true);
    component.banDialogOpen.set(true);
    const result = action(component);
    expect(confirm).toHaveBeenCalledTimes(1);
    memberParams.next(convertToParamMap({ username: 'piano_y_lluvia' }));
    fixture.detectChanges();
    expect(component.warnDialogOpen()).toBe(false);
    expect(component.banDialogOpen()).toBe(false);
    expect(component.staffReason()).toBe('');
    http.expectOne('/api/members/piano_y_lluvia').flush(profile({ member: card('piano_y_lluvia') }));
    http.expectOne((r) => r.url === '/api/members/piano_y_lluvia/followers').flush(pageOf([]));
    fixture.detectChanges();
    http.expectOne('/api/members/piano_y_lluvia/wall?page=0&size=10').flush(pageOf([]));
    http.expectOne('/api/moderation/users/piano_y_lluvia/notes').flush([]);
    finish(true);
    await result;
    http.expectNone((request) => request.method !== 'GET');
  });

  it('al salir de un perfil invalida una confirmación que todavía no ha respondido', async () => {
    setUser({ username: 'admin', role: 'ADMIN' } as SelfUser);
    const component = create();
    http.expectOne('/api/moderation/users/nube_tinta/notes').flush([]);
    let finish!: (value: boolean) => void;
    jest.spyOn(TestBed.inject(ConfirmService), 'confirm')
      .mockReturnValue(new Promise<boolean>((resolve) => { finish = resolve; }));
    const action = component.mute();
    fixture.destroy();
    finish(true);
    await action;
    http.expectNone((request) => request.method !== 'GET');
  });

  it('una acción que termina tarde no recarga ni altera el perfil nuevo', async () => {
    setUser({ username: 'admin', role: 'ADMIN' } as SelfUser);
    const component = create();
    http.expectOne('/api/moderation/users/nube_tinta/notes').flush([]);
    await component.mute();
    const oldAction = http.expectOne('/api/moderation/users/nube_tinta/mute');
    memberParams.next(convertToParamMap({ username: 'piano_y_lluvia' }));
    fixture.detectChanges();
    http.expectOne('/api/members/piano_y_lluvia').flush(profile({ member: card('piano_y_lluvia') }));
    http.expectOne((r) => r.url === '/api/members/piano_y_lluvia/followers').flush(pageOf([]));
    fixture.detectChanges();
    http.expectOne('/api/members/piano_y_lluvia/wall?page=0&size=10').flush(pageOf([]));
    http.expectOne('/api/moderation/users/piano_y_lluvia/notes').flush([]);
    component.staffReason.set('Motivo nuevo');
    oldAction.flush({});
    expect(component.staffReason()).toBe('Motivo nuevo');
    http.expectNone('/api/moderation/users/piano_y_lluvia/history');
    http.expectNone('/api/members/piano_y_lluvia');
  });

  it('los desplegables de avisos y aislamientos no inventan ceros y permiten reintentar', () => {
    setUser({ username: 'delegado', role: 'MEMBER',
      permissions: ['moderation.warnings', 'moderation.isolation'] } as SelfUser);
    const component = create();
    http.expectOne('/api/moderation/users/nube_tinta/notes').flush([]);
    component.toggleModMenu(); fixture.detectChanges();
    const menu: HTMLElement = fixture.nativeElement.querySelector('.mod-menu');
    expect(menu.textContent).not.toContain('Aislamientos (0)');
    expect(menu.textContent).not.toContain('avisos (0)');
    component.toggleWarnings(); fixture.detectChanges();
    expect(menu.textContent).toContain('Cargando');
    http.expectOne('/api/moderation/users/nube_tinta/warnings').flush('error', { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    expect(menu.textContent).toContain('No se pudieron cargar los avisos');
    component.loadWarnings();
    http.expectOne('/api/moderation/users/nube_tinta/warnings').flush([]);
    fixture.detectChanges();
    expect(menu.textContent).toContain('No hay avisos registrados');
    component.toggleIsolations();
    http.expectOne('/api/moderation/users/nube_tinta/isolation').flush([]);
    fixture.detectChanges();
    expect(menu.textContent).toContain('No hay aislamientos activos');
  });

  it('no repite levantar sanciones en el panel de historial y el menú', () => {
    setUser({ username: 'EquipoSerenidad', role: 'STAFF' } as SelfUser);
    const component = create(profile({ member: card('nube_tinta', { banned: true, mutedUntil: '2035-01-01T00:00:00Z' }) }));
    http.expectOne('/api/moderation/users/nube_tinta/notes').flush([]);
    component.toggleStaffPanel();
    http.expectOne('/api/moderation/users/nube_tinta/history').flush([]);
    component.toggleModMenu(); fixture.detectChanges();
    const page: HTMLElement = fixture.nativeElement;
    expect(page.querySelector('.staff-panel')?.textContent).not.toContain('Levantar suspensión');
    expect(page.querySelector('.staff-panel')?.textContent).not.toContain('Quitar silencio');
    expect(page.querySelector('.mod-menu')?.textContent).toContain('Levantar suspensión');
    expect(page.querySelector('.mod-menu')?.textContent).toContain('Quitar silencio');
  });

  it('suspender desde el perfil pide duración y confirma repitiéndola; nunca permanente por defecto', async () => {
    // El staff mira el perfil de otra persona.
    setUser({ username: 'EquipoSerenidad', role: 'STAFF' } as SelfUser);
    const component = create();
    http.expectOne('/api/moderation/users/nube_tinta/notes').flush([]);
    fixture.detectChanges();

    component.openBanDialog();
    fixture.detectChanges();
    expect(component.banDialogOpen()).toBe(true);
    expect(component.banSeconds()).toBe(86400);
    const chips = Array.from((fixture.nativeElement as HTMLElement)
      .querySelectorAll<HTMLButtonElement>('.ban-dialog .choice-chip'));
    expect(chips.map((chip) => chip.textContent!.trim())).toEqual(['1 hora', '24 horas', '7 días', '30 días', 'Permanente']);

    component.staffReason.set('acoso reiterado');
    chips[2].click();
    await component.ban();

    expect(confirmPrompts.at(-1)!.message).toContain('7 días');
    const request = http.expectOne('/api/moderation/users/nube_tinta/ban');
    expect(request.request.body).toEqual({ reason: 'acoso reiterado', durationSeconds: 7 * 86400 });
    request.flush({});
    http.expectOne('/api/moderation/users/nube_tinta/history').flush([]);
    http.expectOne('/api/members/nube_tinta').flush(profile({ member: card('nube_tinta', { banned: true }) }));
    followersRequest().flush(pageOf([]));
    expect(component.banDialogOpen()).toBe(false);
  });

  it('silenciar y levantar el silencio desde el perfil se anuncian (U-67)', async () => {
    setUser({ username: 'EquipoSerenidad', role: 'STAFF' } as SelfUser);
    const component = create();
    http.expectOne('/api/moderation/users/nube_tinta/notes').flush([]);
    fixture.detectChanges();
    const successes: string[] = [];
    jest.spyOn(TestBed.inject(FeedbackService), 'success').mockImplementation((message: string) => { successes.push(message); });

    await component.muteFor(1);
    const mute = http.expectOne('/api/moderation/users/nube_tinta/mute');
    expect(mute.request.body).toEqual({ hours: 1, reason: '' });
    mute.flush({});
    http.expectOne('/api/moderation/users/nube_tinta/history').flush([]);
    http.expectOne('/api/members/nube_tinta').flush(profile({ member: card('nube_tinta', { mutedUntil: '2030-01-01T00:00:00Z' }) }));
    followersRequest().flush(pageOf([]));
    expect(successes).toEqual(['nube_tinta silenciado: 1 h.']);

    await component.unmute();
    http.expectOne('/api/moderation/users/nube_tinta/unmute').flush({});
    http.expectOne('/api/moderation/users/nube_tinta/history').flush([]);
    http.expectOne('/api/members/nube_tinta').flush(profile());
    followersRequest().flush(pageOf([]));
    expect(successes).toEqual(['nube_tinta silenciado: 1 h.', 'Silencio levantado.']);
  });

  it('una edición del muro rechazada por los filtros muestra el motivo del servidor', () => {
    setUser({ username: 'apuntes_y_cafe', role: 'MEMBER' } as SelfUser);
    create();
    const errors: string[] = [];
    jest.spyOn(TestBed.inject(FeedbackService), 'error').mockImplementation((message: string) => { errors.push(message); });
    const post = wall().posts()[0];
    wall().startPostEdit(post);
    wall().editDraft.set('Texto con una expresión vetada');
    wall().savePostEdit(post);
    http.expectOne((request) => request.method === 'PUT' && request.url.startsWith('/api/profile-posts/'))
      .flush({ detail: 'Esa expresión requiere revisión del equipo: reformúlala, por favor.' },
        { status: 400, statusText: 'Bad Request' });
    expect(errors).toEqual(['Esa expresión requiere revisión del equipo: reformúlala, por favor.']);
    expect(wall().editingPostId()).toBe(post.id);
  });

  it('al cambiar de miembro el muro se vacía y se vuelve a pedir', () => {
    create();
    expect(wall().posts().length).toBe(1);

    memberParams.next(convertToParamMap({ username: 'apuntes_y_cafe' }));
    http.expectOne('/api/members/apuntes_y_cafe').flush(profile({ member: card('apuntes_y_cafe') }));
    http.expectOne((r) => r.url === '/api/members/apuntes_y_cafe/followers').flush(pageOf([]));
    fixture.detectChanges();

    expect(wall().posts()).toEqual([]);
    http.expectOne('/api/members/apuntes_y_cafe/wall?page=0&size=10').flush({
      items: [wallPost(9, 'Otro muro.')], page: 0, size: 10, totalElements: 1, totalPages: 1,
    });
    expect(wall().posts().map((entry) => entry.id)).toEqual([9]);
  });

  it('the social dialog walks the list page by page and appends (S-104)', () => {
    const component = create();
    component.openSocial('followers');
    const first = followersRequest();
    expect(first.request.params.get('page')).toBe('0');
    expect(first.request.params.get('size')).toBe('40');
    first.flush({ items: [card('una'), card('dos')], page: 0, size: 2, totalElements: 3, totalPages: 2 });
    expect(component.socialHasMore()).toBe(true);
    expect(component.socialMembers().length).toBe(2);

    component.loadMoreSocial();
    const second = followersRequest();
    expect(second.request.params.get('page')).toBe('1');
    second.flush({ items: [card('tres')], page: 1, size: 2, totalElements: 3, totalPages: 2 });
    expect(component.socialMembers().map((m) => m.username)).toEqual(['una', 'dos', 'tres']);
    expect(component.socialHasMore()).toBe(false);
    component.loadMoreSocial(); // nothing left: no request
  });

  it('the social dialog drops stale entries and shows retry on failure', () => {
    const component = create();
    component.socialMembers.set([card('rancio')]); // contenido de un diálogo anterior
    component.openSocial('followers');

    expect(component.socialMembers()).toEqual([]); // nada rancio mientras carga
    expect(component.socialLoading()).toBe(true);

    followersRequest().flush('boom', { status: 500, statusText: 'Server Error' });
    expect(component.socialLoading()).toBe(false);
    expect(component.socialFailed()).toBe(true);

    component.loadSocialList('followers', 'nube_tinta'); // Reintentar
    followersRequest().flush(pageOf([card('apuntes_y_cafe')]));
    expect(component.socialFailed()).toBe(false);
    expect(component.socialMembers().map((member) => member.username)).toEqual(['apuntes_y_cafe']);
  });
});
