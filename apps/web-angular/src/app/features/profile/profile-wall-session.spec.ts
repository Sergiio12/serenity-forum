import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';

import { AuthStore } from '../../core/auth-store';
import { ConfirmService } from '../../core/confirm.service';
import { FeedbackService } from '../../core/feedback.service';
import { NotificationStreamService } from '../../core/notification-stream.service';
import { MemberCard, ProfilePost, SelfUser } from '../../core/models/api.models';
import { ProfileWallComponent } from './profile-wall.component';

const card = (username: string): MemberCard => ({ username, role: 'MEMBER', title: '', trophyPoints: 0,
  postCount: 0, likesReceived: 0, staff: false, online: false, createdAt: '2026-01-01T00:00:00Z',
  banned: false, mutedUntil: null, lastSeenAt: null });
const post = (id: number, body = 'Publicación del muro'): ProfilePost => ({ id, author: card('autora'), body,
  likeCount: 1, likedByMe: true, likesUsernames: ['equipo'], comments: [], createdAt: '2026-01-01T00:00:00Z' });
const result = (items: ProfilePost[], total = items.length) => ({ items, page: 0, size: 10, totalElements: total,
  totalPages: Math.ceil(total / 10) });
const user = (role: 'STAFF' | 'MEMBER' = 'STAFF', permissions: string[] = ['moderation.posts']): SelfUser =>
  ({ id: 1, username: 'equipo', role, permissions } as SelfUser);

