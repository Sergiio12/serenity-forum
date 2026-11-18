import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject, NEVER } from 'rxjs';

import { AuthStore } from '../../core/auth-store';
import { ConfirmService } from '../../core/confirm.service';
import { FeedbackService } from '../../core/feedback.service';
import { MemberCard, Post, SelfUser, ThreadDetail } from '../../core/models/api.models';
import { NotificationStreamService } from '../../core/notification-stream.service';
import { ThreadComponent } from './thread.component';

const author: MemberCard = { username: 'autora', role: 'MEMBER', title: '', trophyPoints: 0,
  postCount: 0, likesReceived: 0, staff: false, online: false, createdAt: '2026-01-01T00:00:00Z', banned: false };
const post = (id: number): Post => ({ id, content: `Mensaje ${id}`, createdAt: '2026-01-01T00:00:00Z', author,
  authorSignature: null, reactionScore: 0, myReaction: null, reactions: [], pinned: false,
  editCount: 0, editReason: null, ignoredByViewer: false });
const detail = (id = 7): ThreadDetail => ({ id, title: `Hilo ${id}`, sticky: false, locked: false,
  viewCount: 1, replyCount: 1, createdAt: '2026-01-01T00:00:00Z', author, categorySlug: 'apoyo', categoryName: 'Apoyo',
  watching: false, deleted: false, poll: null, bookmarked: false, bestAnswerPostId: null, prefix: null, tags: [],
  posts: { items: [post(5), post(6)], page: 0, size: 15, totalElements: 2, totalPages: 1 } });
const user = (id = 1, username = 'lectora'): SelfUser => ({ ...author, id, username, permissions: [] } as SelfUser);
const submission = { reason: 'Motivo suficiente', category: 'RULE_BREAK' as const };
const summary = { replies: 1, participants: 1, views: 1, reactions: 0,
  createdAt: '2026-01-01T00:00:00Z', lastPostAt: '2026-01-01T00:00:00Z', topPosters: [], popularPosts: [] };

