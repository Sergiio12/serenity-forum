import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';

import { AuthStore } from '../../core/auth-store';
import { ConfirmService } from '../../core/confirm.service';
import { FeedbackService } from '../../core/feedback.service';
import { ForumApi } from '../../core/forum-api.service';
import { ModerationOverview, SafetySignal } from '../../core/models/api.models';
import { ModerationApi } from '../../core/moderation-api.service';
import { NotificationStore } from '../../core/notification-store';
import { moderationNotificationMock } from './moderation-notification.mock';
import { SafetyApi } from '../../core/safety-api.service';
import { ModerationComponent } from './moderation.component';
import { SafetyReviewCoordinator } from './safety-review-coordinator';

const overview = (count: number): ModerationOverview => ({
  pending: count, openReports: count, quarantined: 0, openAppeals: 0, activeBans: 0,
  resolvedReports: 0, bannedUsers: 0, mutedUsers: 0, deletedThreads: 0, logEntries: 0,
  isolations: 0, warnings: 0,
});

describe('Resumen de moderación', () => {
  let fixture: ComponentFixture<ModerationComponent>;
  let component: ModerationComponent;
  let audit: ReturnType<typeof signal<boolean>>;
  let safety: ReturnType<typeof signal<boolean>>;
  let session: ReturnType<typeof signal<number>>;
  let summary: jest.Mock;
  let safetyOverview: jest.Mock;
  let safetyReview: jest.Mock;
  let activity: jest.Mock;

  beforeEach(() => {
    audit = signal(true);
    safety = signal(false);
    session = signal(0);
    summary = jest.fn(() => of(overview(3)));
    safetyOverview = jest.fn(() => of({ open: 0 }));
    safetyReview = jest.fn();
    activity = jest.fn(() => of({ items: [], page: 0, size: 8, totalElements: 0, totalPages: 0 }));
    const api = {
      moderationOverview: summary,
      moderationLog: activity,
      reports: () => of({ items: [], page: 0, size: 15, totalElements: 0, totalPages: 0 }),
    };
    TestBed.configureTestingModule({
      imports: [ModerationComponent],
      providers: [
        provideRouter([]),
        { provide: ForumApi, useValue: api },
        { provide: ModerationApi, useValue: api },
        { provide: SafetyApi, useValue: { overview: safetyOverview, review: safetyReview } },
        { provide: ActivatedRoute, useValue: {
          snapshot: { queryParamMap: convertToParamMap({}) },
          queryParamMap: of(convertToParamMap({})),
        } },
        { provide: FeedbackService, useValue: { success: jest.fn(), info: jest.fn(), error: jest.fn() } },
        { provide: ConfirmService, useValue: { confirm: async () => true } },
        { provide: AuthStore, useValue: {
          isAdmin: () => false, isStaff: () => true, sessionEpoch: session,
          can: (key: string) => key === 'moderation.audit' ? audit() : key === 'moderation.safety' ? safety() : key === 'moderation.reports',
          canModerateContent: () => false,
        } },
        { provide: NotificationStore, useValue: moderationNotificationMock() },
      ],
    });
    fixture = TestBed.createComponent(ModerationComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('no borra el resumen ni los filtros al renovar el token de la misma sesión', () => {
    const auth = TestBed.inject(AuthStore) as AuthStore & { sessionBoundary: ReturnType<typeof signal<number>> };
    Object.defineProperty(auth, 'sessionBoundary', { value: signal(0) });
    const reads = summary.mock.calls.length;
    component.logAction.set('BAN');
    session.set(1); // El token cambia, pero la frontera de sesión sigue siendo la misma.
    fixture.detectChanges();
    expect(component.overview()?.openReports).toBe(3);
    expect(component.logAction()).toBe('BAN');
    expect(summary).toHaveBeenCalledTimes(reads);
  });

  it('borra el resumen y sus distintivos al perder el permiso de auditoría', () => {
    expect(component.overview()?.openReports).toBe(3);
    expect(fixture.nativeElement.querySelector('.console-side .tab-badge')?.textContent).toContain('3');
    audit.set(false);
    fixture.detectChanges();
    expect(component.overview()).toBeNull();
    expect(fixture.nativeElement.querySelector('.console-side .tab-badge')).toBeNull();
    expect(fixture.nativeElement.querySelector('.refresh-overview')).toBeNull();
  });

  it('sincroniza la URL cuando un cambio de permisos obliga a cambiar de sección', () => {
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    audit.set(false);
    fixture.detectChanges();
    expect(component.activeTab()).toBe('reports');
    expect(navigate).toHaveBeenCalledWith([], {
      queryParams: { pestana: 'denuncias' }, queryParamsHandling: 'merge', replaceUrl: true,
    });
  });

  it('ignora una respuesta tardía del resumen tras perder auditoría', () => {
    const pending = new Subject<ModerationOverview>();
    summary.mockReturnValueOnce(pending);
    component.loadOverview();
    audit.set(false);
    pending.next(overview(99));
    fixture.detectChanges();
    expect(component.overview()).toBeNull();
    expect(component.overviewLoading()).toBe(false);
    expect(pending.observed).toBe(false);
    expect(fixture.nativeElement.querySelector('.console-side .tab-badge')).toBeNull();
  });

  it('no reutiliza el resumen de otra sesión, aunque su respuesta llegue antes del efecto', () => {
    const pending = new Subject<ModerationOverview>();
    summary.mockReturnValueOnce(pending);
    component.loadOverview();
    session.set(1);
    pending.next(overview(99));
    fixture.detectChanges();
    expect(pending.observed).toBe(false);
    expect(component.overview()?.openReports).toBe(3);
    expect(fixture.nativeElement.textContent).not.toContain('99');
  });

  it('no recupera el filtro del registro tras perder y recuperar auditoría', () => {
    component.openLogFor('MUTE');
    fixture.detectChanges();
    expect(component.logAction()).toBe('MUTE');
    audit.set(false);
    fixture.detectChanges();
    expect(component.logAction()).toBe('');
    audit.set(true);
    fixture.detectChanges();
    component.selectTab('log');
    fixture.detectChanges();
    expect(component.logAction()).toBe('');
  });

  it('no conserva el filtro del registro al cambiar de sesión con el mismo permiso', () => {
    component.openLogFor('MUTE');
    fixture.detectChanges();
    session.set(1);
    fixture.detectChanges();
    expect(component.logAction()).toBe('');
  });

  it('vuelve a leer el resumen al recuperar auditoría', () => {
    audit.set(false);
    fixture.detectChanges();
    expect(component.overview()).toBeNull();
    audit.set(true);
    fixture.detectChanges();
    expect(component.overview()?.openReports).toBe(3);
    expect(summary).toHaveBeenCalledTimes(2);
  });

  it('oculta las señales de la sesión anterior antes de que se ejecute la limpieza reactiva', () => {
    safetyOverview.mockReturnValueOnce(of({ open: 7 }));
    safety.set(true);
    fixture.detectChanges();
    expect(component.tabCount('safety')).toBe(7);
    session.set(1);
    expect(component.tabCount('safety')).toBe(0);
    fixture.detectChanges();
    expect(component.tabCount('safety')).toBe(0);
  });

  it('mantiene las señales al perder auditoría y las borra solo al perder su propio permiso', () => {
    safetyOverview.mockReturnValueOnce(of({ open: 7 }));
    safety.set(true);
    fixture.detectChanges();
    expect(component.tabCount('safety')).toBe(7);
    audit.set(false);
    fixture.detectChanges();
    expect(component.tabCount('reports')).toBe(0);
    expect(component.tabCount('safety')).toBe(7);
    const pending = new Subject<{ open: number }>();
    safetyOverview.mockReturnValueOnce(pending);
    component.updateSafetyCount(4);
    audit.set(true);
    fixture.detectChanges();
    expect(pending.observed).toBe(true);
    safety.set(false);
    pending.next({ open: 99 });
    fixture.detectChanges();
    expect(pending.observed).toBe(false);
    expect(component.tabCount('safety')).toBe(0);
  });

  it('actualiza el contador de señales si una revisión termina mientras se mira otra sección', () => {
    const review = new Subject<SafetySignal>();
    safetyReview.mockReturnValue(review);
    safetyOverview.mockReturnValueOnce(of({ open: 2 }));
    safety.set(true);
    fixture.detectChanges();
    expect(component.tabCount('safety')).toBe(2);
    safetyOverview.mockReturnValueOnce(of({ open: 1 }));
    expect(TestBed.inject(SafetyReviewCoordinator).start('s1', { outcome: 'NO_ACTION', note: '' })).toBe(true);
    review.next({ key: 's1', status: 'REVIEWED' } as SafetySignal);
    fixture.detectChanges();
    expect(component.tabCount('safety')).toBe(1);
  });

  it('vuelve a consultar el contador tras una respuesta de una concesión anterior', () => {
    const review = new Subject<SafetySignal>();
    safetyReview.mockReturnValue(review);
    safetyOverview.mockReturnValue(of({ open: 2 }));
    safety.set(true);
    fixture.detectChanges();
    TestBed.inject(SafetyReviewCoordinator).start('s1', { outcome: 'NO_ACTION', note: '' });
    safety.set(false);
    fixture.detectChanges();
    safety.set(true);
    fixture.detectChanges();
    safetyOverview.mockReturnValueOnce(of({ open: 1 }));
    review.next({ key: 's1', status: 'REVIEWED' } as SafetySignal);
    fixture.detectChanges();
    expect(component.tabCount('safety')).toBe(1);
    expect(TestBed.inject(FeedbackService).success).not.toHaveBeenCalled();
  });

  it('mantiene las cifras del panel y las pestañas alineadas con el último contador global', () => {
    const notifications = TestBed.inject(NotificationStore);
    component.overview.set(overview(9));
    notifications.moderationPending.set(2);
    notifications.moderationQueues.set({ reports: 2, quarantined: 1, appeals: 0 });
    notifications.moderationQueuesLoaded.set(true);
    fixture.detectChanges();
    expect(component.tabCount('reports')).toBe(2);
    expect(component.tabCount('quarantine')).toBe(1);
    const cards = Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('.stat-card'));
    expect(cards.find((card) => card.textContent?.includes('Denuncias abiertas'))?.textContent).toContain('2');
    expect(cards.find((card) => card.textContent?.includes('En cuarentena'))?.textContent).toContain('1');
  });

  it('actualiza también la actividad reciente al pulsar Actualizar en el resumen', () => {
    expect(activity).toHaveBeenCalledTimes(1);
    (fixture.nativeElement.querySelector('.refresh-overview') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(summary).toHaveBeenCalledTimes(2);
    expect(activity).toHaveBeenCalledTimes(2);
  });

  it('mantiene Actualizar ocupado hasta terminar ambas lecturas y evita repeticiones', () => {
    const snapshot = new Subject<ModerationOverview>();
    const feed = new Subject<{ items: never[] }>();
    summary.mockReturnValueOnce(snapshot);
    activity.mockReturnValueOnce(feed);
    const button = fixture.nativeElement.querySelector('.refresh-overview') as HTMLButtonElement;
    button.focus();
    button.click();
    fixture.detectChanges();
    expect(button.getAttribute('aria-busy')).toBe('true');
    button.click();
    expect(summary).toHaveBeenCalledTimes(2);
    expect(activity).toHaveBeenCalledTimes(2);
    snapshot.next(overview(5));
    fixture.detectChanges();
    expect(button.getAttribute('aria-busy')).toBe('true');
    expect(document.activeElement).toBe(button);
    feed.next({ items: [] });
    fixture.detectChanges();
    expect(button.hasAttribute('aria-busy')).toBe(false);
    expect(document.activeElement).toBe(button);
  });

  it('no roba el foco al recuperar el resumen si la persona ya ha elegido otro control', async () => {
    summary.mockReturnValueOnce(throwError(() => new Error('offline')));
    component.overview.set(null);
    component.loadOverview();
    fixture.detectChanges();
    const pending = new Subject<ModerationOverview>();
    summary.mockReturnValueOnce(pending);
    const retry = fixture.nativeElement.querySelector('.overview-failed button') as HTMLButtonElement;
    const navigation = fixture.nativeElement.querySelector('.console-side a') as HTMLAnchorElement;
    retry.focus();
    retry.click();
    fixture.detectChanges();
    navigation.focus();
    pending.next(overview(3));
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(document.activeElement).toBe(navigation);
  });

  it('mantiene el foco en el reintento y lo devuelve al control de actualización tras recuperar el resumen', async () => {
    summary.mockReturnValueOnce(throwError(() => new Error('offline')));
    component.overview.set(null);
    component.loadOverview();
    fixture.detectChanges();
    const pending = new Subject<ModerationOverview>();
    summary.mockReturnValueOnce(pending);
    const retry = fixture.nativeElement.querySelector('.overview-failed button') as HTMLButtonElement;
    retry.focus();
    retry.click();
    fixture.detectChanges();
    expect(document.activeElement).toBe(retry);
    expect(retry.getAttribute('aria-busy')).toBe('true');
    pending.next(overview(3));
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(document.activeElement).toBe(fixture.nativeElement.querySelector('.refresh-overview'));
  });
});
