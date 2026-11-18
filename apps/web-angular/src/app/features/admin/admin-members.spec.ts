import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { MemberCard, PermissionInfo, PermissionOverride, UserPermissions } from '../../core/models/api.models';
import { AdminComponent } from './admin.component';
import { ForumApi } from '../../core/forum-api.service';
import { ModerationApi } from '../../core/moderation-api.service';
import { SafetyApi } from '../../core/safety-api.service';
import { AuthStore } from '../../core/auth-store';
import { FeedbackService } from '../../core/feedback.service';
import { ConfirmService } from '../../core/confirm.service';

const CATALOG: PermissionInfo[] = [
  { key: 'thread.create', label: 'Crear hilos', defaultRoles: ['MEMBER'] },
  { key: 'post.reply_any', label: 'Responder en cualquier hilo', defaultRoles: [] },
];

function userPerms(effective: string[], overrides: PermissionOverride[] = []): UserPermissions {
  return { effective, overrides };
}

const MEMBER: MemberCard = {
  username: 'nube_tinta',
  role: 'MEMBER',
  title: 'Voz amable',
  trophyPoints: 12,
  postCount: 34,
  likesReceived: 5,
  staff: false,
  online: false,
  createdAt: '2024-01-01T00:00:00Z',
  banned: false,
};

