import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of, throwError } from 'rxjs';

import { NewThreadComponent } from './new-thread.component';
import { ForumApi } from '../../core/forum-api.service';
import { FeedbackService } from '../../core/feedback.service';
import { CategoryGroup, SearchResults, ThreadListItem, ThreadPrefix } from '../../core/models/api.models';

const DRAFT_PREFIX = 'serenity.draft.';

const buildBoard = (): CategoryGroup => ({
  slug: 'desahogo',
  name: 'Desahogo',
  description: 'Cuéntanos qué te pasa.',
  forums: [{
    slug: 'desahogo',
    name: 'Desahogo',
    description: 'Un rincón para soltar.',
    threadsCount: 10,
    messagesCount: 140,
    latestPost: null,
    unread: false,
  }],
});

const buildSearch = (count: number): SearchResults => ({
  query: 'dormir',
  threads: {
    items: Array.from({ length: count }, (_, index) => ({
      id: index + 1,
      title: 'Hilo ' + index,
      sticky: false,
      locked: false,
      replyCount: 0,
      viewCount: 0,
      createdAt: '2026-09-10T10:00:00Z',
      lastPostAt: '2026-09-10T10:00:00Z',
      solved: false,
      author: {
        username: 'nube_tinta', role: 'MEMBER', title: '', trophyPoints: 0,
        postCount: 0, likesReceived: 0, staff: false, online: false,
        createdAt: '2024-01-01T00:00:00Z', banned: false,
      },
      categorySlug: 'desahogo',
      categoryName: 'Desahogo',
      prefix: null,
      tags: [],
    } as ThreadListItem)),
    page: 0, size: 5, totalElements: count, totalPages: 1,
  },
  posts: { items: [], page: 0, size: 5, totalElements: 0, totalPages: 0 },
  members: { items: [], page: 0, size: 5, totalElements: 0, totalPages: 0 },
});

type CreateCall = {
  slug: string; title: string; content: string; sensitive: boolean;
  poll: unknown; prefix: string | null; tags: string[];
};

