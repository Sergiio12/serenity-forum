import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject } from 'rxjs';

import { AuthStore } from '../../core/auth-store';
import { ConfirmService } from '../../core/confirm.service';
import { FeedbackService } from '../../core/feedback.service';
import { NotificationStreamService } from '../../core/notification-stream.service';
import { Isolation, LogEntry, MemberCard, MemberProfile, SelfUser, Warning } from '../../core/models/api.models';
import { ProfileComponent } from './profile.component';

const target = 'nube_tinta';
const permissions = ['moderation.warnings', 'moderation.isolation', 'moderation.audit', 'moderation.bans'];
const user = (id: number, role: 'ADMIN' | 'STAFF' | 'MEMBER' = 'ADMIN', grants = permissions): SelfUser =>
  ({ id, username: `equipo_${id}`, role, permissions: grants } as SelfUser);
const card = (username = target): MemberCard => ({
  username, role: 'MEMBER', title: '', trophyPoints: 0, postCount: 0, likesReceived: 0, staff: false,
  online: false, createdAt: '2026-01-01T00:00:00Z', banned: false, mutedUntil: null, lastSeenAt: null,
});
const profile = (extra: Partial<MemberProfile> = {}): MemberProfile => ({
  member: card(), bio: null, location: null, trophies: [], recentThreads: [], recentPosts: [],
  followersCount: 0, followingCount: 0, viewerFollows: false, viewerIgnores: false, birthdayToday: false,
  birthDate: null, birthday: null, coverStyle: 'AURORA', viewerCanIgnore: false, viewerCanReport: true,
  gender: null, age: null, status: null, followsYou: false, lastSection: null, warningPoints: null,
  signature: null, threadCount: 0, ...extra,
});
const page = { items: [], page: 0, size: 10, totalElements: 0, totalPages: 0 };
const warning = (reason: string): Warning => ({ id: 1, username: target, issuedByUsername: 'equipo', reason,
  points: 2, createdAt: '2026-01-01T00:00:00Z' });
const isolation: Isolation = { id: 2, username: target, targetUsername: 'otro', reason: 'privado',
  issuedByUsername: 'equipo', createdAt: '2026-01-01T00:00:00Z' };
const history: LogEntry = { id: 3, moderatorUsername: 'equipo', action: 'WARN', targetType: 'USER',
  targetLabel: target, detail: 'historial privado', createdAt: '2026-01-01T00:00:00Z' };
const url = (suffix: string) => `/api/moderation/users/${target}/${suffix}`;