describe('Denuncias de hilo: sesiones, navegación y acciones pendientes', () => {
  let fixture: ComponentFixture<ThreadComponent>;
  let thread: ThreadComponent;
  let http: HttpTestingController;
  let auth: AuthStore;
  let routeParams: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let snapshot: { paramMap: ReturnType<typeof convertToParamMap>; queryParamMap: ReturnType<typeof convertToParamMap> };
  let info: jest.SpyInstance;
  let error: jest.SpyInstance;

  const login = (account = user()) => auth.applyResponse({ token: `token-${account.id}`, user: account });
  const entry = (id: number) => thread.thread()!.posts.items.find((item) => item.id === id)!;
  const finishLoading = (id = 7) => {
    http.expectOne(`/api/threads/${id}?page=0&size=15`).flush(detail(id));
    http.expectOne(`/api/threads/${id}/similar?limit=5`).flush([]);
    fixture.detectChanges();
    http.match((request) => request.url.endsWith('/summary')).forEach((request) => request.flush(summary));
    fixture.detectChanges();
  };
  const create = () => {
    fixture = TestBed.createComponent(ThreadComponent);
    thread = fixture.componentInstance;
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    finishLoading();
  };
  const reportRequest = (id: number) => http.expectOne((request) => request.method === 'POST'
    && request.url === '/api/reports' && request.body.postId === id);

  beforeEach(() => {
    sessionStorage.clear(); localStorage.clear();
    routeParams = new BehaviorSubject(convertToParamMap({ id: '7' }));
    snapshot = { paramMap: convertToParamMap({ id: '7' }), queryParamMap: convertToParamMap({}) };
    TestBed.configureTestingModule({ imports: [ThreadComponent, HttpClientTestingModule], providers: [provideRouter([]),
      { provide: ActivatedRoute, useValue: { paramMap: routeParams, snapshot } },
      { provide: NotificationStreamService, useValue: { events: NEVER, sync: () => undefined, close: () => undefined } }] });
    http = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(AuthStore);
    info = jest.spyOn(TestBed.inject(FeedbackService), 'info');
    error = jest.spyOn(TestBed.inject(FeedbackService), 'error');
  });

  afterEach(() => {
    TestBed.inject(ConfirmService).settle(false);
    fixture?.destroy(); fixture?.nativeElement.remove();
    http.verify({ ignoreCancelled: true });
    sessionStorage.clear(); localStorage.clear();
  });

  it('dos denuncias distintas no se bloquean ni permiten que la primera cierre la segunda', () => {
    login(); create();
    thread.askReport(entry(5)); thread.sendReport(submission);
    const first = reportRequest(5);
    thread.cancelReport(); thread.askReport(entry(6)); thread.sendReport(submission);
    const second = reportRequest(6);
    first.flush({ id: 10 });
    expect(thread.reportingPostId()).toBe(6);
    expect(thread.reportSending()).toBe(true);
    expect(info).not.toHaveBeenCalled();
    second.flush({ detail: 'Inténtalo de nuevo.' }, { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    expect(thread.reportingPostId()).toBe(6);
    expect(fixture.nativeElement.querySelector('.report-error')?.textContent).toContain('Inténtalo de nuevo.');
    expect(error).not.toHaveBeenCalled();
    thread.sendReport(submission);
    reportRequest(6).flush({ id: 11 });
    expect(thread.reportingPostId()).toBeNull();
    expect(info).toHaveBeenCalledTimes(2);
    expect(info).toHaveBeenCalledWith('Una denuncia anterior se envió. El equipo la revisará pronto.');
    expect(info).toHaveBeenCalledWith('Denuncia enviada. El equipo la revisará pronto.');
  });

  it('si falla una denuncia anterior, espera a cerrar el diálogo nuevo para mostrar el aviso', () => {
    login(); create();
    thread.askReport(entry(5)); thread.sendReport(submission);
    const first = reportRequest(5);
    thread.cancelReport(); thread.askReport(entry(6)); fixture.detectChanges();
    first.flush({ detail: 'No se envió.' }, { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    expect(thread.reportingPostId()).toBe(6);
    expect(fixture.nativeElement.querySelector('.report-error')).toBeNull();
    expect(error).not.toHaveBeenCalled();
    thread.cancelReport();
    expect(error).toHaveBeenCalledWith('Una denuncia anterior no se pudo enviar: No se envió.');
  });

  it('descarta avisos diferidos al cambiar de cuenta sin mostrarlos en la nueva sesión', () => {
    login(); create();
    thread.askReport(entry(5)); thread.sendReport(submission);
    const first = reportRequest(5);
    thread.cancelReport(); thread.askReport(entry(6));
    first.flush({ detail: 'No se envió.' }, { status: 503, statusText: 'Unavailable' });
    login(user(2, 'otra'));
    thread.cancelReport(); fixture.detectChanges();
    expect(error).not.toHaveBeenCalled();
  });

  it('al cambiar de hilo descarta los avisos diferidos de la vista anterior', () => {
    login(); create();
    thread.askReport(entry(5)); thread.sendReport(submission);
    const first = reportRequest(5);
    thread.cancelReport(); thread.askReport(entry(6));
    first.flush({ detail: 'No se envió.' }, { status: 503, statusText: 'Unavailable' });
    snapshot.paramMap = convertToParamMap({ id: '8' }); routeParams.next(snapshot.paramMap);
    finishLoading(8);
    expect(error).not.toHaveBeenCalled();
  });

  it('mantiene el bloqueo al salir y volver sin anunciar el resultado de la vista anterior', () => {
    login(); create();
    thread.askReport(entry(5)); thread.sendReport(submission);
    const pending = reportRequest(5);
    fixture.destroy(); fixture.nativeElement.remove();
    expect(pending.cancelled).toBe(false);
    create();
    expect(thread.reportBusy(entry(5))).toBe(true);
    thread.togglePostMenu(entry(5)); fixture.detectChanges();
    const button = fixture.nativeElement.querySelector('#post-5 [data-action="report"]') as HTMLButtonElement;
    expect(button.getAttribute('aria-busy')).toBe('true');
    button.click(); thread.askReport(entry(5)); thread.sendReport(submission);
    expect(thread.reportingPostId()).toBeNull();
    http.expectNone((request) => request.method === 'POST' && request.url === '/api/reports');
    pending.flush({ id: 10 });
    expect(info).not.toHaveBeenCalled();
    thread.askReport(entry(5)); thread.sendReport(submission);
    reportRequest(5).flush({ id: 11 });
    expect(info).toHaveBeenCalledTimes(1);
  });

  it('una respuesta de la sesión anterior no muestra avisos ni cierra la denuncia de la nueva', () => {
    login(); create();
    thread.askReport(entry(5)); thread.sendReport(submission);
    const pending = reportRequest(5);
    login(); // Otra sesión, incluso con la misma cuenta.
    expect(thread.reportingPostId()).toBeNull();
    thread.askReport(entry(6));
    pending.flush({ id: 10 });
    expect(thread.reportingPostId()).toBe(6);
    expect(info).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
  });

  it('el visitante ve las acciones y va directamente al acceso sin petición ni aviso', () => {
    create();
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const root = fixture.nativeElement as HTMLElement;
    for (const selector of ['.like-btn', '.thanks-btn', '.picker-btn', '.reply-btn']) {
      const button = root.querySelector<HTMLButtonElement>(`#post-5 ${selector}`);
      expect(button).not.toBeNull(); button!.click();
    }
    (root.querySelector('#post-menu-5') as HTMLButtonElement).click(); fixture.detectChanges();
    (root.querySelector('#post-5 [data-action="report"]') as HTMLButtonElement).click();
    expect(navigate).toHaveBeenCalledTimes(5);
    expect(navigate).toHaveBeenCalledWith(['/login'], { queryParams: { returnUrl: '/t/7' } });
    expect(thread.reportingPostId()).toBeNull();
    http.expectNone((request) => ['POST', 'PUT', 'DELETE'].includes(request.method));
    expect(info).not.toHaveBeenCalled(); expect(error).not.toHaveBeenCalled();
  });

  it('cerrar un envío no lo cancela y anuncia su resultado si la persona sigue en el mismo hilo', () => {
    login(); create();
    thread.askReport(entry(5)); thread.sendReport(submission);
    const pending = reportRequest(5);
    thread.cancelReport();
    expect(pending.cancelled).toBe(false);
    pending.flush({ id: 10 });
    expect(info).toHaveBeenCalledWith('Denuncia enviada. El equipo la revisará pronto.');
  });

  it('si se cierra la denuncia antes de un error, avisa sin volver a abrir el diálogo', () => {
    login(); create();
    thread.askReport(entry(5)); thread.sendReport(submission);
    const pending = reportRequest(5);
    thread.cancelReport();
    pending.flush({ detail: 'No se envió.' }, { status: 503, statusText: 'Unavailable' });
    expect(thread.reportingPostId()).toBeNull();
    expect(error).toHaveBeenCalledWith('No se envió.');
  });

  it('el step-up verificado conserva la sesión y permite completar la denuncia abierta', () => {
    login(); create(); thread.askReport(entry(5));
    const epoch = auth.sessionEpoch();
    expect(auth.renewStepUp({ token: 'token-renovado', user: user() }, { epoch, token: 'token-1', userId: 1 })).toBe(true);
    expect(thread.reportingPostId()).toBe(5);
    thread.sendReport(submission); reportRequest(5).flush({ id: 10 });
    expect(info).toHaveBeenCalledTimes(1);
  });

  it('no permite denunciar mensajes propios ni del equipo, tampoco si cambian antes del envío', () => {
    login(); create();
    thread.askReport(entry(5));
    thread.thread.update((current) => ({ ...current!, posts: { ...current!.posts,
      items: [ { ...post(5), author: { ...author, staff: true } }, { ...post(6), author: { ...author, username: 'lectora' } } ] } }));
    expect(thread.reportingPostId()).toBeNull();
    thread.sendReport(submission); thread.askReport(entry(5)); thread.askReport(entry(6));
    expect(thread.reportingPostId()).toBeNull();
    http.expectNone((request) => request.method === 'POST' && request.url === '/api/reports');
  });

  it('un visitante no ve como propios las reacciones o agradecimientos de la sesión anterior', () => {
    login(); create();
    thread.thread.update((current) => ({ ...current!, posts: { ...current!.posts,
      items: [ { ...post(5), myReaction: 'LIKE', reactions: [{ type: 'LIKE', count: 1 }], thankedByMe: true }, post(6) ] } }));
    fixture.detectChanges(); auth.logout(); fixture.detectChanges();
    const publicThread = detail();
    publicThread.posts.items = [ { ...post(5), myReaction: null, reactions: [{ type: 'LIKE', count: 1 }], thankedByMe: false }, post(6) ];
    http.expectOne('/api/threads/7?page=0&size=15').flush(publicThread);
    fixture.detectChanges();
    http.match((request) => request.url.endsWith('/summary')).forEach((request) => request.flush(summary));
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('#post-5 .like-btn')?.getAttribute('aria-pressed')).toBe('false');
    expect(root.querySelector('#post-5 .thanks-btn')?.getAttribute('aria-pressed')).toBe('false');
    expect(root.querySelector('#post-5 .reaction-chip')?.getAttribute('aria-pressed')).toBe('false');
    expect(root.querySelector('#post-5 .like-btn')?.textContent).toContain('Me gusta');
  });

  it('al perder la sesión antes de enviar no manda la denuncia y va al acceso', () => {
    login(); create();
    thread.askReport(entry(5));
    auth.logout();
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    thread.sendReport(submission);
    expect(navigate).toHaveBeenCalledWith(['/login'], { queryParams: { returnUrl: '/t/7' } });
    http.expectNone((request) => request.method === 'POST' && request.url === '/api/reports');
    expect(info).not.toHaveBeenCalled(); expect(error).not.toHaveBeenCalled();
  });

  it('cambiar de hilo cierra el diálogo anterior y su resultado no afecta al nuevo', () => {
    login(); create();
    thread.askReport(entry(5)); thread.sendReport(submission);
    const pending = reportRequest(5);
    snapshot.paramMap = convertToParamMap({ id: '8' });
    routeParams.next(snapshot.paramMap);
    expect(thread.reportingPostId()).toBeNull();
    finishLoading(8);
    thread.askReport(entry(6));
    pending.flush({ id: 10 });
    expect(thread.reportingPostId()).toBe(6);
    expect(info).not.toHaveBeenCalled();
  });

  it('Escape en una confirmación superior no cierra la denuncia de debajo', () => {
    login(); create(); thread.askReport(entry(5)); fixture.detectChanges();
    const upper = document.createElement('div'); upper.className = 'confirm-dialog';
    const button = document.createElement('button'); upper.appendChild(button); document.body.appendChild(upper);
    try {
      button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }));
      expect(thread.reportingPostId()).toBe(5);
    } finally { upper.remove(); }
  });
});
