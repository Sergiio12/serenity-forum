import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { Observable, Subject, of, throwError } from 'rxjs';

import { AuthStore } from '../../core/auth-store';
import { ConfirmService } from '../../core/confirm.service';
import { FeedbackService } from '../../core/feedback.service';
import { ForumApi } from '../../core/forum-api.service';
import { MemberContext, RelatedAccount, Report } from '../../core/models/api.models';
import { ModerationApi } from '../../core/moderation-api.service';
import { NotificationStore } from '../../core/notification-store';
import { moderationNotificationMock } from './moderation-notification.mock';
import { SafetyApi } from '../../core/safety-api.service';
import { ModerationComponent } from './moderation.component';

const dossier = (username: string): MemberContext => ({
  username, role: 'MEMBER', staff: false, joinedAt: '2026-01-01T00:00:00Z', warningPoints: 3,
  warningCount: 1, noteCount: 0, contentReports: 0, openContentReports: 0, reportsFiled: 0,
  banned: false, bannedUntil: null, muted: false, mutedUntil: null, isolationCount: 0,
});

const report: Report = {
  id: 1, postId: 101, threadId: 9, threadTitle: 'Hilo', reporterUsername: 'lector',
  reason: 'Motivo', category: 'RULE_BREAK', status: 'OPEN', resolutionNote: null,
  handledByUsername: null, createdAt: '2026-01-01T00:00:00Z', handledAt: null,
  contextType: 'HILO', content: {
    authorUsername: 'alfa', excerpt: 'Mensaje', createdAt: '2026-01-01T00:00:00Z', sensitive: false,
  },
};