describe('NewThreadComponent — editor de hilo nuevo', () => {
  let fixture: ComponentFixture<NewThreadComponent>;
  let createCalls: CreateCall[];
  let createFails: boolean;
  let createProblem: unknown;
  let boardMissing: boolean;
  let searchCalls: string[];
  let toasts: Array<{ kind: string; message: string }>;

  const setup = () => {
    TestBed.configureTestingModule({
      imports: [NewThreadComponent],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap({ slug: 'desahogo' }) } },
        },
        {
          provide: ForumApi,
          useValue: {
            prefixes: () => of([{ key: 'diario', title: 'Diario', cssClass: 'prefix-diario' } as ThreadPrefix]),
            category: () => (boardMissing
              ? throwError(() => ({ status: 404, error: { detail: 'Foro no encontrado: desahogo' } }))
              : of(buildBoard())),
            search: (query: string) => {
              searchCalls.push(query);
              return of(buildSearch(6));
            },
            createThread: (slug: string, title: string, content: string, sensitive: boolean, poll: unknown, prefix: string | null, tags: string[]) => {
              createCalls.push({ slug, title, content, sensitive, poll, prefix, tags });
              return createFails
                ? throwError(() => Object.assign(new Error('400'), { status: 400, error: createProblem }))
                : of({ id: 42 } as { id: number });
            },
          },
        },
        {
          provide: FeedbackService,
          useValue: {
            info: (message: string) => toasts.push({ kind: 'info', message }),
            error: (message: string) => toasts.push({ kind: 'error', message }),
          },
        },
      ],
    });
    fixture = TestBed.createComponent(NewThreadComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  };

  beforeEach(() => {
    localStorage.clear();
    createCalls = [];
    createFails = false;
    createProblem = { detail: 'Palabra vetada en el título.' };
    boardMissing = false;
    searchCalls = [];
    toasts = [];
  });

  it('recupera el borrador guardado del tablón y avisa', () => {
    localStorage.setItem(DRAFT_PREFIX + 'new.desahogo.title', 'Semana rara');
    localStorage.setItem(DRAFT_PREFIX + 'new.desahogo.body', 'Quería contar esto desde hace días…');
    const component = setup();

    expect(component.title()).toBe('Semana rara');
    expect(component.content()).toContain('Quería contar esto desde hace días');
    expect(toasts).toEqual([{ kind: 'info', message: 'Hemos recuperado el borrador de tu hilo.' }]);
  });

  it('aplica la plantilla guiada: rellena si está vacío, encadena si ya hay texto', () => {
    const component = setup();
    expect(component.templatesVisible).toBe(true);

    component.applyTemplate('semana');
    const first = component.content() ?? '';
    expect(first).toContain('Lo mejor de la semana');
    expect(component.templateUsed()).toBe('semana');

    component.applyTemplate('desahogo');
    // Encadena al texto actual TRIMADO con una única línea vacía entre medias.
    const blankLine = String.fromCharCode(10, 10);
    expect(component.content()).toBe(first.trim() + blankLine + component.templates[2].body);
  });

  it('valida longitudes mínimas de título y mensaje sin molestar al servidor', () => {
    const component = setup();
    component.title.set('hola');
    component.content.set('corto');
    component.submit();

    expect(component.error()).toBe('El título necesita al menos 5 caracteres y el mensaje al menos 10.');
    expect(createCalls).toEqual([]);
  });

  it('la encuesta exige pregunta y dos opciones antes de publicar', () => {
    const component = setup();
    component.title.set('Título suficientemente largo');
    component.content.set('Un mensaje con más de diez caracteres.');
    component.togglePoll();
    component.pollQuestion.set('¿?');
    component.submit();

    expect(component.error()).toBe('La encuesta necesita una pregunta (3+ caracteres) y al menos 2 opciones.');
    expect(createCalls).toEqual([]);

    component.pollQuestion.set('¿Cómo va vuestra semana?');
    component.pollOptions.set(['Bien', 'Regular', '  ']);
    component.submit();

    expect(createCalls).toHaveLength(1);
    expect(createCalls[0].poll).toEqual({ question: '¿Cómo va vuestra semana?', options: ['Bien', 'Regular'] });
  });

  it('publica con argumentos limpios, limpia el borrador y navega al hilo', () => {
    localStorage.setItem(DRAFT_PREFIX + 'new.desahogo.title', 'borrador');
    const component = setup();
    const router = TestBed.inject(Router);
    const navigate = jest.spyOn(router, 'navigate').mockResolvedValue(true);

    component.title.set('Mi primera semana en el foro');
    component.content.set('Llevo leyendo varios días y por fin me animo a participar.');
    component.tagBox.set('ansiedad, dormir');
    component.prefix.set(''); // sin prefijo: debe salir null, no ''
    component.submit();

    expect(createCalls).toHaveLength(1);
    const call = createCalls[0];
    expect(call).toEqual({
      slug: 'desahogo',
      title: 'Mi primera semana en el foro',
      content: 'Llevo leyendo varios días y por fin me animo a participar.',
      sensitive: false,
      poll: undefined,
      prefix: null,
      tags: ['ansiedad', 'dormir'],
    });
    expect(component.sending()).toBe(false);
    expect(localStorage.getItem(DRAFT_PREFIX + 'new.desahogo.title')).toBeNull();
    expect(localStorage.getItem(DRAFT_PREFIX + 'new.desahogo.body')).toBeNull();
    expect(navigate).toHaveBeenCalledWith(['/t', 42]);
  });

  it('un rechazo del servidor muestra su motivo y desbloquea el envío', () => {
    createFails = true;
    const component = setup();
    component.title.set('Título con palabra vetada');
    component.content.set('El servidor conoce las razones, se muestran.');
    component.submit();

    expect(component.error()).toBe('Palabra vetada en el título.');
    expect(component.sending()).toBe(false);
  });

  it('un 400 de validación muestra el error de campo, no el «campos inválidos» genérico', () => {
    createFails = true;
    createProblem = {
      detail: 'La petición contiene campos inválidos.',
      errors: ['poll.options: la encuesta necesita entre 2 y 10 opciones'],
    };
    const component = setup();
    component.title.set('Título suficientemente largo');
    component.content.set('Un mensaje con más de diez caracteres.');
    component.submit();

    expect(component.error()).toBe('La encuesta necesita entre 2 y 10 opciones.');
    fixture.detectChanges();
    const alert = (fixture.nativeElement as HTMLElement).querySelector('[role="alert"]');
    expect(alert!.textContent).toContain('La encuesta necesita entre 2 y 10 opciones.');
    expect(component.sending()).toBe(false);
  });

  it('un foro inexistente no muestra el formulario: avisa y ofrece volver a la portada', () => {
    boardMissing = true;
    const component = setup();
    const el: HTMLElement = fixture.nativeElement;

    expect(component.notFound()).toBe(true);
    expect(el.querySelector('form')).toBeNull();
    expect(el.textContent).toContain('Este foro no existe');
    expect(el.querySelector('a[href="/"]')).not.toBeNull();
    component.submit();
    expect(createCalls).toEqual([]);
  });

  it('la etiqueta «Mensaje» apunta al textarea del editor y el exceso de etiquetas se avisa', () => {
    const component = setup();
    const el: HTMLElement = fixture.nativeElement;
    const label = el.querySelector<HTMLLabelElement>('label[for="content"]')!;
    expect(label.control).not.toBeNull();
    expect(label.control!.tagName).toBe('TEXTAREA');

    component.tagBox.set('a, b, c');
    fixture.detectChanges();
    expect(component.tooManyTags).toBe(false);
    expect(el.querySelector('.field-hint')!.textContent).toContain('3 / 5 etiquetas');

    component.tagBox.set('a, b, c, d, e, f');
    fixture.detectChanges();
    expect(component.tooManyTags).toBe(true);
    expect(el.querySelector('.field-hint.warn')!.textContent).toContain('solo se guardarán las cinco primeras');
  });

  it('renderiza el editor cuando llega por la ruta real, con el enlace de entradas del router', async () => {
    // La aplicación enruta con withComponentInputBinding(): el router asigna a
    // cada entrada del componente el parámetro de ruta homónimo, y `undefined`
    // cuando no existe. Un `model('')` llamado `content` es una entrada, así
    // que llegaba undefined, la plantilla fallaba en `content().length` y el
    // editor no se pintaba. Nadie podía abrir un hilo desde la interfaz.
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'c/:slug/nuevo', component: NewThreadComponent }], withComponentInputBinding()),
        {
          provide: ForumApi,
          useValue: {
            prefixes: () => of([]),
            category: () => of(buildBoard()),
            search: () => of(buildSearch(0)),
          },
        },
        { provide: FeedbackService, useValue: { info: () => undefined, error: () => undefined } },
      ],
    });
    const errors: unknown[] = [];
    const spy = jest.spyOn(console, 'error').mockImplementation((...args: unknown[]) => errors.push(args));
    try {
      const harness = await RouterTestingHarness.create();
      const component = await harness.navigateByUrl('/c/desahogo/nuevo', NewThreadComponent);
      harness.detectChanges();

      expect(component.content()).toBe('');
      expect(errors).toEqual([]);
      const textarea = harness.routeNativeElement!.querySelector<HTMLTextAreaElement>('textarea#content');
      expect(textarea).not.toBeNull();
      expect(harness.routeNativeElement!.textContent).toContain('0 / 20000');
    } finally {
      spy.mockRestore();
    }
  });

  it('busca hilos similares con debounce y recorta a cuatro', () => {
    jest.useFakeTimers();
    try {
      const component = setup();
      component.onTitleInput('problemas para dormir bien');

      // Antes del debounce no hay búsqueda; teclear más reinicia el temporizador.
      component.onTitleInput('problemas para dormir');
      jest.advanceTimersByTime(380);

      expect(searchCalls).toEqual(['problemas para dormir']);
      expect(component.similar().length).toBe(4); // recorte a 4 sobre los 6 recibidos

      // Título muy corto: ni temporizador ni llamada.
      component.onTitleInput('pro');
      jest.advanceTimersByTime(1000);
      expect(searchCalls).toEqual(['problemas para dormir']);
      expect(component.similar()).toEqual([]);
    } finally {
      jest.useRealTimers();
    }
  });
});
