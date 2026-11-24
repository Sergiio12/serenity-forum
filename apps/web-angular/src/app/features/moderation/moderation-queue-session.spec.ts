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
import { Appeal, Ban, Isolation, Page, QuarantinedPost, Report, Warning } from '../../core/models/api.models';
import { ModerationComponent } from './moderation.component';
import { moderationNotificationMock } from './moderation-notification.mock';

const report = (reason: string): Report => ({
  id: 1, postId: 11, threadId: 8, threadTitle: 'Un hilo', reporterUsername: 'miembro', reason,
  category: 'RULE_BREAK', status: 'OPEN', resolutionNote: null, handledByUsername: null,
  createdAt: '2026-01-01T00:00:00Z', handledAt: null,
  content: { authorUsername: 'autora', excerpt: 'texto sensible', sensitive: true, createdAt: '2026-01-01T00:00:00Z' },
});
const page = <T>(items: T[]): Page<T> => ({ items, page: 0, size: 15, totalElements: items.length, totalPages: items.length ? 1 : 0 });
const ban: Ban = { id: 3, username: 'miembro', issuedByUsername: 'equipo', reason: 'motivo privado',
  createdAt: '2026-01-01T00:00:00Z', expiresAt: null, remainingSeconds: -1, liftedAt: null,
  liftedByUsername: null, liftNote: null };
const appeal: Appeal = { id: 4, username: 'miembro', banId: 3, message: 'apelación privada', status: 'PENDING',
  assignedToUsername: null, resolutionNote: null, createdAt: '2026-01-01T00:00:00Z', resolvedAt: null,
  banReason: 'motivo', banCreatedAt: '2026-01-01T00:00:00Z', banExpiresAt: null };
const isolation: Isolation = { id: 5, username: 'miembro', targetUsername: 'otra', reason: 'motivo privado',
  issuedByUsername: 'equipo', createdAt: '2026-01-01T00:00:00Z' };
const warning: Warning = { id: 6, username: 'miembro', issuedByUsername: 'equipo', reason: 'aviso privado',
  points: 1, createdAt: '2026-01-01T00:00:00Z' };
const quarantined: QuarantinedPost = { postId: 7, threadId: 8, threadTitle: 'Un hilo', content: 'cuarentena privada',
  createdAt: '2026-01-01T00:00:00Z', sensitiveContent: true, author: {
    username: 'miembro', role: 'MEMBER', title: '', trophyPoints: 0, postCount: 0, likesReceived: 0,
    staff: false, online: false, createdAt: '2026-01-01T00:00:00Z', banned: false, mutedUntil: null, lastSeenAt: null,
  } };

