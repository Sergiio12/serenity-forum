import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject, NEVER } from 'rxjs';

import { AuthStore } from '../../core/auth-store';
import { ConfirmService } from '../../core/confirm.service';
import { FeedbackService } from '../../core/feedback.service';
import { MemberCard, SelfUser, ThreadListItem } from '../../core/models/api.models';
import { NotificationStreamService } from '../../core/notification-stream.service';
import { ThreadModerationOperations } from '../thread/thread-moderation-state';
import { CategoryComponent } from './category.component';
import { CategoryInlineModComponent } from './category-inline-mod.component';

const author = { username: 'autora', role: 'MEMBER', title: '', trophyPoints: 0, postCount: 0,
  likesReceived: 0, staff: false, online: false, createdAt: '2026-01-01T00:00:00Z', banned: false } as MemberCard;
const staff = (id = 1, permissions = ['moderation.posts']): SelfUser =>
  ({ ...author, id, username: `equipo_${id}`, permissions } as SelfUser);
const item = (id: number, slug = 'apoyo'): ThreadListItem => ({ id, title: `Hilo ${id}`, sticky: false,
  locked: false, replyCount: 0, viewCount: 0, createdAt: '2026-01-01T00:00:00Z',
  lastPostAt: '2026-01-01T00:00:00Z', solved: false, author, categorySlug: slug, categoryName: slug,
  prefix: null, tags: [] });
const group = (slug: string) => ({ slug, name: slug, description: '', forums: [{ slug, name: slug,
  description: '', threadsCount: 3, messagesCount: 3, latestPost: null, unread: false }] });
const page = (slug = 'apoyo', ids = [1, 2, 3]) => ({ items: ids.map((id) => item(id, slug)),
  page: 0, size: 15, totalElements: ids.length, totalPages: 1 });

