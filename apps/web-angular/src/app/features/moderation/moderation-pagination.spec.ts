import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';

import { AuthStore } from '../../core/auth-store';
import { ConfirmService } from '../../core/confirm.service';
import { FeedbackService } from '../../core/feedback.service';
import { ForumApi } from '../../core/forum-api.service';
import { ModerationApi } from '../../core/moderation-api.service';
import { NotificationStore } from '../../core/notification-store';
import { SafetyApi } from '../../core/safety-api.service';
import { Appeal, Ban, Page, Report, SafetySignal } from '../../core/models/api.models';
import { ModerationComponent } from './moderation.component';
import { SafetyQueueComponent } from './safety-queue.component';
import { moderationNotificationMock } from './moderation-notification.mock';

const page = <T>(items: T[], index: number, totalPages: number): Page<T> => ({
  items, page: index, size: 15, totalElements: totalPages ? (totalPages - 1) * 15 + items.length : 0, totalPages,
});
const ban = (id: number): Ban => ({
  id, username: `persona${id}`, issuedByUsername: 'equipo', reason: 'motivo', createdAt: '2026-01-01T00:00:00Z',
  expiresAt: null, remainingSeconds: -1, liftedAt: null, liftedByUsername: null, liftNote: null,
});
const appeal = (id: number, status: Appeal['status'] = 'PENDING'): Appeal => ({
  id, username: `persona${id}`, banId: id, message: 'Solicitud de revisión', status,
  assignedToUsername: null, resolutionNote: null, createdAt: '2026-01-01T00:00:00Z', resolvedAt: null,
  banReason: 'motivo', banCreatedAt: '2026-01-01T00:00:00Z', banExpiresAt: null,
});
const report: Report = {
  id: 1, postId: 11, threadId: 4, threadTitle: 'Un hilo', reporterUsername: 'lectora', reason: 'motivo',
  category: 'RULE_BREAK', status: 'OPEN', resolutionNote: null, handledByUsername: null,
  createdAt: '2026-01-01T00:00:00Z', handledAt: null, content: null,
};
const safety = (key: string, status: SafetySignal['status'] = 'OPEN'): SafetySignal => ({
  key, member: { username: 'persona', role: 'MEMBER', postCount: 1, trophyPoints: 0 } as SafetySignal['member'],
  source: 'LEXICON', severity: 'HIGH', contentType: 'POST', threadId: 4, threadKey: null,
  threadTitle: 'Un hilo', postId: 9, postKey: null, profilePostId: null, profileCommentId: null,
  profileOwnerUsername: null, excerpt: 'Texto de ejemplo', contentDeleted: false, matchedTerms: [],
  reporterUsername: null, reporterNote: null, assessedBy: 'lexicon', assessmentNote: null,
  status, outcome: null, reviewNote: null, reviewedByUsername: null, reviewedAt: null,
  createdAt: '2026-01-01T00:00:00Z',
});

