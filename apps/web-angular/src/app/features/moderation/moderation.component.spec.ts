import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { ModerationComponent } from './moderation.component';
import { ForumApi } from '../../core/forum-api.service';
import { ModerationApi } from '../../core/moderation-api.service';
import { SafetyApi } from '../../core/safety-api.service';
import { FeedbackService } from '../../core/feedback.service';
import { AuthStore } from '../../core/auth-store';
import { ConfirmService } from '../../core/confirm.service';
import { NotificationStore } from '../../core/notification-store';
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

  beforeEach(() => {
    deleteRefusal = null;
    overviewSnapshot = null;
  });

  /** Keys of the STAFF mock; a delegate test narrows them. */
  let permissions: string[] = [];
  let overviewCalls = 0;

  const setup = (confirmAnswer = true, page: Page<Report> = queue(), role: 'ADMIN' | 'STAFF' = 'ADMIN') => {
    bulkCalls = [];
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
            bans: () => of({ items: [], page: 0, size: 15, totalElements: 0, totalPages: 0 }),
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
            can: (key: string) => role === 'ADMIN' || permissions.includes(key),
            canModerateContent: () => role === 'ADMIN' || permissions.includes('moderation.posts'),
          },
        },
        { provide: NotificationStore, useValue: { moderationPending: signal(0) } },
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

  it('el equipo completo ve las ocho pestañas y el resumen primero', () => {
    const component = setup();
    fixture.detectChanges();
    expect(component.tabs()).toHaveLength(8);
    expect(component.activeTab()).toBe('overview');
    expect(overviewCalls).toBe(1);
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
    const report = component.reports()!.items[0];

    return component.deleteReported(report).then(() => {
      expect(component.destroying()).toBeNull();
      expect(toasts).toContain('error: No tienes el permiso necesario: moderation.posts');
    });
  });

  it('no elimina el mensaje denunciado si se cancela la confirmación', () => {
    const component = setup(false);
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

  it('al resolver la última denuncia el foco vuelve a la pestaña activa, nunca a <body>', async () => {
    jest.useFakeTimers();
    const only = buildReport(5, 'OPEN');
    const component = setup(true, { items: [only], page: 0, size: 15, totalElements: 1, totalPages: 1 });
    component.selectTab('reports');
    fixture.detectChanges();
    document.body.appendChild(fixture.nativeElement);

    await component.resolve(only);
    fixture.detectChanges();
    jest.advanceTimersByTime(100);

    expect(toasts).toEqual(['Denuncia resuelta.']);
    expect(component.reports()!.items).toEqual([]);
    expect(document.activeElement?.getAttribute('role')).toBe('tab');
    expect(document.activeElement?.getAttribute('aria-selected')).toBe('true');
    fixture.nativeElement.remove();
    jest.useRealTimers();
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
