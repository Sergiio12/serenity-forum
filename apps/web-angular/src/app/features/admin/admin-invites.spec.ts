import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { InviteCode } from '../../core/models/api.models';
import { AdminComponent } from './admin.component';
import { AdminSecurityComponent } from './admin-security.component';
import { ForumApi } from '../../core/forum-api.service';
import { ModerationApi } from '../../core/moderation-api.service';
import { SafetyApi } from '../../core/safety-api.service';
import { AuthStore } from '../../core/auth-store';
import { FeedbackService } from '../../core/feedback.service';
import { ConfirmService } from '../../core/confirm.service';

function invite(code: string, over: Partial<InviteCode> = {}): InviteCode {
  return {
    id: 1,
    code,
    note: null,
    createdBy: 'admin',
    createdAt: '2026-09-01T10:00:00Z',
    expiresAt: null,
    usedBy: null,
    usedAt: null,
    revoked: false,
    ...over,
  };
}

describe('AdminComponent — pestaña de invitaciones y seguridad', () => {
  let fixture: ComponentFixture<AdminComponent>;
  let securityLoads: number;
  let createCalls: Array<{ note: string; days: number }>;
  let revokeCalls: string[];
  let apiFail: boolean;
  let confirmAnswer: boolean;
  let toasts: string[];

  const boot = (): AdminComponent => {
    fixture = TestBed.createComponent(AdminComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  };

  beforeEach(() => {
    securityLoads = 0;
    createCalls = [];
    revokeCalls = [];
    apiFail = false;
    confirmAnswer = true;
    toasts = [];

    const security = () => {
      securityLoads += 1;
      return apiFail ? throwError(() => new Error('500')) : of([invite('SERENA-2026')]);
    };

    TestBed.configureTestingModule({
      imports: [AdminComponent],
      providers: [
        provideRouter([]),
        { provide: SafetyApi, useValue: { terms: () => of([]) } },
        { provide: ModerationApi, useExisting: ForumApi },
        {
          provide: ForumApi,
          useValue: {
            members: () => of({ items: [], page: 0, size: 30, totalElements: 0, totalPages: 0 }),
            search: () => of({ members: { items: [], page: 0, size: 30, totalElements: 0, totalPages: 0 }, threads: [], posts: [] }),
            categories: () => of([]),
            site: () => of({ siteName: 'Serenity', tagline: '', registrationOpen: true, rulesText: '', accessMode: 'PUBLIC' }),
            invites: security,
            auditActionCounts: () => of([]),
            auditLog: () => {
              securityLoads += 1;
              return apiFail ? throwError(() => new Error('500')) : of({ items: [], page: 0, size: 25, totalElements: 0, totalPages: 0 });
            },
            createInvite: (note: string, days: number) => {
              createCalls.push({ note, days });
              return apiFail ? throwError(() => new Error('500')) : of(invite('CALMA-2026'));
            },
            revokeInvite: (code: string) => {
              revokeCalls.push(code);
              return apiFail ? throwError(() => new Error('500')) : of({});
            },
          },
        },
        { provide: AuthStore, useValue: { isAdmin: () => true, isStaff: () => true, isAuthenticated: () => true, user: () => null, can: () => false } },
        { provide: FeedbackService, useValue: { error: (m: string) => toasts.push('error: ' + m), info: (m: string) => toasts.push('info: ' + m), success: (m: string) => toasts.push('success: ' + m) } },
        { provide: ConfirmService, useValue: { confirm: () => Promise.resolve(confirmAnswer) } },
      ],
    }).compileComponents();
  });

  /** Opens the security tab and returns the child that owns invites and trail (U-76). */
  const security = (parent: AdminComponent): AdminSecurityComponent => {
    parent.selectTab('security');
    fixture.detectChanges();
    return fixture.debugElement.query(By.directive(AdminSecurityComponent)).componentInstance as AdminSecurityComponent;
  };

  it('entrar en seguridad carga invitaciones y rastro, y una segunda vez no repite', () => {
    const parent = boot();
    expect(securityLoads).toBe(0);

    const component = security(parent);

    expect(securityLoads).toBe(2); // invites + auditLog
    expect(component.invites().length).toBe(1);
    expect(component.invitesLoading()).toBe(false);

    parent.selectTab('security');
    fixture.detectChanges();
    expect(securityLoads).toBe(2);
  });

  it('crear una invitación recorta la nota, guarda el código y repide la lista', async () => {
    const component = security(boot());
    component.inviteNote.set('  para una amiga  ');
    component.inviteDays.set(7);
    securityLoads = 0;

    await component.mintInvite();

    expect(createCalls).toEqual([{ note: 'para una amiga', days: 7 }]);
    expect(component.lastMintedCode()).toBe('CALMA-2026');
    expect(component.inviteNote()).toBe('');
    expect(component.inviteMinting()).toBe(false);
    expect(toasts).toEqual(['info: Invitación creada: CALMA-2026']);
    expect(securityLoads).toBe(2);
  });

  it('no se solapan dos altas sin querer, y un fallo suelta el botón y avisa', async () => {
    const component = security(boot());
    component.inviteMinting.set(true);
    await component.mintInvite();
    expect(createCalls).toEqual([]); // candado anti-doble-pulsación

    component.inviteMinting.set(false);
    apiFail = true;
    await component.mintInvite();

    expect(component.inviteMinting()).toBe(false);
    expect(toasts).toEqual(['error: No se pudo crear la invitación.']);
    expect(component.lastMintedCode()).toBe('');
  });

  it('retirar pide confirmación: cancelar no viaja, aceptar repide la lista', async () => {
    const component = security(boot());
    securityLoads = 0;

    confirmAnswer = false;
    await component.revokeInvite('SERENA-2026');
    expect(revokeCalls).toEqual([]);
    expect(securityLoads).toBe(0);

    confirmAnswer = true;
    await component.revokeInvite('SERENA-2026');
    expect(revokeCalls).toEqual(['SERENA-2026']);
    expect(securityLoads).toBe(2);
    expect(toasts).toContain('success: Invitación retirada.');
  });

  it('el estado humano de cada código distingue retirada, usada, caducada y activa', () => {
    const component = security(boot());

    expect(component.inviteState(invite('A', { revoked: true, usedBy: 'alguien' }))).toBe('Retirada');
    expect(component.inviteState(invite('B', { usedBy: 'nube_tinta' }))).toBe('Usada por nube_tinta');
    expect(component.inviteState(invite('C', { expiresAt: '2020-01-01T00:00:00Z' }))).toBe('Caducada');
    const future = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
    expect(component.inviteState(invite('D', { expiresAt: future }))).toBe('Activa');
    expect(component.inviteState(invite('E'))).toBe('Activa'); // sin caducidad
  });
});
