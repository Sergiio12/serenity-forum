import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { MemberCard, Page, Post, ThreadDetail } from '../../core/models/api.models';
import { ThreadComponent } from './thread.component';
import { ThreadStaffToolsComponent } from './thread-staff-tools.component';
import { AuthStore } from '../../core/auth-store';
import { FeedbackService } from '../../core/feedback.service';
import { ConfirmService } from '../../core/confirm.service';

/** Thread map answered to the `/summary` request the first post triggers. */
const MAP_SUMMARY = {
  replies: 2, participants: 1, views: 0, reactions: 0,
  createdAt: '2026-09-01T10:00:00Z', lastPostAt: '2026-09-02T10:00:00Z', topPosters: [], popularPosts: [],
};

const AUTHOR: MemberCard = {
  username: 'nube_tinta',
  role: 'MEMBER',
  title: 'Voz amable',
  trophyPoints: 12,
  postCount: 34,
  likesReceived: 5,
  staff: true,
  online: false,
  createdAt: '2026-01-01T00:00:00Z',
  banned: false,
};

function post(id: number, content: string): Post {
  return {
    id,
    content,
    createdAt: '2026-09-01T10:00:00Z',
    author: AUTHOR,
    authorSignature: null,
    reactionScore: 0,
    myReaction: null,
    reactions: [],
    pinned: false,
    editCount: 0,
    editReason: null,
    ignoredByViewer: false,
  };
}

function detail(over: Partial<ThreadDetail> = {}): ThreadDetail {
  const posts: Page<Post> = {
    items: [post(5, 'Primera línea.'), post(6, 'Respuesta amable.')],
    page: 0,
    size: 15,
    totalElements: 2,
    totalPages: 1,
  };
  return {
    id: 7,
    title: 'Cómo gestiono la ansiedad antes de dormir',
    sticky: false,
    locked: false,
    viewCount: 40,
    replyCount: 2,
    createdAt: '2026-09-01T09:00:00Z',
    author: AUTHOR,
    categorySlug: 'apoyo',
    categoryName: 'Apoyo mutuo',
    watching: false,
    deleted: false,
    poll: null,
    bookmarked: false,
    bestAnswerPostId: null,
    prefix: null,
    tags: [],
    posts,
    ...over,
  };
}

