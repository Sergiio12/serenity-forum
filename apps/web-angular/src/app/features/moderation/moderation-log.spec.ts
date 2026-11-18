import { NotificationStore } from '../../core/notification-store';
import { moderationNotificationMock } from './moderation-notification.mock';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Subject, of } from 'rxjs';

import { AuthStore } from '../../core/auth-store';
import { ConfirmService } from '../../core/confirm.service';
import { FeedbackService } from '../../core/feedback.service';
import { ForumApi } from '../../core/forum-api.service';
import { ModerationApi } from '../../core/moderation-api.service';
import { SafetyApi } from '../../core/safety-api.service';
import { Appeal, Ban, Isolation, LogEntry, MemberCard, ModerationOverview, Page, QuarantinedPost } from '../../core/models/api.models';
import { I18nService } from '../../core/i18n/i18n.service';
import { ACTION_LABELS } from '../../shared/moderation-actions';
import { ModerationComponent } from './moderation.component';
import { ModerationLogComponent } from './moderation-log.component';

/**
 * El registro de moderación y la cola de cuarentena.
 *
 * La tabla de etiquetas se contrasta con el enumerado real de la API leído
 * del árbol de fuentes: cuando alguien añada una acción en Java y olvide su
 * etiqueta, esta prueba falla antes de que el registro muestre `POST_APPROVED`
 * en crudo, que es como estaba.
 */
const MOD_ACTION_JAVA = join(__dirname, '..', '..', '..', '..', '..', 'api-java', 'src', 'main', 'java',
  'com', 'serenity', 'forum', 'moderation', 'ModAction.java');

function enumConstants(source: string): string[] {
  const body = source.slice(source.indexOf('{') + 1);
  const names: string[] = [];
  // La última constante termina en `}` en vez de en coma.
  for (const match of body.matchAll(/^\s*([A-Z][A-Z_]+)\s*[,;}]/gm)) {
    names.push(match[1]);
  }
  return names;
}

const author: MemberCard = {
  username: 'novata', role: 'MEMBER', title: '', trophyPoints: 0, postCount: 1, likesReceived: 0,
  staff: false, online: false, createdAt: '2026-09-01T10:00:00Z', banned: false, mutedUntil: null, lastSeenAt: null,
};

const held = (postId: number, sensitive: boolean): QuarantinedPost => ({
  postId, postKey: 'k' + postId, threadId: 5, threadKey: 't5', threadTitle: 'Presentaciones',
  author, content: 'Hola a todo el mundo', createdAt: '2026-09-20T10:00:00Z', sensitiveContent: sensitive,
});

const appeal: Appeal = {
  id: 22, username: 'novata', banId: 7, message: 'Me gustaría una revisión', status: 'PENDING',
  assignedToUsername: null, resolutionNote: null, createdAt: '2026-09-20T10:00:00Z', resolvedAt: null,
  banReason: 'motivo', banCreatedAt: '2026-09-19T10:00:00Z', banExpiresAt: null,
};

const ban: Ban = {
  id: 7, username: 'novata', issuedByUsername: 'moderador', reason: 'motivo', createdAt: '2026-09-19T10:00:00Z',
  expiresAt: null, remainingSeconds: -1, liftedAt: null, liftedByUsername: null, liftNote: null,
};
const isolation: Isolation = {
  id: 8, username: 'novata', targetUsername: 'victima', reason: 'motivo',
  issuedByUsername: 'moderador', createdAt: '2026-09-19T10:00:00Z',
};

const overviewWith = (quarantined: number): ModerationOverview => ({
  openReports: 0, resolvedReports: 0, bannedUsers: 0, mutedUsers: 2, deletedThreads: 1, logEntries: 9,
  activeBans: 0, openAppeals: 0, isolations: 0, warnings: 1, quarantined, pending: quarantined,
});

