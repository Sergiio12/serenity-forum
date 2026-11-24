import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject, NEVER } from 'rxjs';

import { AuthStore } from '../../core/auth-store';
import { FeedbackService } from '../../core/feedback.service';
import { MemberCard, Post, SelfUser, ThreadDetail } from '../../core/models/api.models';
import { NotificationStreamService } from '../../core/notification-stream.service';
import { ThreadComponent } from './thread.component';

const author: MemberCard = { username: 'autora', role: 'MEMBER', title: '', trophyPoints: 0,
  postCount: 0, likesReceived: 0, staff: false, online: false, createdAt: '2026-01-01T00:00:00Z', banned: false };
const post = (id: number, extra: Partial<Post> = {}): Post => ({ id, content: `Mensaje ${id}`,
  createdAt: '2026-01-01T00:00:00Z', author, authorSignature: null, reactionScore: 0, myReaction: null,
  reactions: [], thanksCount: 0, thankedByMe: false, pinned: false, editCount: 0, editReason: null,
  ignoredByViewer: false, ...extra });
const detail = (id = 7, page = 0, items = [post(5), post(6)]): ThreadDetail => ({
  id, title: `Hilo ${id}`, sticky: false, locked: false, viewCount: 1, replyCount: 1,
  createdAt: '2026-01-01T00:00:00Z', author, categorySlug: 'apoyo', categoryName: 'Apoyo',
  watching: false, deleted: false, poll: null, bookmarked: false, bestAnswerPostId: null, prefix: null, tags: [],
  posts: { items, page, size: 15, totalElements: 30, totalPages: 2 },
});
const user = (id = 1, username = 'lectora'): SelfUser => ({ ...author, id, username, permissions: [] } as SelfUser);
const summary = { replies: 1, participants: 1, views: 1, reactions: 0,
  createdAt: '2026-01-01T00:00:00Z', lastPostAt: '2026-01-01T00:00:00Z', topPosters: [], popularPosts: [] };

