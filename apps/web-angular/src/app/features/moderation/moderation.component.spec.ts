import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, ParamMap, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject, Subject, of, throwError } from 'rxjs';

import { ModerationComponent } from './moderation.component';
import { ForumApi } from '../../core/forum-api.service';
import { ModerationApi } from '../../core/moderation-api.service';
import { SafetyApi } from '../../core/safety-api.service';
import { FeedbackService } from '../../core/feedback.service';
import { AuthStore } from '../../core/auth-store';
import { ConfirmService } from '../../core/confirm.service';
import { NotificationStore } from '../../core/notification-store';
import { moderationNotificationMock } from './moderation-notification.mock';
import { MemberContext, ModerationOverview, Page, RelatedAccount, Report } from '../../core/models/api.models';

const buildReport = (id: number, status: Report['status']): Report => ({
  id,
  postId: 100 + id,
  threadId: 9,
  threadTitle: 'Hilo de prueba',
  reporterUsername: 'lector',
  reason: 'motivo ' + id,
  category: 'RULE_BREAK',
  status,
  resolutionNote: null,
  handledByUsername: null,
  createdAt: '2026-09-10T10:00:00Z',
  handledAt: null,
  contextType: 'HILO',
  contextLabel: 'Hilo de prueba',
  contextOwner: null,
  content: {
    authorUsername: 'autor' + id,
    excerpt: 'contenido denunciado ' + id,
    createdAt: '2026-09-10T09:00:00Z',
    sensitive: false,
  },
});

const queue = (): Page<Report> => {
  const items = [buildReport(1, 'OPEN'), buildReport(2, 'OPEN'), buildReport(3, 'RESOLVED')];
  return { items, page: 0, size: 15, totalElements: 3, totalPages: 1 };
};

const dossier = (username: string): MemberContext => ({
  username,
  role: 'MEMBER',
  staff: false,
  joinedAt: '2026-01-01T10:00:00Z',
  warningPoints: 3,
  warningCount: 1,
  noteCount: 2,
  contentReports: 4,
  openContentReports: 1,
  reportsFiled: 0,
  banned: false,
  bannedUntil: null,
  muted: false,
  mutedUntil: null,
  isolationCount: 0,
});