describe('ThreadComponent — herramientas de moderación', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<ThreadComponent>;
  let toasts: string[];
  let confirmAnswer: boolean;
  let confirmPrompts: Array<{ danger?: boolean; title: string }>;

  const create = (): ThreadComponent => {
    fixture = TestBed.createComponent(ThreadComponent);
    fixture.detectChanges();
    http.expectOne('/api/threads/7?page=0&size=15').flush(detail());
    http.expectOne('/api/threads/7/similar?limit=5').flush([]);
    fixture.detectChanges();
    http.match((req) => req.url.endsWith('/summary')).forEach((req) => req.flush(MAP_SUMMARY));
    http.expectOne('/api/categories').flush([]); // destinos de "mover" del panel staff
    fixture.detectChanges();
    return fixture.componentInstance;
  };

  /** The staff strip the page renders for staff; its state lives in the child. */
  const staffTools = (): ThreadStaffToolsComponent =>
    fixture.debugElement.query(By.directive(ThreadStaffToolsComponent)).componentInstance;

  const bootReload = () => {
    http.expectOne('/api/threads/7?page=0&size=15').flush(detail());
    fixture.detectChanges();
  };

  beforeEach(() => {
    toasts = [];
    confirmAnswer = true;
    confirmPrompts = [];
    TestBed.configureTestingModule({
      imports: [ThreadComponent, HttpClientTestingModule],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: of(convertToParamMap({ id: '7' })),
            snapshot: { paramMap: convertToParamMap({ id: '7' }), queryParamMap: convertToParamMap({}) },
          },
        },
        {
          provide: AuthStore,
          useValue: {
            isAuthenticated: () => true,
            isStaff: () => true,
            canModerateContent: () => true,
            can: () => true,
            isAdmin: () => false,
            user: () => AUTHOR,
          },
        },
        {
          provide: FeedbackService,
          useValue: { error: (message: string) => toasts.push(message), success: (message: string) => toasts.push('ok: ' + message) },
        },
        {
          provide: ConfirmService,
          useValue: {
            confirm: (request: { danger?: boolean; title: string }) => {
              confirmPrompts.push(request);
              return Promise.resolve(confirmAnswer);
            },
          },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('fijar y cerrar describen el único indicador que cambia y el hilo del padre lo refleja', async () => {
    const component = create();

    await staffTools().moderate(true, false);
    http.expectOne('/api/threads/7/moderate').flush({});
    fixture.detectChanges();
    await staffTools().moderate(true, true);
    http.expectOne('/api/threads/7/moderate').flush({});
    fixture.detectChanges();
    await staffTools().moderate(false, true);
    http.expectOne('/api/threads/7/moderate').flush({});

    expect(confirmPrompts.map((entry) => entry.title)).toEqual(['Fijar hilo', 'Cerrar hilo', 'Dejar de fijar el hilo']);
    expect(component.thread()!.sticky).toBe(false);
    expect(component.thread()!.locked).toBe(true);
  });

  it('si el servidor rechaza la moderación el hilo vuelve a su estado y avisa', async () => {
    const component = create();

    await staffTools().moderate(true, false);
    expect(component.thread()!.sticky).toBe(true);
    http.expectOne('/api/threads/7/moderate').flush('no', { status: 403, statusText: 'Forbidden' });

    expect(component.thread()!.sticky).toBe(false);
    expect(toasts).toEqual(['Acción de moderación rechazada.']);
  });

  it('el panel se abre precargado con el título y el foro actuales', () => {
    create();
    staffTools().togglePanel();

    expect(staffTools().panelOpen()).toBe(true);
    expect(staffTools().renameBox()).toBe('Cómo gestiono la ansiedad antes de dormir');
    expect(staffTools().moveTarget()).toBe('apoyo');
  });

  it('Escape cierra el panel desde el propio documento', () => {
    create();
    staffTools().togglePanel();
    expect(staffTools().panelOpen()).toBe(true);

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

    expect(staffTools().panelOpen()).toBe(false);
  });

  it('un título de menos de 5 caracteres no sale: aviso sincero al moderador', () => {
    create();
    staffTools().togglePanel();
    staffTools().renameBox.set('cort');

    staffTools().applyRename();

    expect(toasts).toEqual(['El título necesita al menos 5 caracteres.']);
    http.expectNone('/api/threads/7/rename');
    expect(staffTools().panelOpen()).toBe(true);
  });

  it('renombrar recorta, viaja, aplica el hilo recibido y cierra el panel', () => {
    const component = create();
    staffTools().togglePanel();
    staffTools().renameBox.set('  Ansiedad para dormir: guía amable  ');

    staffTools().applyRename();

    const call = http.expectOne('/api/threads/7/rename');
    expect(call.request.method).toBe('POST');
    expect(call.request.body).toEqual({ title: 'Ansiedad para dormir: guía amable' });
    call.flush(detail({ title: 'Ansiedad para dormir: guía amable' }));
    fixture.detectChanges();

    expect(component.thread()!.title).toBe('Ansiedad para dormir: guía amable');
    expect(staffTools().panelOpen()).toBe(false);
  });

  it('si el renombrado falla el panel sigue abierto y avisa', () => {
    const component = create();
    staffTools().togglePanel();
    staffTools().renameBox.set('Título suficientemente largo');

    staffTools().applyRename();
    http.expectOne('/api/threads/7/rename').flush('boom', { status: 500, statusText: 'Server Error' });

    expect(toasts).toEqual(['No se pudo renombrar el hilo.']);
    expect(staffTools().panelOpen()).toBe(true);
    expect(component.thread()!.title).toBe('Cómo gestiono la ansiedad antes de dormir');
  });

  it('mover al MISMO foro no molesta al servidor', () => {
    create();
    staffTools().togglePanel();
    staffTools().moveTarget.set('apoyo');

    staffTools().applyMove();

    http.expectNone('/api/threads/7/move');
    expect(staffTools().panelOpen()).toBe(true);
  });

  it('mover a otro foro viaja y recarga la vista actual', () => {
    create();
    staffTools().togglePanel();
    staffTools().moveTarget.set('desahogo');

    staffTools().applyMove();

    const call = http.expectOne('/api/threads/7/move');
    expect(call.request.method).toBe('POST');
    expect(call.request.body).toEqual({ categorySlug: 'desahogo' });
    call.flush(detail({ categorySlug: 'desahogo', categoryName: 'Desahogo' }));
    bootReload();

    expect(staffTools().panelOpen()).toBe(false);
  });

  it('eliminar exige confirmación peligrosa; cancelar no toca el servidor', async () => {
    create();
    confirmAnswer = false;

    await staffTools().removeThread();

    expect(confirmPrompts.length).toBe(1);
    expect(confirmPrompts[0].title).toBe('Eliminar hilo');
    expect(confirmPrompts[0].danger).toBe(true);
    http.expectNone((request) => request.method === 'DELETE');
  });

  it('eliminar confirmado borra con motivo y recarga; un error manda el aviso', async () => {
    create();

    await staffTools().removeThread();

    const call = http.expectOne((request) => request.method === 'DELETE' && request.url === '/api/threads/7');
    expect(call.request.body).toEqual({ reason: 'Eliminado desde el hilo' });
    call.flush({}, { status: 500, statusText: 'Server Error' });
    expect(toasts).toEqual(['No se pudo eliminar el hilo.']);
    toasts.length = 0;

    await staffTools().removeThread();
    http.expectOne((request) => request.method === 'DELETE').flush({ id: 7 });
    bootReload();
    expect(toasts).toEqual(['ok: Hilo eliminado. Solo lo ve el equipo; puedes restaurarlo desde aquí.']);
  });

  it('tras eliminar, la página sigue (el equipo ve el hilo eliminado), avisa y el foco pasa a «Restaurar» (U-67)', async () => {
    jest.useFakeTimers();
    create();
    document.body.appendChild(fixture.nativeElement);
    const el: HTMLElement = fixture.nativeElement;
    el.querySelector<HTMLButtonElement>('#thread-remove')!.focus();

    await staffTools().removeThread();
    http.expectOne((request) => request.method === 'DELETE').flush({ id: 7 });
    http.expectOne('/api/threads/7?page=0&size=15').flush(detail({ deleted: true }));
    fixture.detectChanges();
    jest.advanceTimersByTime(150);

    expect(el.textContent).toContain('Hilo eliminado: solo lo ve el equipo');
    expect(el.querySelector('app-post-editor')).toBeNull();
    expect(document.activeElement?.id).toBe('thread-restore');

    await staffTools().restoreThread();
    http.expectOne('/api/threads/7/restore').flush({ id: 7 });
    bootReload();
    jest.advanceTimersByTime(150);
    expect(toasts.at(-1)).toBe('ok: Hilo restaurado: vuelve a ser visible para todos.');
    expect(document.activeElement?.id).toBe('thread-remove');
    el.remove();
    jest.useRealTimers();
  });

  it('restaurar confirma sin marcar peligro y vuelve a cargar el hilo', async () => {
    const component = create();
    component.thread.set(detail({ deleted: true }));
    fixture.detectChanges();

    await staffTools().restoreThread();

    expect(confirmPrompts.length).toBe(1);
    expect(confirmPrompts[0].title).toBe('Restaurar hilo');
    expect(confirmPrompts[0].danger).toBeUndefined();
    http.expectOne('/api/threads/7/restore').flush({ id: 7 });
    bootReload();
  });

  it('restaurar cancelado no viaja', async () => {
    const component = create();
    component.thread.set(detail({ deleted: true }));
    confirmAnswer = false;

    await staffTools().restoreThread();

    http.expectNone('/api/threads/7/restore');
  });

  it('la nota de cuarentena habla en tercera persona a quien no es el autor', () => {
    const component = create();
    const held = { ...post(8, 'Mensaje retenido.'), quarantined: true,
      author: { ...AUTHOR, username: 'otra_persona' } };
    const current = component.thread()!;
    component.thread.set({ ...current, posts: { ...current.posts, items: [...current.posts.items, held] } });
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Mensaje en cuarentena: solo lo veis su autor y el equipo');
    expect(text).not.toContain('Tu mensaje está en revisión');
  });
});
