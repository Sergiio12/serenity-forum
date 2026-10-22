import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { AdminComponent } from './admin.component';
import { AdminSecurityComponent } from './admin-security.component';
import { ForumApi } from '../../core/forum-api.service';
import { ModerationApi } from '../../core/moderation-api.service';
import { SafetyApi } from '../../core/safety-api.service';
import { FeedbackService } from '../../core/feedback.service';
import { ConfirmService } from '../../core/confirm.service';
import { AuthStore } from '../../core/auth-store';
import { InviteCode, MemberCard } from '../../core/models/api.models';
import { I18nService } from '../../core/i18n/i18n.service';

const buildInvite = (over: Partial<InviteCode> = {}): InviteCode => ({
  id: 1,
  code: 'SERENITY-AB2C-3DEF',
  note: null,
  createdBy: 'admin',
  createdAt: '2026-09-01T10:00:00Z',
  expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
  usedBy: null,
  usedAt: null,
  revoked: false,
  ...over,
});

const buildCard = (username: string): MemberCard => ({
  username,
  role: 'MEMBER',
  title: 'Miembro',
  trophyPoints: 5,
  postCount: 3,
  likesReceived: 1,
  staff: false,
  online: false,
  createdAt: '2026-06-01T10:00:00Z',
  banned: false,
});

/**
 * Pestaña de seguridad del admin: monedas de invitación de un solo uso y la
 * eliminación irreversible de cuentas. Alto riesgo, cero margen de olvido.
 */
