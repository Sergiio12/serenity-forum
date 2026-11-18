import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';

import { AuthStore } from '../../core/auth-store';
import { ConfirmService } from '../../core/confirm.service';
import { FeedbackService } from '../../core/feedback.service';
import { MemberNote, SelfUser } from '../../core/models/api.models';
import { NotificationStreamService } from '../../core/notification-stream.service';
import { StaffNotesComponent } from './staff-notes.component';

const note = (id: number, text: string): MemberNote => ({
  id, note: text, authorUsername: 'equipo', createdAt: '2026-01-01T00:00:00Z',
} as MemberNote);
const user = (id: number, permissions = ['moderation.warnings']): SelfUser => ({
  id, username: id === 1 ? 'equipo' : 'otra_cuenta', role: 'STAFF', permissions,
} as SelfUser);
const notesUrl = '/api/moderation/users/nube_tinta/notes';

describe('Notas de equipo: sesión, permisos y operaciones pendientes', () => {
  let fixture: ComponentFixture<StaffNotesComponent>;
  let http: HttpTestingController;
  let auth: AuthStore;
  let confirm: ConfirmService;

  const create = () => {
    fixture = TestBed.createComponent(StaffNotesComponent);
    fixture.componentRef.setInput('username', 'nube_tinta');
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    return fixture.componentInstance;
  };
  const login = (id: number, permissions?: string[]) => auth.applyResponse({ token: `token-${id}`, user: user(id, permissions) });
  const getNotes = () => http.expectOne((request) => request.method === 'GET' && request.url === notesUrl);

  beforeEach(() => {
    sessionStorage.clear(); localStorage.clear();
    TestBed.configureTestingModule({
      imports: [StaffNotesComponent, HttpClientTestingModule],
      providers: [provideRouter([]), { provide: NotificationStreamService, useValue: { sync: () => undefined, close: () => undefined } }],
    });
    http = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(AuthStore);
    confirm = TestBed.inject(ConfirmService);
    login(1);
    create();
  });

  afterEach(() => {
    confirm.settle(false);
    fixture.destroy();
    fixture.nativeElement.remove();
    http.verify({ ignoreCancelled: true });
    sessionStorage.clear(); localStorage.clear();
  });

  it('oculta la sesión anterior de inmediato y descarta una lectura que llega antes del efecto', () => {
    const old = getNotes();
    fixture.componentInstance.draft.set('borrador anterior');
    login(2);
    old.flush([note(1, 'nota de la otra sesión')]);
    expect(fixture.componentInstance.notes()).toEqual([]);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).not.toContain('nota de la otra sesión');
    expect(fixture.componentInstance.draft()).toBe('');
    getNotes().flush([note(2, 'nota actual')]);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('nota actual');
  });

  it('borra datos y borrador al revocar avisos y vuelve a leer al recuperarlos', () => {
    getNotes().flush([note(1, 'información privada')]);
    fixture.componentInstance.draft.set('borrador privado');
    auth.updateUser(user(1, []));
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).not.toContain('información privada');
    expect(fixture.componentInstance.draft()).toBe('');
    auth.updateUser(user(1));
    fixture.detectChanges();
    getNotes().flush([note(2, 'información actual')]);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('información actual');
  });

  it('mantiene el reintento enfocado y bloqueado mientras la lectura tarda', () => {
    jest.useFakeTimers();
    try {
      getNotes().flush({}, { status: 503, statusText: 'Unavailable' });
      fixture.detectChanges();
      const retry = fixture.nativeElement.querySelector('.note-error button') as HTMLButtonElement;
      retry.focus(); retry.click(); fixture.detectChanges();
      const request = getNotes();
      expect(fixture.nativeElement.querySelector('.note-error button')).toBe(retry);
      expect(retry.getAttribute('aria-busy')).toBe('true');
      retry.click();
      http.expectNone((item) => item.method === 'GET' && item.url === notesUrl);
      expect(document.activeElement).toBe(retry);
      request.flush([note(1, 'recuperada')]);
      fixture.detectChanges();
      jest.advanceTimersByTime(70);
      expect(document.activeElement).toBe(fixture.nativeElement.querySelector('.note-composer textarea'));
    } finally { jest.useRealTimers(); }
  });

  it('una confirmación caducada al cambiar de cuenta no elimina una nota', async () => {
    getNotes().flush([note(1, 'privada')]);
    const action = fixture.componentInstance.remove(1);
    expect(confirm.current()?.title).toBe('Eliminar nota');
    login(2);
    expect(confirm.current()).toBeNull();
    confirm.settle(true);
    await action;
    http.expectNone('/api/moderation/notes/1');
    fixture.detectChanges();
    getNotes().flush([]);
  });

  it('conserva un borrador en memoria al salir y volver, pero no al cambiar de cuenta', () => {
    getNotes().flush([]);
    const input = fixture.nativeElement.querySelector('.note-composer textarea') as HTMLTextAreaElement;
    input.value = 'nota aún sin enviar'; input.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.destroy(); fixture.nativeElement.remove();
    create(); getNotes().flush([]); fixture.detectChanges();
    expect((fixture.nativeElement.querySelector('.note-composer textarea') as HTMLTextAreaElement).value).toBe('nota aún sin enviar');
    login(2); fixture.detectChanges(); getNotes().flush([]); fixture.detectChanges();
    expect((fixture.nativeElement.querySelector('.note-composer textarea') as HTMLTextAreaElement).value).toBe('');
  });

  it('no duplica un guardado pendiente al reconstruir el perfil y lo relee al terminar', () => {
    getNotes().flush([]);
    const first = fixture.componentInstance;
    first.draft.set('enviada'); first.add();
    const pending = http.expectOne((request) => request.method === 'POST' && request.url === notesUrl);
    fixture.destroy(); fixture.nativeElement.remove();
    const next = create(); getNotes().flush([]); fixture.detectChanges();
    expect(next.busy()).toBe(true);
    next.add();
    http.expectNone((request) => request.method === 'POST' && request.url === notesUrl);
    pending.flush(note(5, 'enviada'));
    getNotes().flush([note(5, 'enviada')]);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('enviada');
    expect(next.busy()).toBe(false);
  });

  it('una renovación step-up válida conserva los datos, el borrador y el resultado pendiente', () => {
    getNotes().flush([note(1, 'nota previa')]);
    const component = fixture.componentInstance;
    component.draft.set('enviada tras confirmar identidad'); component.add();
    const pending = http.expectOne((request) => request.method === 'POST' && request.url === notesUrl);
    const boundary = auth.sessionBoundary();
    expect(auth.renewStepUp({ token: 'token-renovado', user: user(1) }, {
      epoch: auth.sessionEpoch(), token: 'token-1', userId: 1,
    })).toBe(true);
    fixture.detectChanges();
    expect(auth.sessionBoundary()).toBe(boundary);
    expect(component.notes().map((item) => item.note)).toEqual(['nota previa']);
    expect(component.draft()).toBe('enviada tras confirmar identidad');
    http.expectNone((request) => request.method === 'GET' && request.url === notesUrl);
    pending.flush(note(2, 'enviada tras confirmar identidad'));
    expect(component.notes().map((item) => item.id)).toEqual([2, 1]);
    expect(component.draft()).toBe('');
  });

  it('conserva el borrador de cada perfil sin guardarlo en almacenamiento', () => {
    getNotes().flush([]);
    fixture.componentInstance.writeDraft('privado del primer perfil');
    fixture.componentRef.setInput('username', 'piano_y_lluvia'); fixture.detectChanges();
    http.expectOne('/api/moderation/users/piano_y_lluvia/notes').flush([]);
    fixture.componentInstance.writeDraft('privado del segundo perfil');
    fixture.componentRef.setInput('username', 'nube_tinta'); fixture.detectChanges();
    getNotes().flush([]);
    expect(fixture.componentInstance.draft()).toBe('privado del primer perfil');
    expect(JSON.stringify(sessionStorage)).not.toContain('privado del primer perfil');
    expect(JSON.stringify(localStorage)).not.toContain('privado del primer perfil');
  });

  it('conserva un envío fallido al volver y permite reintentarlo sin duplicar avisos', () => {
    getNotes().flush([]);
    const feedback = TestBed.inject(FeedbackService);
    const error = jest.spyOn(feedback, 'error');
    fixture.componentInstance.draft.set('borrador para reintentar'); fixture.componentInstance.add();
    http.expectOne((request) => request.method === 'POST' && request.url === notesUrl)
      .flush({}, { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    expect(fixture.componentInstance.saveFailed()).toBe(true);
    expect(fixture.nativeElement.querySelector('#staff-note-save-error')?.textContent).toContain('No se pudo guardar');
    expect(error).not.toHaveBeenCalled();
    fixture.destroy(); fixture.nativeElement.remove();
    const next = create(); getNotes().flush([]); fixture.detectChanges();
    expect(next.draft()).toBe('borrador para reintentar');
    expect(next.saveFailed()).toBe(true);
    next.add();
    expect(next.saveFailed()).toBe(false);
    http.expectOne((request) => request.method === 'POST' && request.url === notesUrl).flush(note(2, 'guardada'));
    expect(next.draft()).toBe('');
    expect(next.saveFailed()).toBe(false);
  });

  it('recupera un envío que falló mientras se consultaba otro perfil', () => {
    getNotes().flush([]);
    fixture.componentInstance.draft.set('borrador en tránsito'); fixture.componentInstance.add();
    const pending = http.expectOne((request) => request.method === 'POST' && request.url === notesUrl);
    fixture.componentRef.setInput('username', 'piano_y_lluvia'); fixture.detectChanges();
    http.expectOne('/api/moderation/users/piano_y_lluvia/notes').flush([]);
    pending.flush({}, { status: 503, statusText: 'Unavailable' });
    fixture.componentRef.setInput('username', 'nube_tinta'); fixture.detectChanges();
    getNotes().flush([]);
    expect(fixture.componentInstance.draft()).toBe('borrador en tránsito');
    expect(fixture.componentInstance.saveFailed()).toBe(true);
  });

  it('cancela una lectura anterior al terminar una escritura enviada desde otra vista', () => {
    getNotes().flush([]);
    fixture.componentInstance.draft.set('nota guardada'); fixture.componentInstance.add();
    const pending = http.expectOne((request) => request.method === 'POST' && request.url === notesUrl);
    fixture.destroy(); fixture.nativeElement.remove();
    const next = create();
    const stale = getNotes();
    pending.flush(note(9, 'nota guardada'));
    expect(stale.cancelled).toBe(true);
    getNotes().flush([note(9, 'nota guardada')]);
    expect(next.notes().map((item) => item.id)).toEqual([9]);
  });

  it('no borra si se revocó el permiso o cambió el autor mientras se confirmaba', async () => {
    getNotes().flush([note(1, 'propia')]);
    const first = fixture.componentInstance.remove(1);
    auth.updateUser(user(1, []));
    expect(confirm.current()).toBeNull();
    confirm.settle(true); await first;
    http.expectNone('/api/moderation/notes/1');
    fixture.detectChanges();
    auth.updateUser(user(1)); fixture.detectChanges();
    getNotes().flush([note(1, 'propia')]);
    const second = fixture.componentInstance.remove(1);
    auth.updateUser({ ...user(1), username: 'otra_moderadora' });
    confirm.settle(true); await second;
    http.expectNone('/api/moderation/notes/1');
  });

  it('descarta borradores si el permiso se pierde cuando el perfil ya no está montado', () => {
    getNotes().flush([]);
    fixture.componentInstance.writeDraft('borrador privado');
    fixture.destroy(); fixture.nativeElement.remove();
    auth.updateUser(user(1, [])); TestBed.tick();
    auth.updateUser(user(1)); TestBed.tick();
    const next = create(); getNotes().flush([]);
    expect(next.draft()).toBe('');
  });

  it('la confirmación se cancela al salir y no interfiere con otra pregunta', async () => {
    getNotes().flush([note(1, 'privada')]);
    const old = fixture.componentInstance.remove(1);
    fixture.destroy(); fixture.nativeElement.remove();
    expect(confirm.current()).toBeNull();
    const other = confirm.confirm({ title: 'Otra pregunta', message: 'Pregunta independiente' });
    await old;
    expect(confirm.current()?.title).toBe('Otra pregunta');
    confirm.settle(true); await expect(other).resolves.toBe(true);
    http.expectNone('/api/moderation/notes/1');
    create(); getNotes().flush([]);
  });

  it('recomprueba que la nota aún existe después de confirmar', async () => {
    getNotes().flush([note(1, 'propia')]);
    const action = fixture.componentInstance.remove(1);
    fixture.componentInstance.notes.set([]);
    confirm.settle(true); await action;
    http.expectNone('/api/moderation/notes/1');
  });

  it('un borrado enviado mantiene su bloqueo al volver al perfil y actualiza la lista', async () => {
    getNotes().flush([note(1, 'pendiente de borrar')]);
    const first = fixture.componentInstance.remove(1);
    confirm.settle(true); await first;
    const pending = http.expectOne('/api/moderation/notes/1');
    fixture.destroy(); fixture.nativeElement.remove();
    const next = create(); getNotes().flush([note(1, 'pendiente de borrar')]); fixture.detectChanges();
    expect(next.isDeleting(1)).toBe(true);
    await next.remove(1);
    expect(confirm.current()).toBeNull();
    http.expectNone('/api/moderation/notes/1');
    pending.flush(null);
    getNotes().flush([]); fixture.detectChanges();
    expect(next.isDeleting(1)).toBe(false);
    expect(fixture.nativeElement.textContent).not.toContain('pendiente de borrar');
  });

  it('una escritura que termina durante una relectura cancela esa instantánea y vuelve a leer', async () => {
    getNotes().flush([note(1, 'se borrará')]);
    fixture.componentInstance.draft.set('se añadirá'); fixture.componentInstance.add();
    const oldAdd = http.expectOne((request) => request.method === 'POST' && request.url === notesUrl);
    fixture.destroy(); fixture.nativeElement.remove();
    const next = create(); getNotes().flush([note(1, 'se borrará')]);
    const remove = next.remove(1); confirm.settle(true); await remove;
    const deletion = http.expectOne('/api/moderation/notes/1');
    oldAdd.flush(note(2, 'se añadirá'));
    const staleRead = getNotes();
    deletion.flush(null);
    expect(staleRead.cancelled).toBe(true);
    getNotes().flush([note(2, 'se añadirá')]); fixture.detectChanges();
    expect(next.notes().map((item) => item.id)).toEqual([2]);
  });

  it('admite varias líneas y Ctrl+Enter sin desactivar ni perder el foco del campo durante el envío', () => {
    getNotes().flush([]); fixture.detectChanges();
    const field = fixture.nativeElement.querySelector('.note-composer textarea') as HTMLTextAreaElement;
    field.focus();
    field.value = 'Primera línea\nSegunda línea'; field.dispatchEvent(new Event('input', { bubbles: true }));
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    http.expectNone((request) => request.method === 'POST' && request.url === notesUrl);
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true }));
    const pending = http.expectOne((request) => request.method === 'POST' && request.url === notesUrl);
    expect(pending.request.body).toEqual({ note: 'Primera línea\nSegunda línea' });
    fixture.detectChanges();
    expect(field.readOnly).toBe(true);
    expect(document.activeElement).toBe(field);
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true }));
    http.expectNone((request) => request.method === 'POST' && request.url === notesUrl);
    pending.flush(note(3, 'Primera línea\nSegunda línea'));
  });

  it('al guardar con teclado enfoca la nota añadida y no pierde el contexto', () => {
    jest.useFakeTimers();
    try {
      getNotes().flush([]); fixture.detectChanges();
      const input = fixture.nativeElement.querySelector('.note-composer textarea') as HTMLTextAreaElement;
      input.focus(); fixture.componentInstance.writeDraft('nota nueva'); fixture.componentInstance.add();
      fixture.detectChanges();
      http.expectOne((request) => request.method === 'POST' && request.url === notesUrl).flush(note(3, 'nota nueva'));
      fixture.detectChanges(); jest.advanceTimersByTime(70);
      expect(document.activeElement?.id).toBe('staff-note-3');
    } finally { jest.useRealTimers(); }
  });

  it('si la persona cambia de foco durante el borrado no se lo arrebata', async () => {
    jest.useFakeTimers();
    try {
      getNotes().flush([note(1, 'primera'), note(2, 'segunda')]); fixture.detectChanges();
      const button = fixture.nativeElement.querySelector('#staff-note-1 button') as HTMLButtonElement;
      const input = fixture.nativeElement.querySelector('.note-composer textarea') as HTMLTextAreaElement;
      button.focus();
      const action = fixture.componentInstance.remove(1); confirm.settle(true); await action;
      input.focus();
      http.expectOne('/api/moderation/notes/1').flush(null); fixture.detectChanges();
      jest.advanceTimersByTime(70);
      expect(document.activeElement).toBe(input);
    } finally { jest.useRealTimers(); }
  });

  it('un nuevo inicio de la misma cuenta y token también invalida respuestas anteriores', () => {
    getNotes().flush([]);
    const success = jest.spyOn(TestBed.inject(FeedbackService), 'success');
    const component = fixture.componentInstance;
    component.draft.set('borrador de una sesión anterior'); component.add();
    const pending = http.expectOne((request) => request.method === 'POST' && request.url === notesUrl);
    login(1);
    pending.flush(note(5, 'respuesta anterior'));
    expect(component.notes()).toEqual([]);
    expect(success).not.toHaveBeenCalled();
    fixture.detectChanges(); getNotes().flush([]); fixture.detectChanges();
    expect(component.draft()).toBe('');
    expect(fixture.nativeElement.textContent).not.toContain('respuesta anterior');
  });

  it('un error de la sesión anterior no aparece en el borrador de la cuenta nueva', () => {
    getNotes().flush([]);
    const feedback = TestBed.inject(FeedbackService);
    const error = jest.spyOn(feedback, 'error');
    fixture.componentInstance.draft.set('intento anterior'); fixture.componentInstance.add();
    const pending = http.expectOne((request) => request.method === 'POST' && request.url === notesUrl);
    login(2); fixture.detectChanges(); getNotes().flush([]);
    fixture.componentInstance.writeDraft('borrador de la cuenta nueva');
    pending.flush({}, { status: 503, statusText: 'Unavailable' });
    getNotes().flush([]); fixture.detectChanges();
    expect(fixture.componentInstance.draft()).toBe('borrador de la cuenta nueva');
    expect(fixture.componentInstance.saveFailed()).toBe(false);
    expect(error).not.toHaveBeenCalled();
  });

  it('una respuesta de escritura anterior no muestra éxito ni sustituye el borrador de otra cuenta', () => {
    getNotes().flush([]);
    const feedback = TestBed.inject(FeedbackService);
    const success = jest.spyOn(feedback, 'success');
    const component = fixture.componentInstance;
    component.draft.set('cuenta anterior'); component.add();
    const pending = http.expectOne((request) => request.method === 'POST' && request.url === notesUrl);
    login(2); fixture.detectChanges(); getNotes().flush([]); fixture.detectChanges();
    const input = fixture.nativeElement.querySelector('.note-composer textarea') as HTMLTextAreaElement;
    expect(component.busy()).toBe(true);
    expect(input.readOnly).toBe(false);
    input.value = 'nuevo borrador'; input.dispatchEvent(new Event('input', { bubbles: true }));
    pending.flush(note(5, 'cuenta anterior'));
    getNotes().flush([]);
    fixture.detectChanges();
    expect(component.draft()).toBe('nuevo borrador');
    expect(fixture.nativeElement.textContent).not.toContain('cuenta anterior');
    expect(success).not.toHaveBeenCalled();
  });
});