describe('Paginación de la consola de moderación', () => {
  let fixture: ComponentFixture<ModerationComponent>;
  let component: ModerationComponent;
  let api: Record<string, jest.Mock>;
  let permissions: ReturnType<typeof signal<string[]>>;

  const setup = (tab: 'denuncias' | 'sanciones' | 'apelaciones') => {
    permissions = signal(['moderation.reports', 'moderation.bans', 'moderation.warnings']);
    api = {
      reports: jest.fn((_filter: string, index: number) => of(page([report], index, 2))),
      bans: jest.fn((_filter: string, index: number) => of(page([ban(index + 1)], index, 2))),
      appeals: jest.fn((_filter: string, index: number) => of(page([appeal(index + 1)], index, 2))),
      recentWarnings: jest.fn(() => of([])),
      liftBan: jest.fn(() => of(undefined)),
      resolveAppeal: jest.fn(() => of(appeal(2, 'ACCEPTED'))),
    };
    const params = convertToParamMap({ pestana: tab });
    TestBed.configureTestingModule({
      imports: [ModerationComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: params }, queryParamMap: of(params) } },
        { provide: AuthStore, useValue: {
          isAdmin: () => false, isStaff: () => true, sessionEpoch: () => 0,
          can: (key: string) => permissions().includes(key), canModerateContent: () => false,
        } },
        { provide: ForumApi, useValue: api },
        { provide: ModerationApi, useValue: api },
        { provide: SafetyApi, useValue: { overview: () => of({ open: 0, openHigh: 0, reviewed: 0 }) } },
        { provide: ConfirmService, useValue: { confirm: async () => true, current: () => null } },
        { provide: FeedbackService, useValue: { success: jest.fn(), error: jest.fn(), info: jest.fn() } },
        { provide: NotificationStore, useValue: moderationNotificationMock() },
      ],
    });
    fixture = TestBed.createComponent(ModerationComponent);
    component = fixture.componentInstance;
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
  };

  beforeEach(() => jest.spyOn(window, 'scrollTo').mockImplementation(() => {}));
  afterEach(() => { fixture.nativeElement.remove(); fixture.destroy(); jest.restoreAllMocks(); });

  it.each([
    ['denuncias', 'moderation-reports-title'],
    ['sanciones', 'moderation-bans-title'],
    ['apelaciones', 'moderation-appeals-title'],
  ] as const)('al paginar %s conserva el foco y anuncia la página', (tab, title) => {
    setup(tab);
    const root = fixture.nativeElement as HTMLElement;
    const next = root.querySelector<HTMLButtonElement>('app-pagination button[aria-label="Página 2"]')!;
    next.focus(); next.click(); fixture.detectChanges();
    expect(document.activeElement).toBe(root.querySelector('#' + title));
    expect(root.querySelector('.queue-page-status')?.textContent).toContain('Página 2 de 2');
  });

  it('al levantar la última sanción vuelve a la página que todavía tiene elementos', async () => {
    setup('sanciones');
    component.goToBanPage(1);
    api['bans'].mockImplementation((_filter: string, index: number) =>
      of(index === 1 ? page([], 1, 1) : page([ban(1)], 0, 1)));
    const warnings = api['recentWarnings'].mock.calls.length;
    await component.liftBan(ban(2));
    fixture.detectChanges();
    expect(api['bans'].mock.calls.slice(-2).map((call) => call[1])).toEqual([1, 0]);
    expect(api['recentWarnings']).toHaveBeenCalledTimes(warnings + 1);
    expect(component.banPage()).toBe(0);
    expect(component.bans()?.items.map((item) => item.id)).toEqual([1]);
    expect(fixture.nativeElement.textContent).not.toContain('No hay sanciones activas.');
  });

  it('si falla la página recuperada de apelaciones, el reintento conserva ese destino', async () => {
    setup('apelaciones');
    component.goToAppealPage(1);
    const previous = new Subject<Page<Appeal>>();
    api['appeals'].mockImplementation((_filter: string, index: number) =>
      index === 1 ? of(page([], 1, 1)) : previous);
    await component.resolveAppeal(appeal(2), true);
    fixture.detectChanges();
    expect(component.appealPage()).toBe(0);
    expect(component.loading()).toBe(true);
    expect(fixture.nativeElement.querySelector('.empty-state')).toBeNull();
    previous.error({ status: 503 }); fixture.detectChanges();
    expect(component.failed()['appeals']).toBe(true);
    api['appeals'].mockReturnValueOnce(of(page([appeal(1)], 0, 1)));
    component.loadAppeals(true); fixture.detectChanges();
    expect(api['appeals']).toHaveBeenLastCalledWith('PENDING', 0);
    expect(component.appeals()?.items[0].id).toBe(1);
  });

  it('descarta la recuperación anterior si se cambia de filtro durante la carga', () => {
    setup('apelaciones');
    component.goToAppealPage(1);
    const previous = new Subject<Page<Appeal>>();
    api['appeals'].mockImplementation((filter: string, index: number) => {
      if (filter === 'ACCEPTED') { return of(page([appeal(8, 'ACCEPTED')], 0, 1)); }
      return index === 1 ? of(page([], 1, 1)) : previous;
    });
    component.loadAppeals();
    expect(previous.observed).toBe(true);
    component.setAppealFilter('ACCEPTED');
    expect(previous.observed).toBe(false);
    previous.next(page([appeal(1)], 0, 1)); fixture.detectChanges();
    expect(component.appealFilter()).toBe('ACCEPTED');
    expect(component.appeals()?.items.map((item) => item.id)).toEqual([8]);
  });

  it.each([
    ['denuncias', 'reports', 'goToReportPage', 'reportPage'],
    ['sanciones', 'bans', 'goToBanPage', 'banPage'],
    ['apelaciones', 'appeals', 'goToAppealPage', 'appealPage'],
  ] as const)('si %s queda completamente vacía, vuelve a la página cero', (tab, key, navigate, index) => {
    setup(tab);
    api[key].mockImplementation((_filter: string, requested: number) => of(page([], requested, 0)));
    component[navigate](1); fixture.detectChanges();
    expect(api[key].mock.calls.slice(-2).map((call) => call[1])).toEqual([1, 0]);
    expect(component[index]()).toBe(0);
    expect(component[key]()?.page).toBe(0);
    expect(fixture.nativeElement.querySelector('.queue-page-status')?.textContent).toContain('Sin resultados');
    expect(fixture.nativeElement.querySelector('app-pagination')).toBeNull();
  });

  it.each([
    ['denuncias', 'reports', 'goToReportPage'],
    ['sanciones', 'bans', 'goToBanPage'],
    ['apelaciones', 'appeals', 'goToAppealPage'],
  ] as const)('si falla sincrónicamente la recuperación de %s, conserva el error', (tab, key, navigate) => {
    setup(tab);
    api[key].mockImplementation((_filter: string, index: number) =>
      index === 1 ? of(page([], 1, 1)) : throwError(() => ({ status: 503 })));
    component[navigate](1); fixture.detectChanges();
    expect(component.failed()[key]).toBe(true);
    expect(component.loading()).toBe(false);
    expect(fixture.nativeElement.querySelector('app-load-error')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('.queue-page-status')?.textContent?.trim()).toBe('');
  });

  it('el reintento sigue ocupado y enfocado mientras recupera una página anterior', () => {
    setup('sanciones');
    component.goToBanPage(1);
    api['bans'].mockReturnValueOnce(throwError(() => ({ status: 503 })));
    component.loadBans(); fixture.detectChanges();
    const retry = fixture.nativeElement.querySelector('app-load-error button') as HTMLButtonElement;
    const previous = new Subject<Page<Ban>>();
    api['bans'].mockImplementation((_filter: string, index: number) =>
      index === 1 ? of(page([], 1, 1)) : previous);
    retry.focus(); retry.click(); fixture.detectChanges();
    expect(component.banPage()).toBe(0);
    expect(component.loading()).toBe(true);
    expect(component.failed()['bans']).toBe(true);
    expect(retry.isConnected).toBe(true);
    expect(document.activeElement).toBe(retry);
    expect(retry.getAttribute('aria-busy')).toBe('true');
    previous.next(page([ban(1)], 0, 1)); fixture.detectChanges();
    expect(component.failed()['bans']).toBe(false);
    expect(component.bans()?.items.map((item) => item.id)).toEqual([1]);
  });

  it('retirar el permiso cancela una recuperación pendiente y oculta sus datos', () => {
    setup('apelaciones');
    component.goToAppealPage(1);
    const previous = new Subject<Page<Appeal>>();
    api['appeals'].mockImplementation((_filter: string, index: number) =>
      index === 1 ? of(page([], 1, 1)) : previous);
    component.loadAppeals();
    expect(previous.observed).toBe(true);
    permissions.set(['moderation.reports', 'moderation.warnings']);
    previous.next(page([appeal(99)], 0, 1)); fixture.detectChanges();
    expect(previous.observed).toBe(false);
    expect(component.appeals()).toBeNull();
    expect(fixture.nativeElement.querySelector('#appeal-99')).toBeNull();
  });

  it('una recarga lenta no devuelve el foco a una fila si ya se eligió otro control', async () => {
    setup('sanciones');
    const pending = new Subject<Page<Ban>>();
    api['bans'].mockReturnValueOnce(pending);
    const button = fixture.nativeElement.querySelector('#ban-1 .row-action') as HTMLButtonElement;
    button.focus();
    await component.liftBan(ban(1)); fixture.detectChanges();
    const filter = fixture.nativeElement.querySelector('.toolbar .chip') as HTMLButtonElement;
    filter.focus();
    pending.next(page([ban(3)], 0, 1)); fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 90));
    expect(document.activeElement).toBe(filter);
  });
});

