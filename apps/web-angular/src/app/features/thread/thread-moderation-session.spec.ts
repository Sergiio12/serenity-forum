import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject, NEVER } from 'rxjs';

import { AuthStore } from '../../core/auth-store';
import { ConfirmService } from '../../core/confirm.service';
import { FeedbackService } from '../../core/feedback.service';
import { MemberCard, Post, SelfUser, ThreadDetail } from '../../core/models/api.models';
import { NotificationStreamService } from '../../core/notification-stream.service';
import { ThreadComponent } from './thread.component';
import { ThreadInlineModComponent } from './thread-inline-mod.component';
import { ThreadStaffToolsComponent } from './thread-staff-tools.component';

const author: MemberCard = { username: 'autora', role: 'MEMBER', title: '', trophyPoints: 0, postCount: 0,
  likesReceived: 0, staff: false, online: false, createdAt: '2026-01-01T00:00:00Z', banned: false };
const post = (id: number, content = `Mensaje ${id}`): Post => ({ id, content, publicKey: `k${id}`,
  createdAt: '2026-01-01T00:00:00Z', author, authorSignature: null, reactionScore: 0, myReaction: null,
  reactions: [], pinned: false, editCount: 0, editReason: null, ignoredByViewer: false });
const detail = (id = 7, page = 0, items = [post(5), post(6)], total = 30): ThreadDetail => ({
  id, title: `Hilo amable ${id}`, sticky: false, locked: false, viewCount: 1, replyCount: total - 1,
  createdAt: '2026-01-01T00:00:00Z', author, categorySlug: 'apoyo', categoryName: 'Apoyo',
  watching: false, deleted: false, poll: null, bookmarked: false, bestAnswerPostId: null, prefix: null, tags: [],
  posts: { items, page, size: 15, totalElements: total, totalPages: Math.ceil(total / 15) },
});
const staff = (id = 1, permissions = ['moderation.posts']): SelfUser =>
  ({ ...author, id, username: `equipo_${id}`, role: 'MEMBER', permissions } as SelfUser);
const summary = { replies: 1, participants: 1, views: 1, reactions: 0,
  createdAt: '2026-01-01T00:00:00Z', lastPostAt: '2026-01-01T00:00:00Z', topPosters: [], popularPosts: [] };
const categories = [{ slug: 'grupo', name: 'Foros', description: null, forums: [
  { slug: 'descanso', name: 'Descanso', description: null, threadsCount: 1, messagesCount: 1, latestPost: null },
  { slug: 'apoyo', name: 'Apoyo', description: null, threadsCount: 1, messagesCount: 1, latestPost: null },
] }];