describe('AdminComponent — seguridad', () => {
  let fixture: ComponentFixture<AdminComponent>;
  let securityLoads: number;
  let memberSearchLoads: number;
  let createInviteCalls: Array<{ note: string; days: number | null }>;
  let revokeCalls: string[];
  let deleteCalls: string[];
  let confirmAnswer: boolean;
  let confirmOptions: Array<{ title: string; danger?: boolean }>;
  let toasts: string[];

  const setup = (queryParams: Record<string, string> = {}) => {
    TestBed.configureTestingModule({
      imports: [AdminComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(queryParams) } } },
        { provide: AuthStore, useValue: { isAdmin: () => true } },
        { provide: SafetyApi, useValue: { terms: () => of([]) } },
        { provide: ModerationApi, useExisting: ForumApi },
        {
          provide: ForumApi,
          useValue: {
            search: () => of({ query: '', threads: {}, posts: {}, members: { items: [] } }),
            members: () => {
              memberSearchLoads += 1;
              return of({ items: [], page: 0, size: 30, totalElements: 0, totalPages: 0 });
            },
            categories: () => of([]),
            site: () => of({}),
            invites: () => {
              securityLoads += 1;
              return of([buildInvite()]);
            },
            auditActionCounts: () => of([]),
            auditLog: () => of({ items: [], page: 0, size: 25, totalElements: 0, totalPages: 0 }),
            createInvite: (note: string, days: number | null) => {
              createInviteCalls.push({ note, days });
              return of(buildInvite({ code: 'SERENITY-NEW1-CODE', note: note || null }));
            },
            revokeInvite: (code: string) => {
              revokeCalls.push(code);
              return of(undefined);
            },
            deleteAccount: (username: string) => {
              deleteCalls.push(username);
              return of(undefined);
            },
          },
        },
        {
          provide: FeedbackService,
          useValue: {
            info: (message: string) => toasts.push('info: ' + message),
            error: (message: string) => toasts.push('error: ' + message),
            success: (message: string) => toasts.push('success: ' + message),
          },
        },
        {
          provide: ConfirmService,
          useValue: {
            confirm: async (options: { title: string; danger?: boolean }) => {
              confirmOptions.push(options);
              return confirmAnswer;
            },
          },
        },
      ],
    });
    fixture = TestBed.createComponent(AdminComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  };

  /** The invites and the trail live in the child the security tab renders (U-76). */
  const security = (component: AdminComponent): AdminSecurityComponent => {
    if (component.activeTab() !== 'security') {
      component.selectTab('security');
      fixture.detectChanges();
    }
    return fixture.debugElement.query(By.directive(AdminSecurityComponent)).componentInstance as AdminSecurityComponent;
  };

  beforeEach(() => {
    securityLoads = 0;
    memberSearchLoads = 0;
    createInviteCalls = [];
    revokeCalls = [];
    deleteCalls = [];
    confirmAnswer = true;
    confirmOptions = [];
    toasts = [];
  });

  it('«/admin?pestana=seguridad» abre esa pestaña con su carga y cambiar de pestaña reescribe la dirección', () => {
    const component = setup({ pestana: 'seguridad' });
    const router = TestBed.inject(Router);
    const navigations: unknown[] = [];
    jest.spyOn(router, 'navigate').mockImplementation((_commands, extras) => {
      navigations.push(extras?.queryParams);
      return Promise.resolve(true);
    });

    expect(component.activeTab()).toBe('security');
    expect(securityLoads).toBe(1);

    component.selectTab('forums');
    component.selectTab('users');
    expect(navigations).toEqual([{ pestana: 'estructura' }, { pestana: null }]);
  });

  it('abrir desde «?pestana=» no navega: una navegación durante la activación cancelaría la que abrió la página (U-69)', () => {
    const navigate = jest.spyOn(Router.prototype, 'navigate').mockResolvedValue(true);
    expect(setup({ pestana: 'estructura' }).activeTab()).toBe('forums');
    expect(navigate).not.toHaveBeenCalled();
    navigate.mockRestore();
  });

  it('una pestaña desconocida en la URL deja la lista de miembros', () => {
    expect(setup({ pestana: 'inventada' }).activeTab()).toBe('users');
    expect(securityLoads).toBe(0);
  });

  it('acuña una invitación con su nota, la enseña y refresca la tabla', async () => {
    const component = security(setup());
    component.inviteNote.set('  Para la cuña de Eva  ');
    component.inviteDays.set(7);
    await component.mintInvite();

    expect(createInviteCalls).toEqual([{ note: 'Para la cuña de Eva', days: 7 }]);
    expect(component.lastMintedCode()).toBe('SERENITY-NEW1-CODE');
    expect(component.inviteNote()).toBe('');
    expect(securityLoads).toBe(2); // apertura de la pestaña + refresco
    expect(toasts).toContainEqual('info: Invitación creada: SERENITY-NEW1-CODE');
    expect(component.inviteMinting()).toBe(false);
  });

  it('bloquea acuñados dobles mientras hay uno en vuelo', async () => {
    const component = security(setup());
    component.inviteMinting.set(true);
    await component.mintInvite();
    expect(createInviteCalls).toEqual([]);
  });

  it('retirar un código pasa por confirmación; sin permiso nada viaja', async () => {
    const component = security(setup());

    confirmAnswer = false;
    await component.revokeInvite('S-E-R-I-A');
    expect(revokeCalls).toEqual([]);
    expect(confirmOptions[0].title).toBe('Retirar invitación');

    confirmAnswer = true;
    await component.revokeInvite('S-E-R-I-A');
    expect(revokeCalls).toEqual(['S-E-R-I-A']);
    expect(securityLoads).toBe(2); // apertura de la pestaña + refresco
  });

  it('el estado humano del código resume vigencia, uso y retirada', () => {
    const component = security(setup());

    expect(component.inviteState(buildInvite())).toBe('Activa');
    expect(component.inviteState(buildInvite({ revoked: true }))).toBe('Retirada');
    expect(component.inviteState(buildInvite({ usedBy: 'nube_tinta' })))
      .toBe('Usada por nube_tinta');
    expect(component.inviteState(buildInvite({ expiresAt: '2020-01-01T00:00:00Z' }))).toBe('Caducada');
    expect(component.inviteState(buildInvite({ expiresAt: null }))).toBe('Activa'); // sin caducidad
  });

  it('en inglés el estado del código y el filtro de eventos se traducen y se ordenan por su etiqueta inglesa (B-44)', async () => {
    const component = security(setup());
    const i18n = TestBed.inject(I18nService);
    await i18n.set('en');
    try {
      expect(component.inviteState(buildInvite({ usedBy: 'nube_tinta' }))).toBe('Used by nube_tinta');
      expect(component.inviteState(buildInvite({ revoked: true }))).toBe('Revoked');
      const labels = component.auditActions().slice(1).map((option) => i18n.t(option.label));
      expect(labels).toEqual([...labels].sort((a, b) => a.localeCompare(b)));
      expect(labels).toContain('Access rejected');
    } finally {
      i18n.set('es');
    }
  });

  it('eliminar una cuenta es irreversible: danger, bloqueo y refresco', async () => {
    const component = setup();

    confirmAnswer = false;
    await component.deleteAccount(buildCard('nube_tinta'));
    expect(deleteCalls).toEqual([]);
    expect(confirmOptions.at(-1)).toEqual(expect.objectContaining({ danger: true }));

    confirmAnswer = true;
    await component.deleteAccount(buildCard('nube_tinta'));
    expect(deleteCalls).toEqual(['nube_tinta']);
    expect(component.deleting()).toBe('');
    expect(memberSearchLoads).toBeGreaterThanOrEqual(2); // arranque + refresco
  });
});