describe('ModerationComponent — cola de denuncias', () => {
  let bulkCalls: Array<{ ids: number[]; action: string; note?: string }>;
  let warningsFail: boolean;
  let contextCalls: string[];
  let relatedCalls: string[];
  let deletedPosts: number[];
  /** When set, deleting a message answers with this problem document. */
  let deleteRefusal: { status: number; error: { detail: string } } | null;
  let toasts: string[];
  let confirmed: boolean;
  let overviewSnapshot: ModerationOverview | null;
  let fixture: ComponentFixture<ModerationComponent>;
  let queryParams: BehaviorSubject<ParamMap>;

  beforeEach(() => {
    deleteRefusal = null;
    overviewSnapshot = null;
    queryParams = new BehaviorSubject(convertToParamMap({}));
  });

  /** Keys of the STAFF mock; a delegate test narrows them. */
  let permissions: string[] = [];
  const effectivePermissions = signal<string[]>([]);
  let overviewCalls = 0;

  const setup = (confirmAnswer = true, page: Page<Report> = queue(), role: 'ADMIN' | 'STAFF' = 'ADMIN') => {
    bulkCalls = [];
    effectivePermissions.set(permissions);
    overviewCalls = 0;
    warningsFail = false;
    contextCalls = [];
    relatedCalls = [];
    deletedPosts = [];
    toasts = [];
    confirmed = confirmAnswer;
    TestBed.configureTestingModule({
      imports: [ModerationComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: {
          queryParamMap: queryParams.asObservable(),
          snapshot: { get queryParamMap() { return queryParams.value; } },
        } },
        { provide: SafetyApi, useValue: { overview: () => of({ open: 0, openHigh: 0, reviewed: 0 }) } },
        { provide: ModerationApi, useExisting: ForumApi },
        {
          provide: ForumApi,
          useValue: {
            moderationOverview: () => {
              overviewCalls++;
              return of(overviewSnapshot);
            },
            // the dashboard feed («actividad reciente del equipo»)
            moderationLog: () => of({ items: [], page: 0, size: 8, totalElements: 0, totalPages: 0 }),
            reports: () => of(page),
            resolveReport: () => of(undefined),
            dismissReport: () => of(undefined),
            bans: jest.fn(() => of({ items: [], page: 0, size: 15, totalElements: 0, totalPages: 0 })),
            appeals: () => of({ items: [], page: 0, size: 15, totalElements: 0, totalPages: 0 }),
            recentWarnings: () => warningsFail
              ? throwError(() => ({ status: 403 }))
              : of([{
                id: 1, username: 'tormenta', avatarUrl: null, reason: 'Tono hostil', points: 2,
                issuedByUsername: 'Eva', createdAt: '2026-09-15T06:00:00Z',
              }]),
            bulkReports: (ids: number[], action: string, note?: string) => {
              bulkCalls.push({ ids, action, note });
              return of({ requested: ids.length, processed: ids.length, skipped: 0 });
            },
            memberContext: (username: string) => {
              contextCalls.push(username);
              return of(dossier(username));
            },
            deletePost: (postId: number) => {
              deletedPosts.push(postId);
              if (deleteRefusal) {
                return throwError(() => deleteRefusal);
              }
              return of(undefined);
            },
            relatedAccounts: (username: string) => {
              relatedCalls.push(username);
              const candidate: RelatedAccount = {
                member: {
                  username: 'alt-de-' + username,
                  role: 'MEMBER',
                  title: '',
                  trophyPoints: 4,
                  postCount: 12,
                  likesReceived: 0,
                  staff: false,
                  online: false,
                  createdAt: '2026-02-01T10:00:00Z',
                  banned: false,
                  mutedUntil: null,
                  lastSeenAt: null,
                },
                sharesLastAddress: username === 'autor1',
                sharedAccesses: username === 'autor1' ? 3 : 2,
              };
              return of([candidate]);
            },
          },
        },
        {
          provide: FeedbackService,
          useValue: {
            success: (message: string) => toasts.push(message),
            info: (message: string) => toasts.push(message),
            error: (message: string) => toasts.push('error: ' + message),
          },
        },
        { provide: ConfirmService, useValue: { confirm: async () => confirmed } },
        {
          provide: AuthStore,
          useValue: {
            isAdmin: () => role === 'ADMIN',
            isStaff: () => true,
            sessionEpoch: () => 0,
            can: (key: string) => role === 'ADMIN' || effectivePermissions().includes(key),
            canModerateContent: () => role === 'ADMIN' || effectivePermissions().includes('moderation.posts'),
          },
        },
        { provide: NotificationStore, useValue: moderationNotificationMock() },
      ],
    });
    fixture = TestBed.createComponent(ModerationComponent);
    const component = fixture.componentInstance;
    component.loadReports();
    return component;
  };

  it('un delegado solo ve las pestañas de sus claves y aterriza en la primera, sin pedir el resumen (B-72)', () => {
    permissions = ['moderation.reports'];
    const component = setup(true, queue(), 'STAFF');
    fixture.detectChanges();
    expect(component.tabs().map((tab) => tab.id)).toEqual(['reports', 'quarantine']);
    expect(component.activeTab()).toBe('reports');
    expect(overviewCalls).toBe(0);
    // Without `moderation.bans` the «Sancionar autor» shortcut is not offered.
    expect(component.canSanction()).toBe(false);
    expect(fixture.nativeElement.textContent).not.toContain('Sancionar autor');
    permissions = [];
  });

  it('un delegado de avisos puede revisar la lista sin acceder a sanciones ni duplicar secciones', () => {
    permissions = ['moderation.warnings'];
    const component = setup(true, queue(), 'STAFF');
    fixture.detectChanges();
    expect(component.tabs().map((tab) => tab.id)).toEqual(['warnings']);
    expect(component.activeTab()).toBe('warnings');
    expect(component.warnings().map((warning) => warning.username)).toEqual(['tormenta']);
    expect(TestBed.inject(ModerationApi).bans).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('.inspector-panel')).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('Nueva sanción');
    warningsFail = true;
    component.loadRecentWarnings();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('No pudimos cargar los avisos');
    warningsFail = false;
    (fixture.nativeElement.querySelector('app-load-error button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('tormenta');
    permissions = [];
  });

  it('un permiso de contenido sin colas muestra una salida útil, sin carga infinita ni inspector', () => {
    permissions = ['moderation.posts'];
    const component = setup(true, queue(), 'STAFF');
    fixture.detectChanges();
    expect(component.tabs()).toEqual([]);
    expect(fixture.nativeElement.textContent).toContain('Sin secciones de consola disponibles');
    expect(fixture.nativeElement.querySelector('.skeleton-block, .inspector-panel')).toBeNull();
    permissions = [];
  });

  it('un enlace a avisos abre sanciones cuando ambas funciones están agrupadas', () => {
    queryParams.next(convertToParamMap({ pestana: 'avisos' }));
    const component = setup();
    fixture.detectChanges();
    expect(component.activeTab()).toBe('bans');
    expect(component.tabs().map((tab) => tab.id)).not.toContain('warnings');
    expect(component.warnings().length).toBe(1);
  });

  it('al cambiar los permisos deja de pintar una sección que ya no se puede abrir', () => {
    permissions = ['moderation.audit', 'moderation.reports'];
    const component = setup(true, queue(), 'STAFF');
    fixture.detectChanges();
    expect(component.activeTab()).toBe('overview');
    effectivePermissions.set(['moderation.reports']);
    fixture.detectChanges();
    expect(component.activeTab()).toBe('reports');
    expect(fixture.nativeElement.querySelector('.inspector-panel')).toBeNull();
    effectivePermissions.set(['moderation.posts']);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Sin secciones de consola disponibles');
    expect(fixture.nativeElement.querySelector('.report-card')).toBeNull();
    permissions = [];
  });

  it('el equipo completo ve las ocho pestañas y el resumen primero', () => {
    const component = setup();
    fixture.detectChanges();
    expect(component.tabs()).toHaveLength(8);
    expect(component.activeTab()).toBe('overview');
    expect(overviewCalls).toBe(1);
  });

  it('abre la cola indicada por un aviso aunque moderación ya esté abierta', () => {
    const component = setup();
    queryParams.next(convertToParamMap({ pestana: 'senales' }));
    expect(component.activeTab()).toBe('safety');
    queryParams.next(convertToParamMap({ pestana: 'apelaciones' }));
    expect(component.activeTab()).toBe('appeals');
    expect(component.appeals()?.items).toEqual([]);
    queryParams.next(convertToParamMap({}));
    expect(component.activeTab()).toBe('overview');
    fixture.destroy();
    queryParams.next(convertToParamMap({ pestana: 'apelaciones' }));
    expect(component.activeTab()).toBe('overview');
  });

  it('no abre una cola de un aviso si el delegado carece de permiso', () => {
    permissions = ['moderation.reports'];
    const component = setup(true, queue(), 'STAFF');
    queryParams.next(convertToParamMap({ pestana: 'senales' }));
    expect(component.activeTab()).toBe('reports');
    permissions = [];
  });

  it('un delegado con auditoría ve las cifras, pero solo los accesos que puede abrir', () => {
    permissions = ['moderation.audit'];
    overviewSnapshot = {
      pending: 6, openReports: 2, quarantined: 3, openAppeals: 1, resolvedReports: 4,
      activeBans: 2, bannedUsers: 2, isolations: 1, warnings: 2, mutedUsers: 0, deletedThreads: 1, logEntries: 12,
    };
    const component = setup(true, queue(), 'STAFF');
    fixture.detectChanges();
    const cards = Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('.stat-card'));
    const byLabel = (label: string) => cards.find((card) => card.textContent?.includes(label));
    expect(byLabel('Denuncias abiertas')?.tagName).toBe('DIV');
    expect(byLabel('En cuarentena')?.tagName).toBe('DIV');
    expect(byLabel('Apelaciones pendientes')?.tagName).toBe('DIV');
    expect(byLabel('Sanciones activas')?.tagName).toBe('DIV');
    expect(byLabel('Avisos emitidos')?.tagName).toBe('DIV');
    expect(byLabel('Acciones registradas')?.tagName).toBe('BUTTON');
    component.selectTab('reports');
    expect(component.activeTab()).toBe('overview');
    expect(TestBed.inject(NotificationStore).moderationQueues()).toEqual({ reports: 2, quarantined: 3, appeals: 1 });
    permissions = [];
  });

  it('no pide fichas, avisos ni resumen sin las claves correspondientes', () => {
    permissions = ['moderation.reports'];
    queryParams.next(convertToParamMap({ miembro: 'autor1' }));
    const component = setup(true, queue(), 'STAFF');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.context-toggle')).toBeNull();
    component.toggleContext('autor1');
    component.inspectMember();
    component.loadOverview();
    const warnings = jest.spyOn(TestBed.inject(ModerationApi), 'recentWarnings');
    component.loadRecentWarnings();
    expect(warnings).not.toHaveBeenCalled();
    expect(contextCalls).toEqual([]);
    expect(overviewCalls).toBe(0);
    permissions = [];
  });

  it('mantiene la carga de la ficha activa y no duplica peticiones para un mismo autor', () => {
    const component = setup();
    const first = new Subject<MemberContext>();
    const second = new Subject<MemberContext>();
    const request = jest.spyOn(TestBed.inject(ModerationApi), 'memberContext')
      .mockImplementation((username) => username === 'autor1' ? first : second);
    component.toggleContext('autor1', 'report-1');
    component.toggleContext('autor1', 'report-2');
    expect(request).toHaveBeenCalledTimes(1);
    expect(component.openContext()).toBe('report-2');
    component.toggleContext('autor2', 'report-3');
    first.next(dossier('autor1'));
    expect(component.contextLoading()['autor2']).toBe(true);
    second.next(dossier('autor2'));
    expect(component.contextLoading()['autor2']).toBeUndefined();
    expect(component.contexts()['autor1']).toBeDefined();
    expect(component.contexts()['autor2']).toBeDefined();
  });

  it('no duplica el destino del mensaje y protege el extracto sensible hasta que se pide', () => {
    const item = buildReport(1, 'OPEN');
    item.content = { ...item.content!, sensitive: true, excerpt: 'contenido privado de prueba' };
    const component = setup(true, { items: [item], page: 0, size: 15, totalElements: 1, totalPages: 1 });
    component.selectTab('reports');
    fixture.detectChanges();
    const card: HTMLElement = fixture.nativeElement.querySelector('.report-card');
    expect(card.querySelector('.reported')?.textContent).not.toContain('contenido privado de prueba');
    expect(card.querySelectorAll('.target a').length).toBe(1);
    expect(card.querySelector('.target a')?.getAttribute('href')).toBe('/t/9#post-101');
    const reveal = card.querySelector('.reveal-report') as HTMLButtonElement;
    expect(reveal.getAttribute('aria-expanded')).toBe('false');
    reveal.click(); fixture.detectChanges();
    expect(card.querySelector('.reported')?.textContent).toContain('contenido privado de prueba');
    expect(reveal.getAttribute('aria-expanded')).toBe('true');
    reveal.click(); fixture.detectChanges();
    expect(card.querySelector('.reported')?.textContent).not.toContain('contenido privado de prueba');
    component.toggleContext('autor1', 'report-1'); fixture.detectChanges();
    expect(card.querySelector('.dossier-ban')).toBeNull();
    expect(card.textContent).toContain('Sancionar autor');
  });

  it('abre la ficha solo en la denuncia elegida cuando hay varias del mismo autor', () => {
    const first = buildReport(1, 'OPEN');
    const second = buildReport(2, 'OPEN');
    second.content = { ...second.content!, authorUsername: 'autor1' };
    const component = setup(true, { items: [first, second], page: 0, size: 15, totalElements: 2, totalPages: 1 });
    component.selectTab('reports'); fixture.detectChanges();
    const cards: NodeListOf<HTMLElement> = fixture.nativeElement.querySelectorAll('.report-card');
    (cards[0].querySelector('.context-toggle') as HTMLButtonElement).click(); fixture.detectChanges();
    expect(cards[0].querySelector('.member-context')).not.toBeNull();
    expect(cards[1].querySelector('.member-context')).toBeNull();
    expect(contextCalls).toEqual(['autor1']);
  });

  it('los enlaces de sección se identifican como navegación y señalan el destino actual', () => {
    const component = setup();
    component.selectTab('reports'); fixture.detectChanges();
    const nav: HTMLElement = fixture.nativeElement.querySelector('.moderation-navigation');
    expect(nav.getAttribute('role')).toBeNull();
    const current = nav.querySelector('[aria-current="page"]');
    expect(current?.tagName).toBe('A');
    expect(current?.textContent).toContain('Denuncias');
    expect(nav.querySelectorAll('[aria-current="page"]').length).toBe(1);
  });

  it('el resumen de la consola actualiza el distintivo de la navegación', () => {
    overviewSnapshot = { pending: 5 } as never;
    setup();
    expect(TestBed.inject(NotificationStore).moderationPending()).toBe(5);
  });

  it('un resumen que no llega entra en estado de error con reintento, y un refresco fallido conserva las cifras', () => {
    let fail = true;
    let calls = 0;
    overviewSnapshot = { pending: 2, openReports: 2, quarantined: 0, activeBans: 1, openAppeals: 0 } as never;
    const component = setup();
    const api = TestBed.inject(ForumApi) as unknown as { moderationOverview: () => unknown };
    api.moderationOverview = () => {
      calls++;
      return fail ? throwError(() => new Error('500')) : of(overviewSnapshot);
    };
    component.overview.set(null);
    component.loadOverview();
    expect(component.overviewFailed()).toBe(true);
    expect(component.overview()).toBeNull();
    expect(toasts).toEqual([]);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('.overview-failed')).not.toBeNull();
    expect(el.querySelector('.overview-grid')).toBeNull();

    fail = false;
    (el.querySelector('.overview-failed button') as HTMLButtonElement).click();
    expect(calls).toBe(2);
    expect(component.overviewFailed()).toBe(false);
    expect(component.overview()).toEqual(overviewSnapshot);
    expect(component.overviewAt()).not.toBeNull();
    fixture.detectChanges();
    expect(el.querySelector('.overview-grid')).not.toBeNull();
    expect(el.querySelector('.refresh-overview')).not.toBeNull();

    fail = true;
    component.loadOverview();
    expect(component.overviewFailed()).toBe(false);
    expect(component.overview()).toEqual(overviewSnapshot);
    expect(toasts).toEqual(['No se pudo actualizar el resumen de moderación.']);
  });

  it('solo permite seleccionar las denuncias abiertas de la página', () => {
    const component = setup();
    expect(component.selectableReports().map((report) => report.id)).toEqual([1, 2]);
    expect(component.allSelected()).toBe(false);

    component.toggleSelectAll(true);
    expect([...component.selected()].sort()).toEqual([1, 2]);
    expect(component.allSelected()).toBe(true);

    component.toggleSelect(1, false);
    expect(component.allSelected()).toBe(false);
    expect(component.isSelected(2)).toBe(true);

    component.clearSelection();
    expect(component.selected().size).toBe(0);
  });

  it('cierra el lote seleccionado con una nota común y limpia la selección', () => {
    const component = setup();
    component.selectTab('reports');
    component.toggleSelectAll(true);
    component.bulkNote.set('cerradas por duplicadas');

    return component.bulkClose('RESOLVE').then(() => {
      expect(bulkCalls).toEqual([{ ids: [1, 2], action: 'RESOLVE', note: 'cerradas por duplicadas' }]);
      expect(component.selected().size).toBe(0);
      expect(component.bulkNote()).toBe('');
      expect(toasts.join(' ')).toContain('2 denuncias cerradas');
    });
  });

  it('no llama a la API sin selección ni cuando se cancela la confirmación', () => {
    const component = setup(false);
    component.selectTab('reports');
    return component.bulkClose('DISMISS').then(() => {
      expect(bulkCalls).toEqual([]);
      expect(toasts.join(' ')).toContain('Selecciona al menos una denuncia.');

      component.toggleSelect(1, true);
      return component.bulkClose('DISMISS');
    }).then(() => {
      expect(bulkCalls).toEqual([]);
      expect(component.selected().size).toBe(1);
    });
  });

  it('carga la ficha del autor una sola vez y la guarda en caché', () => {
    const component = setup();
    component.toggleContext('autor1');
    expect(component.openContext()).toBe('autor1');
    expect(component.contexts()['autor1'].warningPoints).toBe(3);

    component.toggleContext('autor1');
    expect(component.openContext()).toBeNull();

    component.toggleContext('autor1');
    component.toggleContext('autor1');
    expect(contextCalls).toEqual(['autor1']);
  });

  it('comprueba las cuentas relacionadas del autor una sola vez y las guarda en caché', () => {
    const component = setup();
    component.loadRelated('autor1');
    component.loadRelated('autor1');
    expect(relatedCalls).toEqual(['autor1']);

    const found = component.related()['autor1'];
    expect(found.length).toBe(1);
    expect(component.relatedHint(found[0])).toContain('mismo último acceso');

    component.loadRelated('autor2');
    const other = component.related()['autor2'];
    expect(component.relatedHint(other[0])).toContain('2 accesos compartidos');
    expect(relatedCalls).toEqual(['autor1', 'autor2']);
  });

  it('no presenta como resultado vacío un fallo al comprobar cuentas relacionadas y permite reintentar', () => {
    const component = setup();
    component.selectTab('reports');
    component.toggleContext('autor1', 'report-1');
    const request = jest.spyOn(TestBed.inject(ModerationApi), 'relatedAccounts')
      .mockReturnValueOnce(throwError(() => ({ status: 503 })))
      .mockReturnValueOnce(of([]));
    component.loadRelated('autor1');
    fixture.detectChanges();
    const card = fixture.nativeElement.querySelector('.report-card') as HTMLElement;
    expect(card.textContent).toContain('No se pudieron comprobar las cuentas relacionadas');
    expect(card.textContent).not.toContain('Sin cuentas relacionadas conocidas');
    expect(component.related()['autor1']).toBeUndefined();
    (card.querySelector('.related-block button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(request).toHaveBeenCalledTimes(2);
    expect(card.textContent).toContain('Sin cuentas relacionadas conocidas');
  });

  it('a un moderador se le niega la doble investigación confidencial', () => {
    const component = setup(true, queue(), 'STAFF');
    component.loadRelated('autor1');
    expect(relatedCalls).toEqual([]);
    expect(component.related()['autor1']).toBeUndefined();
  });

  it('inspecciona un miembro desde el resumen y reutiliza la misma caché del dossier', () => {
    const component = setup();
    component.inspectorQuery.set('  autor1  ');
    component.inspectMember();

    expect(component.inspector()).toBe('autor1');
    expect(component.inspectorFailed()).toBe(false);
    expect(component.contexts()['autor1'].warningPoints).toBe(3);
    expect(contextCalls).toEqual(['autor1']);

    // Una ficha abierta en la cola aprovecha la misma caché sin reconsultar.
    component.toggleContext('autor1');
    expect(contextCalls).toEqual(['autor1']);
  });

  it('no lanza la inspección con el nombre vacío', () => {
    const component = setup();
    component.inspectMember();
    expect(component.inspector()).toBeNull();
    expect(contextCalls).toEqual([]);
  });

  it('elimina el mensaje denunciado solo tras la confirmación y mantiene la denuncia abierta', () => {
    const component = setup();
    component.selectTab('reports');
    const report = component.reports()!.items[0];

    return component.deleteReported(report).then(() => {
      expect(deletedPosts).toEqual([report.postId]);
      expect(component.destroying()).toBeNull();
      expect(toasts.join(' ')).toContain('Mensaje eliminado.');
      // La denuncia sigue en la cola para registrar la resolución.
      expect(component.reports()!.items.some((item) => item.id === report.id)).toBe(true);
    });
  });

  it('una negativa de la API se lee con sus palabras, no con un «no se pudo» genérico', () => {
    deleteRefusal = { status: 403, error: { detail: 'No tienes el permiso necesario: moderation.posts' } };
    const component = setup();
    component.selectTab('reports');
    const report = component.reports()!.items[0];

    return component.deleteReported(report).then(() => {
      expect(component.destroying()).toBeNull();
      expect(toasts).toContain('error: No tienes el permiso necesario: moderation.posts');
    });
  });

  it('no elimina el mensaje denunciado si se cancela la confirmación', () => {
    const component = setup(false);
    component.selectTab('reports');
    const report = component.reports()!.items[0];

    return component.deleteReported(report).then(() => {
      expect(deletedPosts).toEqual([]);
      expect(component.destroying()).toBeNull();
    });
  });

  it('sanciona al autor de una denuncia con el diálogo prefijado', () => {
    const component = setup();
    component.openBanDialog('autor1');
    expect(component.banDialogOpen()).toBe(true);
    expect(component.banTarget()).toBe('autor1');

    // La apertura manual sigue arrancando en blanco.
    component.closeBanDialog();
    component.openBanDialog();
    expect(component.banTarget()).toBe('');
  });

  it('no envía una sanción si el permiso se pierde mientras el diálogo está abierto', () => {
    permissions = ['moderation.bans'];
    const component = setup(true, queue(), 'STAFF');
    component.openBanDialog('autor1');
    expect(component.banDialogOpen()).toBe(true);
    const api = TestBed.inject(ModerationApi) as ModerationApi & { banUser: jest.Mock };
    api.banUser = jest.fn(() => of({} as never));
    effectivePermissions.set([]);
    const draft = { target: 'autor1', reason: 'motivo', permanent: true, days: 0, hours: 0, minutes: 0, seconds: 0 };
    component.createBan({ target: 'autor1', reason: 'motivo', duration: null, draft });
    expect(api.banUser).not.toHaveBeenCalled();
    expect(toasts).toContain('error: No tienes permiso para aplicar sanciones.');
    permissions = [];
  });

  it('formatea duraciones completas con todas las unidades', () => {
    const component = setup();
    expect(component.durationText(0)).toBe('0s');
    expect(component.durationText(45)).toBe('45s');
    expect(component.durationText(125)).toBe('2m 5s');
    expect(component.durationText(3_780)).toBe('1h 3m 0s');
    expect(component.durationText(181_481)).toBe('2d 2h 24m 41s');
  });

  it('la ficha de una sanción se abre con ella y la tabla cuenta el tiempo vivo', () => {
    jest.useFakeTimers({ now: new Date('2026-09-15T12:00:00Z') });
    const component = setup();
    const ban = {
      id: 7,
      username: 'tormenta',
      issuedByUsername: 'Eva',
      reason: 'Incumplimiento de normas',
      createdAt: '2026-09-15T06:00:00Z',
      expiresAt: '2026-09-15T18:00:00Z',
      remainingSeconds: 21_600,
      liftedAt: null,
      liftedByUsername: null,
      liftNote: null,
    };
    component.openBanDetail(ban);
    expect(component.banDetail()).toBe(ban);
    expect(component.liveSeconds(ban)).toBe(21_600);
    expect(component.remainingLabel(ban)).toBe('6h 0m');
    component.closeBanDetail();
    expect(component.banDetail()).toBeNull();
    jest.useRealTimers();
  });

  it('una sanción permanente no informa caducidad y la levada no consume reloj', () => {
    const component = setup();
    const base = {
      id: 8,
      username: 'tormenta',
      issuedByUsername: 'Eva',
      reason: 'Spam reiterado',
      createdAt: '2026-09-15T06:00:00Z',
      expiresAt: null,
      remainingSeconds: -1,
      liftedAt: null,
      liftedByUsername: null,
      liftNote: null,
    };
    expect(component.liveSeconds(base)).toBe(-1);
    expect(component.remainingLabel(base)).toBe('Permanente');
    const lifted = { ...base, remainingSeconds: 300, expiresAt: '2026-09-15T18:00:00Z', liftedAt: '2026-09-15T10:00:00Z' };
    expect(component.liveSeconds(lifted)).toBe(0);
    expect(component.remainingLabel(lifted)).toBe('Levantada');
  });

  it('muestra sin enlace la denuncia cuyo contenido fue eliminado', () => {
    const gone: Report = {
      ...buildReport(9, 'OPEN'),
      postId: 0,
      threadId: null,
      threadTitle: null,
      contextType: 'ELIMINADO',
      contextLabel: 'contenido eliminado',
      content: null,
    };
    const component = setup(true, { items: [gone], page: 0, size: 15, totalElements: 1, totalPages: 1 });
    component.selectTab('reports');
    fixture.detectChanges();

    const rendered = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(rendered).toContain('contenido eliminado');
    expect(rendered).not.toContain('Ver mensaje');
  });

  it('al descartar una denuncia anuncia el resultado y el foco pasa a la siguiente fila (U-65)', async () => {
    jest.useFakeTimers();
    const component = setup();
    component.selectTab('reports');
    fixture.detectChanges();
    document.body.appendChild(fixture.nativeElement);
    const first = component.reports()!.items[0];
    const opener = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('#report-' + first.id + ' button')!;
    opener.focus();

    await component.dismiss(first);
    fixture.detectChanges();
    jest.advanceTimersByTime(100);

    expect(toasts).toEqual(['Denuncia descartada.']);
    expect(component.reports()!.items.map((item) => item.id)).toEqual([2, 3]);
    expect(document.activeElement?.id).toBe('report-2');
    fixture.nativeElement.remove();
    jest.useRealTimers();
  });

  it('al resolver la última denuncia el foco vuelve al título de la cola, nunca a <body>', async () => {
    jest.useFakeTimers();
    const only = buildReport(5, 'OPEN');
    const component = setup(true, { items: [only], page: 0, size: 15, totalElements: 1, totalPages: 1 });
    component.selectTab('reports');
    fixture.detectChanges();
    document.body.appendChild(fixture.nativeElement);
    (fixture.nativeElement.querySelector('#report-5 .resolution .btn-primary') as HTMLButtonElement).focus();

    await component.resolve(only);
    fixture.detectChanges();
    jest.advanceTimersByTime(100);

    expect(toasts).toEqual(['Denuncia resuelta.']);
    expect(component.reports()!.items).toEqual([]);
    const title = fixture.nativeElement.querySelector('#moderation-reports-title') as HTMLElement;
    expect(document.activeElement).toBe(title);
    expect(title.tagName).toBe('H2');
    expect(title.tabIndex).toBe(-1);
    expect(fixture.nativeElement.querySelector('.empty-state')?.textContent).toContain('No hay denuncias pendientes');
    fixture.nativeElement.remove();
    jest.useRealTimers();
  });

  it('espera la respuesta del servidor, evita el doble envío y conserva nota y foco si falla', async () => {
    const component = setup();
    component.selectTab('reports');
    fixture.detectChanges();
    document.body.appendChild(fixture.nativeElement);
    const report = component.reports()!.items[0];
    const request = new Subject<Report>();
    const resolve = jest.spyOn(TestBed.inject(ModerationApi), 'resolveReport').mockReturnValue(request);
    const dismiss = jest.spyOn(TestBed.inject(ModerationApi), 'dismissReport');
    component.writeNote(report.id, 'revisar contexto');
    fixture.detectChanges();
    const row = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('#report-' + report.id)!;
    const button = row.querySelector<HTMLButtonElement>('.resolution .btn-primary')!;
    const note = row.querySelector<HTMLInputElement>('.resolution input')!;
    button.focus();

    await component.resolve(report);
    await component.resolve(report);
    await component.dismiss(report);
    fixture.detectChanges();
    expect(resolve).toHaveBeenCalledTimes(1);
    expect(resolve).toHaveBeenCalledWith(report.id, 'revisar contexto');
    expect(dismiss).not.toHaveBeenCalled();
    expect(component.reports()!.items).toContain(report);
    expect(button.getAttribute('aria-busy')).toBe('true');
    expect(note.readOnly).toBe(true);
    expect(toasts).toEqual([]);

    request.error({ status: 503, error: { detail: 'Fallo simulado' } });
    fixture.detectChanges();
    expect(component.reports()!.items).toContain(report);
    expect(component.note(report.id)).toBe('revisar contexto');
    expect(note.readOnly).toBe(false);
    expect(button.getAttribute('aria-busy')).toBeNull();
    expect(document.activeElement).toBe(button);
    expect(toasts).toEqual(['error: Fallo simulado']);
    fixture.nativeElement.remove();
  });

  it('en «Todas» mantiene la denuncia con el estado confirmado y respeta las demás seleccionadas', async () => {
    const component = setup();
    component.selectTab('reports');
    component.setFilter('ALL');
    component.toggleSelectAll(true);
    const report = component.reports()!.items[0];
    component.writeNote(report.id, 'nota');
    const request = new Subject<Report>();
    jest.spyOn(TestBed.inject(ModerationApi), 'resolveReport').mockReturnValue(request);
    await component.resolve(report);
    expect(toasts).toEqual([]);
    const updated = { ...report, status: 'RESOLVED' as const, resolutionNote: 'nota' };
    request.next(updated);
    expect(component.reports()!.items[0]).toEqual(updated);
    expect(component.reports()!.totalElements).toBe(3);
    expect([...component.selected()]).toEqual([2]);
    expect(component.note(report.id)).toBe('');
    expect(toasts).toEqual(['Denuncia resuelta.']);
  });

  it('tras una decisión tardía vuelve a leer el filtro actual sin recuperar una página anterior', async () => {
    const component = setup();
    component.selectTab('reports');
    const report = component.reports()!.items[0];
    const decision = new Subject<Report>();
    jest.spyOn(TestBed.inject(ModerationApi), 'resolveReport').mockReturnValue(decision);
    await component.resolve(report);
    const stale = new Subject<Page<Report>>();
    const fresh = new Subject<Page<Report>>();
    const reports = jest.spyOn(TestBed.inject(ModerationApi), 'reports').mockReturnValueOnce(stale).mockReturnValueOnce(fresh);
    component.setFilter('DISMISSED');
    expect(component.loading()).toBe(true);
    decision.next({ ...report, status: 'RESOLVED' });
    expect(reports).toHaveBeenCalledTimes(2);
    expect(reports).toHaveBeenLastCalledWith('DISMISSED', 0);
    expect(stale.observed).toBe(false);
    stale.next({ ...queue(), items: [buildReport(8, 'OPEN')] });
    fresh.next({ ...queue(), items: [buildReport(9, 'DISMISSED')] });
    expect(component.filter()).toBe('DISMISSED');
    expect(component.reports()!.items.map((item) => item.id)).toEqual([9]);
    expect(toasts).toEqual([]); // La decisión pertenece al filtro anterior.
  });

  it('no envía una decisión si la persona cambia de sección mientras confirma', async () => {
    const component = setup();
    component.selectTab('reports');
    const report = component.reports()!.items[0];
    let answer!: (value: boolean) => void;
    jest.spyOn(TestBed.inject(ConfirmService), 'confirm').mockReturnValue(new Promise((resolve) => { answer = resolve; }));
    const resolve = jest.spyOn(TestBed.inject(ModerationApi), 'resolveReport');
    const pending = component.resolve(report);
    component.selectTab('appeals');
    answer(true);
    await pending;
    expect(resolve).not.toHaveBeenCalled();
    expect(toasts).toEqual([]);
  });

  it('si el filtro cambia durante la confirmación pide revisar de nuevo antes de enviar', async () => {
    const component = setup();
    component.selectTab('reports');
    const report = component.reports()!.items[0];
    let answer!: (value: boolean) => void;
    jest.spyOn(TestBed.inject(ConfirmService), 'confirm').mockReturnValue(new Promise((resolve) => { answer = resolve; }));
    const resolve = jest.spyOn(TestBed.inject(ModerationApi), 'resolveReport');
    const pending = component.resolve(report);
    component.setFilter('ALL');
    answer(true);
    await pending;
    expect(resolve).not.toHaveBeenCalled();
    expect(toasts).toEqual(['La cola cambió mientras confirmabas. Revisa la denuncia y vuelve a intentarlo.']);
  });

  it('una confirmación cancelada no cierra la denuncia ni anuncia nada', async () => {
    const component = setup(false);
    await component.dismiss(component.reports()!.items[0]);
    expect(component.reports()!.items).toHaveLength(3);
    expect(toasts).toEqual([]);
  });

  it('vacia la selección al recargar la cola', () => {
    const component = setup();
    component.toggleSelectAll(true);
    expect(component.selected().size).toBe(2);
    component.loadReports();
    expect(component.selected().size).toBe(0);
  });

  it('con filtros rápidos solo muestra la última cola y no deja seleccionar la página anterior', () => {
    const component = setup();
    component.selectTab('reports');
    fixture.detectChanges();
    const older = new Subject<Page<Report>>();
    const newer = new Subject<Page<Report>>();
    jest.spyOn(TestBed.inject(ModerationApi), 'reports').mockReturnValueOnce(older).mockReturnValueOnce(newer);

    component.setFilter('RESOLVED');
    fixture.detectChanges();
    expect(component.loading()).toBe(true);
    expect(component.selectableReports()).toEqual([]);
    expect(fixture.nativeElement.querySelector('.select-all')).toBeNull();
    expect(fixture.nativeElement.querySelector('.console-main > p[role="status"]')?.textContent).toContain('Cargando');
    component.setFilter('DISMISSED');
    expect(older.observed).toBe(false);
    older.next({ ...queue(), items: [buildReport(8, 'RESOLVED')] });
    older.error({ status: 503 });
    expect(component.loading()).toBe(true);
    expect(toasts).toEqual([]);

    newer.next({ ...queue(), items: [buildReport(9, 'DISMISSED')] });
    fixture.detectChanges();
    expect(component.loading()).toBe(false);
    expect(component.filter()).toBe('DISMISSED');
    expect(component.reports()?.items.map((item) => item.id)).toEqual([9]);
    expect(fixture.nativeElement.querySelector('#report-9')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('#report-8')).toBeNull();
  });

  it('una cola que termina en segundo plano no apaga la carga de otra pestaña', () => {
    const component = setup();
    const reports = new Subject<Page<Report>>();
    const appeals = new Subject<never>();
    jest.spyOn(TestBed.inject(ModerationApi), 'reports').mockReturnValue(reports);
    jest.spyOn(TestBed.inject(ModerationApi), 'appeals').mockReturnValue(appeals);
    component.selectTab('reports');
    component.selectTab('appeals');
    reports.next(queue());
    fixture.detectChanges();
    expect(component.activeTab()).toBe('appeals');
    expect(component.loading()).toBe(true);
    expect(fixture.nativeElement.querySelector('.console-main > p[role="status"]')?.textContent).toContain('Cargando');
    expect(fixture.nativeElement.textContent).not.toContain('No hay apelaciones en este estado.');

    appeals.error({ status: 503 });
    fixture.detectChanges();
    expect(component.loading()).toBe(false);
    expect(component.failed()['appeals']).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('No pudimos cargar las apelaciones');
  });

  it('un fallo de una cola en segundo plano no interrumpe otra sección', () => {
    const component = setup();
    const reports = new Subject<Page<Report>>();
    jest.spyOn(TestBed.inject(ModerationApi), 'reports').mockReturnValue(reports);
    component.selectTab('reports');
    component.selectTab('appeals');
    reports.error({ status: 503 });
    expect(component.failed()['reports']).toBe(true);
    expect(component.activeTab()).toBe('appeals');
    expect(toasts).toEqual([]);
  });

  it('la pestaña de sanciones trae los últimos avisos, y sin permiso deja el panel fuera sin quejarse', () => {
    const component = setup();
    component.selectTab('bans');
    expect(component.warnings().map((warning) => warning.username)).toEqual(['tormenta']);

    warningsFail = true;
    component.loadBans();
    expect(component.warnings()).toEqual([]);
    expect(toasts.filter((toast) => toast.startsWith('error'))).toEqual([]);
  });
});