describe('Moderación en hilos: permisos, concurrencia y contexto', () => {
  let fixture: ComponentFixture<ThreadComponent>;
  let thread: ThreadComponent;
  let http: HttpTestingController;
  let auth: AuthStore;
  let confirm: ConfirmService;
  let params: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let snapshot: { paramMap: ReturnType<typeof convertToParamMap>; queryParamMap: ReturnType<typeof convertToParamMap> };
  let error: jest.SpyInstance;
  let info: jest.SpyInstance;
  let success: jest.SpyInstance;

  const login = (account = staff()) => auth.applyResponse({ token: `token-${account.id}`, user: account });
  const tools = () => fixture.debugElement.query(By.directive(ThreadStaffToolsComponent)).componentInstance as ThreadStaffToolsComponent;
  const batch = () => fixture.debugElement.query(By.directive(ThreadInlineModComponent)).componentInstance as ThreadInlineModComponent;
  const finish = (data = detail(), categoryError = false) => {
    http.expectOne(`/api/threads/${data.id}?page=${data.posts.page}&size=15`).flush(data);
    http.match((r) => r.url.endsWith('/similar')).forEach((r) => r.flush([]));
    fixture.detectChanges();
    http.match((r) => r.url.endsWith('/summary')).forEach((r) => r.flush(summary));
    http.match((r) => r.url === '/api/categories').forEach((r) => categoryError
      ? r.flush('no', { status: 503, statusText: 'Unavailable' }) : r.flush(categories));
    fixture.detectChanges();
  };
  const create = (data = detail(), categoryError = false) => {
    fixture = TestBed.createComponent(ThreadComponent);
    thread = fixture.componentInstance;
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    finish(data, categoryError);
  };
  const go = (id: number) => { snapshot.paramMap = convertToParamMap({ id: String(id) }); params.next(snapshot.paramMap); };
  const accept = async (question: Promise<void>) => { confirm.settle(true); await question; };

  beforeEach(() => {
    sessionStorage.clear(); localStorage.clear();
    params = new BehaviorSubject(convertToParamMap({ id: '7' }));
    snapshot = { paramMap: convertToParamMap({ id: '7' }), queryParamMap: convertToParamMap({}) };
    TestBed.configureTestingModule({ imports: [ThreadComponent, HttpClientTestingModule], providers: [provideRouter([]),
      { provide: ActivatedRoute, useValue: { paramMap: params, snapshot } },
      { provide: NotificationStreamService, useValue: { events: NEVER, sync: () => undefined, close: () => undefined } }] });
    http = TestBed.inject(HttpTestingController); auth = TestBed.inject(AuthStore); confirm = TestBed.inject(ConfirmService);
    const feedback = TestBed.inject(FeedbackService);
    error = jest.spyOn(feedback, 'error'); info = jest.spyOn(feedback, 'info'); success = jest.spyOn(feedback, 'success');
    jest.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
  });
  afterEach(() => {
    confirm.settle(false); fixture?.destroy(); fixture?.nativeElement.remove();
    http.verify({ ignoreCancelled: true }); sessionStorage.clear(); localStorage.clear(); jest.restoreAllMocks();
  });

  it('Escape cierra solo la capa superior: menú, panel y luego selección', () => {
    login(); create();
    thread.picked.set(5, true); tools().togglePanel(); fixture.detectChanges();
    const trigger = fixture.nativeElement.querySelector('#post-menu-5') as HTMLButtonElement;
    trigger.focus(); trigger.click(); fixture.detectChanges();
    const item = fixture.nativeElement.querySelector('.post-menu button') as HTMLButtonElement;
    item.focus(); item.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(thread.menuFor()).toBeNull();
    expect(tools().panelOpen()).toBe(true);
    expect(thread.picked.has(5)).toBe(true);
    expect(document.activeElement).toBe(trigger);

    const closePanel = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    trigger.dispatchEvent(closePanel);
    fixture.detectChanges();
    expect(closePanel.defaultPrevented).toBe(true);
    expect(tools().panelOpen()).toBe(false);
    expect(thread.picked.has(5)).toBe(true);

    trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(thread.picked.has(5)).toBe(false);
  });

  it('cerrar una denuncia con Escape conserva el panel y la selección de moderación', () => {
    login(); create();
    thread.picked.set(5, true); tools().togglePanel(); thread.askReport(post(5)); fixture.detectChanges();
    const field = fixture.nativeElement.querySelector('.report-dialog textarea') as HTMLTextAreaElement;
    field.focus(); field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(thread.reportingPostId()).toBeNull();
    expect(tools().panelOpen()).toBe(true);
    expect(thread.picked.has(5)).toBe(true);
  });

  it('retirar el permiso invalida la pregunta antes de poder enviar la moderación', async () => {
    login(); create();
    const question = tools().moderate(true, false);
    expect(confirm.current()?.title).toBe('Fijar hilo');
    auth.updateUser(staff(1, []));
    expect(confirm.current()).toBeNull();
    await accept(question);
    http.expectNone('/api/threads/7/moderate');
    expect(thread.thread()!.sticky).toBe(false);
  });

  it('ir a otro hilo invalida inmediatamente la confirmación, aun antes del siguiente render', async () => {
    login(); create();
    const question = tools().removeThread();
    go(8);
    expect(confirm.current()).toBeNull();
    await accept(question);
    http.expectNone((r) => r.method === 'DELETE' && r.url === '/api/threads/7');
    finish(detail(8, 0, [post(15), post(16)]));
    expect(thread.thread()!.id).toBe(8);
  });

  it('el panel anterior no puede enviar su título al hilo nuevo antes del siguiente render', () => {
    login(); create();
    const old = tools(); old.togglePanel(); old.renameBox.set('Título del hilo anterior');
    go(8);
    http.expectOne('/api/threads/8?page=0&size=15').flush(detail(8, 0, [post(15), post(16)]));
    old.applyRename();
    http.expectNone('/api/threads/8/rename');
    http.match((r) => r.url.endsWith('/similar')).forEach((r) => r.flush([]));
    fixture.detectChanges();
    http.match((r) => r.url.endsWith('/summary')).forEach((r) => r.flush(summary));
    http.match((r) => r.url === '/api/categories').forEach((r) => r.flush(categories));
  });

  it('una recarga del mismo hilo invalida incluso el panel anterior aún sin desmontar', () => {
    login(); create();
    const old = tools(); old.togglePanel(); old.renameBox.set('Título ya desfasado');
    thread.reload(); http.expectOne('/api/threads/7?page=0&size=15').flush(detail());
    old.applyRename();
    http.expectNone('/api/threads/7/rename');
    fixture.detectChanges();
    http.match((r) => r.url.endsWith('/summary')).forEach((r) => r.flush(summary));
    http.match((r) => r.url === '/api/categories').forEach((r) => r.flush(categories));
  });

  it('una sesión nueva de la misma cuenta no puede aceptar una pregunta anterior', async () => {
    login(); create();
    const question = tools().removeThread();
    login();
    expect(confirm.current()).toBeNull();
    await accept(question);
    http.expectNone((r) => r.method === 'DELETE' && r.url === '/api/threads/7');
  });

  it('bloquea acciones del mismo hilo mientras una petición ya enviada está pendiente', async () => {
    login(); create();
    await accept(tools().moderate(true, false));
    const pending = http.expectOne('/api/threads/7/moderate');
    fixture.detectChanges();
    const button = fixture.nativeElement.querySelector('.mod-strip-btn') as HTMLButtonElement;
    expect(button.getAttribute('aria-busy')).toBe('true');
    const duplicate = tools().removeThread();
    await duplicate;
    expect(confirm.current()).toBeNull();
    tools().togglePanel(); tools().renameBox.set('Otro título válido'); tools().applyRename();
    http.expectNone('/api/threads/7/rename');
    pending.flush({});
  });

  it('al fallar el fijado revierte solo sus indicadores y conserva la respuesta actualizada', async () => {
    login(); create();
    await accept(tools().moderate(true, false));
    const pending = http.expectOne('/api/threads/7/moderate');
    thread.thread.update((current) => ({ ...current!, posts: { ...current!.posts, items: [post(5, 'Edición reciente'), post(6)] } }));
    fixture.detectChanges();
    pending.flush('no', { status: 503, statusText: 'Unavailable' });
    expect(thread.thread()!.sticky).toBe(false);
    expect(thread.thread()!.posts.items[0].content).toBe('Edición reciente');
    expect(error).toHaveBeenCalledTimes(1);
  });

  it('renombrar en la segunda página no sustituye sus mensajes por la página cero de la API', () => {
    login(); create();
    thread.goToPage(1); finish(detail(7, 1, [post(20), post(21)]));
    tools().togglePanel(); tools().renameBox.set('Un título actualizado'); tools().applyRename();
    http.expectOne('/api/threads/7/rename').flush({ ...detail(), title: 'Un título actualizado' });
    expect(thread.thread()!.title).toBe('Un título actualizado');
    expect(thread.thread()!.posts.page).toBe(1);
    expect(thread.thread()!.posts.items.map((item) => item.id)).toEqual([20, 21]);
  });

  it('mantiene el bloqueo tras salir y volver; el resultado anterior solicita una lectura nueva, sin aviso', async () => {
    login(); create();
    await accept(tools().removeThread());
    const pending = http.expectOne((r) => r.method === 'DELETE' && r.url === '/api/threads/7');
    fixture.destroy(); fixture.nativeElement.remove();
    expect(pending.cancelled).toBe(false);
    create(); fixture.detectChanges();
    expect((fixture.nativeElement.querySelector('#thread-remove') as HTMLButtonElement).getAttribute('aria-busy')).toBe('true');
    await tools().removeThread();
    expect(confirm.current()).toBeNull();
    pending.flush({ id: 7 });
    expect(success).not.toHaveBeenCalled();
    finish({ ...detail(), deleted: true });
    expect(thread.thread()!.deleted).toBe(true);
  });

  it('una carga de foros anterior no se aplica al reutilizar el panel en otro hilo', () => {
    login(); fixture = TestBed.createComponent(ThreadComponent); thread = fixture.componentInstance;
    document.body.appendChild(fixture.nativeElement); fixture.detectChanges();
    http.expectOne('/api/threads/7?page=0&size=15').flush(detail());
    http.expectOne('/api/threads/7/similar?limit=5').flush([]); fixture.detectChanges();
    http.match((r) => r.url.endsWith('/summary')).forEach((r) => r.flush(summary));
    const old = http.expectOne('/api/categories');
    go(8); http.expectOne('/api/threads/8?page=0&size=15').flush(detail(8, 0, [post(15), post(16)]));
    http.match((r) => r.url.endsWith('/similar')).forEach((r) => r.flush([])); fixture.detectChanges();
    expect(old.cancelled).toBe(true);
    http.expectOne('/api/categories').flush(categories);
    http.match((r) => r.url.endsWith('/summary')).forEach((r) => r.flush(summary));
    tools().togglePanel(); fixture.detectChanges();
    expect((fixture.nativeElement.querySelector('#thread-move-target') as HTMLSelectElement).value).toBe('apoyo');
  });

  it('el selector muestra el foro actual aunque no sea la primera opción', () => {
    login(); create(); tools().togglePanel(); fixture.detectChanges();
    const select = fixture.nativeElement.querySelector('#thread-move-target') as HTMLSelectElement;
    expect(select.value).toBe('apoyo');
    expect(select.selectedOptions[0].textContent).toBe('Apoyo');
    const move = fixture.nativeElement.querySelector('.staff-field:last-child button') as HTMLButtonElement;
    expect(move.disabled).toBe(true);
    select.value = 'descanso'; select.dispatchEvent(new Event('change', { bubbles: true })); fixture.detectChanges();
    expect(move.disabled).toBe(false); move.click();
    const request = http.expectOne('/api/threads/7/move');
    expect(request.request.body).toEqual({ categorySlug: 'descanso' });
    request.flush({ ...detail(), categorySlug: 'descanso', categoryName: 'Descanso' });
    finish({ ...detail(), categorySlug: 'descanso', categoryName: 'Descanso' });
  });

  it('el error al cargar destinos es visible y se puede reintentar sin cerrar el panel', () => {
    login(); create(detail(), true); tools().togglePanel(); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="alert"]')?.textContent).toContain('No se pudo cargar la estructura del foro.');
    const retry = fixture.nativeElement.querySelector('.staff-panel [data-action="retry-boards"]') as HTMLButtonElement;
    expect(retry).not.toBeNull(); retry.click();
    http.expectOne('/api/categories').flush(categories); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.staff-panel select')).not.toBeNull();
    expect(tools().panelOpen()).toBe(true);
  });

  it('Escape de una confirmación no cierra las herramientas ni vacía la selección', async () => {
    login(); create(); tools().togglePanel(); thread.picked.set(5, true); fixture.detectChanges();
    const question = batch().deleteSelected();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(tools().panelOpen()).toBe(true);
    expect(thread.picked.has(5)).toBe(true);
    confirm.settle(false); await question;
  });

  it('un cambio en la selección invalida la pregunta de moderación en lote', async () => {
    login(); create(); thread.picked.set(5, true); fixture.detectChanges();
    const question = batch().spamSelected();
    thread.picked.set(6, true);
    expect(confirm.current()).toBeNull();
    await accept(question);
    http.expectNone((r) => r.url.endsWith('/spam'));
    expect(thread.picked.ids()).toEqual([5, 6]);
  });

  it('una pregunta de lote invalidada se cierra y permite una nueva confirmación', async () => {
    login(); create(); thread.picked.set(5, true); fixture.detectChanges();
    const old = batch().spamSelected(); thread.picked.set(6, true); fixture.detectChanges(); await old;
    const next = batch().deleteSelected();
    expect(confirm.current()?.title).toBe('Eliminar 2 mensajes');
    confirm.settle(false); await next;
    http.expectNone((r) => r.url.endsWith('/spam') || r.method === 'DELETE');
  });

  it('una selección de moderación no pasa a la siguiente cuenta ni a otro hilo', () => {
    login(); create(); thread.picked.set(5, true);
    login(staff(2)); fixture.detectChanges();
    http.match((r) => r.url === '/api/threads/7').forEach((r) => r.flush(detail()));
    fixture.detectChanges();
    http.match((r) => r.url.endsWith('/summary')).forEach((r) => r.flush(summary));
    http.match((r) => r.url === '/api/categories').forEach((r) => r.flush(categories));
    fixture.detectChanges();
    expect(thread.picked.size()).toBe(0);
    thread.picked.set(5, true); go(8); finish(detail(8, 0, [post(5), post(6)]));
    expect(thread.picked.size()).toBe(0);
  });

  it('un lote anterior no limpia la selección ni navega desde el hilo que se está leyendo ahora', async () => {
    login(); create(detail(7, 0, [post(5), post(6)], 2));
    thread.picked.set(5, true); thread.picked.set(6, true); fixture.detectChanges();
    await accept(batch().deleteSelected());
    const first = http.expectOne((r) => r.method === 'DELETE' && r.url === '/api/posts/k5');
    const second = http.expectOne((r) => r.method === 'DELETE' && r.url === '/api/posts/k6');
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    go(8); finish(detail(8, 0, [post(15), post(16)])); thread.picked.set(15, true);
    first.flush(null); second.flush(null);
    expect(thread.thread()!.id).toBe(8);
    expect(thread.picked.ids()).toEqual([15]);
    expect(navigate).not.toHaveBeenCalled();
    expect(info).not.toHaveBeenCalled(); expect(error).not.toHaveBeenCalled();
  });

  it('si falla parte del lote conserva seleccionados solo los mensajes pendientes para reintentarlos', async () => {
    login(); create(); thread.picked.set(5, true); thread.picked.set(6, true); fixture.detectChanges();
    await accept(batch().spamSelected());
    http.expectOne('/api/posts/5/spam').flush({});
    http.expectOne('/api/posts/6/spam').flush('no', { status: 503, statusText: 'Unavailable' });
    expect(thread.picked.ids()).toEqual([6]);
    expect(error).toHaveBeenCalledWith('Marcados: 1. Sin marcar: 1.');
    finish();
    await accept(batch().spamSelected());
    http.expectNone('/api/posts/5/spam');
    http.expectOne('/api/posts/6/spam').flush({});
    finish();
  });

  it('una actualización de los indicadores invalida la pregunta antes de enviar ambos al servidor', async () => {
    login(); create();
    const question = tools().moderate(true, false);
    thread.thread.update((current) => ({ ...current!, locked: true }));
    expect(confirm.current()).toBeNull();
    fixture.detectChanges(); await question;
    http.expectNone('/api/threads/7/moderate');
    const next = tools().removeThread();
    expect(confirm.current()?.title).toBe('Eliminar hilo');
    confirm.settle(false); await next;
  });

  it('un step-up verificado no descarta la pregunta de la misma sesión', async () => {
    login(); create();
    const question = tools().removeThread();
    const expected = { epoch: auth.sessionEpoch(), token: auth.token()!, userId: 1 };
    expect(auth.renewStepUp({ token: 'token-renovado', user: staff() }, expected)).toBe(true);
    expect(confirm.current()?.title).toBe('Eliminar hilo');
    await accept(question);
    http.expectOne((r) => r.method === 'DELETE' && r.url === '/api/threads/7').flush({ id: 7 });
    finish({ ...detail(), deleted: true });
  });

  it('el lote bloquea las acciones del hilo y los dobles envíos hasta su respuesta', async () => {
    login(); create(); thread.picked.set(5, true); fixture.detectChanges();
    await accept(batch().spamSelected());
    const pending = http.expectOne('/api/posts/5/spam');
    fixture.detectChanges();
    expect((fixture.nativeElement.querySelector('.inline-mod-actions button') as HTMLButtonElement).getAttribute('aria-busy')).toBe('true');
    await batch().deleteSelected(); await tools().removeThread();
    expect(confirm.current()).toBeNull();
    http.expectNone((r) => r.method === 'DELETE');
    pending.flush({}); finish();
  });

  it('si cambia la selección durante el lote no borra la selección nueva al terminar', async () => {
    login(); create(); thread.picked.set(5, true); fixture.detectChanges();
    await accept(batch().spamSelected());
    const pending = http.expectOne('/api/posts/5/spam');
    thread.picked.set(6, true);
    pending.flush({});
    expect(thread.picked.ids()).toEqual([5, 6]);
    finish();
    expect(thread.picked.ids()).toEqual([5, 6]);
  });

  it('reabrir la página durante un lote mantiene el bloqueo y actualiza sin avisos de la vista anterior', async () => {
    login(); create(); thread.picked.set(5, true); fixture.detectChanges();
    await accept(batch().spamSelected());
    const pending = http.expectOne('/api/posts/5/spam');
    fixture.destroy(); fixture.nativeElement.remove();
    expect(pending.cancelled).toBe(false);
    create(); thread.picked.set(6, true); fixture.detectChanges();
    expect((fixture.nativeElement.querySelector('.inline-mod-actions button') as HTMLButtonElement).getAttribute('aria-busy')).toBe('true');
    await batch().spamSelected(); http.expectNone('/api/posts/6/spam');
    pending.flush({});
    expect(info).not.toHaveBeenCalled(); expect(error).not.toHaveBeenCalled();
    finish();
    expect(thread.picked.ids()).toEqual([6]);
  });

  it('un lote de la cuenta anterior no muestra avisos ni borra la selección de la cuenta nueva', async () => {
    login(); create(); thread.picked.set(5, true); fixture.detectChanges();
    await accept(batch().spamSelected());
    const pending = http.expectOne('/api/posts/5/spam');
    login(staff(2)); fixture.detectChanges(); finish();
    expect(thread.picked.size()).toBe(0);
    thread.picked.set(6, true); fixture.detectChanges();
    pending.flush({});
    expect(info).not.toHaveBeenCalled(); expect(error).not.toHaveBeenCalled();
    finish(); expect(thread.picked.ids()).toEqual([6]);
  });

  it('si el resultado llega durante la carga, vuelve a leer antes de mostrar una respuesta potencialmente anterior', async () => {
    login(); create(); await accept(tools().removeThread());
    const pending = http.expectOne((r) => r.method === 'DELETE' && r.url === '/api/threads/7');
    fixture.destroy(); fixture.nativeElement.remove();
    fixture = TestBed.createComponent(ThreadComponent); thread = fixture.componentInstance;
    document.body.appendChild(fixture.nativeElement); fixture.detectChanges();
    const initialRead = http.expectOne('/api/threads/7?page=0&size=15');
    pending.flush({ id: 7 });
    initialRead.flush(detail());
    http.match((r) => r.url.endsWith('/similar')).forEach((r) => r.flush([]));
    expect(thread.loading()).toBe(true);
    finish({ ...detail(), deleted: true });
    expect(thread.thread()!.deleted).toBe(true);
    expect(success).not.toHaveBeenCalled();
  });

  it('al terminar un lote, el foco vuelve a moderación sin perderse durante la recarga', async () => {
    jest.useFakeTimers(); login(); create(); thread.picked.set(5, true); fixture.detectChanges();
    const button = fixture.nativeElement.querySelector('.inline-mod-actions button') as HTMLButtonElement;
    button.focus(); await accept(batch().spamSelected());
    http.expectOne('/api/posts/5/spam').flush({}); fixture.detectChanges();
    finish(); jest.advanceTimersByTime(150);
    expect(document.activeElement?.id).toBe('thread-manage');
    jest.useRealTimers();
  });

  it('una recarga de moderación no roba el foco si la persona lo ha movido', async () => {
    jest.useFakeTimers(); login(); create(); thread.picked.set(5, true); fixture.detectChanges();
    const button = fixture.nativeElement.querySelector('.inline-mod-actions button') as HTMLButtonElement;
    button.focus(); await accept(batch().spamSelected());
    http.expectOne('/api/posts/5/spam').flush({}); fixture.detectChanges(); finish();
    const other = fixture.nativeElement.querySelector('#reply-composer textarea') as HTMLTextAreaElement;
    other.focus(); jest.advanceTimersByTime(150);
    expect(document.activeElement).toBe(other);
    jest.useRealTimers();
  });

  it('al quitar la selección desde la barra devuelve el foco a la casilla correspondiente', () => {
    jest.useFakeTimers(); login(); create(); thread.picked.set(5, true); fixture.detectChanges();
    const clear = fixture.nativeElement.querySelector('.inline-mod-clear') as HTMLButtonElement;
    clear.focus(); clear.click(); fixture.detectChanges(); jest.advanceTimersByTime(1);
    expect(document.activeElement?.id).toBe('mod-pick-5');
    expect(thread.picked.size()).toBe(0);
    jest.useRealTimers();
  });

  it('al cerrar con Escape, devuelve el foco al control de gestionar', () => {
    jest.useFakeTimers(); login(); create(); tools().togglePanel(); fixture.detectChanges();
    const input = fixture.nativeElement.querySelector('#thread-rename') as HTMLInputElement;
    input.focus(); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges(); jest.advanceTimersByTime(1);
    expect(document.activeElement?.id).toBe('thread-manage');
    jest.useRealTimers();
  });

  it('al recuperar los destinos devuelve el foco del reintento al selector', () => {
    jest.useFakeTimers(); login(); create(detail(), true); tools().togglePanel(); fixture.detectChanges();
    const retry = fixture.nativeElement.querySelector('[data-action="retry-boards"]') as HTMLButtonElement;
    retry.focus(); retry.click();
    http.expectOne('/api/categories').flush(categories); fixture.detectChanges(); jest.advanceTimersByTime(1);
    expect(document.activeElement?.id).toBe('thread-move-target');
    jest.useRealTimers();
  });
});
