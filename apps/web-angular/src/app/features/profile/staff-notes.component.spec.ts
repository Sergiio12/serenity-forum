import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';

import { StaffNotesComponent } from './staff-notes.component';
import { MemberNote, SelfUser } from '../../core/models/api.models';
import { AuthStore } from '../../core/auth-store';
import { FeedbackService } from '../../core/feedback.service';

const note = (id: number, text: string): MemberNote => ({
  id, note: text, authorUsername: 'EquipoSerenidad', createdAt: '2026-10-01T10:00:00Z',
} as MemberNote);

describe('StaffNotesComponent — notas privadas del equipo', () => {
  let fixture: ComponentFixture<StaffNotesComponent>;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [StaffNotesComponent, HttpClientTestingModule],
      providers: [provideRouter([])],
    });
    http = TestBed.inject(HttpTestingController);
    TestBed.inject(AuthStore).updateUser({ username: 'EquipoSerenidad', role: 'STAFF' } as SelfUser);
    fixture = TestBed.createComponent(StaffNotesComponent);
    fixture.componentRef.setInput('username', 'nube_tinta');
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  it('carga las notas del miembro que recibe y vuelve a cargarlas si cambia', () => {
    http.expectOne('/api/moderation/users/nube_tinta/notes').flush([note(1, 'Acordamos pausa de una semana.')]);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Acordamos pausa de una semana.');

    fixture.componentRef.setInput('username', 'piano_y_lluvia');
    fixture.detectChanges();
    http.expectOne('/api/moderation/users/piano_y_lluvia/notes').flush([]);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Sin notas sobre este miembro todavía.');
  });

  it('distingue carga, fallo y lista vacía, y permite reintentar', () => {
    const root = fixture.nativeElement as HTMLElement;
    expect(root.textContent).toContain('Cargando');
    expect(root.textContent).not.toContain('Sin notas sobre este miembro');
    http.expectOne('/api/moderation/users/nube_tinta/notes').flush('error', { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    expect(root.textContent).toContain('No se pudieron cargar las notas del equipo');
    expect(root.textContent).not.toContain('Sin notas sobre este miembro');
    (root.querySelector('.note-error button') as HTMLButtonElement).click();
    http.expectOne('/api/moderation/users/nube_tinta/notes').flush([]);
    fixture.detectChanges();
    expect(root.textContent).toContain('Sin notas sobre este miembro todavía.');
  });

  it('borra notas y borrador al cambiar de perfil e ignora respuestas tardías', () => {
    const old = http.expectOne('/api/moderation/users/nube_tinta/notes');
    fixture.componentInstance.draft.set('borrador privado');
    fixture.componentRef.setInput('username', 'piano_y_lluvia');
    fixture.detectChanges();
    expect(fixture.componentInstance.draft()).toBe('');
    old.flush([note(1, 'Nota del otro miembro')]);
    expect(fixture.componentInstance.notes()).toEqual([]);
    http.expectOne('/api/moderation/users/piano_y_lluvia/notes').flush([note(2, 'Nota correcta')]);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Nota correcta');
    expect((fixture.nativeElement as HTMLElement).textContent).not.toContain('Nota del otro miembro');
  });

  it('una respuesta de escritura del perfil anterior no se agrega al siguiente', () => {
    http.expectOne('/api/moderation/users/nube_tinta/notes').flush([]);
    fixture.componentInstance.draft.set('Nota anterior');
    fixture.componentInstance.add();
    const old = http.expectOne((r) => r.method === 'POST' && r.url === '/api/moderation/users/nube_tinta/notes');
    fixture.componentRef.setInput('username', 'piano_y_lluvia');
    fixture.detectChanges();
    old.flush(note(4, 'Nota anterior'));
    http.expectOne('/api/moderation/users/piano_y_lluvia/notes').flush([]);
    expect(fixture.componentInstance.notes()).toEqual([]);
    expect(fixture.componentInstance.busy()).toBe(false);
  });

  it('solo ofrece borrar al autor o a administración y comunica fallos de escritura', () => {
    http.expectOne('/api/moderation/users/nube_tinta/notes').flush([
      note(1, 'Propia'), { ...note(2, 'Ajena'), authorUsername: 'otra_moderadora' },
    ]);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelectorAll('.note-remove')).toHaveLength(1);
    fixture.componentInstance.remove(2);
    http.expectNone('/api/moderation/notes/2');
    const error = jest.spyOn(TestBed.inject(FeedbackService), 'error');
    fixture.componentInstance.remove(1);
    http.expectOne('/api/moderation/notes/1').flush('fallo', { status: 500, statusText: 'Server Error' });
    expect(error).toHaveBeenCalled();
    expect(fixture.componentInstance.notes()).toHaveLength(2);
    TestBed.inject(AuthStore).updateUser({ username: 'admin', role: 'ADMIN' } as SelfUser);
    fixture.detectChanges();
    expect(root.querySelectorAll('.note-remove')).toHaveLength(2);
  });

  it('guarda una nota recortada, la pone primero y vacía el borrador; una vacía no sale', () => {
    http.expectOne('/api/moderation/users/nube_tinta/notes').flush([note(1, 'Primera')]);
    const component = fixture.componentInstance;

    component.draft.set('   ');
    component.add();
    http.expectNone('/api/moderation/users/nube_tinta/notes');

    component.draft.set('  Pidió que no se le mencione en público.  ');
    component.add();
    const request = http.expectOne((r) => r.method === 'POST' && r.url === '/api/moderation/users/nube_tinta/notes');
    expect(request.request.body).toEqual({ note: 'Pidió que no se le mencione en público.' });
    request.flush(note(2, 'Pidió que no se le mencione en público.'));

    expect(component.notes().map((n) => n.id)).toEqual([2, 1]);
    expect(component.draft()).toBe('');
    expect(component.busy()).toBe(false);
  });

  it('al borrar con teclado deja el foco en la nota siguiente, incluso si el botón se desactiva', () => {
    jest.useFakeTimers();
    try {
      http.expectOne('/api/moderation/users/nube_tinta/notes').flush([note(1, 'Primera'), note(2, 'Segunda')]);
      fixture.detectChanges();
      const button = fixture.nativeElement.querySelector('#staff-note-1 button') as HTMLButtonElement;
      button.focus(); button.click(); fixture.detectChanges();
      http.expectOne('/api/moderation/notes/1').flush(null);
      fixture.detectChanges();
      jest.advanceTimersByTime(70);
      expect(document.activeElement?.id).toBe('staff-note-2');
    } finally {
      jest.useRealTimers();
    }
  });

  it('quita la nota de la lista cuando el servidor la borra', () => {
    http.expectOne('/api/moderation/users/nube_tinta/notes').flush([note(1, 'Primera'), note(2, 'Segunda')]);
    fixture.componentInstance.remove(1);
    http.expectOne((r) => r.method === 'DELETE').flush(null);
    expect(fixture.componentInstance.notes().map((n) => n.id)).toEqual([2]);
  });
});