describe('Acciones del hilo: concurrencia, navegación y sesiones', () => {
  let fixture: ComponentFixture<ThreadComponent>;
  let thread: ThreadComponent;
  let http: HttpTestingController;
  let auth: AuthStore;
  let params: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let snapshot: { paramMap: ReturnType<typeof convertToParamMap>; queryParamMap: ReturnType<typeof convertToParamMap> };
  let error: jest.SpyInstance;

  const login = (account = user()) => auth.applyResponse({ token: `token-${account.id}`, user: account });
  const entry = (id = 5) => thread.thread()!.posts.items.find((item) => item.id === id)!;
  const finish = (id = 7, page = 0, items?: Post[]) => {
    http.expectOne(`/api/threads/${id}?page=${page}&size=15`).flush(detail(id, page, items));
    http.match((request) => request.url.endsWith('/similar')).forEach((request) => request.flush([]));
    fixture.detectChanges();
    http.match((request) => request.url.endsWith('/summary')).forEach((request) => request.flush(summary));
    fixture.detectChanges();
  };
  const create = () => {
    fixture = TestBed.createComponent(ThreadComponent);
    thread = fixture.componentInstance;
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    finish();
  };
  const navigateTo = (id: number) => {
    snapshot.paramMap = convertToParamMap({ id: String(id) });
    params.next(snapshot.paramMap);
  };

  beforeEach(() => {
    sessionStorage.clear(); localStorage.clear();
    params = new BehaviorSubject(convertToParamMap({ id: '7' }));
    snapshot = { paramMap: convertToParamMap({ id: '7' }), queryParamMap: convertToParamMap({}) };
    TestBed.configureTestingModule({ imports: [ThreadComponent, HttpClientTestingModule], providers: [provideRouter([]),
      { provide: ActivatedRoute, useValue: { paramMap: params, snapshot } },
      { provide: NotificationStreamService, useValue: { events: NEVER, sync: () => undefined, close: () => undefined } }] });
    http = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(AuthStore);
    error = jest.spyOn(TestBed.inject(FeedbackService), 'error');
    jest.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
  });

  afterEach(() => {
    fixture?.destroy(); fixture?.nativeElement.remove();
    http.verify({ ignoreCancelled: true });
    sessionStorage.clear(); localStorage.clear();
    jest.restoreAllMocks();
  });

  it('conserva las citas al paginar, pero no las lleva a otro hilo', () => {
    login(); create();
    thread.toggleQuoted(entry());
    thread.goToPage(1); finish(7, 1);
    expect(thread.multiQuote.count()).toBe(1);
    navigateTo(8); finish(8);
    expect(thread.multiQuote.count()).toBe(0);
    expect(thread.multiQuote.has(5)).toBe(false);
    expect(thread.multiQuote.renderQuotes()).toBe('');
  });

  it('una cuenta o sesión nueva no hereda la selección de citas, ni siquiera antes del siguiente render', () => {
    login(); create();
    thread.toggleQuoted(entry());
    login(user(2, 'otra'));
    expect(thread.multiQuote.count()).toBe(0);
    expect(thread.multiQuote.renderQuotes()).toBe('');
  });

  it('al salir del hilo la selección no se conserva en un servicio global', () => {
    login(); create();
    thread.toggleQuoted(entry());
    fixture.destroy(); fixture.nativeElement.remove();
    create();
    expect(thread.multiQuote.count()).toBe(0);
  });

  it('bloquea reacciones repetidas y conserva el foco y el estado accesible', () => {
    login(); create();
    const like = fixture.nativeElement.querySelector('#post-5 .like-btn') as HTMLButtonElement;
    like.focus(); like.click(); fixture.detectChanges();
    const pending = http.expectOne('/api/posts/5/react');
    expect(like.getAttribute('aria-busy')).toBe('true');
    expect(like.getAttribute('aria-disabled')).toBe('true');
    expect(document.activeElement).toBe(like);
    like.click(); thread.react(entry(), 'LOVE');
    http.expectNone('/api/posts/5/react');
    pending.flush({ reactionScore: 1, myReaction: 'LIKE', reactions: [{ type: 'LIKE', count: 1 }] });
    fixture.detectChanges();
    expect(like.getAttribute('aria-busy')).toBeNull();
    expect(document.activeElement).toBe(like);
  });

  it('una reacción y un agradecimiento simultáneos no se pisan al terminar en cualquier orden', () => {
    login(); create();
    thread.react(entry(), 'LIKE');
    thread.toggleThanks(entry());
    const reaction = http.expectOne('/api/posts/5/react');
    const thanks = http.expectOne('/api/posts/5/thank');
    thanks.flush({ thanksCount: 3, thankedByMe: true });
    reaction.flush({ reactionScore: 2, myReaction: 'LIKE', reactions: [{ type: 'LIKE', count: 2 }] });
    expect(entry().thanksCount).toBe(3);
    expect(entry().thankedByMe).toBe(true);
    expect(entry().myReaction).toBe('LIKE');
    expect(entry().reactionScore).toBe(2);
  });

  it('si falla la reacción, revierte solo sus campos y no el agradecimiento', () => {
    login(); create();
    thread.react(entry(), 'LIKE'); thread.toggleThanks(entry());
    const reaction = http.expectOne('/api/posts/5/react');
    http.expectOne('/api/posts/5/thank').flush({ thanksCount: 2, thankedByMe: true });
    reaction.flush('error', { status: 503, statusText: 'Unavailable' });
    expect(entry().myReaction).toBeNull();
    expect(entry().thanksCount).toBe(2);
    expect(entry().thankedByMe).toBe(true);
  });

  it('mantiene el bloqueo al salir y volver; una respuesta anterior provoca una lectura fresca', () => {
    login(); create();
    thread.react(entry(), 'LIKE');
    const pending = http.expectOne('/api/posts/5/react');
    fixture.destroy(); fixture.nativeElement.remove();
    expect(pending.cancelled).toBe(false);
    create(); fixture.detectChanges();
    const like = fixture.nativeElement.querySelector('#post-5 .like-btn') as HTMLButtonElement;
    expect(like.getAttribute('aria-busy')).toBe('true');
    like.click(); thread.react(entry(), 'LIKE');
    http.expectNone('/api/posts/5/react');
    pending.flush({ reactionScore: 1, myReaction: 'LIKE', reactions: [{ type: 'LIKE', count: 1 }] });
    fixture.detectChanges();
    expect(like.getAttribute('aria-busy')).toBe('true');
    like.click();
    http.expectNone('/api/posts/5/react');
    http.expectOne('/api/threads/7?page=0&size=15').flush(detail(7, 0,
      [post(5, { reactionScore: 1, myReaction: 'LIKE', reactions: [{ type: 'LIKE', count: 1 }] }), post(6)]));
    fixture.detectChanges();
    expect(entry().myReaction).toBe('LIKE');
    expect(like.getAttribute('aria-busy')).toBeNull();
    expect(error).not.toHaveBeenCalled();
  });

  it('una respuesta de otro hilo no altera la vista ni muestra un error', () => {
    login(); create();
    thread.toggleThanks(entry());
    const pending = http.expectOne('/api/posts/5/thank');
    navigateTo(8); finish(8);
    pending.flush('error', { status: 503, statusText: 'Unavailable' });
    expect(thread.thread()!.id).toBe(8);
    expect(entry().thanksCount).toBe(0);
    expect(error).not.toHaveBeenCalled();
    http.expectNone('/api/threads/8?page=0&size=15');
  });

  it('una respuesta de la cuenta anterior no se aplica a la nueva; se relee el mensaje', () => {
    login(); create();
    thread.react(entry(), 'LIKE');
    const pending = http.expectOne('/api/posts/5/react');
    login(user(2, 'otra')); fixture.detectChanges();
    finish();
    pending.flush({ reactionScore: 1, myReaction: 'LIKE', reactions: [{ type: 'LIKE', count: 1 }] });
    expect(entry().myReaction).toBeNull();
    http.expectOne('/api/threads/7?page=0&size=15').flush(detail(7, 0,
      [post(5, { reactionScore: 1, myReaction: null, reactions: [{ type: 'LIKE', count: 1 }] }), post(6)]));
    expect(entry().myReaction).toBeNull();
    expect(entry().reactionScore).toBe(1);
    expect(error).not.toHaveBeenCalled();
  });

  it('no acepta una lectura de la sesión anterior que responde antes del siguiente render', () => {
    login();
    fixture = TestBed.createComponent(ThreadComponent); thread = fixture.componentInstance;
    document.body.appendChild(fixture.nativeElement); fixture.detectChanges();
    const old = http.expectOne('/api/threads/7?page=0&size=15');
    login(user(2, 'otra'));
    old.flush(detail(7, 0, [post(5, { myReaction: 'LIKE' }), post(6)]));
    expect(thread.thread()).toBeNull();
    fixture.detectChanges();
    finish();
    expect(entry().myReaction).toBeNull();
  });

  it('el texto y las citas se guardan en su hilo y no aparecen en otro', () => {
    login(); create();
    thread.onReplyInput('Una respuesta que todavía estoy escribiendo');
    thread.quotePost(entry());
    const firstDraft = thread.replyBox();
    expect(firstDraft).toContain('Mensaje 5');
    navigateTo(8); finish(8);
    expect(thread.replyBox()).toBe('');
    thread.onReplyInput('Otro borrador');
    navigateTo(7); finish(7);
    expect(thread.replyBox()).toBe(firstDraft);
  });

  it('bloquea agradecimientos repetidos sin bloquear los de otro mensaje', () => {
    login(); create();
    thread.toggleThanks(entry(5)); thread.toggleThanks(entry(5)); thread.toggleThanks(entry(6));
    const first = http.expectOne('/api/posts/5/thank');
    const second = http.expectOne('/api/posts/6/thank');
    http.expectNone('/api/posts/5/thank');
    first.flush({ thanksCount: 1, thankedByMe: true });
    second.flush({ thanksCount: 1, thankedByMe: true });
    expect(entry(5).thankedByMe).toBe(true);
    expect(entry(6).thankedByMe).toBe(true);
  });

  it('mantiene la reacción abierta durante una renovación verificada de la misma sesión', () => {
    login(); create(); thread.react(entry(), 'LIKE');
    const pending = http.expectOne('/api/posts/5/react');
    const epoch = auth.sessionEpoch();
    expect(auth.renewStepUp({ token: 'nuevo', user: user() }, { epoch, token: 'token-1', userId: 1 })).toBe(true);
    pending.flush({ reactionScore: 1, myReaction: 'LIKE', reactions: [{ type: 'LIKE', count: 1 }] });
    expect(entry().myReaction).toBe('LIKE');
    fixture.detectChanges();
    http.expectNone('/api/threads/7?page=0&size=15');
  });

  it('un fallo al refrescar una acción antigua ofrece la recuperación normal del hilo', () => {
    login(); create(); thread.toggleThanks(entry());
    const pending = http.expectOne('/api/posts/5/thank');
    fixture.destroy(); fixture.nativeElement.remove(); create();
    pending.flush({ thanksCount: 1, thankedByMe: true });
    http.expectOne('/api/threads/7?page=0&size=15').flush('error', { status: 503, statusText: 'Unavailable' });
    http.expectOne('/api/threads/7?page=0&size=15').flush('error', { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    expect(thread.thread()).toBeNull();
    expect(fixture.nativeElement.querySelector('app-load-error button')).not.toBeNull();
    (fixture.nativeElement.querySelector('app-load-error button') as HTMLButtonElement).click();
    finish(7, 0, [post(5, { thanksCount: 1, thankedByMe: true }), post(6)]);
    expect(entry().thankedByMe).toBe(true);
  });

  it('al retirar la última reacción desde su chip, devuelve el foco a un botón que permanece', () => {
    login(); create();
    thread.thread.update((current) => ({ ...current!, posts: { ...current!.posts,
      items: [post(5, { reactionScore: 1, myReaction: 'LOVE', reactions: [{ type: 'LOVE', count: 1 }] }), post(6)] } }));
    fixture.detectChanges();
    const chip = fixture.nativeElement.querySelector('#post-5 .reaction-chip') as HTMLButtonElement;
    const like = fixture.nativeElement.querySelector('#post-5 .like-btn') as HTMLButtonElement;
    chip.focus(); chip.click(); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('#post-5 .reaction-chip')).toBeNull();
    expect(document.activeElement).toBe(like);
    http.expectOne('/api/posts/5/react').flush({ reactionScore: 0, myReaction: null, reactions: [] });
  });

  it('si se pierde la sesión al publicar, va al acceso sin enviar ni avisar', () => {
    login(); create(); thread.onReplyInput('Una respuesta sincera');
    auth.logout();
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    thread.sendReply();
    expect(navigate).toHaveBeenCalledWith(['/login'], { queryParams: { returnUrl: '/t/7' } });
    http.expectNone((request) => request.method === 'POST');
    expect(error).not.toHaveBeenCalled();
  });

  it('conserva el texto nuevo que se escribe mientras se envía una respuesta', () => {
    login(); create(); thread.onReplyInput('Primera respuesta'); thread.sendReply();
    const pending = http.expectOne('/api/threads/7/posts');
    thread.onReplyInput('Siguiente respuesta, todavía sin enviar');
    pending.flush(post(9, { content: 'Primera respuesta' }));
    expect(thread.replyBox()).toBe('Siguiente respuesta, todavía sin enviar');
    expect(localStorage.getItem('serenity.draft.reply.7')).toBe('Siguiente respuesta, todavía sin enviar');
  });

  it('no cambia de página si se ha empezado otro borrador durante el envío', () => {
    login(); create(); thread.onReplyInput('Primera respuesta'); thread.sendReply();
    const pending = http.expectOne('/api/threads/7/posts');
    thread.onReplyInput('Otra respuesta');
    pending.flush(post(9, { content: 'Primera respuesta' }));
    expect(thread.currentPage()).toBe(0);
    expect(thread.replyBox()).toBe('Otra respuesta');
    expect(thread.newReplies()).toBe(true);
    http.expectNone('/api/threads/7?page=1&size=15');
  });

  it('no roba el foco del redactor cuando llega una respuesta y ya se escribe otra', async () => {
    login(); create(); thread.goToPage(1); finish(7, 1);
    thread.onReplyInput('Primera respuesta');
    const send = fixture.nativeElement.querySelector('.reply-actions .btn-brand') as HTMLButtonElement;
    const editor = fixture.nativeElement.querySelector('#reply-composer textarea') as HTMLTextAreaElement;
    send.focus(); thread.sendReply();
    const pending = http.expectOne('/api/threads/7/posts');
    editor.focus(); thread.onReplyInput('Otra respuesta');
    pending.flush(post(9, { content: 'Primera respuesta' }));
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(document.activeElement).toBe(editor);
    expect(thread.replyBox()).toBe('Otra respuesta');
  });

  it('una respuesta tardía del hilo anterior no altera el nuevo redactor ni anuncia una publicación allí', () => {
    login(); create(); thread.onReplyInput('Respuesta al hilo 7'); thread.sendReply();
    const pending = http.expectOne('/api/threads/7/posts');
    navigateTo(8); finish(8); thread.onReplyInput('Respuesta al hilo 8');
    const info = jest.spyOn(TestBed.inject(FeedbackService), 'success');
    pending.flush(post(9, { content: 'Respuesta al hilo 7' }));
    expect(thread.thread()!.id).toBe(8);
    expect(thread.replyBox()).toBe('Respuesta al hilo 8');
    expect(thread.thread()!.posts.items.map((item) => item.id)).toEqual([5, 6]);
    expect(info).not.toHaveBeenCalled();
    http.expectNone('/api/threads/8?page=1&size=15');
  });

  it('una respuesta enviada sigue bloqueada si se sale y se vuelve antes de recibirla', async () => {
    login(); create(); thread.onReplyInput('Una respuesta'); thread.sendReply();
    const pending = http.expectOne('/api/threads/7/posts');
    fixture.destroy(); fixture.nativeElement.remove();
    expect(pending.cancelled).toBe(false);
    create(); fixture.detectChanges();
    const send = fixture.nativeElement.querySelector('.reply-actions .btn-brand') as HTMLButtonElement;
    expect(send.getAttribute('aria-busy')).toBe('true');
    send.focus(); thread.sendReply(); http.expectNone('/api/threads/7/posts');
    pending.flush(post(9, { content: 'Una respuesta' }));
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(thread.newReplies()).toBe(true);
    expect(document.activeElement).toBe(fixture.nativeElement.querySelector('.new-replies-banner'));
  });

  it('una publicación anterior no mueve el foco si el nuevo borrador sigue disponible', async () => {
    login(); create(); thread.onReplyInput('Una respuesta'); thread.sendReply();
    const pending = http.expectOne('/api/threads/7/posts');
    fixture.destroy(); fixture.nativeElement.remove(); create();
    thread.onReplyInput('Una respuesta distinta'); fixture.detectChanges();
    const send = fixture.nativeElement.querySelector('.reply-actions .btn-brand') as HTMLButtonElement;
    send.focus(); pending.flush(post(9, { content: 'Una respuesta' }));
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(thread.replyBox()).toBe('Una respuesta distinta');
    expect(document.activeElement).toBe(send);
    expect(thread.newReplies()).toBe(true);
  });

  it('una respuesta de una sesión anterior no borra ni publica el borrador de la nueva', () => {
    login(); create(); thread.onReplyInput('Respuesta anterior'); thread.sendReply();
    const pending = http.expectOne('/api/threads/7/posts');
    login(user(2, 'otra')); fixture.detectChanges(); finish();
    thread.onReplyInput('Borrador de la nueva cuenta');
    const success = jest.spyOn(TestBed.inject(FeedbackService), 'success');
    pending.flush(post(9, { content: 'Respuesta anterior' }));
    expect(thread.replyBox()).toBe('Borrador de la nueva cuenta');
    expect(localStorage.getItem('serenity.draft.reply.7')).toBe('Borrador de la nueva cuenta');
    expect(thread.thread()!.posts.items.map((item) => item.id)).toEqual([5, 6]);
    expect(thread.newReplies()).toBe(false);
    expect(success).not.toHaveBeenCalled();
  });

  it('no permite publicar con la representación anterior antes de refrescar la cuenta', () => {
    login(); create(); thread.onReplyInput('Texto de la sesión anterior');
    login(user(2, 'otra'));
    thread.sendReply();
    http.expectNone('/api/threads/7/posts');
    fixture.detectChanges(); finish();
    expect(thread.replyBox()).toBe('');
  });

  it('no borra un borrador editado de nuevo aunque vuelva a coincidir con el texto enviado', () => {
    login(); create(); thread.onReplyInput('Mi respuesta'); thread.sendReply();
    const pending = http.expectOne('/api/threads/7/posts');
    thread.onReplyInput('Un cambio intermedio'); thread.onReplyInput('Mi respuesta');
    pending.flush(post(9, { content: 'Mi respuesta' }));
    expect(thread.replyBox()).toBe('Mi respuesta');
    expect(localStorage.getItem('serenity.draft.reply.7')).toBe('Mi respuesta');
  });

  it('si una respuesta anterior falla después de salir, conserva el borrador sin anunciarla como publicada', () => {
    login(); create(); thread.onReplyInput('Quiero conservar esto'); thread.sendReply();
    const pending = http.expectOne('/api/threads/7/posts');
    fixture.destroy(); fixture.nativeElement.remove(); create();
    pending.flush({ detail: 'No se pudo enviar' }, { status: 503, statusText: 'Unavailable' });
    expect(thread.replyBox()).toBe('Quiero conservar esto');
    expect(thread.newReplies()).toBe(false);
    expect(error).not.toHaveBeenCalled();
    expect(thread.sending()).toBe(false);
  });

  it('un hilo inexistente no muestra el contenido del hilo que se estaba leyendo', () => {
    login(); create(); navigateTo(8);
    http.expectOne('/api/threads/8?page=0&size=15').flush('no existe', { status: 404, statusText: 'Not Found' });
    http.expectOne('/api/threads/8/similar?limit=5').flush([]);
    fixture.detectChanges();
    expect(thread.thread()).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Hilo no encontrado');
    expect(fixture.nativeElement.textContent).not.toContain('Hilo 7');
  });
});