describe('Perfil: contexto del visitante y moderación por sesión', () => {
  let fixture: ComponentFixture<ProfileComponent>;
  let component: ProfileComponent;
  let http: HttpTestingController;
  let auth: AuthStore;
  let confirm: ConfirmService;
  let params: BehaviorSubject<ReturnType<typeof convertToParamMap>>;

  const login = (id: number, role: 'ADMIN' | 'STAFF' | 'MEMBER' = 'ADMIN', grants = permissions) =>
    auth.applyResponse({ token: `token-${id}`, user: user(id, role, grants) });
  const create = () => {
    fixture = TestBed.createComponent(ProfileComponent);
    component = fixture.componentInstance;
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
  };
  const finishProfile = (data = profile()) => {
    http.expectOne(`/api/members/${target}`).flush(data);
    http.expectOne((r) => r.url === `/api/members/${target}/followers` && r.method === 'GET').flush(page);
    fixture.detectChanges();
    http.match((r) => r.url === `/api/members/${target}/wall` && r.method === 'GET').forEach((r) => r.flush(page));
    http.match((r) => r.url === url('notes') && r.method === 'GET').forEach((r) => r.flush([]));
    fixture.detectChanges();
  };
  const start = (data = profile()) => { create(); finishProfile(data); };
  const warnings = () => http.expectOne((r) => r.url === url('warnings') && r.method === 'GET');
  const isolations = () => http.expectOne((r) => r.url === url('isolation') && r.method === 'GET');
  const historyRequest = () => http.expectOne((r) => r.url === url('history') && r.method === 'GET');
  const related = () => http.expectOne((r) => r.url === `/api/moderation/related/${target}` && r.method === 'GET');

  beforeEach(() => {
    sessionStorage.clear(); localStorage.clear();
    params = new BehaviorSubject(convertToParamMap({ username: target }));
    const query = new BehaviorSubject(convertToParamMap({}));
    TestBed.configureTestingModule({
      imports: [ProfileComponent, HttpClientTestingModule],
      providers: [provideRouter([]),
        { provide: ActivatedRoute, useValue: { paramMap: params.asObservable(), queryParamMap: query.asObservable(),
          snapshot: { get queryParamMap() { return query.value; } } } },
        { provide: NotificationStreamService, useValue: { sync: () => undefined, close: () => undefined } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(AuthStore);
    confirm = TestBed.inject(ConfirmService);
    login(1);
  });

  afterEach(() => {
    confirm.settle(false);
    fixture?.destroy(); fixture?.nativeElement.remove();
    http.verify({ ignoreCancelled: true });
    sessionStorage.clear(); localStorage.clear();
  });

  it('oculta de inmediato el perfil contextual anterior y lo vuelve a pedir al cambiar de cuenta', () => {
    start(profile({ warningPoints: 12, viewerFollows: true, birthDate: '1991-01-01' }));
    login(2, 'MEMBER', []);
    expect(component.profile()).toBeNull();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).not.toContain('12');
    finishProfile(profile({ viewerFollows: false }));
    expect(component.profile()?.warningPoints).toBeNull();
    expect(component.profile()?.viewerFollows).toBe(false);
  });

  it('descarta la respuesta del perfil anterior si llega antes del efecto de cambio de sesión', () => {
    create();
    const old = http.expectOne(`/api/members/${target}`);
    const oldFollowers = http.expectOne((r) => r.url === `/api/members/${target}/followers`);
    login(2, 'MEMBER', []);
    old.flush(profile({ warningPoints: 42 })); oldFollowers.flush(page);
    expect(component.profile()).toBeNull();
    fixture.detectChanges();
    finishProfile();
    expect(component.profile()?.warningPoints).toBeNull();
  });

  it('un nuevo inicio de sesión del mismo usuario tampoco reutiliza el perfil anterior', () => {
    start(profile({ warningPoints: 8 }));
    auth.applyResponse({ token: 'nueva-sesion', user: user(1) });
    expect(component.profile()).toBeNull();
    fixture.detectChanges(); finishProfile(profile({ warningPoints: 3 }));
    expect(component.profile()?.warningPoints).toBe(3);
  });

  it('al cambiar de lista social cancela la lectura anterior y no mezcla sus miembros', () => {
    start(); component.openSocial('followers');
    const old = http.expectOne((r) => r.url === `/api/members/${target}/followers` && r.method === 'GET');
    component.closeSocial(); component.openSocial('following');
    const next = http.expectOne((r) => r.url === `/api/members/${target}/following`);
    expect(old.cancelled).toBe(true);
    next.flush({ ...page, items: [card('seguido')], totalElements: 1, totalPages: 1 });
    expect(component.socialMembers().map((item) => item.username)).toEqual(['seguido']);
  });

  it('oculta los datos privados inmediatamente al retirar cada permiso y no los reutiliza al recuperarlo', () => {
    login(1, 'STAFF');
    start();
    component.toggleWarnings(); warnings().flush([warning('aviso privado')]);
    component.toggleIsolations(); isolations().flush([isolation]);
    component.toggleStaffPanel(); historyRequest().flush([history]);
    auth.updateUser(user(1, 'STAFF', ['moderation.warnings', 'moderation.isolation', 'moderation.bans']));
    expect(component.history()).toEqual([]);
    expect(component.warnings().map((item) => item.reason)).toEqual(['aviso privado']);
    fixture.detectChanges();
    auth.updateUser(user(1, 'STAFF', permissions));
    fixture.detectChanges();
    expect(component.history()).toEqual([]);
    historyRequest().flush([{ ...history, detail: 'historial actual' }]);
    expect(component.history().map((item) => item.detail)).toEqual(['historial actual']);
  });

  it('retira solo los datos del permiso perdido y cierra sus formularios privados', () => {
    login(1, 'STAFF'); start();
    component.toggleWarnings(); warnings().flush([warning('permiso conservado')]);
    component.toggleIsolations(); isolations().flush([isolation]);
    component.isolateTarget.set('borrador privado');
    auth.updateUser(user(1, 'STAFF', ['moderation.warnings', 'moderation.audit', 'moderation.bans']));
    expect(component.isolations()).toEqual([]);
    expect(component.warnings().map((item) => item.reason)).toEqual(['permiso conservado']);
    fixture.detectChanges();
    expect(component.isolationsOpen()).toBe(false);
    expect(component.isolateTarget()).toBe('');
    auth.updateUser(user(1, 'STAFF', permissions)); fixture.detectChanges();
    expect(component.isolations()).toEqual([]);
    component.toggleIsolations(); isolations().flush([]);
  });

  it('descarta las cuentas relacionadas al perder el rol administrador sin borrar el historial autorizado', () => {
    start(); component.toggleStaffPanel(); historyRequest().flush([history]);
    component.loadRelated(); related().flush([{ member: card('cuenta_sensible'), sharedAccesses: 1 }]);
    auth.updateUser(user(1, 'STAFF', permissions));
    expect(component.related()).toBeNull();
    expect(component.history().map((item) => item.detail)).toEqual(['historial privado']);
    fixture.detectChanges();
    expect(component.canInspectAccounts()).toBe(false);
  });

  it('rechaza lecturas privadas de otra sesión aunque respondan antes de ejecutar la limpieza', () => {
    start();
    component.toggleWarnings(); const oldWarnings = warnings();
    component.toggleIsolations(); const oldIsolations = isolations();
    component.toggleStaffPanel(); const oldHistory = historyRequest();
    component.loadRelated(); const oldRelated = related();
    login(2);
    oldWarnings.flush([warning('aviso anterior')]); oldIsolations.flush([isolation]);
    oldHistory.flush([history]); oldRelated.flush([{ member: card('cuenta_anterior'), sharedAccesses: 1 }]);
    expect(component.warnings()).toEqual([]);
    expect(component.isolations()).toEqual([]);
    expect(component.history()).toEqual([]);
    expect(component.related()).toBeNull();
    fixture.detectChanges();
    finishProfile();
    expect(fixture.nativeElement.textContent).not.toContain('cuenta_anterior');
  });

  it.each([
    ['warnings', '.profile-warnings-retry', '.profile-warnings-toggle'],
    ['isolation', '.profile-isolation-retry', '.profile-isolation-toggle'],
    ['history', '.profile-history-retry', '.profile-history-title'],
  ])('mantiene el foco al reintentar %s y lo devuelve al terminar', (section, retrySelector, fallbackSelector) => {
    jest.useFakeTimers();
    try {
      start(); component.toggleModMenu();
      if (section === 'warnings') { component.toggleWarnings(); warnings().flush({}, { status: 503, statusText: 'Unavailable' }); }
      if (section === 'isolation') { component.toggleIsolations(); isolations().flush({}, { status: 503, statusText: 'Unavailable' }); }
      if (section === 'history') { component.toggleStaffPanel(); historyRequest().flush({}, { status: 503, statusText: 'Unavailable' }); }
      fixture.detectChanges();
      const retry = fixture.nativeElement.querySelector(retrySelector) as HTMLButtonElement;
      expect(retry).not.toBeNull();
      retry.focus(); retry.click(); fixture.detectChanges();
      expect(fixture.nativeElement.querySelector(retrySelector)).toBe(retry);
      expect(retry.getAttribute('aria-busy')).toBe('true');
      retry.click();
      if (section === 'warnings') { warnings().flush([warning('recuperado')]); }
      if (section === 'isolation') { isolations().flush([isolation]); }
      if (section === 'history') { historyRequest().flush([history]); }
      fixture.detectChanges(); jest.advanceTimersByTime(70);
      expect(document.activeElement).toBe(fixture.nativeElement.querySelector(fallbackSelector));
    } finally { jest.useRealTimers(); }
  });

  it('invalida una confirmación al cambiar de cuenta, antes de poder enviar la acción', async () => {
    start();
    const action = component.mute();
    expect(confirm.current()?.title).toBe('Silenciar miembro');
    login(2);
    expect(confirm.current()).toBeNull();
    confirm.settle(true); await action;
    http.expectNone((r) => r.method === 'POST' && r.url === url('mute'));
    fixture.detectChanges(); finishProfile();
  });

  it.each([
    ['aislar', (page: ProfileComponent) => page.isolate()],
    ['retirar aislamiento', (page: ProfileComponent) => page.liftIsolation('otro')],
    ['avisar', (page: ProfileComponent) => page.sendWarn({ reason: 'Motivo válido', points: 1 })],
    ['levantar silencio', (page: ProfileComponent) => page.unmute()],
    ['suspender', (page: ProfileComponent) => page.ban()],
    ['levantar suspensión', (page: ProfileComponent) => page.unban()],
    ['cambiar rol', (page: ProfileComponent) => page.changeRole()],
  ])('la confirmación de %s caduca con la sesión anterior', async (_label, perform) => {
    start(); component.isolateTarget.set('otro');
    const action = perform(component);
    expect(confirm.current()).not.toBeNull();
    login(2);
    expect(confirm.current()).toBeNull();
    confirm.settle(true); await action;
    http.expectNone((r) => r.method !== 'GET' && r.url.startsWith(`/api/moderation/users/${target}/`));
    fixture.detectChanges(); finishProfile();
  });

  it('una renovación step-up mantiene la confirmación, los datos y el resultado de la misma sesión', async () => {
    start(); component.toggleWarnings(); warnings().flush([warning('aviso vigente')]);
    component.staffReason.set('borrador de moderación');
    const action = component.changeRole();
    const boundary = auth.sessionBoundary();
    expect(auth.renewStepUp({ token: 'token-renovado', user: user(1) },
      { epoch: auth.sessionEpoch(), token: 'token-1', userId: 1 })).toBe(true);
    fixture.detectChanges();
    expect(auth.sessionBoundary()).toBe(boundary);
    expect(component.profile()).not.toBeNull();
    expect(component.warnings().map((item) => item.reason)).toEqual(['aviso vigente']);
    expect(component.staffReason()).toBe('borrador de moderación');
    expect(confirm.current()?.title).toBe('Cambiar rol');
    http.expectNone(`/api/members/${target}`);
    confirm.settle(true); await action;
    http.expectOne((r) => r.method === 'PUT' && r.url === url('role')).flush({});
    historyRequest().flush([]);
    http.expectOne(`/api/members/${target}`).flush(profile());
    http.expectOne((r) => r.url === `/api/members/${target}/followers`).flush(page);
  });

  it('Escape en una confirmación no descarta el formulario de aviso que está debajo', async () => {
    start(); component.openWarnDialog(); fixture.detectChanges();
    const textarea = fixture.nativeElement.querySelector('.warn-dialog textarea') as HTMLTextAreaElement;
    textarea.value = 'Motivo que debe conservarse'; textarea.dispatchEvent(new Event('input', { bubbles: true }));
    const action = component.sendWarn({ reason: textarea.value, points: 1 });
    expect(confirm.current()).not.toBeNull();
    component.onEscape();
    expect(component.warnDialogOpen()).toBe(true);
    confirm.settle(false); await action; fixture.detectChanges();
    // The shell may have removed the confirmation before this document listener runs.
    const event = new KeyboardEvent('keydown', { key: 'Escape' });
    const removedDialog = document.createElement('div'); removedDialog.className = 'confirm-dialog';
    jest.spyOn(event, 'composedPath').mockReturnValue([removedDialog, document]);
    component.onEscape(event);
    expect((fixture.nativeElement.querySelector('.warn-dialog textarea') as HTMLTextAreaElement).value)
      .toBe('Motivo que debe conservarse');
  });

  it('no revive una confirmación tras revocar y reconceder el permiso', async () => {
    login(1, 'STAFF'); start();
    const action = component.mute();
    auth.updateUser(user(1, 'STAFF', ['moderation.warnings']));
    fixture.detectChanges();
    auth.updateUser(user(1, 'STAFF', permissions));
    fixture.detectChanges();
    expect(confirm.current()).toBeNull();
    confirm.settle(true); await action;
    http.expectNone((r) => r.method === 'POST' && r.url === url('mute'));
  });

  it('no duplica un aviso ya enviado al reconstruir el perfil y vuelve a leerlo al terminar', async () => {
    start(); component.toggleWarnings(); warnings().flush([]);
    const action = component.sendWarn({ reason: 'Aviso formal válido', points: 1 });
    confirm.settle(true); await action;
    const pending = http.expectOne((r) => r.method === 'POST' && r.url === url('warn'));
    fixture.destroy(); fixture.nativeElement.remove();
    expect(pending.cancelled).toBe(false);
    create(); finishProfile(); component.toggleWarnings(); warnings().flush([]);
    expect(component.warnSending()).toBe(true);
    await component.sendWarn({ reason: 'Duplicado', points: 1 });
    http.expectNone((r) => r.method === 'POST' && r.url === url('warn'));
    pending.flush(warning('Aviso formal válido'));
    warnings().flush([warning('Aviso formal válido')]);
    expect(component.warnings().map((item) => item.reason)).toEqual(['Aviso formal válido']);
  });

  it('relee los avisos tras perder y recuperar el permiso mientras un envío seguía pendiente', async () => {
    login(1, 'STAFF'); start(); component.toggleWarnings(); warnings().flush([]);
    const info = jest.spyOn(TestBed.inject(FeedbackService), 'info');
    const action = component.sendWarn({ reason: 'Aviso formal válido', points: 1 });
    confirm.settle(true); await action;
    const pending = http.expectOne((r) => r.method === 'POST' && r.url === url('warn'));
    auth.updateUser(user(1, 'STAFF', ['moderation.audit', 'moderation.isolation', 'moderation.bans']));
    fixture.detectChanges();
    auth.updateUser(user(1, 'STAFF', permissions)); fixture.detectChanges();
    http.expectOne((r) => r.url === url('notes') && r.method === 'GET').flush([]);
    component.toggleWarnings(); warnings().flush([]);
    pending.flush(warning('Aviso formal válido'));
    warnings().flush([warning('Aviso formal válido')]);
    expect(component.warnings().map((item) => item.reason)).toEqual(['Aviso formal válido']);
    expect(info).not.toHaveBeenCalled();
  });

  it('devuelve el foco al retirar el último aislamiento de la lista', async () => {
    jest.useFakeTimers();
    try {
      start(); component.toggleModMenu(); component.toggleIsolations(); isolations().flush([isolation]);
      fixture.detectChanges();
      const remove = fixture.nativeElement.querySelector('.profile-isolation-lift') as HTMLButtonElement;
      expect(remove).not.toBeNull(); remove.focus();
      const action = component.liftIsolation('otro'); confirm.settle(true); await action;
      http.expectOne((r) => r.method === 'DELETE' && r.url === url('isolate/otro')).flush(null);
      const refresh = isolations(); fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('.profile-isolation-lift')).toBe(remove);
      expect(remove.getAttribute('aria-busy')).toBe('true');
      expect(document.activeElement).toBe(remove);
      refresh.flush([]); fixture.detectChanges(); jest.advanceTimersByTime(70);
      expect(document.activeElement).toBe(fixture.nativeElement.querySelector('.profile-isolation-toggle'));
    } finally { jest.useRealTimers(); }
  });

  it('si falla la actualización de aislamientos, lleva el foco al reintento y bloquea filas desactualizadas', async () => {
    jest.useFakeTimers();
    try {
      start(); component.toggleModMenu(); component.toggleIsolations(); isolations().flush([isolation]);
      fixture.detectChanges();
      const remove = fixture.nativeElement.querySelector('.profile-isolation-lift') as HTMLButtonElement;
      remove.focus();
      const action = component.liftIsolation('otro'); confirm.settle(true); await action;
      http.expectOne((r) => r.method === 'DELETE' && r.url === url('isolate/otro')).flush(null);
      isolations().flush({}, { status: 503, statusText: 'Unavailable' });
      fixture.detectChanges(); jest.advanceTimersByTime(70);
      expect(remove.disabled).toBe(true);
      expect(document.activeElement).toBe(fixture.nativeElement.querySelector('.profile-isolation-retry'));
      await component.liftIsolation('otro');
      expect(confirm.current()).toBeNull();
    } finally { jest.useRealTimers(); }
  });

  it('aísla distintos pares de forma independiente y bloquea una repetición del mismo par', async () => {
    start(); component.isolateTarget.set('OTRO');
    const first = component.isolate(); confirm.settle(true); await first;
    const one = http.expectOne((r) => r.method === 'POST' && r.url === url('isolate'));
    component.isolateTarget.set('otro');
    await component.isolate();
    expect(confirm.current()).toBeNull();
    http.expectNone((r) => r.method === 'POST' && r.url === url('isolate'));
    component.isolateTarget.set('diferente');
    const second = component.isolate(); confirm.settle(true); await second;
    const two = http.expectOne((r) => r.method === 'POST' && r.url === url('isolate'));
    one.flush(isolation);
    expect(component.isolateTarget()).toBe('diferente');
    two.flush({ ...isolation, targetUsername: 'diferente' });
    expect(component.isolateTarget()).toBe('');
  });

  it('no muestra mensajes ni aplica respuestas de una operación enviada por otra cuenta', async () => {
    start();
    const feedback = TestBed.inject(FeedbackService);
    const info = jest.spyOn(feedback, 'info'); const error = jest.spyOn(feedback, 'error');
    const action = component.sendWarn({ reason: 'Aviso formal válido', points: 1 });
    confirm.settle(true); await action;
    const pending = http.expectOne((r) => r.method === 'POST' && r.url === url('warn'));
    login(2); fixture.detectChanges(); finishProfile();
    pending.flush({}, { status: 503, statusText: 'Unavailable' });
    expect(info).not.toHaveBeenCalled(); expect(error).not.toHaveBeenCalled();
    expect(component.warnDialogOpen()).toBe(false);
  });

  it('bloquea acciones de cuenta incompatibles mientras una sanción está pendiente', async () => {
    start();
    const first = component.mute(); confirm.settle(true); await first;
    const pending = http.expectOne((r) => r.method === 'POST' && r.url === url('mute'));
    await component.unmute();
    expect(confirm.current()).toBeNull();
    http.expectNone((r) => r.method === 'POST' && r.url === url('unmute'));
    pending.flush({});
    historyRequest().flush([]);
    http.expectOne(`/api/members/${target}`).flush(profile());
    http.expectOne((r) => r.url === `/api/members/${target}/followers`).flush(page);
  });

  it('pide confirmación antes de levantar una suspensión', async () => {
    start(profile({ member: { ...card(), banned: true } }));
    const action = component.unban();
    http.expectNone((r) => r.method === 'POST' && r.url === url('unban'));
    expect(confirm.current()).not.toBeNull();
    confirm.settle(false); await action;
    http.expectNone((r) => r.method === 'POST' && r.url === url('unban'));
  });

  it('no muestra el motivo compartido cuando solo se puede enviar un aviso, que tiene su propio formulario', () => {
    login(1, 'STAFF', ['moderation.warnings']); start();
    component.toggleModMenu(); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.mod-menu input[aria-label="Motivo (queda en el registro)"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('.mod-menu')?.textContent).toContain('Avisar');
  });

  it('rechaza al abrir paneles y lecturas sin permiso, incluso antes de repintar', () => {
    login(1, 'STAFF', ['moderation.warnings']); start();
    component.toggleStaffPanel(); component.toggleIsolations(); component.loadRelated();
    expect(component.staffPanelOpen()).toBe(false);
    expect(component.isolationsOpen()).toBe(false);
    http.expectNone((r) => r.url === url('history') || r.url === url('isolation')
      || r.url === `/api/moderation/related/${target}`);
    auth.updateUser(user(1, 'STAFF', []));
    component.openWarnDialog(); component.toggleWarnings();
    expect(component.warnDialogOpen()).toBe(false);
    expect(component.warningsOpen()).toBe(false);
    http.expectNone((r) => r.url === url('warnings'));
  });

  it('actualiza puntos e historial tras enviar un aviso, descartando lecturas anteriores', async () => {
    start(profile({ warningPoints: 5 }));
    component.toggleWarnings(); const oldWarnings = warnings();
    component.toggleStaffPanel(); const oldHistory = historyRequest();
    const action = component.sendWarn({ reason: 'Aviso formal válido', points: 2 });
    confirm.settle(true); await action;
    http.expectOne((r) => r.method === 'POST' && r.url === url('warn')).flush(warning('Aviso formal válido'));
    expect(oldWarnings.cancelled).toBe(true);
    expect(oldHistory.cancelled).toBe(true);
    warnings().flush([warning('Aviso formal válido')]);
    historyRequest().flush([{ ...history, detail: 'aviso reciente' }]);
    http.expectOne(`/api/members/${target}`).flush(profile({ warningPoints: 7 }));
    expect(component.profile()?.warningPoints).toBe(7);
    expect(component.history()[0].detail).toBe('aviso reciente');
  });

  it('vuelve a pedir el perfil si termina un aviso anterior mientras carga otra sesión', async () => {
    start(profile({ warningPoints: 5 }));
    const action = component.sendWarn({ reason: 'Aviso formal válido', points: 2 });
    confirm.settle(true); await action;
    const pending = http.expectOne((r) => r.method === 'POST' && r.url === url('warn'));
    login(2); fixture.detectChanges();
    const outdated = http.expectOne(`/api/members/${target}`);
    http.expectOne((r) => r.url === `/api/members/${target}/followers`).flush(page);
    pending.flush(warning('Aviso formal válido'));
    expect(outdated.cancelled).toBe(true);
    http.expectOne(`/api/members/${target}`).flush(profile({ warningPoints: 7 }));
    fixture.detectChanges();
    http.match((r) => r.url === url('notes') && r.method === 'GET').forEach((r) => r.flush([]));
    http.match((r) => r.url === `/api/members/${target}/wall` && r.method === 'GET').forEach((r) => r.flush(page));
    expect(component.profile()?.warningPoints).toBe(7);
  });

  it('si falla la actualización de puntos conserva el perfil y ofrece un reintento accesible', async () => {
    jest.useFakeTimers();
    try {
      start(profile({ warningPoints: 5 }));
      const action = component.sendWarn({ reason: 'Aviso formal válido', points: 2 });
      confirm.settle(true); await action;
      http.expectOne((r) => r.method === 'POST' && r.url === url('warn')).flush(warning('Aviso formal válido'));
      fixture.detectChanges();
      const row = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('.side-stats div'))
        .find((item) => item.textContent?.includes('Puntos de advertencia'))!;
      expect(row.textContent).toContain('Actualizando');
      http.expectOne(`/api/members/${target}`).flush({}, { status: 503, statusText: 'Unavailable' });
      fixture.detectChanges();
      const retry = row.querySelector('.profile-points-retry') as HTMLButtonElement;
      expect(component.profile()).not.toBeNull();
      expect(row.textContent).toContain('No se pudieron actualizar');
      expect(row.textContent).not.toContain('5');
      expect(retry.querySelector('app-icon')).not.toBeNull();
      retry.focus(); retry.click(); fixture.detectChanges();
      expect(retry.getAttribute('aria-busy')).toBe('true');
      expect(document.activeElement).toBe(retry);
      retry.click();
      const refresh = http.expectOne(`/api/members/${target}`);
      refresh.flush(profile({ warningPoints: 7 }));
      fixture.detectChanges(); jest.advanceTimersByTime(70);
      expect(row.querySelector('dd')?.textContent?.trim()).toBe('7');
      expect(document.activeElement).toBe(fixture.nativeElement.querySelector('.side-stats'));
    } finally { jest.useRealTimers(); }
  });

  it('actualizar un aviso no revierte el seguimiento ni el borrador de cambio de rol', async () => {
    start(profile({ warningPoints: 5, viewerFollows: false }));
    component.toggleStaffPanel(); historyRequest().flush([]);
    component.staffRole.set('STAFF');
    const action = component.sendWarn({ reason: 'Aviso formal válido', points: 2 });
    confirm.settle(true); await action;
    http.expectOne((r) => r.method === 'POST' && r.url === url('warn')).flush(warning('Aviso formal válido'));
    historyRequest().flush([history]);
    const refresh = http.expectOne(`/api/members/${target}`);
    component.toggleFollow();
    const follow = http.expectOne((r) => r.method === 'POST' && r.url === `/api/members/${target}/follow`);
    refresh.flush(profile({ warningPoints: 7, viewerFollows: false }));
    expect(component.profile()?.viewerFollows).toBe(true);
    expect(component.staffRole()).toBe('STAFF');
    follow.flush({}, { status: 503, statusText: 'Unavailable' });
    expect(component.profile()?.viewerFollows).toBe(false);
    expect(component.profile()?.warningPoints).toBe(7);
  });

  it('actualiza el historial visible después de aislar a otro miembro', async () => {
    start(); component.toggleStaffPanel(); const oldHistory = historyRequest();
    component.isolateTarget.set('otro');
    const action = component.isolate(); confirm.settle(true); await action;
    http.expectOne((r) => r.method === 'POST' && r.url === url('isolate')).flush(isolation);
    expect(oldHistory.cancelled).toBe(true);
    historyRequest().flush([{ ...history, action: 'ISOLATE' }]);
    expect(component.history()[0].action).toBe('ISOLATE');
  });
});