describe('Moderación en categorías: selección, sesión y concurrencia', () => {
  let fixture: ComponentFixture<CategoryComponent>;
  let component: CategoryComponent;
  let http: HttpTestingController;
  let auth: AuthStore;
  let confirm: ConfirmService;
  let params: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let info: jest.SpyInstance;
  let error: jest.SpyInstance;

  const login = (account = staff()) => auth.applyResponse({ token: `sesion-${account.id}`, user: account });
  const batch = () => fixture.debugElement.query(By.directive(CategoryInlineModComponent)).componentInstance as CategoryInlineModComponent;
  const finish = (slug = 'apoyo', ids = [1, 2, 3]) => {
    http.match((request) => request.method === 'GET' && request.url === `/api/categories/${slug}`)
      .forEach((request) => request.flush(group(slug)));
    http.expectOne((request) => request.method === 'GET' && request.url === `/api/categories/${slug}/threads`)
      .flush(page(slug, ids));
    http.match((request) => request.method === 'POST' && request.url === `/api/categories/${slug}/visit`)
      .forEach((request) => request.flush(null));
    fixture.detectChanges();
  };
  const create = (withResult = true) => {
    fixture = TestBed.createComponent(CategoryComponent);
    component = fixture.componentInstance;
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    http.expectOne('/api/prefixes').flush([]);
    if (withResult) { finish(); }
  };
  const go = (slug: string) => params.next(convertToParamMap({ slug }));
  const accept = async (question: Promise<void>) => { confirm.settle(true); await question; };

  beforeEach(() => {
    sessionStorage.clear(); localStorage.clear();
    params = new BehaviorSubject(convertToParamMap({ slug: 'apoyo' }));
    TestBed.configureTestingModule({ imports: [CategoryComponent, HttpClientTestingModule], providers: [provideRouter([]),
      { provide: ActivatedRoute, useValue: { paramMap: params } },
      { provide: NotificationStreamService, useValue: { events: NEVER, sync: () => undefined, close: () => undefined } }] });
    http = TestBed.inject(HttpTestingController); auth = TestBed.inject(AuthStore); confirm = TestBed.inject(ConfirmService);
    const feedback = TestBed.inject(FeedbackService);
    info = jest.spyOn(feedback, 'info'); error = jest.spyOn(feedback, 'error');
    jest.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
  });

  afterEach(() => {
    confirm.settle(false); fixture?.destroy(); fixture?.nativeElement.remove();
    http.verify({ ignoreCancelled: true }); sessionStorage.clear(); localStorage.clear(); jest.restoreAllMocks();
  });

  it('conserva seleccionados solo los hilos que fallaron, para poder reintentarlos', async () => {
    login(); create(); component.picked.set(1, true); component.picked.set(2, true); fixture.detectChanges();
    (fixture.nativeElement.querySelector('#category-batch-lock') as HTMLButtonElement).focus();
    await accept(batch().apply('lock'));
    http.expectOne('/api/threads/1/moderate').flush(item(1));
    http.expectOne('/api/threads/2/moderate').flush('no', { status: 503, statusText: 'Unavailable' });
    expect(component.picked.ids()).toEqual([2]);
    expect(error).toHaveBeenCalledWith('Completados: 1. No completados: 1.');
    fixture.detectChanges(); finish();
    await new Promise((resolve) => setTimeout(resolve));
    expect(component.picked.ids()).toEqual([2]);
    expect(document.activeElement).toBe(fixture.nativeElement.querySelector('#category-batch-lock'));
  });

  it('al quitar la selección desde la barra devuelve el foco a su primer hilo', async () => {
    login(); create(); component.picked.set(1, true); fixture.detectChanges();
    const clear = fixture.nativeElement.querySelector('.inline-mod-clear') as HTMLButtonElement;
    clear.focus(); clear.click(); fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    expect(component.picked.size()).toBe(0);
    expect(document.activeElement).toBe(fixture.nativeElement.querySelector('#category-pick-1'));
  });

  it('tras eliminar un hilo, devuelve el foco a la siguiente selección disponible', async () => {
    login(); create(); component.picked.set(1, true); fixture.detectChanges();
    (fixture.nativeElement.querySelector('#category-batch-delete') as HTMLButtonElement).focus();
    await accept(batch().apply('delete'));
    http.expectOne((request) => request.method === 'DELETE' && request.url === '/api/threads/1').flush(item(1));
    fixture.detectChanges(); finish('apoyo', [2, 3]);
    await new Promise((resolve) => setTimeout(resolve));
    expect(document.activeElement).toBe(fixture.nativeElement.querySelector('#category-pick-2'));
  });

  it('no borra una nueva selección hecha mientras el lote estaba en vuelo', async () => {
    login(); create(); component.picked.set(1, true); component.picked.set(2, true); fixture.detectChanges();
    await accept(batch().apply('pin'));
    const first = http.expectOne('/api/threads/1/moderate');
    const second = http.expectOne('/api/threads/2/moderate');
    component.picked.set(1, false); component.picked.set(3, true);
    first.flush(item(1)); second.flush(item(2));
    expect(component.picked.ids()).toEqual([2, 3]);
    finish();
    expect(component.picked.ids()).toEqual([2, 3]);
  });

  it('invalida la pregunta si se cambia y se restaura la selección antes de confirmar', async () => {
    login(); create(); component.picked.set(1, true); fixture.detectChanges();
    const question = batch().apply('delete');
    component.picked.set(1, false); component.picked.set(1, true);
    expect(confirm.current()).toBeNull();
    await accept(question);
    http.expectNone((request) => request.method === 'DELETE' && request.url.startsWith('/api/threads/'));
    expect(component.picked.ids()).toEqual([1]);
  });

  it('al cambiar de foro invalida la confirmación antes del siguiente render', async () => {
    login(); create(); component.picked.set(1, true); fixture.detectChanges();
    const question = batch().apply('delete');
    go('descanso');
    expect(confirm.current()).toBeNull();
    await accept(question);
    http.expectNone((request) => request.method === 'DELETE' && request.url.startsWith('/api/threads/'));
    finish('descanso', [4]);
    expect(component.picked.size()).toBe(0);
  });

  it('un nuevo moderador no hereda la selección ni la pregunta del anterior', async () => {
    login(); create(); component.picked.set(1, true); fixture.detectChanges();
    const question = batch().apply('delete');
    login(staff(2));
    expect(confirm.current()).toBeNull();
    fixture.detectChanges();
    await accept(question);
    http.expectNone((request) => request.method === 'DELETE' && request.url.startsWith('/api/threads/'));
    expect(component.picked.size()).toBe(0);
    finish();
    component.picked.set(2, true); fixture.detectChanges();
    const next = batch().apply('lock');
    expect(confirm.current()?.title).toBe('Cerrar hilo');
    confirm.settle(false); await next;
  });

  it('al perder el permiso cancela la pregunta y limpia la selección, incluso si después se recupera', async () => {
    login(); create(); component.picked.set(1, true); fixture.detectChanges();
    const question = batch().apply('lock');
    auth.updateUser(staff(1, []));
    expect(confirm.current()).toBeNull();
    fixture.detectChanges(); await accept(question); finish();
    http.expectNone('/api/threads/1/moderate');
    expect(component.picked.size()).toBe(0);
    expect(fixture.nativeElement.querySelector('.mod-pick')).toBeNull();
    auth.updateUser(staff(1)); fixture.detectChanges(); finish();
    expect(fixture.nativeElement.querySelector('.mod-pick')).not.toBeNull();
    expect(component.picked.size()).toBe(0);
  });

  it('la barra anterior no puede actuar sobre un foro cargado antes del siguiente render', async () => {
    login(); create(); component.picked.set(1, true); fixture.detectChanges();
    const old = batch();
    go('descanso');
    http.expectOne('/api/categories/descanso').flush(group('descanso'));
    http.expectOne((request) => request.url === '/api/categories/descanso/threads').flush(page('descanso', [4]));
    http.match('/api/categories/descanso/visit').forEach((request) => request.flush(null));
    component.picked.set(4, true);
    await old.apply('delete');
    expect(confirm.current()).toBeNull();
    http.expectNone((request) => request.method === 'DELETE' && request.url.startsWith('/api/threads/'));
    fixture.detectChanges();
    const question = batch().apply('delete');
    expect(confirm.current()?.title).toBe('Eliminar hilo');
    confirm.settle(false); await question;
  });

  it('un cambio de cuenta cancela la lectura anterior y carga de nuevo para el nuevo usuario', () => {
    login(); create(false);
    const oldBoard = http.expectOne('/api/categories/apoyo');
    const oldThreads = http.expectOne((request) => request.url === '/api/categories/apoyo/threads');
    login(staff(2)); fixture.detectChanges();
    expect(oldBoard.cancelled).toBe(true);
    expect(oldThreads.cancelled).toBe(true);
    http.match('/api/categories/apoyo/visit').forEach((request) => request.flush(null));
    finish('apoyo', [2, 3]);
    expect(component.threads().items.map((thread) => thread.id)).toEqual([2, 3]);
  });

  it('una respuesta del lote anterior solo invalida la vista del nuevo moderador', async () => {
    login(); create(); component.picked.set(1, true); fixture.detectChanges();
    await accept(batch().apply('pin'));
    const write = http.expectOne('/api/threads/1/moderate');
    login(staff(2)); fixture.detectChanges(); finish();
    component.picked.set(2, true); fixture.detectChanges();
    expect(write.cancelled).toBe(false);
    write.flush(item(1));
    expect(info).not.toHaveBeenCalled(); expect(error).not.toHaveBeenCalled();
    finish();
    expect(component.picked.ids()).toEqual([2]);
  });

  it('mantiene el bloqueo y la petición al salir, sin aplicar el resultado a otra vista', async () => {
    login(); create(); component.picked.set(1, true); fixture.detectChanges();
    await accept(batch().apply('pin'));
    const write = http.expectOne('/api/threads/1/moderate');
    expect(TestBed.inject(ThreadModerationOperations).busy(1)).toBe(true);
    go('descanso'); fixture.detectChanges(); finish('descanso', [4]);
    go('apoyo'); fixture.detectChanges(); finish();
    component.picked.set(1, true); fixture.detectChanges();
    expect(batch().busy()).toBe(true);
    await batch().apply('delete');
    expect(confirm.current()).toBeNull();
    expect(write.cancelled).toBe(false);
    write.flush(item(1));
    expect(info).not.toHaveBeenCalled(); expect(error).not.toHaveBeenCalled();
    expect(TestBed.inject(ThreadModerationOperations).busy(1)).toBe(false);
    finish();
    expect(component.picked.ids()).toEqual([1]);
  });

  it('cancela lecturas de un foro anterior y no mezcla su respuesta con el nuevo', () => {
    login(); create(false);
    const oldBoard = http.expectOne('/api/categories/apoyo');
    const oldThreads = http.expectOne((request) => request.url === '/api/categories/apoyo/threads');
    go('descanso');
    expect(oldBoard.cancelled).toBe(true);
    expect(oldThreads.cancelled).toBe(true);
    http.match('/api/categories/apoyo/visit').forEach((request) => request.flush(null));
    finish('descanso', [4]);
    expect(component.board()?.slug).toBe('descanso');
    expect(component.threads().items.map((thread) => thread.id)).toEqual([4]);
  });
});
