import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { MemberCard, Page, Post, ThreadDetail } from '../../core/models/api.models';
import { ThreadComponent } from './thread.component';
import { AuthStore } from '../../core/auth-store';
import { FeedbackService } from '../../core/feedback.service';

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
  staff: false,
  online: false,
  createdAt: '2026-01-01T00:00:00Z',
  banned: false,
};

function post(id: number, content: string, extra: Partial<Post> = {}): Post {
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
    ...extra,
  };
}

function detail(): ThreadDetail {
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
  };
}

describe('ThreadComponent — reacciones y respuesta', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<ThreadComponent>;
  let authed: boolean;
  let toasts: string[];

  beforeEach(() => {
    authed = true;
    toasts = [];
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
            isAuthenticated: () => authed,
            isStaff: () => false,
            canModerateContent: () => false,
            can: () => false,
            isAdmin: () => false,
            user: () => (authed ? { ...AUTHOR, id: 1, username: 'lectora' } : null),
          },
        },
        {
          provide: FeedbackService,
          useValue: {
            error: (message: string) => toasts.push('error: ' + message),
            success: (message: string) => toasts.push('success: ' + message),
            info: (message: string) => toasts.push('info: ' + message),
          },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  const create = (): ThreadComponent => {
    fixture = TestBed.createComponent(ThreadComponent);
    fixture.detectChanges();
    http.expectOne('/api/threads/7?page=0&size=15').flush(detail());
    http.expectOne('/api/threads/7/similar?limit=5').flush([]);
    fixture.detectChanges();
    http.match((req) => req.url.endsWith('/summary')).forEach((req) => req.flush(MAP_SUMMARY));
    fixture.detectChanges();
    return fixture.componentInstance;
  };

  const postOf = (component: ThreadComponent, id: number) =>
    component.thread()!.posts.items.find((item) => item.id === id)!;

  it('sin sesión lleva al login y no dispara ninguna petición', () => {
    authed = false;
    const component = create();
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    component.react(postOf(component, 5), 'LIKE');
    expect(navigate).toHaveBeenCalledWith(['/login'], { queryParams: { returnUrl: '/t/7' } });
  });

  it('ofrece responder al principio y enfoca el editor del hilo', () => {
    create();
    const root = fixture.nativeElement as HTMLElement;
    const reply = root.querySelector<HTMLButtonElement>('.thread-actions .thread-reply')!;
    const editor = root.querySelector<HTMLTextAreaElement>('#reply-composer textarea')!;

    expect(reply.textContent).toContain('Responder');
    reply.click();
    expect(document.activeElement).toBe(editor);
  });

  it('no ofrece responder ni citar en un hilo cerrado, eliminado o pendiente de revisión', () => {
    const component = create();
    const root = fixture.nativeElement as HTMLElement;
    for (const changes of [{ locked: true }, { deleted: true }, { awaitingReview: true }]) {
      component.thread.set({ ...detail(), ...changes });
      fixture.detectChanges();
      expect(root.querySelector('.thread-reply')).toBeNull();
      expect(root.querySelector('.reply-btn')).toBeNull();
      expect(root.querySelector('[title="Citar mensaje"]')).toBeNull();
      expect(root.querySelector('.like-btn')).not.toBeNull();
    }
  });

  it('permite a un visitante iniciar sesión y regresar al mismo hilo para responder', () => {
    authed = false;
    create();
    const reply = fixture.nativeElement.querySelector('.thread-actions .thread-reply') as HTMLAnchorElement;
    expect(reply.getAttribute('href')).toContain('/login?returnUrl=');
    expect(decodeURIComponent(reply.getAttribute('href')!)).toContain('/t/7');
  });

  it('primera reacción: contador al aire, selector cerrado y confirmación del servidor', () => {
    const component = create();
    component.reactionPickerFor.set(5);
    component.react(postOf(component, 5), 'LOVE');

    const optimistic = postOf(component, 5);
    expect(optimistic.myReaction).toBe('LOVE');
    expect(optimistic.reactions).toEqual([{ type: 'LOVE', count: 1 }]);
    expect(optimistic.reactionScore).toBe(1);
    expect(component.reactionPickerFor()).toBeNull();

    const request = http.expectOne('/api/posts/5/react');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ type: 'LOVE' });
    request.flush({ reactionScore: 3, myReaction: 'LOVE', reactions: [{ type: 'LOVE', count: 4 }] });

    expect(postOf(component, 5).reactionScore).toBe(3);
    expect(postOf(component, 5).reactions).toEqual([{ type: 'LOVE', count: 4 }]);
  });

  it('el pie pone «Me gusta» a la derecha junto a «Responder» y las herramientas a la izquierda (U-82)', () => {
    create();
    const root = fixture.nativeElement as HTMLElement;
    const foot = root.querySelector('.post-foot') as HTMLElement;
    const tools = foot.querySelector('.post-tools') as HTMLElement;
    const primary = foot.querySelector('.post-primary') as HTMLElement;
    // Left: the «…» menu, the quotes; right: thanks, like, picker, reply — in that order.
    expect(tools.querySelector('.menu-anchor')).not.toBeNull();
    expect(tools.querySelector('[title="Citar mensaje"]')).not.toBeNull();
    expect(tools.querySelector('.like-btn')).toBeNull();
    const order = Array.from(primary.querySelectorAll('button')).map((button) => button.className.split(' ')[0]);
    expect(order).toEqual(['thanks-btn', 'like-btn', 'picker-btn', 'post-action']);
    expect(foot.children[0]).toBe(tools);
    expect(foot.children[1]).toBe(primary);

    // «Me gusta» reacts LIKE directly and lights up when it is the viewer's reaction.
    const like = primary.querySelector('.like-btn') as HTMLButtonElement;
    expect(like.getAttribute('aria-pressed')).toBe('false');
    like.click();
    fixture.detectChanges();
    const request = http.expectOne('/api/posts/5/react');
    expect(request.request.body).toEqual({ type: 'LIKE' });
    request.flush({ reactionScore: 1, myReaction: 'LIKE', reactions: [{ type: 'LIKE', count: 1 }] });
    fixture.detectChanges();
    expect(like.getAttribute('aria-pressed')).toBe('true');
    expect(like.textContent).toContain('Te gusta');
    expect(tools.querySelector('.reaction-chip')).not.toBeNull();
  });

  it('repetir la misma reacción la retira y poda el contador a cero', () => {
    const component = create();
    // Estado inicial: ya había reaccionado con LIKE.
    component.thread.set({
      ...component.thread()!,
      posts: {
        ...component.thread()!.posts,
        items: [
          post(5, 'Primera línea.', { myReaction: 'LIKE', reactionScore: 1, reactions: [{ type: 'LIKE', count: 1 }] }),
          post(6, 'Respuesta amable.'),
        ],
      },
    });

    component.react(postOf(component, 5), 'LIKE');

    const toggled = postOf(component, 5);
    expect(toggled.myReaction).toBeNull();
    expect(toggled.reactions).toEqual([]); // podado al tocar cero
    expect(toggled.reactionScore).toBe(0);

    http.expectOne('/api/posts/5/react').flush({ reactionScore: 0, myReaction: null, reactions: [] });
    expect(postOf(component, 5).reactionScore).toBe(0);
  });

  it('cambiar de reacción traslada el voto sin inflar el total y ordena mayor a menor', () => {
    const component = create();
    component.thread.set({
      ...component.thread()!,
      posts: {
        ...component.thread()!.posts,
        items: [
          post(5, 'Primera línea.', {
            myReaction: 'SAD',
            reactionScore: 4,
            reactions: [{ type: 'SAD', count: 2 }, { type: 'WOW', count: 3 }],
          }),
          post(6, 'Respuesta amable.'),
        ],
      },
    });

    component.react(postOf(component, 5), 'WOW');

    const switched = postOf(component, 5);
    expect(switched.myReaction).toBe('WOW');
    expect(switched.reactions).toEqual([{ type: 'WOW', count: 4 }, { type: 'SAD', count: 1 }]);
    expect(switched.reactionScore).toBe(4); // delta cero al mover el voto

    http.expectOne('/api/posts/5/react').flush({
      reactionScore: 5, myReaction: 'WOW', reactions: [{ type: 'WOW', count: 4 }, { type: 'SAD', count: 1 }],
    });
    expect(postOf(component, 5).reactionScore).toBe(5);
  });

  it('las gracias son independientes de la reacción y actualizan su contador', () => {
    const component = create();
    component.thread.set({
      ...component.thread()!,
      posts: {
        ...component.thread()!.posts,
        items: [
          post(5, 'Primera línea.', {
            myReaction: 'LOVE', reactionScore: 1, reactions: [{ type: 'LOVE', count: 1 }],
            thanksCount: 0, thankedByMe: false,
          }),
          post(6, 'Respuesta amable.'),
        ],
      },
    });

    component.toggleThanks(postOf(component, 5));

    const optimistic = postOf(component, 5);
    expect(optimistic.thanksCount).toBe(1);
    expect(optimistic.thankedByMe).toBe(true);
    expect(optimistic.myReaction).toBe('LOVE');
    expect(optimistic.reactionScore).toBe(1);

    const request = http.expectOne('/api/posts/5/thank');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({});
    request.flush({ thanksCount: 3, thankedByMe: true });

    expect(postOf(component, 5).thanksCount).toBe(3);
    expect(postOf(component, 5).thankedByMe).toBe(true);
    expect(postOf(component, 5).myReaction).toBe('LOVE');

    component.toggleThanks(postOf(component, 5));
    expect(postOf(component, 5).thanksCount).toBe(2);
    expect(postOf(component, 5).thankedByMe).toBe(false);
    http.expectOne('/api/posts/5/thank').flush({ thanksCount: 2, thankedByMe: false });
  });

  it('«Quién reaccionó» solo aparece en mensajes con reacciones y abre el diálogo con su lista', () => {
    const component = create();
    const buttons = () => (fixture.nativeElement as HTMLElement).querySelectorAll('.reactors-btn');
    expect(buttons().length).toBe(0);

    component.thread.set({
      ...component.thread()!,
      posts: {
        ...component.thread()!.posts,
        items: [
          post(5, 'Primera línea.', { reactionScore: 1, reactions: [{ type: 'LIKE', count: 1 }] }),
          post(6, 'Respuesta amable.'),
        ],
      },
    });
    fixture.detectChanges();
    expect(buttons().length).toBe(1);

    (buttons()[0] as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(component.reactorsFor()).toBe(5);
    http.expectOne('/api/posts/5/reactions').flush({ total: 1, groups: [{ type: 'LIKE', label: 'Me gusta', count: 1,
      members: [{ member: AUTHOR, reactedAt: '2026-09-24T10:00:00Z' }] }] });
    fixture.detectChanges();
    const dialog = (fixture.nativeElement as HTMLElement).querySelector('app-reactors-dialog') as HTMLElement;
    expect(dialog.textContent).toContain('Quién reaccionó');
    expect(dialog.textContent).toContain(AUTHOR.username);

    component.onEscape();
    fixture.detectChanges();
    expect(component.reactorsFor()).toBeNull();
    expect((fixture.nativeElement as HTMLElement).querySelector('app-reactors-dialog')).toBeNull();
  });

  it('el menú «…» sobrevive a los clics dentro de su anclaje y se cierra con cualquier otro', () => {
    const component = create();
    const root = fixture.nativeElement as HTMLElement;
    const trigger = root.querySelector('.menu-anchor button') as HTMLButtonElement;
    trigger.click();
    fixture.detectChanges();
    expect(component.menuFor()).not.toBeNull();

    // A click on an item inside the anchor bubbles to the document without closing the menu by itself.
    component.onDocumentClick({ target: root.querySelector('.post-menu') } as unknown as Event);
    expect(component.menuFor()).not.toBeNull();

    component.onDocumentClick({ target: root.querySelector('h1') } as unknown as Event);
    expect(component.menuFor()).toBeNull();
  });

  it('abrir un menú o el selector cierra la otra capa sin duplicar acciones', () => {
    const component = create();
    const root = fixture.nativeElement as HTMLElement;
    const menu = root.querySelector('.menu-anchor button') as HTMLButtonElement;
    const picker = root.querySelector('.picker-btn') as HTMLButtonElement;

    menu.click(); fixture.detectChanges();
    expect(component.menuFor()).not.toBeNull();
    picker.click(); fixture.detectChanges();
    expect(component.menuFor()).toBeNull();
    expect(component.reactionPickerFor()).not.toBeNull();
    expect(root.querySelector('.post-menu')).toBeNull();

    menu.click(); fixture.detectChanges();
    expect(component.reactionPickerFor()).toBeNull();
    expect(component.menuFor()).not.toBeNull();
    expect(root.querySelector('.picker')).toBeNull();
  });

  it('el selector de reacciones se abre con un clic real y sobrevive al burbujeo hasta el documento', () => {
    const component = create();
    const root = fixture.nativeElement as HTMLElement;
    const trigger = root.querySelector('.picker-btn') as HTMLButtonElement;
    // Un clic de verdad: el (click) del botón abre y el mismo evento llega a document:click.
    trigger.click();
    fixture.detectChanges();
    expect(component.reactionPickerFor()).not.toBeNull();
    expect(root.querySelector('.picker')).not.toBeNull();
    expect(trigger.getAttribute('aria-expanded')).toBe('true');

    // Un clic fuera del anclaje sí lo cierra.
    (root.querySelector('h1') as HTMLElement).click();
    fixture.detectChanges();
    expect(component.reactionPickerFor()).toBeNull();
    expect(root.querySelector('.picker')).toBeNull();
  });

  it('Escape o elegir una reacción cierran el selector y devuelven el foco a su botón', () => {
    const component = create();
    const root = fixture.nativeElement as HTMLElement;
    const trigger = root.querySelector('.picker-btn') as HTMLButtonElement;
    trigger.click();
    fixture.detectChanges();
    const option = root.querySelector('.picker-option') as HTMLButtonElement;
    option.focus();
    expect(document.activeElement).toBe(option);

    component.onEscape();
    fixture.detectChanges();
    expect(root.querySelector('.picker')).toBeNull();
    expect(document.activeElement).toBe(trigger);

    // Elegir una opción también cierra y vuelve al botón, no a <body>.
    trigger.click();
    fixture.detectChanges();
    (root.querySelector('.picker-option') as HTMLButtonElement).focus();
    component.react(postOf(component, 5), 'LIKE');
    fixture.detectChanges();
    expect(document.activeElement).toBe(trigger);
    http.expectOne((req) => req.url.endsWith('/react')).flush({ reactionScore: 1, myReaction: 'LIKE', reactions: [{ type: 'LIKE', count: 1 }] });
  });

  it('un fallo deja el mensaje EXACTAMENTE como estaba y avisa', () => {
    const component = create();
    const before = { ...postOf(component, 5), reactions: [...postOf(component, 5).reactions] };

    component.react(postOf(component, 5), 'LIKE');
    http.expectOne('/api/posts/5/react').flush('fallo', { status: 500, statusText: 'Server Error' });

    expect(postOf(component, 5)).toEqual(before);
    expect(toasts).toEqual(['error: No se pudo registrar la reacción.']);
  });

  it('publicar: limpia redactor y borrador, inserta en la última página y desbloquea', () => {
    jest.useFakeTimers();
    localStorage.setItem('serenity.draft.reply.7', 'borrador');
    const component = create();
    component.replyBox.set('  Una respuesta sincera  ');
    component.replySensitive.set(true);

    component.sendReply();

    const request = http.expectOne('/api/threads/7/posts');
    expect(request.request.body).toEqual({ content: 'Una respuesta sincera', sensitiveContent: true });
    request.flush(post(9, 'Una respuesta sincera'));

    expect(component.replyBox()).toBe('');
    expect(component.replySensitive()).toBe(false);
    expect(component.sending()).toBe(false);
    expect(localStorage.getItem('serenity.draft.reply.7')).toBeNull();
    expect(component.thread()!.posts.items.map((item) => item.id)).toEqual([5, 6, 9]);
    // Se anuncia (región viva del FeedbackService) y el foco va al mensaje nuevo, no a <body>.
    expect(toasts).toEqual(['info: Hemos recuperado el borrador que dejaste a medio escribir.', 'success: Respuesta publicada.']);
    fixture.detectChanges();
    jest.advanceTimersByTime(100);
    expect(document.activeElement?.id).toBe('post-9');

    localStorage.removeItem('serenity.draft.reply.7');
    jest.useRealTimers();
  });

  it('publicar vacío no llama nada; el error desbloquea y avisa', () => {
    const component = create();
    component.replyBox.set('   ');
    component.sendReply();
    http.expectNone('/api/threads/7/posts');

    component.replyBox.set('Algo válido y con carne');
    component.sendReply();
    http.expectOne('/api/threads/7/posts')
      .flush({ detail: 'El mensaje quedó retenido.' }, { status: 400, statusText: 'Bad Request' });

    expect(component.sending()).toBe(false);
    expect(toasts.some((message) => message.includes('retenido'))).toBe(true);
  });

  it('denunciar: el diálogo espera ocupado, un segundo envío no duplica y el fallo lo deja abierto', () => {
    const component = create();
    component.askReport(postOf(component, 6));
    fixture.detectChanges();

    component.sendReport({ reason: 'Motivo suficiente', category: 'RULE_BREAK' });
    component.sendReport({ reason: 'Motivo suficiente', category: 'RULE_BREAK' });
    fixture.detectChanges();
    const button = fixture.nativeElement.querySelector('.report-dialog .btn-primary') as HTMLButtonElement;
    expect(component.reportSending()).toBe(true);
    expect(button.getAttribute('aria-busy')).toBe('true');
    expect(button.disabled).toBe(false);

    const request = http.expectOne('/api/reports');
    http.expectNone((req) => req.url === '/api/reports');
    request.flush({ title: 'No disponible' }, { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();

    expect(component.reportSending()).toBe(false);
    expect(component.reportingPostId()).toBe(6);
    expect(fixture.nativeElement.querySelector('.report-dialog')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('.report-error')?.textContent).toContain('No se pudo enviar la denuncia.');
    expect(toasts).toEqual([]); // el aviso no queda oculto detrás del modal

    component.sendReport({ reason: 'Motivo suficiente', category: 'RULE_BREAK' }); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.report-error')).toBeNull();
    http.expectOne('/api/reports').flush({ id: 1 });
    fixture.detectChanges();
    expect(component.reportingPostId()).toBeNull();
    expect(fixture.nativeElement.querySelector('.report-dialog')).toBeNull();
  });
});