describe('Registro de moderación y cuarentena', () => {
  let fixture: ComponentFixture<ModerationComponent>;
  let logCalls: Array<{ action?: string; moderator?: string }>;
  let overviewCalls: number;
  let approved: number[];
  let contextCalls: string[];

  const setup = (queryParams: Record<string, string> = {}) => {
    logCalls = [];
    overviewCalls = 0;
    approved = [];
    contextCalls = [];
    let queue = [held(15, true), held(16, false)];
    const emptyLog: Page<LogEntry> = { items: [], page: 0, size: 15, totalElements: 0, totalPages: 0 };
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
              overviewCalls += 1;
              return of(overviewWith(queue.length));
            },
            moderationLog: (_page: number, _size: number, action?: string, moderator?: string) => {
              logCalls.push({ action, moderator });
              return of(emptyLog);
            },
            quarantineQueue: () => of(queue),
            approveQuarantined: (postId: number) => {
              approved.push(postId);
              queue = queue.filter((item) => item.postId !== postId);
              return of(undefined);
            },
            rejectQuarantined: () => of(undefined),
            appeals: () => of({ items: [appeal], page: 0, size: 15, totalElements: 1, totalPages: 1 }),
            assignAppeal: () => of(appeal),
            resolveAppeal: () => of(appeal),
            bans: () => of({ items: [ban], page: 0, size: 15, totalElements: 1, totalPages: 1 }),
            liftBan: () => of(ban),
            banUser: () => of(ban),
            recentWarnings: () => of([]),
            allIsolations: () => of([isolation]),
            isolateUser: () => of(isolation),
            liftIsolation: () => of(undefined),
            memberContext: (username: string) => {
              contextCalls.push(username);
              return of({
                username, role: 'MEMBER', staff: false, joinedAt: '2026-01-01T00:00:00Z', warningPoints: 2,
                warningCount: 1, noteCount: 0, contentReports: 0, openContentReports: 0, reportsFiled: 0,
                banned: false, bannedUntil: null, muted: false, mutedUntil: null, isolationCount: 0,
              });
            },
          },
        },
        { provide: ActivatedRoute, useValue: {
          snapshot: { queryParamMap: convertToParamMap(queryParams) },
          queryParamMap: of(convertToParamMap(queryParams)),
        } },
        { provide: FeedbackService, useValue: { success: () => undefined, info: () => undefined, error: () => undefined } },
        { provide: ConfirmService, useValue: { confirm: async () => true } },
        { provide: AuthStore, useValue: { isAdmin: () => true, isStaff: () => true, sessionEpoch: () => 0, can: () => true, canModerateContent: () => true } },
        { provide: NotificationStore, useValue: moderationNotificationMock() },
      ],
    });
    fixture = TestBed.createComponent(ModerationComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  };

  it('cada constante de ModAction de la API tiene etiqueta y ninguna etiqueta sobra', () => {
    const constants = enumConstants(readFileSync(MOD_ACTION_JAVA, 'utf8'));
    expect(constants.length).toBeGreaterThan(30);
    const unlabeled = constants.filter((name) => !ACTION_LABELS[name]);
    const orphan = Object.keys(ACTION_LABELS).filter((name) => !constants.includes(name));
    expect(unlabeled).toEqual([]);
    expect(orphan).toEqual([]);
  });

  it('en inglés las pestañas, los filtros de la cola y las etiquetas del registro salen traducidos (B-44)', async () => {
    setup({ pestana: 'registro' });
    const i18n = TestBed.inject(I18nService);
    await i18n.set('en');
    try {
      fixture.detectChanges();
      const text = fixture.nativeElement.textContent as string;
      expect(text).toContain('Moderation centre');
      expect(text).toContain('Quarantine');
      expect(text).toContain('No actions logged yet.');
      expect(text).toContain('Log');
      expect(text).not.toContain('Sign up'); // «Registro||bitácora» no es el botón de registro
      expect(text).not.toContain('Cuarentena');
      const log = fixture.debugElement.query(By.directive(ModerationLogComponent)).componentInstance as ModerationLogComponent;
      expect(i18n.t(log.actions().find((option) => option.value === 'POST_APPROVED')!.label))
        .toBe('Quarantine: approved');
      expect(log.actionLabel('POST_APPROVED')).toBe('Cuarentena: aprobado'); // la clave no cambia
    } finally {
      i18n.set('es');
    }
  });

  it('una tarjeta del resumen abre el registro ya filtrado por la acción', () => {
    const component = setup();
    component.openLogFor('MUTE');
    fixture.detectChanges();
    expect(component.activeTab()).toBe('log');
    expect(component.logAction()).toBe('MUTE');
    // The first call is the dashboard feed (no filters); the card then opens the log filtered.
    expect(logCalls).toEqual([{ action: undefined, moderator: undefined }, { action: 'MUTE', moderator: undefined }]);

    // Clearing the filters inside the tab is reflected in the parent (two-way).
    const log = fixture.debugElement.query(By.directive(ModerationLogComponent)).componentInstance as ModerationLogComponent;
    log.clear();
    fixture.detectChanges();
    expect(component.logAction()).toBe('');
    expect(logCalls.at(-1)).toEqual({ action: undefined, moderator: undefined });
  });

  it('el resumen cuenta la cuarentena y aprobar un mensaje la refresca', () => {
    const component = setup();
    expect(component.overview()?.quarantined).toBe(2);
    component.selectTab('quarantine');
    fixture.detectChanges();
    const badge = fixture.nativeElement.querySelector('.console-side [aria-current="page"] .tab-badge');
    expect(badge?.textContent?.trim()).toBe('2');

    const before = overviewCalls;
    component.approveQuarantine(15);
    expect(approved).toEqual([15]);
    expect(component.quarantine().map((item) => item.postId)).toEqual([16]);
    expect(overviewCalls).toBe(before + 1);
    expect(component.overview()?.quarantined).toBe(1);
  });

  it('en cuarentena espera al servidor, impide decisiones solapadas y conserva foco si falla', async () => {
    const component = setup();
    component.selectTab('quarantine');
    fixture.detectChanges();
    const response = new Subject<void>();
    const approve = jest.spyOn(TestBed.inject(ForumApi), 'approveQuarantined').mockReturnValue(response);
    const reject = jest.spyOn(TestBed.inject(ForumApi), 'rejectQuarantined');
    const card: HTMLElement = fixture.nativeElement.querySelector('#quarantine-15');
    const [publish, discard] = Array.from(card.querySelectorAll<HTMLButtonElement>('.row-actions button'));
    publish.focus();
    publish.click();
    fixture.detectChanges();
    expect(publish.getAttribute('aria-busy')).toBe('true');
    expect(publish.disabled).toBe(false);
    expect(discard.disabled).toBe(true);
    expect(component.quarantine().map((item) => item.postId)).toEqual([15, 16]);
    publish.click();
    await component.rejectQuarantine(15);
    expect(approve).toHaveBeenCalledTimes(1);
    expect(reject).not.toHaveBeenCalled();
    response.error({ status: 503 });
    fixture.detectChanges();
    expect(component.quarantine().map((item) => item.postId)).toEqual([15, 16]);
    expect(document.activeElement).toBe(publish);
    expect(publish.getAttribute('aria-busy')).toBeNull();
    expect(discard.disabled).toBe(false);
  });

  it('solo rechaza una vez tras confirmar y no anuncia éxito si la API falla', async () => {
    const component = setup();
    component.selectTab('quarantine');
    const response = new Subject<void>();
    const reject = jest.spyOn(TestBed.inject(ForumApi), 'rejectQuarantined').mockReturnValue(response);
    const success = jest.spyOn(TestBed.inject(FeedbackService), 'success');
    await component.rejectQuarantine(15);
    await component.rejectQuarantine(15);
    component.approveQuarantine(15);
    expect(reject).toHaveBeenCalledTimes(1);
    expect(approved).toEqual([]);
    response.error({ status: 503 });
    expect(component.quarantine().map((item) => item.postId)).toEqual([15, 16]);
    expect(success).not.toHaveBeenCalled();
    expect(component.queueActions.busy(component.quarantineKey(15))).toBe(false);
  });

  it('no rechaza un mensaje si se cambia de sección mientras se confirma', async () => {
    const component = setup();
    component.selectTab('quarantine');
    let answer!: (value: boolean) => void;
    jest.spyOn(TestBed.inject(ConfirmService), 'confirm').mockReturnValue(new Promise((resolve) => { answer = resolve; }));
    const reject = jest.spyOn(TestBed.inject(ForumApi), 'rejectQuarantined');
    const pending = component.rejectQuarantine(15);
    component.selectTab('log');
    answer(true);
    await pending;
    expect(reject).not.toHaveBeenCalled();
  });

  it('no rechaza un mensaje si la cola cambia mientras se confirma', async () => {
    const component = setup();
    component.selectTab('quarantine');
    let answer!: (value: boolean) => void;
    jest.spyOn(TestBed.inject(ConfirmService), 'confirm').mockReturnValue(new Promise((resolve) => { answer = resolve; }));
    const reject = jest.spyOn(TestBed.inject(ForumApi), 'rejectQuarantined');
    const info = jest.spyOn(TestBed.inject(FeedbackService), 'info');
    const pending = component.rejectQuarantine(15);
    component.quarantine.update((items) => items.filter((item) => item.postId !== 15));
    answer(true);
    await pending;
    expect(reject).not.toHaveBeenCalled();
    expect(info).toHaveBeenCalledWith('La cola cambió mientras confirmabas. Revisa el elemento y vuelve a intentarlo.');
  });

  it('bloquea acciones incompatibles durante una asignación y conserva el borrador y el foco al fallar', () => {
    const component = setup();
    component.selectTab('appeals');
    fixture.detectChanges();
    const response = new Subject<Appeal>();
    const assign = jest.spyOn(TestBed.inject(ModerationApi), 'assignAppeal').mockReturnValue(response);
    const card: HTMLElement = fixture.nativeElement.querySelector('#appeal-22');
    const fields = card.querySelectorAll<HTMLInputElement>('.resolution input');
    fields[0].value = 'Equipo';
    fields[0].dispatchEvent(new Event('input'));
    fields[1].value = 'Nota que no se debe perder';
    fields[1].dispatchEvent(new Event('input'));
    fixture.detectChanges();
    const buttons = Array.from(card.querySelectorAll<HTMLButtonElement>('.resolution button'));
    const assignMe = buttons.find((button) => button.textContent?.includes('Asignármela'))!;
    assignMe.focus();
    assignMe.click();
    fixture.detectChanges();
    expect(assignMe.getAttribute('aria-busy')).toBe('true');
    expect(assignMe.disabled).toBe(false);
    expect(buttons.filter((button) => button !== assignMe).every((button) => button.disabled)).toBe(true);
    expect(Array.from(fields).every((field) => field.readOnly)).toBe(true);
    component.assignToWritten(appeal);
    assignMe.click();
    expect(assign).toHaveBeenCalledTimes(1);
    response.error({ status: 503 });
    fixture.detectChanges();
    expect(component.assignee(appeal.id)).toBe('Equipo');
    expect(component.appealNote(appeal.id)).toBe('Nota que no se debe perder');
    expect(document.activeElement).toBe(assignMe);
    expect(assignMe.getAttribute('aria-busy')).toBeNull();
    expect(buttons.every((button) => !button.disabled)).toBe(true);
    expect(Array.from(fields).every((field) => !field.readOnly)).toBe(true);
  });

  it('envía una sola decisión y conserva la apelación hasta que responda el servidor', async () => {
    const component = setup();
    component.selectTab('appeals');
    component.writeAppealNote(appeal.id, 'Una nota');
    const response = new Subject<Appeal>();
    const resolve = jest.spyOn(TestBed.inject(ModerationApi), 'resolveAppeal').mockReturnValue(response);
    const assign = jest.spyOn(TestBed.inject(ModerationApi), 'assignAppeal');
    const success = jest.spyOn(TestBed.inject(FeedbackService), 'success');
    await component.resolveAppeal(appeal, true);
    await component.resolveAppeal(appeal, false);
    component.assignToMe(appeal);
    expect(resolve).toHaveBeenCalledTimes(1);
    expect(resolve).toHaveBeenCalledWith(22, true, 'Una nota');
    expect(assign).not.toHaveBeenCalled();
    expect(component.appeals()?.items[0].status).toBe('PENDING');
    expect(success).not.toHaveBeenCalled();
    response.error({ status: 503 });
    expect(component.appealNote(appeal.id)).toBe('Una nota');
    expect(component.queueActions.busy(component.appealKey(appeal.id))).toBe(false);
    expect(success).not.toHaveBeenCalled();
  });

  it('solo anuncia y actualiza una apelación después de una decisión confirmada por la API', async () => {
    const component = setup();
    component.selectTab('appeals');
    const response = new Subject<Appeal>();
    jest.spyOn(TestBed.inject(ModerationApi), 'resolveAppeal').mockReturnValue(response);
    const reload = jest.spyOn(component, 'loadAppeals');
    const success = jest.spyOn(TestBed.inject(FeedbackService), 'success');
    await component.resolveAppeal(appeal, true);
    expect(reload).not.toHaveBeenCalled();
    expect(success).not.toHaveBeenCalled();
    response.next({ ...appeal, status: 'ACCEPTED' });
    expect(reload).toHaveBeenCalledTimes(1);
    expect(success).toHaveBeenCalledWith('Apelación aceptada: sanción levantada.');
  });

  it('revalida filtro y permisos antes de enviar una apelación confirmada', async () => {
    const component = setup();
    component.selectTab('appeals');
    let answer!: (value: boolean) => void;
    const confirm = jest.spyOn(TestBed.inject(ConfirmService), 'confirm');
    const resolve = jest.spyOn(TestBed.inject(ModerationApi), 'resolveAppeal');
    confirm.mockReturnValueOnce(new Promise((done) => { answer = done; }));
    const oldFilter = component.resolveAppeal(appeal, true);
    component.appealFilter.set('ALL');
    answer(true);
    await oldFilter;
    expect(resolve).not.toHaveBeenCalled();
    component.appealFilter.set('PENDING');
    confirm.mockReturnValueOnce(new Promise((done) => { answer = done; }));
    const oldPermission = component.resolveAppeal(appeal, true);
    jest.spyOn(component, 'canOpen').mockReturnValue(false);
    answer(true);
    await oldPermission;
    expect(resolve).not.toHaveBeenCalled();
  });

  it('mantiene el envío de una sanción al cerrar el diálogo, sin duplicarlo, y recupera los datos si falla', async () => {
    const component = setup();
    component.selectTab('bans');
    const response = new Subject<Ban>();
    const create = jest.spyOn(TestBed.inject(ModerationApi), 'banUser').mockReturnValue(response);
    const error = jest.spyOn(TestBed.inject(FeedbackService), 'error');
    component.openBanDialog('novata');
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const reason = root.querySelector<HTMLTextAreaElement>('#ban-reason')!;
    reason.value = 'Motivo que no debe perderse';
    reason.dispatchEvent(new Event('input'));
    const apply = root.querySelector<HTMLButtonElement>('.ban-dialog .btn-danger')!;
    apply.click();
    apply.click(); // Before the busy input is repainted, the parent still allows only one POST.
    fixture.detectChanges();
    expect(create).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledWith('novata', 'Motivo que no debe perderse', null);
    expect(apply.getAttribute('aria-busy')).toBe('true');
    expect(reason.readOnly).toBe(true);
    expect(root.querySelector('.ban-pending')?.textContent).toContain('no cancela la solicitud');
    root.querySelector<HTMLButtonElement>('.ban-dialog .btn-ghost')!.click();
    fixture.detectChanges();
    expect(root.querySelector('.ban-dialog')).toBeNull();
    expect(root.querySelector('.sanction-pending')?.textContent).toContain('no cancela la solicitud');
    const open = Array.from(root.querySelectorAll<HTMLButtonElement>('.toolbar button'))
      .find((button) => button.textContent?.includes('Nueva sanción'))!;
    expect(open.getAttribute('aria-busy')).toBe('true');
    expect(open.disabled).toBe(false);
    component.openBanDialog('otra_persona');
    expect(component.banDialogOpen()).toBe(false);
    response.error({ status: 503, error: { detail: 'Error de prueba' } });
    fixture.detectChanges();
    expect(error).toHaveBeenCalledWith('Error de prueba');
    expect(root.querySelector('.sanction-pending')).toBeNull();
    component.openBanDialog();
    fixture.detectChanges();
    await Promise.resolve();
    fixture.detectChanges();
    expect(root.querySelector<HTMLInputElement>('#ban-target')!.value).toBe('novata');
    expect(root.querySelector<HTMLTextAreaElement>('#ban-reason')!.value).toBe('Motivo que no debe perderse');
    component.closeBanDialog();
    fixture.detectChanges();
    component.openBanDialog('otra_persona');
    fixture.detectChanges();
    await Promise.resolve();
    fixture.detectChanges();
    expect(root.querySelector<HTMLInputElement>('#ban-target')!.value).toBe('otra_persona');
    expect(root.querySelector<HTMLTextAreaElement>('#ban-reason')!.value).toBe('');
  });

  it('ignora un envío que llega después de cerrar el formulario', () => {
    const component = setup();
    const create = jest.spyOn(TestBed.inject(ModerationApi), 'banUser');
    component.openBanDialog('novata');
    component.closeBanDialog();
    const draft = { target: 'novata', reason: 'motivo', permanent: true, days: 0, hours: 0, minutes: 0, seconds: 0 };
    component.createBan({ target: 'novata', reason: 'motivo', duration: null, draft });
    expect(create).not.toHaveBeenCalled();
  });

  it('no atribuye un borrador fallido a una persona distinta', () => {
    const component = setup();
    component.banDraft.set({ target: 'novata', reason: 'motivo privado', permanent: true, days: 0, hours: 0, minutes: 0, seconds: 0 });
    component.openBanDialog('otra_persona');
    expect(component.banDraft()).toBeNull();
    expect(component.banTarget()).toBe('otra_persona');
  });

  it('actualiza sanciones y anuncia el éxito aunque se cerrara el diálogo durante el envío', () => {
    const component = setup();
    component.selectTab('bans');
    const response = new Subject<Ban>();
    jest.spyOn(TestBed.inject(ModerationApi), 'banUser').mockReturnValue(response);
    const success = jest.spyOn(TestBed.inject(FeedbackService), 'success');
    const reload = jest.spyOn(component, 'loadBans');
    const draft = { target: 'novata', reason: 'motivo', permanent: true, days: 0, hours: 0, minutes: 0, seconds: 0 };
    component.openBanDialog();
    component.createBan({ target: 'novata', reason: 'motivo', duration: null, draft });
    component.closeBanDialog();
    expect(reload).not.toHaveBeenCalled();
    response.next(ban);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(success).toHaveBeenCalledWith('Sanción aplicada.');
    expect(component.banDraft()).toBeNull();
    expect(component.sanctionCreating()).toBe(false);
  });

  it('al salir conserva el POST pendiente sin atribuir su respuesta a la vista destruida', () => {
    const component = setup();
    const response = new Subject<Ban>();
    jest.spyOn(TestBed.inject(ModerationApi), 'banUser').mockReturnValue(response);
    const success = jest.spyOn(TestBed.inject(FeedbackService), 'success');
    const draft = { target: 'novata', reason: 'motivo', permanent: true, days: 0, hours: 0, minutes: 0, seconds: 0 };
    component.openBanDialog();
    component.createBan({ target: 'novata', reason: 'motivo', duration: null, draft });
    fixture.destroy();
    expect(response.observed).toBe(true);
    response.next(ban);
    expect(response.observed).toBe(false);
    expect(success).not.toHaveBeenCalled();
  });

  it('no levanta una sanción dos veces y conserva el foco si falla', async () => {
    const component = setup();
    component.selectTab('bans');
    fixture.detectChanges();
    const response = new Subject<Ban>();
    const lift = jest.spyOn(TestBed.inject(ModerationApi), 'liftBan').mockReturnValue(response);
    const row: HTMLElement = fixture.nativeElement.querySelector('#ban-7');
    const buttons = row.querySelectorAll<HTMLButtonElement>('.card-actions button');
    const trigger = buttons[1];
    trigger.focus();
    trigger.click();
    await Promise.resolve();
    fixture.detectChanges();
    expect(trigger.getAttribute('aria-busy')).toBe('true');
    expect(buttons[0].getAttribute('aria-busy')).toBe('true');
    expect(trigger.disabled).toBe(false);
    await component.liftBan(ban);
    expect(lift).toHaveBeenCalledTimes(1);
    response.error({ status: 503 });
    fixture.detectChanges();
    expect(component.bans()?.items[0].liftedAt).toBeNull();
    expect(document.activeElement).toBe(trigger);
    expect(trigger.getAttribute('aria-busy')).toBeNull();
  });

  it('refresca sanciones y contadores solo después de un levantamiento confirmado', async () => {
    const component = setup();
    component.selectTab('bans');
    const response = new Subject<Ban>();
    jest.spyOn(TestBed.inject(ModerationApi), 'liftBan').mockReturnValue(response);
    const reload = jest.spyOn(component, 'loadBans');
    const overview = jest.spyOn(component, 'loadOverview');
    const success = jest.spyOn(TestBed.inject(FeedbackService), 'success');
    await component.liftBan(ban);
    expect(reload).not.toHaveBeenCalled();
    expect(success).not.toHaveBeenCalled();
    response.next({ ...ban, liftedAt: '2026-11-03T10:00:00Z' });
    expect(reload).toHaveBeenCalledTimes(1);
    expect(overview).toHaveBeenCalledTimes(1);
    expect(success).toHaveBeenCalledWith('Sanción levantada.');
  });

  it('al caducar una sanción en pantalla actualiza el estado sin quitar el foco del botón', () => {
    const expires = new Date('2026-09-20T10:00:02Z').getTime();
    jest.useFakeTimers({ now: expires - 2_000 });
    try {
      const component = setup();
      component.selectTab('bans');
      component.bans.set({ items: [{ ...ban, expiresAt: new Date(expires).toISOString(), remainingSeconds: 2 }],
        page: 0, size: 15, totalElements: 1, totalPages: 1 });
      fixture.detectChanges();
      const root = fixture.nativeElement as HTMLElement;
      document.body.appendChild(root);
      const row = root.querySelector('#ban-7')!;
      const lift = row.querySelector<HTMLButtonElement>('.row-actions button:last-child')!;
      const confirm = jest.spyOn(TestBed.inject(ConfirmService), 'confirm');
      lift.focus();
      expect(row.querySelector('.state-badge')?.textContent).toContain('En curso');
      expect(lift.hasAttribute('aria-disabled')).toBe(false);

      jest.advanceTimersByTime(2_000);
      fixture.detectChanges();
      expect(row.querySelector('.state-badge')?.textContent).toContain('Expirada');
      expect(row.contains(lift)).toBe(true);
      expect(lift.getAttribute('aria-disabled')).toBe('true');
      expect(lift.hasAttribute('aria-busy')).toBe(false);
      expect(lift.textContent).toContain('Sanción expirada');
      expect(document.activeElement).toBe(lift);
      lift.click();
      expect(confirm).not.toHaveBeenCalled();
    } finally {
      fixture.destroy();
      jest.useRealTimers();
    }
  });

  it('el historial distingue la expiración automática de una sanción levantada', () => {
    const component = setup();
    component.selectTab('bans');
    component.bans.set({ items: [{ ...ban, expiresAt: '2026-09-20T10:00:00Z', remainingSeconds: 0,
      liftedAt: '2026-09-20T10:01:00Z', liftedByUsername: null, liftNote: 'Sanción expirada' }],
    page: 0, size: 15, totalElements: 1, totalPages: 1 });
    fixture.detectChanges();
    const row: HTMLElement = fixture.nativeElement.querySelector('#ban-7');
    expect(row.querySelector('.state-badge.expired')?.textContent).toContain('Expirada');
    expect(row.querySelector('.remaining')?.textContent).toContain('Expirada');
    expect(row.querySelector('.state-badge.lifted')).toBeNull();
    expect(row.querySelectorAll('.row-actions button')).toHaveLength(1);
  });

  it('comprueba la hora real al confirmar, aunque el reloj visual no haya recibido su siguiente tic', async () => {
    const expires = new Date('2026-09-20T10:00:02Z').getTime();
    jest.useFakeTimers({ now: expires - 2_000 });
    try {
      const component = setup();
      component.selectTab('bans');
      const timed = { ...ban, expiresAt: new Date(expires).toISOString(), remainingSeconds: 2 };
      component.bans.set({ items: [timed], page: 0, size: 15, totalElements: 1, totalPages: 1 });
      let answer!: (value: boolean) => void;
      const confirm = jest.spyOn(TestBed.inject(ConfirmService), 'confirm')
        .mockReturnValueOnce(new Promise((done) => { answer = done; }));
      const lift = jest.spyOn(TestBed.inject(ModerationApi), 'liftBan');
      const pending = component.liftBan(timed);
      expect(confirm).toHaveBeenCalledTimes(1);
      jest.setSystemTime(expires + 1_000); // El navegador ha suspendido el temporizador visual.
      answer(true);
      await pending;
      expect(lift).not.toHaveBeenCalled();
    } finally {
      fixture.destroy();
      jest.useRealTimers();
    }
  });

  it('invalida la confirmación si se recarga la lista o caduca la sanción', async () => {
    const component = setup();
    component.selectTab('bans');
    let answer!: (value: boolean) => void;
    const confirm = jest.spyOn(TestBed.inject(ConfirmService), 'confirm');
    const lift = jest.spyOn(TestBed.inject(ModerationApi), 'liftBan');
    confirm.mockReturnValueOnce(new Promise((done) => { answer = done; }));
    const pending = component.liftBan(ban);
    component.loadBans();
    answer(true);
    await pending;
    expect(lift).not.toHaveBeenCalled();
    component.bans.update((page) => page && { ...page, items: [{ ...ban, remainingSeconds: 1, expiresAt: '2000-01-01T00:00:00Z' }] });
    await component.liftBan(ban);
    expect(lift).not.toHaveBeenCalled();
    expect(confirm).toHaveBeenCalledTimes(1);
  });

  it('serializa creación y retirada del mismo aislamiento y conserva el borrador al fallar', async () => {
    const component = setup();
    component.selectTab('isolations');
    component.isolationUser.set('NOVATA');
    component.isolationTarget.set('victima');
    component.isolationReason.set('Borrador privado');
    fixture.detectChanges();
    const response = new Subject<Isolation>();
    const create = jest.spyOn(TestBed.inject(ModerationApi), 'isolateUser').mockReturnValue(response);
    const remove = jest.spyOn(TestBed.inject(ModerationApi), 'liftIsolation');
    const button: HTMLButtonElement = fixture.nativeElement.querySelector('.isolation-form button');
    const inputs = fixture.nativeElement.querySelectorAll('.isolation-form input') as NodeListOf<HTMLInputElement>;
    button.focus();
    button.click();
    fixture.detectChanges();
    expect(button.getAttribute('aria-busy')).toBe('true');
    expect(Array.from(inputs).every((input) => input.readOnly)).toBe(true);
    expect((fixture.nativeElement.querySelector('#isolation-8 button') as HTMLButtonElement).disabled).toBe(true);
    component.createIsolation();
    await component.removeIsolation(isolation);
    expect(create).toHaveBeenCalledTimes(1);
    expect(remove).not.toHaveBeenCalled();
    response.error({ status: 503 });
    fixture.detectChanges();
    expect(component.isolationReason()).toBe('Borrador privado');
    expect(document.activeElement).toBe(button);
    expect(Array.from(inputs).every((input) => !input.readOnly)).toBe(true);
  });

  it('solo limpia el aislamiento enviado, sin borrar cambios posteriores', () => {
    const component = setup();
    component.selectTab('isolations');
    component.isolationUser.set('novata'); component.isolationTarget.set('victima'); component.isolationReason.set('primero');
    const response = new Subject<Isolation>();
    jest.spyOn(TestBed.inject(ModerationApi), 'isolateUser').mockReturnValue(response);
    component.createIsolation();
    component.isolationReason.set('cambio posterior');
    response.next(isolation);
    expect(component.isolationUser()).toBe('novata');
    expect(component.isolationTarget()).toBe('victima');
    expect(component.isolationReason()).toBe('cambio posterior');
  });

  it('retira una sola vez, permite reintentar tras un error y refresca al tener éxito', async () => {
    const component = setup();
    component.selectTab('isolations');
    const first = new Subject<void>();
    const second = new Subject<void>();
    const remove = jest.spyOn(TestBed.inject(ModerationApi), 'liftIsolation').mockReturnValueOnce(first).mockReturnValueOnce(second);
    const reload = jest.spyOn(component, 'loadIsolations');
    const success = jest.spyOn(TestBed.inject(FeedbackService), 'success');
    await component.removeIsolation(isolation);
    await component.removeIsolation(isolation);
    expect(remove).toHaveBeenCalledTimes(1);
    expect(reload).not.toHaveBeenCalled();
    first.error({ status: 503 });
    expect(success).not.toHaveBeenCalled();
    await component.removeIsolation(isolation);
    expect(remove).toHaveBeenCalledTimes(2);
    second.next(undefined);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(success).toHaveBeenCalledWith('Aislamiento retirado.');
  });

  it('limpia el formulario si el aislamiento enviado se creó correctamente', () => {
    const component = setup();
    component.selectTab('isolations');
    component.isolationUser.set('novata'); component.isolationTarget.set('victima'); component.isolationReason.set('motivo');
    const success = jest.spyOn(TestBed.inject(FeedbackService), 'success');
    component.createIsolation();
    expect(component.isolationUser()).toBe('');
    expect(component.isolationTarget()).toBe('');
    expect(component.isolationReason()).toBe('');
    expect(success).toHaveBeenCalledWith('Aislamiento creado.');
  });

  it('no retira un aislamiento confirmado contra una lista recargada', async () => {
    const component = setup();
    component.selectTab('isolations');
    let answer!: (value: boolean) => void;
    jest.spyOn(TestBed.inject(ConfirmService), 'confirm').mockReturnValue(new Promise((done) => { answer = done; }));
    const remove = jest.spyOn(TestBed.inject(ModerationApi), 'liftIsolation');
    const pending = component.removeIsolation(isolation);
    component.loadIsolations();
    answer(true);
    await pending;
    expect(remove).not.toHaveBeenCalled();
  });

  it.each([
    ['quarantine', 'rejectQuarantined'], ['bans', 'liftBan'], ['isolations', 'liftIsolation'],
  ] as const)('no envía %s si se pierde el permiso durante la confirmación', async (tab, method) => {
    const component = setup();
    component.selectTab(tab);
    let answer!: (value: boolean) => void;
    jest.spyOn(TestBed.inject(ConfirmService), 'confirm').mockReturnValue(new Promise((done) => { answer = done; }));
    const api = TestBed.inject(ModerationApi);
    const reject = jest.spyOn(TestBed.inject(ForumApi), 'rejectQuarantined');
    const lift = jest.spyOn(api, 'liftBan');
    const remove = jest.spyOn(api, 'liftIsolation');
    const pending = tab === 'quarantine' ? component.rejectQuarantine(15)
      : tab === 'bans' ? component.liftBan(ban) : component.removeIsolation(isolation);
    jest.spyOn(component, 'canOpen').mockReturnValue(false);
    answer(true);
    await pending;
    expect({ rejectQuarantined: reject, liftBan: lift, liftIsolation: remove }[method]).not.toHaveBeenCalled();
  });

  it('«/moderacion?miembro=…» abre la ficha del miembro sin teclearla', () => {
    const component = setup({ miembro: ' nube_tinta ' });

    expect(contextCalls).toEqual(['nube_tinta']);
    expect(component.inspector()).toBe('nube_tinta');
    expect(component.inspectorQuery()).toBe('nube_tinta');
    expect(component.contexts()['nube_tinta'].warningPoints).toBe(2);
  });

  it('abrir desde «?pestana=» no navega: una navegación durante la activación cancelaría la que abrió la página (U-69)', () => {
    const navigate = jest.spyOn(Router.prototype, 'navigate').mockResolvedValue(true);
    const component = setup({ pestana: 'cuarentena' });
    expect(component.activeTab()).toBe('quarantine');
    expect(navigate).not.toHaveBeenCalled();
    navigate.mockRestore();
  });

  it('«/moderacion?pestana=cuarentena» abre esa pestaña y cambiar de pestaña reescribe la dirección', () => {
    const component = setup({ pestana: 'cuarentena' });
    const router = TestBed.inject(Router);
    const navigations: unknown[] = [];
    jest.spyOn(router, 'navigate').mockImplementation((_commands, extras) => {
      navigations.push(extras?.queryParams);
      return Promise.resolve(true);
    });

    expect(component.activeTab()).toBe('quarantine');

    component.selectTab('log');
    component.selectTab('overview');
    expect(navigations).toEqual([{ pestana: 'registro' }, { pestana: null }]);
  });

  it('una pestaña desconocida en la URL deja el resumen', () => {
    expect(setup({ pestana: 'inventada' }).activeTab()).toBe('overview');
  });

  it('sin «miembro» en la URL el inspector arranca vacío', () => {
    const component = setup();

    expect(contextCalls).toEqual([]);
    expect(component.inspector()).toBeNull();
  });

  it('cubre el texto de un mensaje sensible hasta que quien revisa lo pide', () => {
    const component = setup();
    component.selectTab('quarantine');
    fixture.detectChanges();
    const [sensitive, plain] = component.quarantine();
    expect(component.isQuarantineCovered(sensitive)).toBe(true);
    expect(component.isQuarantineCovered(plain)).toBe(false);
    expect(fixture.nativeElement.querySelectorAll('.quarantine-cover').length).toBe(1);
    expect(fixture.nativeElement.querySelectorAll('.quarantine-content').length).toBe(1);

    component.revealQuarantine(sensitive);
    fixture.detectChanges();
    expect(component.isQuarantineCovered(sensitive)).toBe(false);
    expect(fixture.nativeElement.querySelectorAll('.quarantine-cover').length).toBe(0);
    expect(fixture.nativeElement.querySelectorAll('.quarantine-content').length).toBe(2);

    const link: HTMLAnchorElement | null = fixture.nativeElement.querySelector('.quarantine-card .meta a');
    expect(link?.getAttribute('href')).toBe('/t/t5#post-k15');
  });
});