describe('Muro del perfil: permisos, sesión y solicitudes', () => {
  let fixture: ComponentFixture<ProfileWallComponent>;
  let wall: ProfileWallComponent;
  let http: HttpTestingController;
  let auth: AuthStore;
  let confirm: ConfirmService;

  const login = (account = user()) => auth.applyResponse({ token: `token-${account.id}`, user: account });
  const create = (username = 'nube_tinta') => {
    fixture = TestBed.createComponent(ProfileWallComponent);
    wall = fixture.componentInstance;
    fixture.componentRef.setInput('username', username);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
  };
  const request = (username = 'nube_tinta', page = 0) => http.expectOne((r) =>
    r.method === 'GET' && r.url === `/api/members/${username}/wall` && r.params.get('page') === String(page));
  const start = (items = [post(1)], total = items.length) => { create(); request().flush(result(items, total)); fixture.detectChanges(); };

  beforeEach(() => {
    sessionStorage.clear(); localStorage.clear();
    TestBed.configureTestingModule({ imports: [ProfileWallComponent, HttpClientTestingModule], providers: [provideRouter([]),
      { provide: NotificationStreamService, useValue: { sync: () => undefined, close: () => undefined } }] });
    http = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(AuthStore);
    confirm = TestBed.inject(ConfirmService);
  });
  afterEach(() => {
    confirm.settle(false);
    fixture?.destroy(); fixture?.nativeElement.remove();
    http.verify({ ignoreCancelled: true });
    sessionStorage.clear(); localStorage.clear();
  });

  it('respeta el permiso granular tanto al retirarlo como al delegarlo a un miembro', () => {
    login(user('STAFF', ['moderation.warnings'])); start();
    const entry = wall.posts()[0];
    expect(wall.canEdit(entry)).toBe(false);
    expect(wall.canDelete(entry)).toBe(false);
    expect(fixture.nativeElement.querySelector('#wall-edit-1')).toBeNull();
    auth.updateUser(user('MEMBER', ['moderation.posts']));
    expect(wall.canEdit(entry)).toBe(true);
    expect(wall.canDelete(entry)).toBe(true);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('#wall-edit-1')).not.toBeNull();
  });

  it('cancela la lectura del muro anterior al cambiar de perfil', () => {
    login(); create();
    const old = request();
    fixture.componentRef.setInput('username', 'otro'); fixture.detectChanges();
    expect(old.cancelled).toBe(true);
    request('otro').flush(result([post(9, 'Otro muro')]));
    expect(wall.posts().map((item) => item.body)).toEqual(['Otro muro']);
  });

  it('oculta inmediatamente los datos del visitante anterior y relee al cambiar de sesión', () => {
    login(); start();
    login({ ...user('MEMBER', []), id: 2, username: 'otra' });
    expect(wall.posts()).toEqual([]);
    fixture.detectChanges();
    request().flush(result([{ ...post(1), likedByMe: false }]));
    expect(wall.posts()[0].likedByMe).toBe(false);
  });

  it('distingue la carga y el fallo del muro vacío y ofrece un reintento con foco', () => {
    jest.useFakeTimers();
    try {
      login(); create();
      expect(fixture.nativeElement.textContent).toContain('Cargando el muro');
      expect(fixture.nativeElement.textContent).not.toContain('Nadie ha escrito aquí todavía');
      request().flush({}, { status: 503, statusText: 'Unavailable' }); fixture.detectChanges();
      const retry = fixture.nativeElement.querySelector('.wall-retry') as HTMLButtonElement;
      expect(retry).not.toBeNull();
      expect(fixture.nativeElement.textContent).not.toContain('Nadie ha escrito aquí todavía');
      retry.focus(); retry.click(); fixture.detectChanges();
      expect(retry.getAttribute('aria-busy')).toBe('true');
      expect(document.activeElement).toBe(retry);
      retry.click();
      request().flush(result([post(1)])); fixture.detectChanges(); jest.advanceTimersByTime(70);
      expect(document.activeElement?.id).toBe('profile-wall');
      expect(fixture.nativeElement.querySelector('.wall-retry')).toBeNull();
    } finally { jest.useRealTimers(); }
  });

  it('no pide dos veces la misma página mientras sigue cargando', () => {
    login(); start([post(1)], 20);
    wall.load(false); wall.load(false);
    const more = http.match((r) => r.method === 'GET' && r.url.endsWith('/wall') && r.params.get('page') === '1');
    expect(more).toHaveLength(1);
    more[0].flush({ ...result([post(2)], 20), page: 1 });
    expect(wall.posts().map((item) => item.id)).toEqual([1, 2]);
  });

  it('una confirmación caduca al retirar el permiso antes de aceptar', async () => {
    login(); start();
    const action = wall.remove(wall.posts()[0]);
    expect(confirm.current()).not.toBeNull();
    auth.updateUser(user('STAFF', []));
    expect(confirm.current()).toBeNull();
    confirm.settle(true); await action;
    http.expectNone((r) => r.method === 'DELETE' && r.url.startsWith('/api/profile-posts/'));
  });

  it('mantiene el bloqueo de un borrado al reconstruir el muro y relee cuando termina', async () => {
    login(); start();
    const action = wall.remove(wall.posts()[0]); confirm.settle(true); await action;
    const pending = http.expectOne((r) => r.method === 'DELETE' && r.url === '/api/profile-posts/1');
    fixture.destroy(); fixture.nativeElement.remove();
    expect(pending.cancelled).toBe(false);
    create(); request().flush(result([post(1)])); fixture.detectChanges();
    await wall.remove(wall.posts()[0]);
    expect(confirm.current()).toBeNull();
    http.expectNone((r) => r.method === 'DELETE' && r.url === '/api/profile-posts/1');
    pending.flush(null);
    request().flush(result([]));
    expect(wall.posts()).toEqual([]);
  });

  it('no borra un borrador nuevo cuando termina una publicación anterior', () => {
    login(); start();
    wall.composer.set('Primer mensaje'); wall.publish();
    const pending = http.expectOne((r) => r.method === 'POST' && r.url === '/api/members/nube_tinta/wall');
    wall.composer.set('Segundo borrador');
    pending.flush(post(5, 'Primer mensaje'));
    expect(wall.composer()).toBe('Segundo borrador');
    expect(wall.posts()[0].body).toBe('Primer mensaje');
  });

  it('un visitante que intenta publicar, comentar o denunciar va al acceso sin enviar ni mostrar errores', () => {
    create(); request().flush(result([post(1)])); fixture.detectChanges();
    const redirect = jest.spyOn(auth, 'redirectGuestToLogin').mockImplementation(() => undefined);
    const error = jest.spyOn(TestBed.inject(FeedbackService), 'error');
    expect(wall.canReport(wall.posts()[0])).toBe(true);
    expect(fixture.nativeElement.querySelector('.foot-left button')?.textContent).toContain('Denunciar');
    wall.composer.set('Hola'); wall.publish();
    wall.commentDraft.set('Hola'); wall.submitComment(wall.posts()[0]);
    wall.openReport(wall.posts()[0]);
    expect(wall.reportingPostId()).toBeNull();
    expect(redirect).toHaveBeenCalledTimes(3);
    http.expectNone((r) => ['POST', 'PUT', 'DELETE'].includes(r.method));
    expect(error).not.toHaveBeenCalled();
  });

  it('un fallo de paginación conserva los mensajes y reintenta la misma página una sola vez', () => {
    login(); start([post(1)], 20);
    wall.load(false);
    request('nube_tinta', 1).flush({}, { status: 503, statusText: 'Unavailable' }); fixture.detectChanges();
    expect(wall.posts().map((item) => item.id)).toEqual([1]);
    expect(fixture.nativeElement.querySelectorAll('.wall-retry')).toHaveLength(1);
    expect(fixture.nativeElement.textContent).not.toContain('Nadie ha escrito aquí todavía');
    wall.retry(); wall.retry();
    request('nube_tinta', 1).flush({ ...result([post(1), post(2)], 20), page: 1 });
    expect(wall.posts().map((item) => item.id)).toEqual([1, 2]);
    expect(wall.complete()).toBe(true); // el servidor no tiene más páginas, aunque alguna se solapara
  });

  it('al borrar en un muro paginado vuelve a leer para no saltarse la primera fila de la página siguiente', async () => {
    login(); start([post(1)], 20);
    const action = wall.remove(wall.posts()[0]); confirm.settle(true); await action;
    http.expectOne((r) => r.method === 'DELETE' && r.url === '/api/profile-posts/1').flush(null);
    request().flush(result([post(2), post(3)], 19));
    expect(wall.posts().map((item) => item.id)).toEqual([2, 3]);
    expect(wall.complete()).toBe(false);
  });

  it('una escritura invalida una lectura anterior sin duplicar filas', () => {
    login(); start([post(1)], 20);
    wall.load(false);
    const oldPage = request('nube_tinta', 1);
    wall.like(wall.posts()[0]);
    const pending = http.expectOne((r) => r.method === 'POST' && r.url === '/api/profile-posts/1/like');
    pending.flush({ ...post(1), likeCount: 0, likedByMe: false });
    expect(oldPage.cancelled).toBe(true);
    request().flush(result([{ ...post(1), likeCount: 0, likedByMe: false }, post(2)], 20));
    expect(wall.posts().map((item) => item.id)).toEqual([1, 2]);
    expect(wall.posts()[0].likedByMe).toBe(false);
  });

  it('serializa acciones de una publicación, pero deja actuar en publicaciones distintas', () => {
    login(); start([post(1), post(2)]);
    const first = wall.posts()[0]; const second = wall.posts()[1];
    wall.like(first); wall.like(first); wall.like(second);
    wall.openComment(first); wall.commentDraft.set('Un comentario'); wall.submitComment(first);
    const likes = http.match((r) => r.method === 'POST' && /\/api\/profile-posts\/\d+\/like/.test(r.url));
    expect(likes).toHaveLength(2);
    http.expectNone((r) => r.method === 'POST' && r.url.endsWith('/comments'));
    likes.find((r) => r.request.url.includes('/2/'))!.flush({ ...post(2), likeCount: 7 });
    likes.find((r) => r.request.url.includes('/1/'))!.flush({ ...post(1), likeCount: 3 });
    expect(wall.posts().map((item) => item.likeCount)).toEqual([3, 7]);
    wall.submitComment(first);
    http.expectOne((r) => r.method === 'POST' && r.url === '/api/profile-posts/1/comments').flush(post(1));
  });

  it('edición y comentario no se duplican y no descartan texto escrito durante el envío', () => {
    login(); start();
    const entry = wall.posts()[0];
    wall.startPostEdit(entry); wall.editDraft.set('Primera edición');
    wall.savePostEdit(entry); wall.savePostEdit(entry);
    const edit = http.expectOne((r) => r.method === 'PUT' && r.url === '/api/profile-posts/1');
    wall.editDraft.set('Segunda edición'); edit.flush(post(1, 'Primera edición'));
    expect(wall.editingPostId()).toBe(1);
    expect(wall.editDraft()).toBe('Segunda edición');
    wall.savePostEdit(entry);
    http.expectOne((r) => r.method === 'PUT' && r.url === '/api/profile-posts/1').flush(post(1, 'Segunda edición'));
    expect(wall.editingPostId()).toBeNull();

    wall.openComment(entry); wall.commentDraft.set('Primer comentario');
    wall.submitComment(entry); wall.submitComment(entry);
    const comment = http.expectOne((r) => r.method === 'POST' && r.url === '/api/profile-posts/1/comments');
    wall.commentDraft.set('Segundo borrador'); comment.flush(post(1, 'Segunda edición'));
    expect(wall.commentingOn()).toBe(1);
    expect(wall.commentDraft()).toBe('Segundo borrador');
  });

  it('no arrebata el foco si la persona lo movió mientras se eliminaba una publicación', async () => {
    jest.useFakeTimers();
    const other = document.createElement('button'); document.body.appendChild(other);
    try {
      login(); start([post(1), post(2)]);
      (fixture.nativeElement.querySelector('#wall-post-1 .danger') as HTMLButtonElement).focus();
      const action = wall.remove(wall.posts()[0]); confirm.settle(true); await action;
      const pending = http.expectOne((r) => r.method === 'DELETE' && r.url === '/api/profile-posts/1');
      other.focus(); pending.flush(null); fixture.detectChanges(); jest.advanceTimersByTime(100);
      expect(document.activeElement).toBe(other);
    } finally { other.remove(); jest.useRealTimers(); }
  });

  it('no publica al soltar Enter tras una composición; el envío explícito sí publica una vez', () => {
    login(); start();
    wall.openComment(wall.posts()[0]); wall.commentDraft.set('Un comentario'); fixture.detectChanges();
    const field = fixture.nativeElement.querySelector('.comment-composer input') as HTMLInputElement;
    const form = field.closest('form')!;
    expect(form.querySelector('button[type="submit"]')).not.toBeNull();
    field.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', bubbles: true }));
    http.expectNone((request) => request.method === 'POST' && request.url === '/api/profile-posts/1/comments');

    const submit = new Event('submit', { bubbles: true, cancelable: true });
    form.dispatchEvent(submit);
    expect(submit.defaultPrevented).toBe(true);
    const sent = http.expectOne((request) => request.method === 'POST' && request.url === '/api/profile-posts/1/comments');
    expect(sent.request.body).toEqual({ body: 'Un comentario' });
    sent.flush(post(1));
  });

  it('el editor de comentarios recibe el foco y lo devuelve a su acción al cerrar', () => {
    jest.useFakeTimers();
    try {
      login(); start();
      const button = fixture.nativeElement.querySelector('#wall-comment-1') as HTMLButtonElement;
      button.focus(); button.click(); fixture.detectChanges(); jest.advanceTimersByTime(1);
      const field = fixture.nativeElement.querySelector('.comment-composer input') as HTMLInputElement;
      expect(document.activeElement).toBe(field);
      expect(button.getAttribute('aria-expanded')).toBe('true');
      (fixture.nativeElement.querySelector('.comment-composer .btn-ghost') as HTMLButtonElement).click();
      fixture.detectChanges(); jest.advanceTimersByTime(1);
      expect(document.activeElement).toBe(button);
      expect(button.getAttribute('aria-expanded')).toBe('false');
    } finally { jest.useRealTimers(); }
  });

  it('una respuesta de otra sesión no pinta sus reacciones ni anuncia el resultado', () => {
    login(); start();
    const success = jest.spyOn(TestBed.inject(FeedbackService), 'success');
    wall.like(wall.posts()[0]);
    const mutation = http.expectOne((r) => r.method === 'POST' && r.url === '/api/profile-posts/1/like');
    login({ ...user('MEMBER', []), id: 2, username: 'otra' }); fixture.detectChanges();
    const oldRead = request();
    expect(mutation.cancelled).toBe(false);
    mutation.flush({ ...post(1), likedByMe: true, likeCount: 99 });
    expect(oldRead.cancelled).toBe(true);
    request().flush(result([{ ...post(1), likedByMe: false, likeCount: 2 }]));
    expect(wall.posts()[0].likedByMe).toBe(false);
    expect(wall.posts()[0].likeCount).toBe(2);
    expect(success).not.toHaveBeenCalled();
  });

  it('una revocación invalida incluso una edición que termina después de volver a conceder el permiso', () => {
    login(); start();
    const entry = wall.posts()[0];
    wall.startPostEdit(entry); wall.editDraft.set('Texto moderado'); wall.savePostEdit(entry);
    const mutation = http.expectOne((r) => r.method === 'PUT' && r.url === '/api/profile-posts/1');
    auth.updateUser(user('STAFF', [])); fixture.detectChanges();
    expect(wall.editingPostId()).toBeNull();
    auth.updateUser(user()); fixture.detectChanges();
    mutation.flush(post(1, 'Respuesta de la autorización anterior'));
    expect(wall.posts()[0].body).not.toBe('Respuesta de la autorización anterior');
    request().flush(result([post(1, 'Estado releído')]));
    expect(wall.posts()[0].body).toBe('Estado releído');
  });

  it('la renovación step-up conserva lectura, borrador y operación de la misma sesión', () => {
    login(); start();
    wall.writeComposer('Un borrador que sigue aquí'); wall.like(wall.posts()[0]);
    const mutation = http.expectOne((r) => r.method === 'POST' && r.url === '/api/profile-posts/1/like');
    expect(auth.renewStepUp({ token: 'token-renovado', user: user() },
      { epoch: auth.sessionEpoch(), token: 'token-1', userId: 1 })).toBe(true);
    fixture.detectChanges();
    http.expectNone((r) => r.method === 'GET' && r.url.endsWith('/wall'));
    expect(wall.composer()).toBe('Un borrador que sigue aquí');
    mutation.flush({ ...post(1), likeCount: 5 });
    expect(wall.posts()[0].likeCount).toBe(5);
  });

  it('guarda borradores por muro solo en memoria y los descarta al cambiar de cuenta', () => {
    login(); start(); wall.writeComposer('Borrador privado del primer muro');
    fixture.componentRef.setInput('username', 'otro'); fixture.detectChanges(); request('otro').flush(result([]));
    expect(wall.composer()).toBe('');
    wall.writeComposer('Borrador del segundo muro');
    fixture.componentRef.setInput('username', 'nube_tinta'); fixture.detectChanges(); request().flush(result([post(1)]));
    expect(wall.composer()).toBe('Borrador privado del primer muro');
    expect(JSON.stringify(sessionStorage)).not.toContain('Borrador privado');
    expect(JSON.stringify(localStorage)).not.toContain('Borrador privado');
    login({ ...user('MEMBER', []), id: 2, username: 'otra' }); fixture.detectChanges(); request().flush(result([]));
    expect(wall.composer()).toBe('');
  });

  it('explica el error de publicación junto al borrador sin duplicar avisos y permite corregirlo', () => {
    login(); start();
    const error = jest.spyOn(TestBed.inject(FeedbackService), 'error');
    wall.writeComposer('Texto para revisar'); wall.publish();
    http.expectOne((r) => r.method === 'POST' && r.url === '/api/members/nube_tinta/wall')
      .flush({ detail: 'Reformula el mensaje, por favor.' }, { status: 400, statusText: 'Bad Request' });
    fixture.detectChanges();
    expect(wall.composer()).toBe('Texto para revisar');
    expect(fixture.nativeElement.querySelector('.wall-compose-error')?.textContent).toContain('Reformula el mensaje');
    expect(error).not.toHaveBeenCalled();
    wall.writeComposer('Texto corregido'); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.wall-compose-error')).toBeNull();
    wall.publish();
    http.expectOne((r) => r.method === 'POST' && r.url === '/api/members/nube_tinta/wall').flush(post(5, 'Texto corregido'));
    expect(wall.composer()).toBe('');
  });

  it('si falla un envío mientras se escribe otro borrador, conserva el nuevo y explica el fallo', () => {
    login(); start();
    const error = jest.spyOn(TestBed.inject(FeedbackService), 'error');
    wall.writeComposer('Primer mensaje'); wall.publish();
    const pending = http.expectOne((r) => r.method === 'POST' && r.url === '/api/members/nube_tinta/wall');
    wall.writeComposer('Borrador posterior');
    pending.flush({ detail: 'El primer mensaje falló.' }, { status: 503, statusText: 'Unavailable' });
    expect(wall.composer()).toBe('Borrador posterior');
    expect(wall.draftFailed()).toBe(false);
    expect(error).toHaveBeenCalledWith('El primer mensaje falló.');
  });

  it('un envío antiguo no borra el borrador ni anuncia resultados de una nueva sesión', () => {
    login(); start();
    const success = jest.spyOn(TestBed.inject(FeedbackService), 'success');
    wall.writeComposer('Mensaje anterior'); wall.publish();
    const pending = http.expectOne((r) => r.method === 'POST' && r.url === '/api/members/nube_tinta/wall');
    // Incluso al iniciar otra sesión del mismo usuario, el borrador es independiente.
    login(); fixture.detectChanges();
    const staleRead = request();
    wall.writeComposer('Nuevo borrador de la sesión nueva');
    pending.flush(post(5, 'Mensaje anterior'));
    expect(staleRead.cancelled).toBe(true);
    request().flush(result([post(5, 'Mensaje anterior'), post(1)]));
    expect(wall.composer()).toBe('Nuevo borrador de la sesión nueva');
    expect(success).not.toHaveBeenCalled();
  });

  it('un envío fallido al salir conserva el borrador y ofrece reintento al regresar', () => {
    login(); start(); wall.writeComposer('Para reintentar después'); wall.publish();
    const mutation = http.expectOne((r) => r.method === 'POST' && r.url === '/api/members/nube_tinta/wall');
    fixture.componentRef.setInput('username', 'otro'); fixture.detectChanges(); request('otro').flush(result([]));
    mutation.flush({}, { status: 503, statusText: 'Unavailable' });
    fixture.componentRef.setInput('username', 'nube_tinta'); fixture.detectChanges(); request().flush(result([post(1)]));
    expect(wall.composer()).toBe('Para reintentar después');
    expect(wall.draftFailed()).toBe(true);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.wall-compose-error')?.textContent).toContain('No se pudo publicar');
    wall.publish();
    http.expectOne((r) => r.method === 'POST' && r.url === '/api/members/nube_tinta/wall').flush(post(5, 'Para reintentar después'));
    expect(wall.composer()).toBe('');
    expect(wall.draftFailed()).toBe(false);
  });

  it('un envío que termina tras volver limpia solo su propio borrador y relee el muro', () => {
    login(); start(); wall.writeComposer('Mensaje en camino'); wall.publish();
    const mutation = http.expectOne((r) => r.method === 'POST' && r.url === '/api/members/nube_tinta/wall');
    fixture.destroy(); fixture.nativeElement.remove(); create(); request().flush(result([post(1)]));
    expect(wall.composer()).toBe('Mensaje en camino');
    wall.publish(); http.expectNone((r) => r.method === 'POST' && r.url === '/api/members/nube_tinta/wall');
    mutation.flush(post(5, 'Mensaje en camino'));
    request().flush(result([post(5, 'Mensaje en camino'), post(1)]));
    expect(wall.composer()).toBe('');
    expect(wall.posts()[0].id).toBe(5);
  });

  it('denunciar otra publicación no deja que la respuesta anterior cierre el diálogo nuevo', () => {
    login(); start([post(1), post(2)]);
    wall.openReport(wall.posts()[0]);
    wall.sendReport({ reason: 'Motivo suficiente', category: 'RULE_BREAK' });
    wall.sendReport({ reason: 'Motivo suficiente', category: 'RULE_BREAK' });
    const first = http.expectOne((r) => r.method === 'POST' && r.url === '/api/reports');
    wall.cancelReport(); wall.openReport(wall.posts()[0]);
    expect(wall.reportingPostId()).toBeNull(); // la misma denuncia sigue en curso
    wall.openReport(wall.posts()[1]);
    expect(wall.reportingPostId()).toBe(2);
    first.flush({ id: 1 });
    expect(wall.reportingPostId()).toBe(2);
    wall.sendReport({ reason: 'Segundo motivo', category: 'SPAM' });
    http.expectOne((r) => r.method === 'POST' && r.url === '/api/reports').flush({ id: 2 });
    expect(wall.reportingPostId()).toBeNull();
  });

  it('el fallo de una denuncia se anuncia dentro del diálogo y conserva el motivo para reintentar', () => {
    login(); start();
    const error = jest.spyOn(TestBed.inject(FeedbackService), 'error');
    wall.openReport(wall.posts()[0]); fixture.detectChanges();
    const textarea = fixture.nativeElement.querySelector('app-report-dialog textarea') as HTMLTextAreaElement;
    textarea.value = 'Motivo que quiero conservar'; textarea.dispatchEvent(new Event('input', { bubbles: true }));
    (fixture.nativeElement.querySelector('app-report-dialog .btn-primary') as HTMLButtonElement).click();
    http.expectOne((r) => r.method === 'POST' && r.url === '/api/reports')
      .flush({ detail: 'Inténtalo de nuevo.' }, { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    const alert = fixture.nativeElement.querySelector('.report-error') as HTMLElement;
    expect(alert.textContent).toContain('Inténtalo de nuevo.');
    expect(alert.getAttribute('role')).toBe('alert');
    expect(textarea.getAttribute('aria-describedby')).toBe(alert.id);
    expect(textarea.value).toBe('Motivo que quiero conservar');
    expect(error).not.toHaveBeenCalled();
    textarea.value = 'Motivo corregido'; textarea.dispatchEvent(new Event('input', { bubbles: true })); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.report-error')).toBeNull();
    (fixture.nativeElement.querySelector('app-report-dialog .btn-primary') as HTMLButtonElement).click();
    http.expectOne((r) => r.method === 'POST' && r.url === '/api/reports').flush({ id: 1 });
    expect(wall.reportingPostId()).toBeNull();
  });

  it('un error de otra denuncia espera a que cierre el diálogo actual y no se atribuye a él', () => {
    login(); start([post(1), post(2)]);
    const error = jest.spyOn(TestBed.inject(FeedbackService), 'error');
    wall.openReport(wall.posts()[0]); wall.sendReport({ reason: 'Primer motivo', category: 'RULE_BREAK' });
    const first = http.expectOne((r) => r.method === 'POST' && r.url === '/api/reports');
    wall.cancelReport(); wall.openReport(wall.posts()[1]); fixture.detectChanges();
    first.flush({ detail: 'No se envió.' }, { status: 503, statusText: 'Unavailable' }); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.report-error')).toBeNull();
    expect(error).not.toHaveBeenCalled();
    wall.cancelReport();
    expect(error).toHaveBeenCalledWith('Una denuncia anterior no se pudo enviar: No se envió.');
  });

  it('los avisos diferidos del muro no cruzan a otra sesión', () => {
    login(); start([post(1), post(2)]);
    const error = jest.spyOn(TestBed.inject(FeedbackService), 'error');
    wall.openReport(wall.posts()[0]); wall.sendReport({ reason: 'Primer motivo', category: 'RULE_BREAK' });
    const first = http.expectOne((r) => r.method === 'POST' && r.url === '/api/reports');
    wall.cancelReport(); wall.openReport(wall.posts()[1]);
    first.flush({ detail: 'No se envió.' }, { status: 503, statusText: 'Unavailable' });
    login({ ...user('MEMBER', []), id: 2, username: 'otra' });
    wall.cancelReport(); fixture.detectChanges(); request().flush(result([post(1), post(2)]));
    expect(error).not.toHaveBeenCalled();
  });

  it('los avisos diferidos del muro se descartan al cambiar de perfil', () => {
    login(); start([post(1), post(2)]);
    const error = jest.spyOn(TestBed.inject(FeedbackService), 'error');
    wall.openReport(wall.posts()[0]); wall.sendReport({ reason: 'Primer motivo', category: 'RULE_BREAK' });
    const first = http.expectOne((r) => r.method === 'POST' && r.url === '/api/reports');
    wall.cancelReport(); wall.openReport(wall.posts()[1]);
    first.flush({ detail: 'No se envió.' }, { status: 503, statusText: 'Unavailable' });
    fixture.componentRef.setInput('username', 'otro'); fixture.detectChanges(); request('otro').flush(result([]));
    expect(error).not.toHaveBeenCalled();
  });

  it('Escape en una confirmación superior no cierra la denuncia que está debajo', () => {
    login(); start(); wall.openReport(wall.posts()[0]); fixture.detectChanges();
    const upper = document.createElement('div'); upper.className = 'confirm-dialog';
    const button = document.createElement('button'); upper.appendChild(button); document.body.appendChild(upper);
    button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }));
    expect(wall.reportingPostId()).toBe(1);
    upper.remove();
  });

  it('cerrar una denuncia en curso no la cancela y anuncia el resultado si sigue en el mismo muro', () => {
    login(); start();
    const info = jest.spyOn(TestBed.inject(FeedbackService), 'info');
    wall.openReport(wall.posts()[0]);
    wall.sendReport({ reason: 'Motivo suficiente', category: 'RULE_BREAK' });
    const pending = http.expectOne((r) => r.method === 'POST' && r.url === '/api/reports');
    wall.cancelReport();
    expect(pending.cancelled).toBe(false);
    pending.flush({ id: 1 });
    expect(info).toHaveBeenCalledWith('Denuncia enviada. El equipo la revisará pronto.');
  });

  it('si falla una denuncia cerrada, muestra el aviso fuera del diálogo', () => {
    login(); start();
    const error = jest.spyOn(TestBed.inject(FeedbackService), 'error');
    wall.openReport(wall.posts()[0]);
    wall.sendReport({ reason: 'Motivo suficiente', category: 'RULE_BREAK' });
    const pending = http.expectOne((r) => r.method === 'POST' && r.url === '/api/reports');
    wall.cancelReport();
    pending.flush({ detail: 'No se envió.' }, { status: 503, statusText: 'Unavailable' });
    expect(wall.reportingPostId()).toBeNull();
    expect(error).toHaveBeenCalledWith('No se envió.');
  });

  it('la confirmación se descarta al salir y no cierra una pregunta posterior', async () => {
    login(); start();
    const old = wall.remove(wall.posts()[0]);
    fixture.componentRef.setInput('username', 'otro'); fixture.detectChanges(); request('otro').flush(result([]));
    expect(confirm.current()).toBeNull();
    const other = confirm.confirm({ title: 'Pregunta independiente', message: 'Otra acción' });
    await old;
    expect(confirm.current()?.title).toBe('Pregunta independiente');
    confirm.settle(true); await expect(other).resolves.toBe(true);
    http.expectNone((r) => r.method === 'DELETE');
  });
});