describe('Fichas e inspector de moderación', () => {
  let fixture: ComponentFixture<ModerationComponent>;
  let component: ModerationComponent;
  let audit: ReturnType<typeof signal<boolean>>;
  let admin: ReturnType<typeof signal<boolean>>;
  let session: ReturnType<typeof signal<number>>;
  let memberContext: jest.Mock<Observable<MemberContext>, [string]>;
  let relatedAccounts: jest.Mock<Observable<RelatedAccount[]>, [string]>;

  beforeEach(() => {
    audit = signal(true);
    admin = signal(true);
    session = signal(0);
    memberContext = jest.fn(() => new Subject<MemberContext>());
    relatedAccounts = jest.fn(() => new Subject<RelatedAccount[]>());
    const api = {
      moderationOverview: () => of(null),
      memberContext,
      relatedAccounts,
      reports: () => of({ items: [], page: 0, size: 15, totalElements: 0, totalPages: 0 }),
    };
    TestBed.configureTestingModule({
      imports: [ModerationComponent],
      providers: [
        provideRouter([]),
        { provide: ForumApi, useValue: api },
        { provide: ModerationApi, useValue: api },
        { provide: SafetyApi, useValue: { overview: () => of({ open: 0 }) } },
        { provide: ActivatedRoute, useValue: {
          snapshot: { queryParamMap: convertToParamMap({}) },
          queryParamMap: of(convertToParamMap({})),
        } },
        { provide: FeedbackService, useValue: { success: jest.fn(), info: jest.fn(), error: jest.fn() } },
        { provide: ConfirmService, useValue: { confirm: async () => true } },
        { provide: AuthStore, useValue: {
          isAdmin: () => admin(), isStaff: () => true, sessionEpoch: session,
          can: (key: string) => key === 'moderation.audit' ? audit() : key === 'moderation.reports',
          canModerateContent: () => false,
        } },
        { provide: NotificationStore, useValue: moderationNotificationMock() },
      ],
    });
    fixture = TestBed.createComponent(ModerationComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('atribuye un error al nombre enviado aunque se edite el campo durante la búsqueda', () => {
    const request = new Subject<MemberContext>();
    memberContext.mockReturnValueOnce(request);
    component.inspectorQuery.set('alfa');
    component.inspectMember();
    component.inspectorQuery.set('beta');
    request.error({ status: 503 });
    fixture.detectChanges();
    const message = fixture.nativeElement.querySelector('.inspector-error') as HTMLElement;
    expect(message.textContent).toContain('alfa');
    expect(message.textContent).not.toContain('beta');
  });

  it('identifica la ficha mostrada aunque se esté escribiendo otro nombre', () => {
    const request = new Subject<MemberContext>();
    memberContext.mockReturnValueOnce(request);
    component.inspectorQuery.set('alfa');
    component.inspectMember();
    component.inspectorQuery.set('beta');
    request.next(dossier('alfa'));
    fixture.detectChanges();
    const result = fixture.nativeElement.querySelector('.inspector-result') as HTMLElement;
    expect(result?.textContent).toContain('Ficha de alfa');
  });

  it('mantiene el botón del inspector enfocable mientras busca', () => {
    component.inspectorQuery.set('alfa');
    fixture.detectChanges();
    const button = fixture.nativeElement.querySelector('.inspector-form button') as HTMLButtonElement;
    button.focus();
    button.click();
    fixture.detectChanges();
    expect(button.disabled).toBe(false);
    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(document.activeElement).toBe(button);
  });

  it('no duplica la ficha de una persona al alternar entre dos solicitudes pendientes', () => {
    component.toggleContext('alfa', 'report-1');
    component.toggleContext('beta', 'report-2');
    component.toggleContext('alfa', 'report-1');
    expect(memberContext.mock.calls.filter(([name]) => name === 'alfa')).toHaveLength(1);
  });

  it('no duplica la consulta confidencial al alternar entre dos solicitudes pendientes', () => {
    component.loadRelated('alfa');
    component.loadRelated('beta');
    component.loadRelated('alfa');
    expect(relatedAccounts.mock.calls.filter(([name]) => name === 'alfa')).toHaveLength(1);
  });

  it('descarta respuestas confidenciales al perder el permiso de administración', () => {
    const request = new Subject<RelatedAccount[]>();
    relatedAccounts.mockReturnValueOnce(request);
    component.loadRelated('alfa');
    admin.set(false);
    request.next([]);
    fixture.detectChanges();
    expect(component.related()['alfa']).toBeUndefined();
    expect(request.observed).toBe(false);
  });

  it('descarta fichas pendientes y cacheadas al perder el permiso de auditoría', () => {
    const request = new Subject<MemberContext>();
    memberContext.mockReturnValueOnce(of(dossier('alfa'))).mockReturnValueOnce(request);
    component.toggleContext('alfa', 'report-1');
    component.inspectorQuery.set('beta');
    component.inspectMember();
    audit.set(false);
    request.next(dossier('beta'));
    fixture.detectChanges();
    expect(component.contexts()).toEqual({});
    expect(component.inspector()).toBeNull();
    expect(request.observed).toBe(false);
  });

  it('distingue una ficha inexistente de un fallo temporal y anuncia qué búsqueda está en curso', () => {
    const delayed = new Subject<MemberContext>();
    memberContext.mockReturnValueOnce(of(dossier('alfa'))).mockReturnValueOnce(delayed)
      .mockReturnValueOnce(throwError(() => ({ status: 404 })));
    component.inspectorQuery.set('alfa');
    component.inspectMember();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.inspector-result')).not.toBeNull();
    component.inspectorQuery.set('beta');
    component.inspectMember();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.inspector-result')).toBeNull();
    expect(fixture.nativeElement.querySelector('.inspector-status').textContent).toContain('beta');
    delayed.error({ status: 503 });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.inspector-error').textContent).toContain('No se pudo cargar');
    component.inspectorQuery.set('gamma');
    component.inspectMember();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.inspector-error').textContent).toContain('No se encontró a «gamma»');
  });

  it('identifica al miembro con el nombre canónico devuelto por la API', () => {
    memberContext.mockReturnValueOnce(of(dossier('alfa')));
    component.inspectorQuery.set('ALFA');
    component.inspectMember();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.inspector-result h3').textContent).toContain('Ficha de alfa');
  });

  it('comparte la lectura pendiente entre la cola y el inspector de la misma persona', () => {
    const request = new Subject<MemberContext>();
    memberContext.mockReturnValueOnce(request);
    component.toggleContext('alfa', 'report-1');
    component.inspectorQuery.set('alfa');
    component.inspectMember();
    expect(memberContext).toHaveBeenCalledTimes(1);
    expect(component.inspectorLoading()).toBe(true);
    request.next(dossier('alfa'));
    expect(component.inspector()).toBe('alfa');
    expect(component.inspectorLoading()).toBe(false);
    expect(component.contexts()['alfa'].username).toBe('alfa');
  });

  it('puede terminar una lectura al cerrar la ficha y la reutiliza al volver a abrirla', () => {
    const request = new Subject<MemberContext>();
    memberContext.mockReturnValueOnce(request);
    component.toggleContext('alfa', 'report-1');
    component.toggleContext('alfa', 'report-1');
    expect(component.openContext()).toBeNull();
    request.next(dossier('alfa'));
    component.toggleContext('alfa', 'report-1');
    expect(memberContext).toHaveBeenCalledTimes(1);
    expect(component.contexts()['alfa'].username).toBe('alfa');
  });

  it('mantiene independientes las cargas y los errores de cuentas relacionadas', () => {
    const first = new Subject<RelatedAccount[]>();
    const second = new Subject<RelatedAccount[]>();
    relatedAccounts.mockReturnValueOnce(first).mockReturnValueOnce(second);
    component.loadRelated('alfa');
    component.loadRelated('beta');
    expect(component.relatedLoading()['alfa']).toBe(true);
    expect(component.relatedLoading()['beta']).toBe(true);
    first.next([]);
    expect(component.related()['alfa']).toEqual([]);
    expect(component.relatedLoading()['alfa']).toBeUndefined();
    expect(component.relatedLoading()['beta']).toBe(true);
    second.error({ status: 503 });
    expect(component.relatedFailed()['beta']).toBe(true);
    expect(component.related()['beta']).toBeUndefined();
    expect(component.related()['alfa']).toEqual([]);
  });

  it('permite reintentar una ficha fallida sin perder el foco ni lanzar solicitudes duplicadas', () => {
    const retry = new Subject<MemberContext>();
    memberContext.mockReturnValueOnce(throwError(() => ({ status: 503 }))).mockReturnValueOnce(retry);
    component.selectTab('reports');
    component.reports.set({ items: [report], page: 0, size: 15, totalElements: 1, totalPages: 1 });
    fixture.detectChanges();
    const toggle = fixture.nativeElement.querySelector('.context-toggle') as HTMLButtonElement;
    toggle.click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.member-context [role="alert"]').textContent).toContain('alfa');
    const button = fixture.nativeElement.querySelector('.context-retry') as HTMLButtonElement;
    button.focus();
    button.click();
    fixture.detectChanges();
    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(button.disabled).toBe(false);
    expect(document.activeElement).toBe(button);
    button.click();
    expect(memberContext).toHaveBeenCalledTimes(2);
    retry.next(dossier('alfa'));
    fixture.detectChanges();
    expect(document.activeElement).toBe(toggle);
    expect(fixture.nativeElement.querySelector('.context-retry')).toBeNull();
    expect(fixture.nativeElement.querySelector('.member-context dl')).not.toBeNull();
  });

  it('devuelve el foco al resultado de cuentas relacionadas solo si no se ha movido', () => {
    const request = new Subject<RelatedAccount[]>();
    memberContext.mockReturnValueOnce(of(dossier('alfa')));
    relatedAccounts.mockReturnValueOnce(request);
    component.inspectorQuery.set('alfa');
    component.inspectMember();
    fixture.detectChanges();
    const relatedButton = fixture.nativeElement.querySelector('.related-block button') as HTMLButtonElement;
    const block = fixture.nativeElement.querySelector('.related-block') as HTMLElement;
    relatedButton.focus();
    relatedButton.click();
    fixture.detectChanges();
    expect(relatedButton.getAttribute('aria-disabled')).toBe('true');
    request.next([]);
    fixture.detectChanges();
    expect(document.activeElement).toBe(block);
    expect(block.querySelector('[role="status"]')?.textContent).toContain('Sin cuentas relacionadas');
  });

  it('no roba el foco si se abandona el botón mientras llegan las cuentas relacionadas', () => {
    const request = new Subject<RelatedAccount[]>();
    memberContext.mockReturnValueOnce(of(dossier('alfa')));
    relatedAccounts.mockReturnValueOnce(request);
    component.inspectorQuery.set('alfa');
    component.inspectMember();
    fixture.detectChanges();
    const relatedButton = fixture.nativeElement.querySelector('.related-block button') as HTMLButtonElement;
    const input = fixture.nativeElement.querySelector('.inspector-form input') as HTMLInputElement;
    relatedButton.focus();
    relatedButton.click();
    input.focus();
    request.next([]);
    fixture.detectChanges();
    expect(document.activeElement).toBe(input);
  });

  it('elimina cachés y lecturas de la cuenta anterior al cambiar de sesión, aunque conserve permisos', () => {
    const request = new Subject<MemberContext>();
    memberContext.mockReturnValueOnce(of(dossier('alfa'))).mockReturnValueOnce(request)
      .mockReturnValueOnce(of(dossier('alfa')));
    relatedAccounts.mockReturnValueOnce(of([]));
    component.toggleContext('alfa', 'report-1');
    component.loadRelated('alfa');
    component.toggleContext('beta', 'report-2');
    session.update((value) => value + 1);
    request.next(dossier('beta'));
    expect(request.observed).toBe(false);
    expect(component.contexts()).toEqual({});
    expect(component.related()).toEqual({});
    component.inspectorQuery.set('alfa');
    component.inspectMember();
    expect(memberContext).toHaveBeenCalledTimes(3);
    expect(component.inspector()).toBe('alfa');
  });

  it.each(['constructor', '__proto__'])('trata %s como nombre de usuario y no como propiedad heredada', (username) => {
    memberContext.mockReturnValueOnce(of(dossier(username)));
    relatedAccounts.mockReturnValueOnce(of([]));
    component.toggleContext(username, 'report-1');
    component.loadRelated(username);
    expect(memberContext).toHaveBeenCalledWith(username);
    expect(relatedAccounts).toHaveBeenCalledWith(username);
    expect(component.contexts()[username].username).toBe(username);
    expect(component.related()[username]).toEqual([]);
  });

  it('cancela las lecturas pendientes al destruir la consola', () => {
    const context = new Subject<MemberContext>();
    const related = new Subject<RelatedAccount[]>();
    memberContext.mockReturnValueOnce(context);
    relatedAccounts.mockReturnValueOnce(related);
    component.toggleContext('alfa', 'report-1');
    component.loadRelated('alfa');
    fixture.destroy();
    expect(context.observed).toBe(false);
    expect(related.observed).toBe(false);
  });
});