describe('Paginación de señales de apoyo', () => {
  let fixture: ComponentFixture<SafetyQueueComponent>;
  let component: SafetyQueueComponent;
  let api: Record<string, jest.Mock>;
  let allowed: ReturnType<typeof signal<boolean>>;

  beforeEach(() => {
    allowed = signal(true);
    api = {
      queue: jest.fn((_status: string, index: number) => of(page([safety('s' + (index + 1))], index, 2))),
      overview: jest.fn(() => of({ open: 2, openHigh: 1, reviewed: 0 })),
      history: jest.fn(() => of([])),
      review: jest.fn(() => of(safety('s2', 'REVIEWED'))),
    };
    TestBed.configureTestingModule({
      imports: [SafetyQueueComponent],
      providers: [
        provideRouter([]),
        { provide: AuthStore, useValue: { sessionEpoch: () => 0, can: (key: string) => key === 'moderation.safety' && allowed() } },
        { provide: SafetyApi, useValue: api },
        { provide: ForumApi, useValue: {} },
        { provide: ModerationApi, useExisting: ForumApi },
        { provide: FeedbackService, useValue: { success: jest.fn(), error: jest.fn(), info: jest.fn() } },
      ],
    });
    fixture = TestBed.createComponent(SafetyQueueComponent);
    component = fixture.componentInstance;
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
  });
  afterEach(() => { fixture.nativeElement.remove(); fixture.destroy(); jest.restoreAllMocks(); });

  it('mantiene el foco en el título y anuncia la página al usar el paginador', () => {
    const root = fixture.nativeElement as HTMLElement;
    const next = root.querySelector<HTMLButtonElement>('app-pagination button[aria-label="Página 2"]')!;
    next.focus(); next.click(); fixture.detectChanges();
    expect(document.activeElement).toBe(root.querySelector('.section-head h2'));
    expect(root.querySelector('.queue-page-status')?.textContent).toContain('Página 2 de 2');
  });

  it('al revisar la última señal vuelve a la última página disponible sin mostrar un vacío falso', () => {
    component.goToPage(1);
    const previous = new Subject<Page<SafetySignal>>();
    api['queue'].mockImplementation((_status: string, index: number) =>
      index === 1 ? of(page([], 1, 1)) : previous);
    component.openReview(safety('s2'));
    const overviews = api['overview'].mock.calls.length;
    component.submitReview(safety('s2'));
    fixture.detectChanges();
    expect(api['queue'].mock.calls.slice(-2).map((call) => call[1])).toEqual([1, 0]);
    expect(api['overview']).toHaveBeenCalledTimes(overviews + 1);
    expect(component.loading()).toBe(true);
    expect(fixture.nativeElement.textContent).not.toContain('Nadie espera ahora mismo.');
    previous.next(page([safety('s1')], 0, 1)); fixture.detectChanges();
    expect(component.page()?.page).toBe(0);
    expect(component.items().map((item) => item.key)).toEqual(['s1']);
  });

  it('reintenta la página recuperada si esa lectura falla', () => {
    api['queue'].mockImplementation((_status: string, index: number) =>
      index === 1 ? of(page([], 1, 1)) : throwError(() => ({ status: 503 })));
    component.goToPage(1); fixture.detectChanges();
    expect(component.failed()).toBe(true);
    api['queue'].mockReturnValueOnce(of(page([safety('s1')], 0, 1)));
    component.reload(); fixture.detectChanges();
    expect(api['queue']).toHaveBeenLastCalledWith('OPEN', 0);
    expect(component.items().map((item) => item.key)).toEqual(['s1']);
  });

  it('cuando no queda ninguna señal reinicia también la página del siguiente refresco', () => {
    api['queue'].mockImplementation((_status: string, index: number) => of(page([], index, 0)));
    component.goToPage(1); fixture.detectChanges();
    expect(api['queue'].mock.calls.slice(-2).map((call) => call[1])).toEqual([1, 0]);
    expect(component.page()?.page).toBe(0);
    expect(fixture.nativeElement.querySelector('.queue-page-status')?.textContent).toContain('Sin resultados');
    expect(fixture.nativeElement.textContent).toContain('Nadie espera ahora mismo.');
    component.reload();
    expect(api['queue']).toHaveBeenLastCalledWith('OPEN', 0);
  });

  it('cambiar de filtro cancela la recuperación y no adopta su respuesta tardía', () => {
    const previous = new Subject<Page<SafetySignal>>();
    api['queue'].mockImplementation((status: string, index: number) => {
      if (status === 'REVIEWED') { return of(page([safety('new', 'REVIEWED')], 0, 1)); }
      return index === 1 ? of(page([], 1, 1)) : previous;
    });
    component.goToPage(1);
    expect(previous.observed).toBe(true);
    component.setStatus('REVIEWED');
    expect(previous.observed).toBe(false);
    previous.next(page([safety('old')], 0, 1)); fixture.detectChanges();
    expect(component.items().map((item) => item.key)).toEqual(['new']);
    expect(fixture.nativeElement.querySelector('#safety-old')).toBeNull();
  });

  it('una recuperación pendiente se descarta al perder el permiso de señales', () => {
    const previous = new Subject<Page<SafetySignal>>();
    api['queue'].mockImplementation((_status: string, index: number) =>
      index === 1 ? of(page([], 1, 1)) : previous);
    component.goToPage(1);
    expect(previous.observed).toBe(true);
    allowed.set(false);
    previous.next(page([safety('private')], 0, 1)); fixture.detectChanges();
    expect(previous.observed).toBe(false);
    expect(component.page()).toBeNull();
    expect(fixture.nativeElement.querySelector('.safety-panel')).toBeNull();
  });

  it('no roba el foco durante la recarga posterior a una revisión', async () => {
    const pending = new Subject<Page<SafetySignal>>();
    api['queue'].mockReturnValueOnce(pending);
    component.openReview(safety('s1')); fixture.detectChanges();
    const submit = fixture.nativeElement.querySelector('#safety-s1 .review-form button[type="submit"]') as HTMLButtonElement;
    submit.focus(); submit.click(); fixture.detectChanges();
    const filter = fixture.nativeElement.querySelector('.filter-row button') as HTMLButtonElement;
    filter.focus();
    pending.next(page([safety('other')], 0, 1)); fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 90));
    expect(document.activeElement).toBe(filter);
  });
});