describe('Ámbito de las colas de moderación', () => {
  let fixture: ComponentFixture<ModerationComponent>;
  let component: ModerationComponent;
  let epoch: ReturnType<typeof signal<number>>;
  let permissions: ReturnType<typeof signal<string[]>>;
  let api: Record<string, jest.Mock>;
  let feedback: { success: jest.Mock; error: jest.Mock; info: jest.Mock };
  let confirm: jest.Mock;

  const setup = (tab = 'denuncias', held = ['moderation.reports']) => {
    epoch = signal(0);
    permissions = signal(held);
    feedback = { success: jest.fn(), error: jest.fn(), info: jest.fn() };
    confirm = jest.fn(async () => true);
    api = {
      reports: jest.fn(() => of(page([report('primera cuenta')]))),
      quarantineQueue: jest.fn(() => of([quarantined])),
      bans: jest.fn(() => of(page([ban]))),
      recentWarnings: jest.fn(() => of([warning])),
      appeals: jest.fn(() => of(page([appeal]))),
      allIsolations: jest.fn(() => of([isolation])),
      resolveReport: jest.fn(() => of(report('resuelta'))),
      bulkReports: jest.fn(() => of({ requested: 1, processed: 1, skipped: 0 })),
      approveQuarantined: jest.fn(() => of(undefined)), rejectQuarantined: jest.fn(() => of(undefined)),
      assignAppeal: jest.fn(() => of(appeal)), resolveAppeal: jest.fn(() => of(appeal)),
      liftBan: jest.fn(() => of(ban)), banUser: jest.fn(() => of(ban)),
      isolateUser: jest.fn(() => of(isolation)), liftIsolation: jest.fn(() => of(undefined)),
      deletePost: jest.fn(() => of(undefined)),
    };
    const query = convertToParamMap({ pestana: tab });
    TestBed.configureTestingModule({
      imports: [ModerationComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: query }, queryParamMap: of(query) } },
        { provide: AuthStore, useValue: {
          isAdmin: () => false, isStaff: () => true, sessionEpoch: epoch,
          can: (key: string) => permissions().includes(key), canModerateContent: () => permissions().includes('moderation.posts'),
        } },
        { provide: ForumApi, useValue: api },
        { provide: ModerationApi, useValue: api },
        { provide: SafetyApi, useValue: { overview: () => of({ open: 0 }) } },
        { provide: ConfirmService, useValue: { confirm: (...args: unknown[]) => confirm(...args) } },
        { provide: FeedbackService, useValue: feedback },
        { provide: NotificationStore, useValue: moderationNotificationMock() },
      ],
    });
    fixture = TestBed.createComponent(ModerationComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  };

  it('descarta una lectura de la sesión anterior aunque llegue antes de que se ejecute el efecto', () => {
    setup();
    const old = new Subject<Page<Report>>();
    api['reports'].mockReturnValueOnce(old);
    component.loadReports();
    epoch.set(1);
    old.next(page([report('respuesta de otra sesión')]));
    expect(component.reports()?.items[0]?.reason).not.toBe('respuesta de otra sesión');
    fixture.detectChanges();
    expect(old.observed).toBe(false);
    expect(api['reports']).toHaveBeenCalledTimes(3);
    expect(component.reports()?.items[0]?.reason).toBe('primera cuenta');
  });

  it('oculta de inmediato los datos anteriores y vuelve a leer, borrando filtro, selección y borradores', () => {
    setup();
    component.setFilter('RESOLVED');
    component.setFilter('OPEN');
    component.writeNote(1, 'borrador privado');
    component.toggleSelect(1, true);
    component.toggleReportText(1);
    const next = new Subject<Page<Report>>();
    api['reports'].mockReturnValueOnce(next);
    epoch.set(1);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).not.toContain('primera cuenta');
    expect(fixture.nativeElement.textContent).not.toContain('texto sensible');
    expect(component.notes()).toEqual({});
    expect(component.selected().size).toBe(0);
    expect(component.revealedReports().size).toBe(0);
    expect(component.filter()).toBe('OPEN');
    expect(component.loading()).toBe(true);
    next.next(page([report('segunda cuenta')]));
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('segunda cuenta');
    expect(fixture.nativeElement.textContent).not.toContain('texto sensible');
  });

  it('invalida el diálogo de confirmación al cambiar de cuenta, incluso con los mismos elementos', async () => {
    setup();
    let answer!: (confirmed: boolean) => void;
    confirm.mockReturnValueOnce(new Promise<boolean>((resolve) => { answer = resolve; }));
    const action = component.resolve(report('primera cuenta'));
    epoch.set(1);
    fixture.detectChanges();
    answer(true);
    await action;
    expect(api['resolveReport']).not.toHaveBeenCalled();
    expect(feedback.success).not.toHaveBeenCalled();
    expect(feedback.error).not.toHaveBeenCalled();
  });

  it('mantiene bloqueada una operación ya enviada y no aplica su respuesta a la nueva sesión', async () => {
    setup();
    const pending = new Subject<Report>();
    api['resolveReport'].mockReturnValueOnce(pending);
    await component.resolve(report('primera cuenta'));
    expect(api['resolveReport']).toHaveBeenCalledTimes(1);
    api['reports'].mockReturnValue(of(page([report('segunda cuenta')])));
    epoch.set(1);
    fixture.detectChanges();
    await component.resolve(report('segunda cuenta'));
    expect(api['resolveReport']).toHaveBeenCalledTimes(1);
    pending.next({ ...report('antigua respuesta'), status: 'RESOLVED' });
    pending.complete();
    fixture.detectChanges();
    expect(feedback.success).not.toHaveBeenCalled();
    expect(feedback.error).not.toHaveBeenCalled();
    expect(component.reports()?.items[0]?.reason).toBe('segunda cuenta');
    expect(component.reports()?.items[0]?.status).toBe('OPEN');
  });

  it('borra los avisos y vuelve a cargarlos al revocar y reconceder su permiso, sin salir de sanciones', () => {
    setup('sanciones', ['moderation.bans', 'moderation.warnings']);
    expect(component.warnings()).toEqual([warning]);
    permissions.set(['moderation.bans']);
    fixture.detectChanges();
    expect(component.warnings()).toEqual([]);
    expect(fixture.nativeElement.textContent).not.toContain('aviso privado');
    const next = new Subject<Warning[]>();
    api['recentWarnings'].mockReturnValueOnce(next);
    permissions.set(['moderation.bans', 'moderation.warnings']);
    fixture.detectChanges();
    expect(component.warnings()).toEqual([]);
    expect(component.warningLoading()).toBe(true);
    expect(api['recentWarnings']).toHaveBeenCalledTimes(2);
    next.next([{ ...warning, reason: 'aviso actualizado' }]);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('aviso actualizado');
  });

  it('cierra los diálogos y borra borradores de sanción y aislamiento al cambiar de sesión', () => {
    setup('sanciones', ['moderation.bans', 'moderation.isolation']);
    component.openBanDetail(ban);
    component.openBanDialog('miembro');
    component.isolationUser.set('privado');
    component.isolationTarget.set('otra');
    component.isolationReason.set('borrador');
    epoch.set(1);
    fixture.detectChanges();
    expect(component.banDetail()).toBeNull();
    expect(component.banDialogOpen()).toBe(false);
    expect(component.banTarget()).toBe('');
    expect(component.isolationUser()).toBe('');
    expect(component.isolationTarget()).toBe('');
    expect(component.isolationReason()).toBe('');
  });

  it('no presenta errores de una lectura que perdió autorización', () => {
    setup('cuarentena');
    const old = new Subject<QuarantinedPost[]>();
    api['quarantineQueue'].mockReturnValueOnce(old);
    component.loadQuarantine();
    permissions.set([]);
    old.error({ status: 500 });
    fixture.detectChanges();
    expect(feedback.error).not.toHaveBeenCalled();
    expect(component.quarantine()).toEqual([]);
  });

  it('mantiene visible y bloqueado el reintento durante una lectura lenta', () => {
    setup();
    api['reports'].mockReturnValueOnce(throwError(() => ({ status: 503 })));
    component.loadReports();
    fixture.detectChanges();
    const retry = fixture.nativeElement.querySelector('app-load-error button') as HTMLButtonElement;
    expect(retry).not.toBeNull();
    const pending = new Subject<Page<Report>>();
    api['reports'].mockReturnValueOnce(pending);
    retry.focus();
    retry.click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('app-load-error button')).toBe(retry);
    expect(retry.getAttribute('aria-disabled')).toBe('true');
    retry.click();
    expect(api['reports']).toHaveBeenCalledTimes(3);
    expect(document.activeElement).toBe(retry);
    pending.next(page([report('recuperada')]));
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('recuperada');
  });
  it('oculta también el ámbito anterior antes del efecto de Angular', () => {
    setup();
    expect(component.canShowQueue('reports')).toBe(true);
    epoch.set(1);
    expect(component.canShowQueue('reports')).toBe(false);
    fixture.detectChanges();
    expect(component.canShowQueue('reports')).toBe(true);
  });

  it('no reutiliza datos ni confirmaciones tras revocar y reconceder denuncias', async () => {
    setup();
    let answer!: (confirmed: boolean) => void;
    confirm.mockReturnValueOnce(new Promise<boolean>((resolve) => { answer = resolve; }));
    const action = component.resolve(report('primera cuenta'));
    permissions.set([]); fixture.detectChanges();
    expect(component.reports()).toBeNull();
    permissions.set(['moderation.reports']); fixture.detectChanges();
    answer(true); await action;
    expect(api['resolveReport']).not.toHaveBeenCalled();
    expect(feedback.info).not.toHaveBeenCalled();
  });

  it('no aplica ni anuncia la respuesta de cuarentena de una cuenta anterior', () => {
    setup('cuarentena');
    const pending = new Subject<void>();
    api['approveQuarantined'].mockReturnValueOnce(pending);
    component.approveQuarantine(7);
    expect(api['approveQuarantined']).toHaveBeenCalledTimes(1);
    epoch.set(1); fixture.detectChanges();
    component.approveQuarantine(7);
    expect(api['approveQuarantined']).toHaveBeenCalledTimes(1);
    const count = api['quarantineQueue'].mock.calls.length;
    pending.next(); pending.complete(); fixture.detectChanges();
    expect(api['quarantineQueue']).toHaveBeenCalledTimes(count + 1);
    expect(component.quarantine()).toEqual([quarantined]);
    expect(feedback.success).not.toHaveBeenCalled();
    expect(feedback.error).not.toHaveBeenCalled();
  });

  it('una confirmación antigua de cuarentena no envía el rechazo bajo otra cuenta', async () => {
    setup('cuarentena');
    let answer!: (confirmed: boolean) => void;
    confirm.mockReturnValueOnce(new Promise<boolean>((resolve) => { answer = resolve; }));
    const action = component.rejectQuarantine(7);
    epoch.set(1); fixture.detectChanges();
    answer(true); await action;
    expect(api['rejectQuarantined']).not.toHaveBeenCalled();
    expect(feedback.info).not.toHaveBeenCalled();
  });

  it('no atribuye a la nueva cuenta el resultado de levantar una sanción', async () => {
    setup('sanciones', ['moderation.bans']);
    const pending = new Subject<Ban>();
    api['liftBan'].mockReturnValueOnce(pending);
    await component.liftBan(ban);
    epoch.set(1); fixture.detectChanges();
    await component.liftBan(ban);
    expect(api['liftBan']).toHaveBeenCalledTimes(1);
    pending.next({ ...ban, liftedAt: '2026-01-02T00:00:00Z' }); pending.complete(); fixture.detectChanges();
    expect(feedback.success).not.toHaveBeenCalled();
    expect(component.bans()?.items).toEqual([ban]);
  });

  it('no borra borradores nuevos ni anuncia una creación de aislamiento de otra sesión', () => {
    setup('aislamientos', ['moderation.isolation']);
    const pending = new Subject<Isolation>();
    api['isolateUser'].mockReturnValueOnce(pending);
    component.isolationUser.set('miembro'); component.isolationTarget.set('otra'); component.isolationReason.set('nota');
    component.createIsolation();
    epoch.set(1); fixture.detectChanges();
    component.isolationUser.set('miembro'); component.isolationTarget.set('otra'); component.isolationReason.set('nota');
    component.createIsolation();
    expect(api['isolateUser']).toHaveBeenCalledTimes(1);
    pending.next(isolation); pending.complete(); fixture.detectChanges();
    expect(component.isolationUser()).toBe('miembro');
    expect(component.isolationReason()).toBe('nota');
    expect(feedback.success).not.toHaveBeenCalled();
  });

  it('no muestra un error de asignación de apelación de otra cuenta', () => {
    setup('apelaciones', ['moderation.bans']);
    const pending = new Subject<Appeal>();
    api['assignAppeal'].mockReturnValueOnce(pending);
    component.assignToMe(appeal);
    epoch.set(1); fixture.detectChanges();
    pending.error({ status: 500 }); fixture.detectChanges();
    expect(feedback.error).not.toHaveBeenCalled();
    expect(component.appeals()?.items).toEqual([appeal]);
  });

  it('no anuncia la sanción enviada por otra cuenta ni libera su bloqueo antes de la respuesta', () => {
    setup('sanciones', ['moderation.bans']);
    const pending = new Subject<Ban>();
    api['banUser'].mockReturnValueOnce(pending);
    component.openBanDialog('miembro');
    component.createBan({ target: 'miembro', reason: 'motivo', duration: null,
      draft: { target: 'miembro', reason: 'motivo', permanent: true, days: 0, hours: 0, minutes: 0, seconds: 0 } });
    expect(api['banUser']).toHaveBeenCalledTimes(1);
    epoch.set(1); fixture.detectChanges();
    expect(component.sanctionCreating()).toBe(true);
    pending.next(ban); pending.complete(); fixture.detectChanges();
    expect(component.sanctionCreating()).toBe(false);
    expect(feedback.success).not.toHaveBeenCalled();
    expect(feedback.error).not.toHaveBeenCalled();
  });

  it('anula eliminar contenido si se retira el permiso de mensajes durante la confirmación', async () => {
    setup('denuncias', ['moderation.reports', 'moderation.posts']);
    let answer!: (confirmed: boolean) => void;
    confirm.mockReturnValueOnce(new Promise<boolean>((resolve) => { answer = resolve; }));
    const action = component.deleteReported(report('primera cuenta'));
    permissions.set(['moderation.reports']); fixture.detectChanges();
    permissions.set(['moderation.reports', 'moderation.posts']); fixture.detectChanges();
    answer(true); await action;
    expect(api['deletePost']).not.toHaveBeenCalled();
    expect(feedback.info).not.toHaveBeenCalled();
  });

  it('conserva el bloqueo de cuarentena al salir y volver mientras el POST sigue pendiente', () => {
    setup('cuarentena');
    const pending = new Subject<void>();
    api['approveQuarantined'].mockReturnValueOnce(pending);
    component.approveQuarantine(7);
    fixture.destroy();
    expect(pending.observed).toBe(true);
    fixture = TestBed.createComponent(ModerationComponent);
    component = fixture.componentInstance; fixture.detectChanges();
    expect(component.queueActions.busy(component.quarantineKey(7))).toBe(true);
    component.approveQuarantine(7);
    expect(api['approveQuarantined']).toHaveBeenCalledTimes(1);
    const count = api['quarantineQueue'].mock.calls.length;
    pending.next(); pending.complete(); fixture.detectChanges();
    expect(component.queueActions.busy(component.quarantineKey(7))).toBe(false);
    expect(api['quarantineQueue']).toHaveBeenCalledTimes(count + 1);
    expect(feedback.success).not.toHaveBeenCalled();
  });

  it('conserva el bloqueo de una denuncia enviada al reconstruir la consola', async () => {
    setup();
    const pending = new Subject<Report>();
    api['resolveReport'].mockReturnValueOnce(pending);
    await component.resolve(report('primera cuenta'));
    fixture.destroy();
    expect(pending.observed).toBe(true);
    fixture = TestBed.createComponent(ModerationComponent);
    component = fixture.componentInstance; fixture.detectChanges();
    expect(component.reportDecisions()[1]).toBe('RESOLVE');
    await component.resolve(report('primera cuenta'));
    expect(api['resolveReport']).toHaveBeenCalledTimes(1);
    const count = api['reports'].mock.calls.length;
    pending.next({ ...report('antigua'), status: 'RESOLVED' }); pending.complete(); fixture.detectChanges();
    expect(component.reportDecisions()[1]).toBeUndefined();
    expect(api['reports']).toHaveBeenCalledTimes(count + 1);
    expect(feedback.success).not.toHaveBeenCalled();
  });

  it('conserva el bloqueo de una sanción en curso al reconstruir la consola', () => {
    setup('sanciones', ['moderation.bans']);
    const pending = new Subject<Ban>();
    api['banUser'].mockReturnValueOnce(pending);
    component.openBanDialog('miembro');
    component.createBan({ target: 'miembro', reason: 'motivo', duration: null,
      draft: { target: 'miembro', reason: 'motivo', permanent: true, days: 0, hours: 0, minutes: 0, seconds: 0 } });
    fixture.destroy();
    expect(pending.observed).toBe(true);
    fixture = TestBed.createComponent(ModerationComponent);
    component = fixture.componentInstance; fixture.detectChanges();
    expect(component.sanctionCreating()).toBe(true);
    component.openBanDialog('otra');
    expect(api['banUser']).toHaveBeenCalledTimes(1);
    pending.next(ban); pending.complete(); fixture.detectChanges();
    expect(component.sanctionCreating()).toBe(false);
    expect(feedback.success).not.toHaveBeenCalled();
  });

  it('mantiene un lote enviado bloqueado al reconstruir la consola', async () => {
    setup();
    const pending = new Subject<{ requested: number; processed: number; skipped: number }>();
    api['bulkReports'].mockReturnValueOnce(pending);
    component.toggleSelect(1, true);
    await component.bulkClose('RESOLVE');
    fixture.destroy();
    fixture = TestBed.createComponent(ModerationComponent);
    component = fixture.componentInstance; fixture.detectChanges();
    expect(component.bulkBusy()).toBe('RESOLVE');
    await component.resolve(report('primera cuenta'));
    expect(api['resolveReport']).not.toHaveBeenCalled();
    const count = api['reports'].mock.calls.length;
    pending.next({ requested: 1, processed: 1, skipped: 0 }); pending.complete(); fixture.detectChanges();
    expect(component.bulkBusy()).toBeNull();
    expect(api['reports']).toHaveBeenCalledTimes(count + 1);
    expect(feedback.success).not.toHaveBeenCalled();
  });

  it('mantiene bloqueado un borrado enviado al reconstruir la consola', async () => {
    setup('denuncias', ['moderation.reports', 'moderation.posts']);
    const pending = new Subject<void>();
    api['deletePost'].mockReturnValueOnce(pending);
    await component.deleteReported(report('primera cuenta'));
    fixture.destroy();
    fixture = TestBed.createComponent(ModerationComponent);
    component = fixture.componentInstance; fixture.detectChanges();
    expect(component.destroying()).toBe(1);
    await component.deleteReported(report('primera cuenta'));
    expect(api['deletePost']).toHaveBeenCalledTimes(1);
    const count = api['reports'].mock.calls.length;
    pending.next(); pending.complete(); fixture.detectChanges();
    expect(component.destroying()).toBeNull();
    expect(api['reports']).toHaveBeenCalledTimes(count + 1);
    expect(feedback.success).not.toHaveBeenCalled();
  });

  it('una recarga del servidor invalida una confirmación aunque contenga los mismos identificadores', async () => {
    setup();
    let answer!: (confirmed: boolean) => void;
    confirm.mockReturnValueOnce(new Promise<boolean>((resolve) => { answer = resolve; }));
    const action = component.resolve(report('primera cuenta'));
    component.loadReports();
    answer(true); await action;
    expect(api['resolveReport']).not.toHaveBeenCalled();
    expect(feedback.info).toHaveBeenCalledTimes(1);
  });

  it('conserva un borrador nuevo al refrescar tras una respuesta de lote de la cuenta anterior', async () => {
    setup();
    const pending = new Subject<{ requested: number; processed: number; skipped: number }>();
    api['bulkReports'].mockReturnValueOnce(pending);
    component.toggleSelect(1, true);
    await component.bulkClose('RESOLVE');
    epoch.set(1); fixture.detectChanges();
    component.toggleSelect(1, true);
    component.bulkNote.set('nota de la segunda cuenta');
    pending.next({ requested: 1, processed: 1, skipped: 0 }); pending.complete(); fixture.detectChanges();
    expect(component.selected().has(1)).toBe(true);
    expect(component.bulkNote()).toBe('nota de la segunda cuenta');
    expect(feedback.success).not.toHaveBeenCalled();
  });

  it('no hace lecturas sin la autorización correspondiente', () => {
    setup('denuncias', ['moderation.reports']);
    component.loadBans(); component.loadAppeals(); component.loadIsolations(); component.loadRecentWarnings();
    expect(api['bans']).not.toHaveBeenCalled();
    expect(api['appeals']).not.toHaveBeenCalled();
    expect(api['allIsolations']).not.toHaveBeenCalled();
    expect(api['recentWarnings']).not.toHaveBeenCalled();
  });

  it('oculta y cancela el diálogo real cuando cambia la cuenta antes del efecto', async () => {
    setup();
    const service = new ConfirmService();
    confirm.mockImplementation((options, scope) => service.confirm(options, scope));
    const action = component.resolve(report('primera cuenta'));
    expect(service.current()?.title).toBe('Resolver denuncia');
    epoch.set(1);
    expect(service.current()).toBeNull();
    fixture.detectChanges();
    await action;
    expect(api['resolveReport']).not.toHaveBeenCalled();
    expect(service.current()).toBeNull();
  });

});