describe('AdminComponent — miembros: permisos, sanciones y rol', () => {
  let fixture: ComponentFixture<AdminComponent>;
  let memberSearches: number;
  let banCalls: Array<{ username: string; reason: string; seconds: number | null }>;
  let muteCalls: Array<{ username: string; hours: number; reason: string }>;
  let unbanCalls: string[];
  let roleCalls: Array<{ username: string; role: string }>;
  let emailLinkCalls: Array<{ username: string; email: string; reason: string }>;
  let setPermCalls: Array<{ username: string; grants: PermissionOverride[] }>;
  let apiFail: boolean;
  let confirmAnswer: boolean;
  let confirmPrompts: Array<{ title: string; message?: string; danger?: boolean }>;
  let toasts: string[];

  const boot = (): AdminComponent => {
    fixture = TestBed.createComponent(AdminComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  };

  /** Rows the first listing returns; empty unless a test needs a table. */
  let memberItems: MemberCard[] = [];

  beforeEach(() => {
    memberItems = [];
    memberSearches = 0;
    banCalls = [];
    muteCalls = [];
    unbanCalls = [];
    roleCalls = [];
    emailLinkCalls = [];
    setPermCalls = [];
    apiFail = false;
    confirmAnswer = true;
    confirmPrompts = [];
    toasts = [];

    TestBed.configureTestingModule({
      imports: [AdminComponent],
      providers: [
        provideRouter([]),
        { provide: SafetyApi, useValue: { terms: () => of([]) } },
        { provide: ModerationApi, useExisting: ForumApi },
        {
          provide: ForumApi,
          useValue: {
            members: () => {
              memberSearches += 1;
              return apiFail
                ? throwError(() => new Error('500'))
                : of({ items: memberItems, page: 0, size: 30, totalElements: memberItems.length, totalPages: 1 });
            },
            search: () => {
              memberSearches += 1;
              return of({ members: { items: [], page: 0, size: 30, totalElements: 0, totalPages: 0 }, threads: [], posts: [] });
            },
            categories: () => of([]),
            site: () => of({ siteName: 'Serenity', tagline: '', registrationOpen: true, rulesText: '', accessMode: 'PUBLIC' }),
            permissionCatalog: () => of(CATALOG),
            userPermissions: () => of(userPerms(['thread.create'], [{ permission: 'post.reply_any', allowed: true }])),
            setUserPermissions: (username: string, grants: PermissionOverride[]) => {
              setPermCalls.push({ username, grants });
              return apiFail ? throwError(() => new Error('500')) : of({});
            },
            banUser: (username: string, reason: string, seconds: number | null) => {
              banCalls.push({ username, reason, seconds });
              return apiFail ? throwError(() => new Error('500')) : of({});
            },
            muteUser: (username: string, hours: number, reason: string) => {
              muteCalls.push({ username, hours, reason });
              return apiFail ? throwError(() => new Error('500')) : of({});
            },
            unbanUser: (username: string) => {
              unbanCalls.push(username);
              return apiFail ? throwError(() => new Error('500')) : of({});
            },
            unmuteUser: () => of({}),
            changeRole: (username: string, role: string) => {
              roleCalls.push({ username, role });
              return apiFail ? throwError(() => new Error('500')) : of({});
            },
            staffChangeEmail: (username: string, email: string, reason: string) => {
              emailLinkCalls.push({ username, email, reason });
              return apiFail ? throwError(() => new Error('500')) : of(undefined);
            },
          },
        },
        { provide: AuthStore, useValue: { isAdmin: () => true, isStaff: () => true, isAuthenticated: () => true, user: () => null } },
        { provide: FeedbackService, useValue: { error: (m: string) => toasts.push('error: ' + m), info: (m: string) => toasts.push('info: ' + m), success: (m: string) => toasts.push('success: ' + m) } },
        {
          provide: ConfirmService,
          useValue: {
            confirm: (request: { title: string; danger?: boolean }) => {
              confirmPrompts.push(request);
              return Promise.resolve(confirmAnswer);
            },
          },
        },
      ],
    }).compileComponents();
  });

  it('la búsqueda de miembros no se ejecuta en el keyup del IME y conserva su botón de envío', () => {
    const component = boot();
    const search = jest.spyOn(component, 'searchMembers');
    const field = fixture.nativeElement.querySelector('.search-row input') as HTMLInputElement;
    const form = field.closest('form')!;
    expect(form.querySelector('button[type="submit"]')).not.toBeNull();
    field.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', bubbles: true }));
    expect(search).not.toHaveBeenCalled();
    const submit = new Event('submit', { bubbles: true, cancelable: true });
    form.dispatchEvent(submit);
    expect(submit.defaultPrevented).toBe(true);
    expect(search).toHaveBeenCalledTimes(1);
  });

  describe('permisos personalizados', () => {
    it('abrir carga catálogo y efectivos, y pinta el borrador con lo que está activo', () => {
      const component = boot();
      component.openPermissions(MEMBER);

      const dialog = component.permissionDialog()!;
      expect(dialog.username).toBe('nube_tinta');
      expect(dialog.effective).toEqual(['thread.create']);
      expect(dialog.overrides).toEqual([{ permission: 'post.reply_any', allowed: true }]);
      expect(component.permissionDraft()).toEqual({ 'thread.create': true, 'post.reply_any': false });
    });

    it('guardar confirma, envía el estado entero y cierra; cancelar no viaja', async () => {
      const component = boot();
      component.openPermissions(MEMBER);
      component.togglePermission('post.reply_any', true);

      confirmAnswer = false;
      await component.savePermissions();
      expect(setPermCalls).toEqual([]);
      expect(component.savingPermissions()).toBe(false);

      confirmAnswer = true;
      await component.savePermissions();
      expect(setPermCalls).toEqual([{
        username: 'nube_tinta',
        grants: [
          { permission: 'thread.create', allowed: true },
          { permission: 'post.reply_any', allowed: true },
        ],
      }]);
      expect(component.permissionDialog()).toBeNull();
      expect(component.savingPermissions()).toBe(false);
    });

    it('se cierra pulsando la sombra o Escape, pero no al pulsar dentro de la ficha', () => {
      const component = boot();
      component.openPermissions(MEMBER);
      fixture.detectChanges();
      const root: HTMLElement = fixture.nativeElement;
      const card = root.querySelector<HTMLElement>('.permissions-dialog')!;

      card.click();
      expect(component.permissionDialog()).not.toBeNull();

      card.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      expect(component.permissionDialog()).toBeNull();

      component.openPermissions(MEMBER);
      fixture.detectChanges();
      root.querySelector<HTMLElement>('.modal-backdrop')!.click();
      expect(component.permissionDialog()).toBeNull();
    });

    it('un fallo al guardar deja al diálogo abierto y avisa', async () => {
      const component = boot();
      component.openPermissions(MEMBER);
      apiFail = true;

      await component.savePermissions();

      expect(component.permissionDialog()).not.toBeNull();
      expect(component.savingPermissions()).toBe(false);
      expect(toasts).toEqual(['error: No se pudieron guardar los permisos.']);
    });
  });

  describe('sanciones', () => {
    it('suspender confirma con peligro y manda el motivo (o el por defecto) con la duración elegida', async () => {
      const component = boot();
      component.startSanction('nube_tinta', 'ban');
      memberSearches = 0;

      // 24 horas por defecto: la suspensión permanente se elige a propósito, no por omisión
      await component.applySanction();

      expect(confirmPrompts[0].title).toBe('Suspender miembro');
      expect(confirmPrompts[0].danger).toBe(true);
      expect(confirmPrompts[0].message).toContain('24 horas');
      expect(banCalls).toEqual([{ username: 'nube_tinta', reason: 'Sin motivo indicado', seconds: 86400 }]);
      expect(component.draft()).toBeNull();
      expect(memberSearches).toBe(1); // la lista se repide tras aplicar

      component.startSanction('nube_tinta', 'ban');
      component.draftBanSeconds.set(null);
      await component.applySanction();
      expect(confirmPrompts.at(-1)!.message).toContain('permanente');
      expect(banCalls.at(-1)).toEqual({ username: 'nube_tinta', reason: 'Sin motivo indicado', seconds: null });
    });

    it('silenciar viaja con horas y motivo recortado; cancelar el diálogo limpia el borrador', async () => {
      const component = boot();
      component.startSanction('nube_tinta', 'mute');
      component.draftHours.set(48);
      component.draftReason.set('  lenguaje duro  ');

      await component.applySanction();

      expect(confirmPrompts.at(-1)!.title).toBe('Silenciar miembro');
      expect(muteCalls).toEqual([{ username: 'nube_tinta', hours: 48, reason: 'lenguaje duro' }]);

      component.startSanction('nube_tinta', 'ban');
      component.cancelSanction();
      expect(component.draft()).toBeNull();
    });

    it('un fallo al sancionar mantiene el borrador y avisa', async () => {
      const component = boot();
      component.startSanction('nube_tinta', 'ban');
      apiFail = true;

      await component.applySanction();

      expect(component.draft()).not.toBeNull();
      expect(component.saving()).toBe(false);
      expect(toasts).toEqual(['error: No se pudo aplicar la sanción.']);
    });

    it('levantar la suspensión pide confirmación y repide miembros', async () => {
      const component = boot();
      memberSearches = 0;

      await component.liftSanction('nube_tinta', 'ban');

      expect(confirmPrompts[0].title).toBe('Levantar suspensión');
      expect(unbanCalls).toEqual(['nube_tinta']);
      expect(memberSearches).toBe(1);
      expect(toasts).toEqual(['success: Suspensión levantada.']);
    });

    it('tras levantar la sanción el foco vuelve a la fila del miembro, no a <body> (U-66)', async () => {
      jest.useFakeTimers();
      memberItems = [{ ...MEMBER, username: 'nube_tinta', banned: true }, { ...MEMBER, username: 'paso_a_paso' }];
      const component = boot();
      document.body.appendChild(fixture.nativeElement);
      const opener = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('#member-nube_tinta button')!;
      opener.focus();

      await component.liftSanction('nube_tinta', 'ban');
      fixture.detectChanges();
      jest.advanceTimersByTime(100);

      expect(document.activeElement?.id).toBe('member-nube_tinta');
      fixture.nativeElement.remove();
      jest.useRealTimers();
    });
  });

  describe('cambio de correo (ADR 0046)', () => {
    it('abre su panel cerrando el de sanción, manda dirección recortada y motivo, y cierra al enviarse', () => {
      const component = boot();
      component.startSanction('nube_tinta', 'warn');
      component.startEmailChange('nube_tinta');
      expect(component.draft()).toBeNull();
      fixture.detectChanges();
      const panel = (fixture.nativeElement as HTMLElement).querySelector('.draft-panel.email');
      expect(panel).not.toBeNull();
      expect(panel!.textContent).toContain('Cambiar el correo de nube_tinta');

      component.emailDraftAddress.set(' nube.nueva@example.org ');
      component.emailDraftReason.set('Videollamada');
      component.sendEmailLink();

      expect(emailLinkCalls).toEqual([{ username: 'nube_tinta', email: 'nube.nueva@example.org', reason: 'Videollamada' }]);
      expect(component.emailDraft()).toBeNull();
      expect(toasts[0]).toContain('success: Enlace enviado a la nueva dirección de nube_tinta');
    });

    it('sin dirección no viaja; un fallo deja el panel abierto y avisa', () => {
      const component = boot();
      component.startEmailChange('nube_tinta');
      component.sendEmailLink();
      expect(emailLinkCalls).toEqual([]);

      component.emailDraftAddress.set('nube.nueva@example.org');
      apiFail = true;
      component.sendEmailLink();
      expect(component.emailDraft()).toBe('nube_tinta');
      expect(component.sendingEmailLink()).toBe(false);
      expect(toasts).toEqual(['error: No se pudo enviar el enlace de cambio de correo.']);
    });
  });

  describe('rol', () => {
    it('promover a admin no es peligroso en el diálogo; degradar a MEMBER sí', async () => {
      const component = boot();

      await component.changeRole(MEMBER, { target: { value: 'ADMIN' } } as unknown as Event);
      expect(confirmPrompts[0].danger).toBe(false);
      expect(roleCalls).toEqual([{ username: 'nube_tinta', role: 'ADMIN' }]);

      const staffMember = { ...MEMBER, role: 'STAFF' as const };
      await component.changeRole(staffMember, { target: { value: 'MEMBER' } } as unknown as Event);
      expect(confirmPrompts[1].danger).toBe(true);
      expect(roleCalls[1]).toEqual({ username: 'nube_tinta', role: 'MEMBER' });
    });

    it('cancelar el cambio de rol no viaja, devuelve el desplegable al rol real; el mismo rol ni pregunta', async () => {
      const component = boot();
      confirmAnswer = false;
      memberSearches = 0;
      const select = { value: 'ADMIN' };
      await component.changeRole(MEMBER, { target: select } as unknown as Event);
      expect(roleCalls).toEqual([]);
      expect(memberSearches).toBe(0);
      expect(select.value).toBe('MEMBER');

      await component.changeRole(MEMBER, { target: { value: 'MEMBER' } } as unknown as Event);
      expect(confirmPrompts.length).toBe(1);

      confirmAnswer = true;
      apiFail = true;
      await component.changeRole(MEMBER, { target: { value: 'ADMIN' } } as unknown as Event);
      expect(toasts).toContain('error: No se pudo cambiar el rol.');
      expect(toasts).toContain('error: No se pudo cargar la lista de miembros.'); // la repetición también falló
      expect(memberSearches).toBe(1);
    });
  });
});
